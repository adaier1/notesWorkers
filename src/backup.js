/**
 * 备份 / 恢复 / WebDAV 自动备份
 *
 * 设计要点：
 *   1. 导出按「表」走，包含正文、标签关联、分类关联、笔记关联与关联类型，
 *      不依赖列表接口的 lean 模式，恢复后搜索索引由 FTS 重建补回。
 *   2. 导入是「整体替换」：先清空这 9 张内容表，再从备份逐表写回，
 *      表结构按 COLUMNS 白名单取列（表里新增字段时记得同步这里）。
 *   3. WebDAV 只用最基础的 MKCOL + PUT：目录按层级逐个创建，
 *      已存在（405）不算错；不依赖 PROPFIND，兼容坚果云 / Nextcloud / 群晖。
 *   4. 定时备份不在 cron 里硬编码频率：Worker 每小时醒一次，
 *      这里按 backup_hours 判断是否到点，避免改频率就要重新部署。
 */
import { reindexBatch } from './search.js';

export const BACKUP_FORMAT = 2;
export const BACKUP_APP = 'notes-workers';

/* 导出 / 恢复涉及的表（顺序即依赖顺序：先主表后关联表） */
const TABLES = [
  'nav_groups',
  'categories',
  'tags',
  'notes',
  'note_categories',
  'note_tags',
  'note_links',
  'note_link_refs',
  'relation_types',
];

/* 允许写入的列白名单：防止备份文件里塞进奇怪的键 */
const COLUMNS = {
  nav_groups: ['id', 'name', 'kind', 'sort', 'created_at'],
  categories: ['id', 'group_id', 'name', 'icon', 'sort', 'created_at'],
  tags: ['id', 'name', 'hue', 'sort', 'created_at'],
  notes: [
    'id',
    'title',
    'content',
    'excerpt',
    'category_id',
    'tags',
    'kind',
    'status',
    'pinned',
    'source_url',
    'word_count',
    'created_at',
    'updated_at',
  ],
  note_categories: ['note_id', 'category_id', 'sort', 'created_at'],
  note_tags: ['note_id', 'tag_id', 'created_at'],
  note_links: [
    'id',
    'source_note_id',
    'target_note_id',
    'relation_type',
    'origin',
    'label',
    'created_at',
    'updated_at',
  ],
  note_link_refs: ['source_note_id', 'raw_title', 'resolved_note_id', 'updated_at'],
  relation_types: ['key', 'label', 'reverse_key', 'reverse_label', 'builtin', 'sort', 'created_at'],
};

const SETTING_KEYS = {
  enabled: 'backup_enabled',
  url: 'backup_url',
  user: 'backup_user',
  pass: 'backup_pass',
  token: 'backup_token',
  authMode: 'backup_auth_mode',
  dir: 'backup_dir',
  freq: 'backup_freq',
  hour: 'backup_hour',
  minute: 'backup_minute',
  weekday: 'backup_weekday',
  keep: 'backup_keep_days',
  tz: 'backup_tz_offset',
  lastAt: 'backup_last_at',
  lastStatus: 'backup_last_status',
  lastMsg: 'backup_last_msg',
  lastName: 'backup_last_name',
  lastSize: 'backup_last_size',
};

const nowISO = () => new Date().toISOString();

/* ------------------------------- 配置读写 -------------------------------- */

async function getSetting(env, key) {
  const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

async function setSetting(env, key, value) {
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(key, value === null || value === undefined ? '' : String(value), nowISO())
    .run();
}

async function readConfig(env) {
  const keys = Object.values(SETTING_KEYS);
  const marks = keys.map(() => '?').join(', ');
  const { results } = await env.DB.prepare(
    `SELECT key, value FROM app_settings WHERE key IN (${marks})`,
  )
    .bind(...keys)
    .all();
  const map = new Map((results || []).map((r) => [r.key, r.value]));
  const pick = (name) => map.get(SETTING_KEYS[name]) || '';
  const num = (name, def) => (pick(name) === '' ? def : Number(pick(name)) || 0);

  // 老配置只有 backup_hours（间隔小时）：24 → 每天，168 → 每周，其余按每天兜底
  const legacyHours = num('hours', 0);
  const freq = pick('freq') === 'weekly' ? 'weekly' : pick('freq') === 'daily' ? 'daily' : legacyHours >= 168 ? 'weekly' : 'daily';
  const hour = Math.min(23, Math.max(0, num('hour', 3)));
  const minute = Math.min(59, Math.max(0, num('minute', 0)));
  const weekday = Math.min(6, Math.max(0, num('weekday', 1)));
  const keep = Math.max(0, num('keep', 30));
  const tz = Math.min(840, Math.max(-720, num('tz', 480)));

  // 认证方式：password（账号 + 密码，Basic Auth）/ token（OpenList 令牌，Bearer）
  const authMode = pick('authMode') === 'token' ? 'token' : 'password';

  return {
    enabled: pick('enabled') === '1',
    url: normalizeWebdavUrl(pick('url')),
    user: pick('user'),
    pass: pick('pass'),
    token: pick('token'),
    authMode,
    dir: pick('dir') || 'notes',
    freq,
    hour,
    minute,
    weekday,
    keep,
    tz,
    last: {
      at: pick('lastAt'),
      status: pick('lastStatus'),
      msg: pick('lastMsg'),
      name: pick('lastName'),
      size: Number(pick('lastSize')) || 0,
    },
  };
}

/* 给前端看的配置：密码只回「有没有」，不回明文 */
export async function webdavPublicConfig(env) {
  const cfg = await readConfig(env);
  return {
    enabled: cfg.enabled,
    url: cfg.url,
    user: cfg.user,
    dir: cfg.dir,
    freq: cfg.freq,
    hour: cfg.hour,
    minute: cfg.minute,
    weekday: cfg.weekday,
    keep: cfg.keep,
    tz: cfg.tz,
    has_pass: !!cfg.pass,
    has_token: !!cfg.token,
    auth_mode: cfg.authMode,
    last: cfg.last,
  };
}

export async function saveWebdavConfig(request, env) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  return applyWebdavConfig(env, body);
}

/**
 * 写入 WebDAV 配置（前端表单和 MCP 共用）。
 * 只传要改的字段：缺省字段沿用当前值；verify=true 时先用候选配置试传一个测试文件，失败不落库。
 */
export async function applyWebdavConfig(env, patch = {}, { verify = false } = {}) {
  const cur = await readConfig(env);
  const use = (v, fallback) => (v === undefined || v === null ? fallback : v);
  const clamp = (v, min, max, fallback) => {
    const n = Number(v);
    if (!Number.isFinite(n)) return fallback;
    return Math.min(max, Math.max(min, Math.round(n)));
  };

  const url = normalizeWebdavUrl(String(use(patch.url, cur.url)).trim());
  const user = String(use(patch.user, cur.user)).trim();
  const dir = String(use(patch.dir, cur.dir)).trim().replace(/^\/+|\/+$/g, '');
  const freq = use(patch.freq, cur.freq) === 'weekly' ? 'weekly' : 'daily';
  const hour = clamp(use(patch.hour, cur.hour), 0, 23, cur.hour);
  const minute = clamp(use(patch.minute, cur.minute), 0, 59, cur.minute);
  const weekday = clamp(use(patch.weekday, cur.weekday), 0, 6, cur.weekday);
  const keep = clamp(use(patch.keepDays, cur.keep), 0, 3650, cur.keep);
  const tz = clamp(use(patch.tzOffset, cur.tz), -720, 840, cur.tz);
  const enabled = patch.enabled === undefined ? cur.enabled : !!patch.enabled;
  // 密码：不传 = 沿用；传空串 = 清空
  const pass = patch.pass === undefined ? cur.pass : String(patch.pass);
  // 令牌：不传 = 沿用；传空串 = 清空
  const token = patch.token === undefined ? cur.token : String(patch.token).trim();
  // 认证方式：password（Basic）/ token（OpenList 令牌，Bearer）
  const authMode = use(patch.authMode, cur.authMode) === 'token' ? 'token' : 'password';

  if (url && !/^https?:\/\//i.test(url)) {
    return { error: 'bad_url', message: 'WebDAV 地址要以 http:// 或 https:// 开头' };
  }
  if (enabled && !url) {
    return { error: 'missing_url', message: '开启自动备份前要先填 WebDAV 地址' };
  }
  if (enabled && authMode === 'token' && !token) {
    return { error: 'missing_token', message: '令牌登录模式下要先填 WebDAV 令牌' };
  }

  let verified = null;
  if (verify && url) {
    const probe = await probeWebdav({ url, user, pass, token, authMode, dir });
    if (probe.error) return { error: 'verify_failed', message: `连接测试没过：${probe.message}` };
    verified = true;
  }

  await setSetting(env, SETTING_KEYS.url, url);
  await setSetting(env, SETTING_KEYS.user, user);
  await setSetting(env, SETTING_KEYS.dir, dir);
  await setSetting(env, SETTING_KEYS.freq, freq);
  await setSetting(env, SETTING_KEYS.hour, hour);
  await setSetting(env, SETTING_KEYS.minute, minute);
  await setSetting(env, SETTING_KEYS.weekday, weekday);
  await setSetting(env, SETTING_KEYS.keep, keep);
  await setSetting(env, SETTING_KEYS.tz, tz);
  await setSetting(env, SETTING_KEYS.enabled, enabled ? '1' : '0');
  await setSetting(env, SETTING_KEYS.pass, pass);
  await setSetting(env, SETTING_KEYS.token, token);
  await setSetting(env, SETTING_KEYS.authMode, authMode);

  return { ok: true, verified, config: await webdavPublicConfig(env) };
}

/* -------------------------------- 全量导出 ------------------------------- */

export function backupFilename(date = new Date()) {
  const stamp = date.toISOString().slice(0, 19).replace(/[:T]/g, '-');
  return `notes-backup-${stamp}.json`;
}

export async function buildBackup(env) {
  const res = await env.DB.batch(TABLES.map((t) => env.DB.prepare(`SELECT * FROM ${t}`)));
  const tables = {};
  TABLES.forEach((t, i) => {
    tables[t] = (res[i] && res[i].results) || [];
  });
  const counts = {};
  TABLES.forEach((t) => {
    counts[t] = tables[t].length;
  });
  return {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exported_at: nowISO(),
    counts,
    tables,
  };
}

export async function exportBackupFile(env) {
  const data = await buildBackup(env);
  const name = backupFilename();
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  });
}

/* -------------------------------- 导入恢复 ------------------------------- */

/* 兼容第一版（format 1，扁平 groups / categories / tags / notes）备份文件 */
function normalizeBackup(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('备份文件不是合法的 JSON 对象');

  if (payload.tables && typeof payload.tables === 'object') {
    const tables = {};
    TABLES.forEach((t) => {
      const rows = payload.tables[t];
      tables[t] = Array.isArray(rows) ? rows : [];
    });
    return tables;
  }

  // format 1：只有 groups / categories / tags / notes / relation_types
  if (Array.isArray(payload.notes) || Array.isArray(payload.groups)) {
    const notes = (payload.notes || []).map((n) => {
      const { category_ids: catIds, ...rest } = n;
      return rest;
    });
    const noteCats = [];
    (payload.notes || []).forEach((n) => {
      (n.category_ids || []).forEach((cid, i) => {
        if (cid) noteCats.push({ note_id: n.id, category_id: cid, sort: i, created_at: n.updated_at || nowISO() });
      });
    });
    const noteTags = [];
    (payload.notes || []).forEach((n) => {
      let ids = [];
      try {
        ids = typeof n.tags === 'string' ? JSON.parse(n.tags) : n.tags || [];
      } catch {
        ids = [];
      }
      (Array.isArray(ids) ? ids : []).forEach((tid) => {
        if (tid) noteTags.push({ note_id: n.id, tag_id: tid, created_at: n.updated_at || nowISO() });
      });
    });
    return {
      nav_groups: payload.groups || [],
      categories: payload.categories || [],
      tags: payload.tags || [],
      notes,
      note_categories: noteCats,
      note_tags: noteTags,
      note_links: [],
      note_link_refs: [],
      relation_types: payload.relation_types || [],
    };
  }

  throw new Error('认不出这个备份文件：缺少 tables 或 notes 字段');
}

function chunk(list, size) {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/**
 * 用备份整体替换当前内容。
 * 返回 { counts, indexed }，失败会抛出（已写入的部分保持原样，建议失败后重新导入一次）。
 */
export async function restoreBackup(env, payload) {
  const tables = normalizeBackup(payload);
  const totalNotes = tables.notes.length;

  // 1) 清空内容表（auth / app_settings 不动）
  const DEL_ORDER = [
    'note_link_refs',
    'note_links',
    'note_tags',
    'note_categories',
    'notes',
    'categories',
    'tags',
    'nav_groups',
    'relation_types',
  ];
  await env.DB.batch(DEL_ORDER.map((t) => env.DB.prepare(`DELETE FROM ${t}`)));

  // 2) 按依赖顺序写回，每 40 条一批，避免单批过大
  for (const table of TABLES) {
    const cols = COLUMNS[table];
    const rows = (tables[table] || []).filter((r) => r && typeof r === 'object');
    if (!rows.length) continue;
    const stmts = rows.map((row) => {
      const use = cols.filter((c) => row[c] !== undefined);
      const marks = use.map(() => '?').join(', ');
      return env.DB.prepare(`INSERT OR REPLACE INTO ${table} (${use.join(', ')}) VALUES (${marks})`).bind(
        ...use.map((c) => (row[c] === undefined ? null : row[c])),
      );
    });
    for (const part of chunk(stmts, 40)) {
      await env.DB.batch(part);
    }
  }

  // 3) 重建全文索引（notes_fts 不在备份里：先清空，再按笔记重新切词写入，
  //    这样被备份里删掉的旧笔记不会在搜索结果里残留）
  await env.DB.prepare('DELETE FROM notes_fts').run();
  let indexed = 0;
  for (let i = 0; i < 500; i += 1) {
    const res = await reindexBatch(env, { offset: i * 200, limit: 200 });
    indexed += res.done || 0;
    if (!res.total || (i + 1) * 200 >= res.total) break;
  }

  // 4) 关联类型兜底：老备份文件里可能没有这张表，缺 'related' 会让详情页没法建关联
  const rt = await env.DB.prepare('SELECT COUNT(*) AS c FROM relation_types').first();
  if (!Number(rt && rt.c)) {
    const ts = nowISO();
    await env.DB.batch(
      [
        ['related', '相关', '', '相关', 1, 0],
        ['references', '引用', 'referenced_by', '被引用', 1, 1],
        ['parent', '上级主题', 'child', '子主题', 1, 2],
        ['child', '子主题', 'parent', '上级主题', 1, 3],
        ['derived_from', '来源于', 'derived', '衍生出', 1, 4],
        ['supplements', '补充说明', 'supplemented_by', '被补充', 1, 5],
      ].map((r) =>
        env.DB.prepare(
          `INSERT OR IGNORE INTO relation_types (key, label, reverse_key, reverse_label, builtin, sort, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`,
        ).bind(...r, ts),
      ),
    );
  }

  const counts = {};
  TABLES.forEach((t) => {
    counts[t] = (tables[t] || []).length;
  });
  return { counts, indexed, notes: totalNotes };
}

/* --------------------------------- WebDAV -------------------------------- */

/* 地址自动补全：路径里没有 dav 时补 /dav/（例如 AList 的 http://host:5244/ → http://host:5244/dav/）；
   已有 dav（/dav/、/webdav/、Nextcloud 的 /remote.php/dav/...）只补末尾斜杠 */
export function normalizeWebdavUrl(raw) {
  const s = String(raw || '').trim();
  if (!s || !/^https?:\/\//i.test(s)) return s;
  try {
    const u = new URL(s);
    if (!/dav/i.test(u.pathname)) {
      u.pathname = `${u.pathname.replace(/\/+$/, '')}/dav/`.replace(/\/{2,}/g, '/');
    } else if (!u.pathname.endsWith('/')) {
      u.pathname += '/';
    }
    return u.href;
  } catch {
    return s;
  }
}

/* 非标准端口的 HTTP 403 多半是 Cloudflare Worker 出站限制（只允许 80/443），给明确提示 */
function nonStandardPort(url) {
  try {
    const u = new URL(url);
    const port = u.port || (u.protocol === 'https:' ? '443' : '80');
    return port === '80' || port === '443' ? '' : port;
  } catch {
    return '';
  }
}

function webdavStatusHint(status, url) {
  if (status === 401) return '：账号或密码不对（令牌模式下请检查令牌是否填错、是否已失效）';
  if (status === 403) {
    const port = nonStandardPort(url);
    if (port) {
      return `：Cloudflare Worker 无法访问非标准端口 ${port}（出站只允许 80/443），请用反向代理或 Cloudflare Tunnel 把 WebDAV 暴露成 https://域名/dav/ 后再试`;
    }
    return '：没有权限访问这个目录（检查账号权限，或服务端/WAF 是否拦截了 Cloudflare 请求）';
  }
  if (status === 404) return '：目录不存在';
  if (status === 405) return '：这个地址不支持 WebDAV 列目录';
  return '';
}

function authHeader(cfg) {
  // 令牌登录（OpenList 等）：Authorization: Bearer <token>
  // OpenList 的 WebDAV 认证在 BasicAuth 失败后会回退检查 Bearer 头，命中管理员令牌即以 admin 身份放行。
  if (cfg && cfg.authMode === 'token') {
    const tk = String(cfg.token || '').trim();
    // 令牌模式下不再回退到 Basic：避免用户选了令牌却悄悄用旧密码发出请求
    return `Bearer ${tk}`;
  }
  const raw = `${cfg.user || ''}:${cfg.pass || ''}`;
  const bytes = new TextEncoder().encode(raw);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return 'Basic ' + btoa(bin);
}

function webdavTarget(cfg, name) {
  const base = String(cfg.url || '').replace(/\/+$/, '');
  const dir = String(cfg.dir || '').replace(/^\/+|\/+$/g, '');
  const seg = dir
    ? '/' +
      dir
        .split('/')
        .filter(Boolean)
        .map((s) => encodeURIComponent(s))
        .join('/')
    : '';
  return { base, dir, seg, file: `${base}${seg}/${encodeURIComponent(name)}` };
}

/* 逐级建目录：201 新建、405 已存在都算成功，其他状态只记日志不阻断 */
async function ensureDirs(cfg) {
  const { base, dir } = webdavTarget(cfg, '');
  if (!dir) return;
  const headers = { authorization: authHeader(cfg) };
  let path = base;
  for (const part of dir.split('/').filter(Boolean)) {
    path += '/' + encodeURIComponent(part);
    try {
      await fetch(path, { method: 'MKCOL', headers });
    } catch (e) {
      console.warn('[webdav mkcol]', path, e && e.message);
    }
  }
}

async function putFile(cfg, name, text) {
  const { file } = webdavTarget(cfg, name);
  const res = await fetch(file, {
    method: 'PUT',
    headers: {
      authorization: authHeader(cfg),
      'content-type': 'application/json; charset=utf-8',
    },
    body: text,
  });
  return { res, file };
}

/* 列目录找旧备份：PROPFIND Depth:1，只认本站的文件名格式（时间就写在名字里） */
async function listBackupFiles(cfg) {
  const { base, seg } = webdavTarget(cfg, '');
  let res;
  try {
    res = await fetch(`${base}${seg}/`, {
      method: 'PROPFIND',
      headers: {
        authorization: authHeader(cfg),
        depth: '1',
        'content-type': 'application/xml; charset=utf-8',
      },
      body:
        '<?xml version="1.0" encoding="utf-8"?>' +
        '<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',
    });
  } catch {
    return null;
  }
  if (!res.ok) return null;
  const xml = await res.text();
  const origin = new URL(base).origin;
  const out = [];
  const re = /<(?:[\w.-]+:)?href[^>]*>([^<]+)<\/(?:[\w.-]+:)?href>/gi;
  for (const m of xml.matchAll(re)) {
    const href = decodeURIComponent(m[1].trim());
    const name = href.split('/').filter(Boolean).pop() || '';
    const hit = /^notes-backup-(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})-(\d{2})\.json$/.exec(name);
    if (!hit) continue;
    const ts = Date.UTC(+hit[1], +hit[2] - 1, +hit[3], +hit[4], +hit[5], +hit[6]);
    const url = /^https?:\/\//i.test(href) ? href : origin + (href.startsWith('/') ? href : `/${href}`);
    out.push({ name, url, ts });
  }
  return out;
}

/* 按保留天数删旧备份；返回 { deleted, supported }，网盘不支持 PROPFIND 时 supported=false */
async function pruneWithConfig(cfg) {
  if (!cfg.keep) return { deleted: 0, supported: true };
  const files = await listBackupFiles(cfg);
  if (!files) return { deleted: 0, supported: false };
  const cutoff = Date.now() - cfg.keep * 86400000;
  let deleted = 0;
  for (const f of files) {
    if (!f.ts || f.ts >= cutoff) continue;
    try {
      const res = await fetch(f.url, { method: 'DELETE', headers: { authorization: authHeader(cfg) } });
      if (res.ok || res.status === 204) deleted += 1;
      else console.warn('[webdav prune]', f.name, res.status);
    } catch (e) {
      console.warn('[webdav prune]', f.name, e && e.message);
    }
  }
  return { deleted, supported: true };
}

/* 手动清理（给「立即备份」以外的场景留个入口，也方便排查） */
export async function pruneOldBackups(env) {
  const cfg = await readConfig(env);
  if (!cfg.url) return { error: 'missing_url', message: '还没配置 WebDAV 地址' };
  const res = await pruneWithConfig(cfg);
  if (!res.supported) return { error: 'no_list', message: '这个网盘不支持列出目录，没法按时间清理' };
  return { ok: true, deleted: res.deleted, keep: cfg.keep };
}

/* 用一份配置试传一个测试文件，成功就删掉；不写库 */
async function probeWebdav(cfg) {
  if (!cfg.url) return { error: 'missing_url', message: '先填 WebDAV 地址' };
  if (cfg.authMode === 'token' && !String(cfg.token || '').trim()) {
    return { error: 'missing_token', message: '令牌登录模式下要先填 WebDAV 令牌' };
  }
  try {
    await ensureDirs(cfg);
    const name = `.notes-backup-test-${Date.now()}.json`;
    const { res, file } = await putFile(cfg, name, '{"ok":true}');
    if (!res.ok) {
      return {
        error: 'webdav_failed',
        message: `上传失败（HTTP ${res.status}）${webdavStatusHint(res.status, cfg.url)}`,
        status: res.status,
      };
    }
    // 顺手把测试文件删掉，别在网盘里堆垃圾
    try {
      await fetch(file, { method: 'DELETE', headers: { authorization: authHeader(cfg) } });
    } catch {
      /* 删不掉也无所谓 */
    }
    return { ok: true, message: '连接正常，测试文件已删除' };
  } catch (e) {
    const raw = String((e && e.message) || e);
    const hint = /Network connection lost|fetch failed|ECONNREFUSED|timed out/i.test(raw)
      ? `${raw}（地址或端口可能不对，也可能网盘不允许这个 Worker 访问）`
      : raw;
    return { error: 'webdav_error', message: hint };
  }
}

export async function testWebdavConnection(env) {
  const cfg = await readConfig(env);
  return probeWebdav(cfg);
}

/* 目录选择器：用当前表单里的地址 / 账号 / 密码（密码留空则沿用已保存的）列出指定目录下的子文件夹 */
export async function listWebdavDirectories(env, body = {}) {
  const cur = await readConfig(env);
  const url = normalizeWebdavUrl(String(body.url === undefined ? cur.url : body.url).trim());
  const user = String(body.user === undefined ? cur.user : body.user).trim();
  const pass = body.pass ? String(body.pass) : cur.pass;
  const token = body.token ? String(body.token).trim() : cur.token;
  const authMode = body.authMode === 'token' ? 'token' : body.authMode === 'password' ? 'password' : cur.authMode;
  let dir = String(body.dir === undefined ? '' : body.dir)
    .trim()
    .replace(/^\/+|\/+$/g, '');

  if (!url) return { error: 'missing_url', message: '先填 WebDAV 地址' };
  if (!/^https?:\/\//i.test(url)) return { error: 'bad_url', message: 'WebDAV 地址要以 http:// 或 https:// 开头' };
  if (authMode === 'token') {
    if (!token) return { error: 'missing_token', message: '先填 WebDAV 令牌' };
  } else {
    if (!user) return { error: 'missing_user', message: '先填 WebDAV 账号' };
    if (!pass) return { error: 'missing_pass', message: '先填 WebDAV 密码' };
  }

  const base = url.replace(/\/+$/, '');
  const propfind = (path) => {
    const seg = path ? '/' + path.split('/').filter(Boolean).map((s) => encodeURIComponent(s)).join('/') : '';
    return fetch(`${base}${seg}/`, {
      method: 'PROPFIND',
      headers: {
        authorization: authHeader({ user, pass, token, authMode }),
        depth: '1',
        'content-type': 'application/xml; charset=utf-8',
      },
      body:
        '<?xml version="1.0" encoding="utf-8"?>' +
        '<d:propfind xmlns:d="DAV:"><d:prop><d:resourcetype/></d:prop></d:propfind>',
    });
  };
  let res;
  try {
    res = await propfind(dir);
    // 配置里的目录还不存在（例如默认 notes 尚未建）时回退到根目录
    if (res.status === 404 && dir) {
      dir = '';
      res = await propfind('');
    }
  } catch (e) {
    const raw = String((e && e.message) || e);
    const hint = /Network connection lost|fetch failed|ECONNREFUSED|timed out/i.test(raw)
      ? `${raw}（地址或端口可能不对，也可能网盘不允许这个 Worker 访问）`
      : raw;
    return { error: 'webdav_error', message: hint };
  }
  if (!res.ok) {
    return {
      error: 'webdav_failed',
      status: res.status,
      message: `读取目录失败（HTTP ${res.status}）${webdavStatusHint(res.status, url)}`,
    };
  }

  const xml = await res.text();
  const baseObj = new URL(base + '/');
  const basePath = decodeURIComponent(baseObj.pathname).replace(/\/+$/, '');
  const curPath = dir.replace(/\/+$/, '');
  const dirs = [];
  const seen = new Set();
  const blockRe = /<(?:[\w.-]+:)?response\b[^>]*>([\s\S]*?)<\/(?:[\w.-]+:)?response>/gi;
  for (const block of xml.matchAll(blockRe)) {
    const bodyXml = block[1] || '';
    const hrefM = /<(?:[\w.-]+:)?href[^>]*>([^<]+)<\/(?:[\w.-]+:)?href>/i.exec(bodyXml);
    if (!hrefM) continue;
    const rawHref = hrefM[1].trim();
    const isCollection = /<(?:[\w.-]+:)?collection\b/i.test(bodyXml) || rawHref.endsWith('/');
    if (!isCollection) continue;
    let hrefPath;
    try {
      const u = rawHref.startsWith('http://') || rawHref.startsWith('https://') ? new URL(rawHref) : new URL(rawHref, baseObj);
      hrefPath = decodeURIComponent(u.pathname).replace(/\/+$/, '');
    } catch {
      continue;
    }
    if (basePath && hrefPath !== basePath && !hrefPath.startsWith(basePath + '/')) continue;
    const relRaw = basePath ? hrefPath.slice(basePath.length) : hrefPath;
    const rel = relRaw.replace(/^\/+|\/+$/g, '');
    if (!rel || rel === curPath) continue;
    const prefix = curPath ? curPath + '/' : '';
    if (!rel.startsWith(prefix)) continue;
    const rest = rel.slice(prefix.length);
    if (!rest || rest.includes('/')) continue;
    if (seen.has(rest)) continue;
    seen.add(rest);
    dirs.push({ name: rest, path: rel });
  }
  dirs.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh', { numeric: true }));
  return { ok: true, path: curPath, dirs };
}

export async function runBackupNow(env) {
  const cfg = await readConfig(env);
  if (!cfg.url) return { error: 'missing_url', message: '还没配置 WebDAV 地址' };
  const data = await buildBackup(env);
  const text = JSON.stringify(data);
  const name = backupFilename();
  const started = Date.now();

  try {
    await ensureDirs(cfg);
    const { res } = await putFile(cfg, name, text);
    const ok = res.ok;
    let pruned = { deleted: 0, supported: true };
    if (ok) pruned = await pruneWithConfig(cfg);
    const kept = pruned.deleted ? `，清理旧备份 ${pruned.deleted} 份` : '';
    const noList = pruned.supported ? '' : '，网盘不支持列出目录，未清理旧备份';
    const msg = ok
      ? `已上传（${(text.length / 1024).toFixed(0)} KB，用时 ${((Date.now() - started) / 1000).toFixed(1)}s）${kept}${noList}`
      : `上传失败：HTTP ${res.status}${webdavStatusHint(res.status, cfg.url)}`;
    await setSetting(env, SETTING_KEYS.lastAt, nowISO());
    await setSetting(env, SETTING_KEYS.lastStatus, ok ? 'ok' : 'error');
    await setSetting(env, SETTING_KEYS.lastMsg, msg);
    await setSetting(env, SETTING_KEYS.lastName, ok ? name : '');
    await setSetting(env, SETTING_KEYS.lastSize, String(text.length));
    return ok
      ? { ok: true, name, size: text.length, deleted: pruned.deleted, message: msg }
      : { error: 'webdav_failed', message: msg, status: res.status };
  } catch (e) {
    const msg = String((e && e.message) || e);
    await setSetting(env, SETTING_KEYS.lastAt, nowISO());
    await setSetting(env, SETTING_KEYS.lastStatus, 'error');
    await setSetting(env, SETTING_KEYS.lastMsg, msg);
    return { error: 'webdav_error', message: msg };
  }
}

/* 把时间换算成配置时区下的「本地」年月日时分，cron 全是 UTC，不能直接用 */
function localParts(tzMin, ts) {
  const d = new Date(ts + tzMin * 60000);
  return {
    y: d.getUTCFullYear(),
    mo: d.getUTCMonth(),
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    wd: d.getUTCDay(),
  };
}

/**
 * 定时入口：cron 每小时醒一次。
 * 到点判断完全在应用层做（改时间不用重新部署）：
 *   - 每天：本地时间过了设定小时就跑，当天成功过就不再跑
 *   - 每周：还要对上星期几
 */
export async function runScheduledBackup(env) {
  const cfg = await readConfig(env);
  if (!cfg.enabled || !cfg.url) return { skipped: 'disabled' };

  // 把“当前本地时间”平移成 UTC 毫秒来算，避免 Server 时区影响
  const nowLocal = Date.now() + cfg.tz * 60000;
  const d = new Date(nowLocal);
  const todayMidnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  const dueToday = todayMidnight + (cfg.hour * 60 + cfg.minute) * 60000;
  const todayMatches = cfg.freq !== 'weekly' || d.getUTCDay() === cfg.weekday;

  let due;
  if (todayMatches && dueToday <= nowLocal) {
    due = dueToday;
  } else {
    // 今天的点还没到（或今天不是设定的星期几）：看昨天的点是否刚过（跨午夜，如 23:50 在次日 00:07 检查）
    const yDue = dueToday - 86400000;
    const yMatches = cfg.freq !== 'weekly' || new Date(yDue).getUTCDay() === cfg.weekday;
    if (yMatches && nowLocal - yDue < 3600000) {
      due = yDue;
    } else if (!todayMatches) {
      return { skipped: 'wrong_weekday' };
    } else {
      return { skipped: 'before_time' };
    }
  }

  // 最近一次应执行的时刻已经成功备份过就跳过（cron 每小时一次，允许到点后一小时内补跑）
  if (cfg.last.at && cfg.last.status === 'ok') {
    const lastMs = Date.parse(cfg.last.at);
    if (!Number.isNaN(lastMs) && lastMs >= due - cfg.tz * 60000) {
      return { skipped: 'already_today' };
    }
  }

  const res = await runBackupNow(env);
  if (res.error) console.error('[backup cron]', res.message);
  return res;
}
