/**
 * 私人笔记库 · Cloudflare Worker
 * 前端静态资源走 env.ASSETS，接口统一在 /api/* 下。
 * 环境变量：SESSION_SECRET（会话签名密钥）
 * 初始账号：admin / admin123（首次登录自动写入 D1，登录后可在「设置」修改）
 */
import {
  searchNotes,
  indexNote,
  removeFromIndex,
  reindexBatch,
  ftsReady,
  SEARCH_SORTS,
} from './search.js';
import {
  getNoteLinks,
  linkNotes,
  unlinkNotes,
  syncNoteLinks,
  detachNote,
  knowledgeStats,
  findOrphanNotes,
  findBrokenLinks,
  findDuplicateNotes,
  dedupeLinks,
  rebuildAllLinks,
  notesUsingTag,
  notesUsingCategory,
  linkCountsFor,
  parseRefs,
  listRelationTypes,
  createRelationType,
  deleteRelationType,
} from './links.js';
import {
  exportBackupFile,
  restoreBackup,
  webdavPublicConfig,
  saveWebdavConfig,
  applyWebdavConfig,
  testWebdavConnection,
  listWebdavDirectories,
  runBackupNow,
  runScheduledBackup,
  pruneOldBackups,
} from './backup.js';

const enc = new TextEncoder();
const COOKIE_NAME = 'ns_session';
const SESSION_TTL = 60 * 60 * 24 * 30; // 30 天

// 首次启动写入的初始凭据，登录后可在「设置」里改
const DEFAULT_USERNAME = 'admin';
const DEFAULT_PASSWORD = 'admin123';

const KINDS = ['doc', 'code', 'idea', 'todo', 'clip'];
const STATUSES = ['active', 'draft', 'archived'];

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/mcp') return handleMcp(request, env, url);

    if (url.pathname === '/api' || url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, url);
      } catch (err) {
        console.error('[api]', err && err.stack ? err.stack : err);
        return json({ error: 'internal_error', message: String((err && err.message) || err) }, 500);
      }
    }
    // 非接口请求交给静态资源（未命中返回 public 内文件）
    return env.ASSETS.fetch(request);
  },

  /* 每小时醒一次（见 wrangler.jsonc 的 triggers），是否真备份由 backup_hours 决定 */
  async scheduled(event, env, ctx) {
    const run = runScheduledBackup(env).catch((err) =>
      console.error('[scheduled backup]', err && err.stack ? err.stack : err),
    );
    if (ctx && ctx.waitUntil) ctx.waitUntil(run);
    else await run;
  },
};

/* ---------------------------------- 工具 ---------------------------------- */

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...headers,
    },
  });
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function timingEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return out === 0;
}

async function hmacB64(secret, payload) {
  const key = await crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const mac = await crypto.subtle.sign('HMAC', key, enc.encode(payload));
  return b64url(new Uint8Array(mac));
}

function parseCookies(header) {
  const out = {};
  (header || '').split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx < 0) return;
    out[pair.slice(0, idx).trim()] = decodeURIComponent(pair.slice(idx + 1).trim());
  });
  return out;
}

async function verifySession(request, env) {
  const raw = parseCookies(request.headers.get('cookie'))[COOKIE_NAME];
  if (!raw) return null;
  const dot = raw.lastIndexOf('.');
  if (dot < 1) return null;
  const payload = raw.slice(0, dot);
  const sig = raw.slice(dot + 1);
  const secret = env.SESSION_SECRET || 'insecure-dev-secret';
  const expected = await hmacB64(secret, payload);
  if (!timingEqual(sig, expected)) return null;
  try {
    const data = JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/')));
    if (!data.exp || Date.now() > data.exp) return null;
    return data;
  } catch {
    return null;
  }
}

async function createSessionCookie(env, url, username = 'admin') {
  const secret = env.SESSION_SECRET || 'insecure-dev-secret';
  const payload = btoa(
    JSON.stringify({ uid: 'owner', u: username, exp: Date.now() + SESSION_TTL * 1000 }),
  )
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  const sig = await hmacB64(secret, payload);
  const secure = url.protocol === 'https:' ? '; Secure' : '';
  return `${COOKIE_NAME}=${payload}.${sig}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL}${secure}`;
}

/* ------------------------------- 凭据哈希 -------------------------------- */
const PBKDF2_ITERATIONS = 25000;

function bytesToHex(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function hexToBytes(hex) {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.substr(i * 2, 2), 16);
  return out;
}

function randomSalt() {
  return bytesToHex(crypto.getRandomValues(new Uint8Array(16)));
}

async function hashPassword(password, saltHex, iterations = PBKDF2_ITERATIONS) {
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: hexToBytes(saltHex), iterations, hash: 'SHA-256' },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

async function getAuth(env) {
  return env.DB.prepare('SELECT * FROM auth WHERE id = 1').first();
}

async function writeAuth(env, username, password) {
  const salt = randomSalt();
  const hash = await hashPassword(password, salt);
  await env.DB.prepare(
    `INSERT INTO auth (id, username, salt, hash, iterations, updated_at)
     VALUES (1, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       username = excluded.username, salt = excluded.salt, hash = excluded.hash,
       iterations = excluded.iterations, updated_at = excluded.updated_at`,
  )
    .bind(username, salt, hash, PBKDF2_ITERATIONS, nowISO())
    .run();
}

async function ensureAuth(env) {
  const existing = await getAuth(env);
  if (existing) return existing;
  await writeAuth(env, DEFAULT_USERNAME, DEFAULT_PASSWORD);
  return getAuth(env);
}

async function verifyPassword(password, auth) {
  const hash = await hashPassword(password, auth.salt, Number(auth.iterations) || PBKDF2_ITERATIONS);
  return timingEqual(hash, auth.hash);
}

/* -------------------------------- 文本处理 -------------------------------- */

function stripMd(src) {
  return String(src || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[#>*`_~]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeExcerpt(content) {
  return stripMd(content).slice(0, 180);
}

function countWords(content) {
  const text = String(content || '');
  const cjk = (text.match(/[\u3400-\u9fff\u3040-\u30ff]/g) || []).length;
  const words = (text.replace(/[\u3400-\u9fff\u3040-\u30ff]/g, ' ').match(/[A-Za-z0-9_]+/g) || []).length;
  return cjk + words;
}

function nowISO() {
  return new Date().toISOString();
}

function safeKind(v) {
  return KINDS.includes(v) ? v : 'doc';
}

function safeStatus(v) {
  return STATUSES.includes(v) ? v : 'active';
}

// 原文链接：只留 http(s)，裸域名补 https://，其余一律丢弃（前端渲染成 <a href>，必须防 javascript: 之类）
function safeUrl(v) {
  let s = String(v == null ? '' : v).trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (!/^[\w-]+(\.[\w-]+)+/.test(s)) return '';
    s = 'https://' + s;
  }
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
    return u.href.slice(0, 500);
  } catch {
    return '';
  }
}

function parseTags(v) {
  if (Array.isArray(v)) return v.map(String).slice(0, 24);
  if (typeof v === 'string') {
    try {
      const arr = JSON.parse(v);
      return Array.isArray(arr) ? arr.map(String).slice(0, 24) : [];
    } catch {
      return [];
    }
  }
  return [];
}

/* --------------------------- 笔记 ↔ 分类（多对多） --------------------------- */
/* note_categories 是权威来源；notes.category_id 只作「主分类」兜底（第一个勾选的分类）。 */

const MAX_CATS_PER_NOTE = 12;

/* 一次查出所有关联，返回 note_id -> [category_id]（按勾选顺序） */
async function noteCategoryMap(env) {
  const { results } = await env.DB.prepare(
    'SELECT note_id, category_id FROM note_categories ORDER BY sort ASC, rowid ASC',
  ).all();
  const map = new Map();
  (results || []).forEach((r) => {
    if (!r || !r.category_id || !r.note_id) return;
    if (!map.has(r.note_id)) map.set(r.note_id, []);
    map.get(r.note_id).push(r.category_id);
  });
  return map;
}

/* 单篇笔记的分类 id 列表；关联表没数据时回退到 notes.category_id */
async function noteCategoryIds(env, noteId) {
  const { results } = await env.DB.prepare(
    'SELECT category_id FROM note_categories WHERE note_id = ? ORDER BY sort ASC, rowid ASC',
  )
    .bind(noteId)
    .all();
  const ids = (results || []).map((r) => r.category_id).filter(Boolean);
  if (ids.length) return ids;
  const row = await env.DB.prepare('SELECT category_id FROM notes WHERE id = ?').bind(noteId).first();
  return row && row.category_id ? [row.category_id] : [];
}

/* 给笔记对象补上 category_ids（无关联时回退单值字段） */
function withCats(note, map) {
  if (!note) return note;
  const fromMap = map ? map.get(note.id) : null;
  const ids = fromMap && fromMap.length ? fromMap : note.category_id ? [note.category_id] : [];
  return { ...note, tags: parseTags(note.tags), category_ids: ids };
}

/* 整体替换一篇笔记的分类：过滤脏 id，并同步 notes.category_id = 第一个 */
async function setNoteCategories(env, noteId, ids) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).map((v) => String(v || '').trim()).filter(Boolean))]
    .slice(0, MAX_CATS_PER_NOTE);
  let valid = [];
  if (want.length) {
    const { results } = await env.DB.prepare(
      `SELECT id FROM categories WHERE id IN (${want.map(() => '?').join(',')})`,
    )
      .bind(...want)
      .all();
    const alive = new Set((results || []).map((r) => r.id));
    valid = want.filter((id) => alive.has(id));
  }
  const ts = nowISO();
  const stmts = [env.DB.prepare('DELETE FROM note_categories WHERE note_id = ?').bind(noteId)];
  valid.forEach((cid, index) =>
    stmts.push(
      env.DB.prepare(
        'INSERT OR REPLACE INTO note_categories (note_id, category_id, sort, created_at) VALUES (?, ?, ?, ?)',
      ).bind(noteId, cid, index, ts),
    ),
  );
  stmts.push(
    env.DB.prepare('UPDATE notes SET category_id = ? WHERE id = ?').bind(valid[0] || null, noteId),
  );
  await env.DB.batch(stmts);
  return valid;
}

/* 标签双写：notes.tags(JSON) 仍是权威（旧客户端/旧导出格式兼容），
   note_tags 只是让「按标签筛笔记」「标签计数」能用索引查，不再全表 LIKE。 */
async function setNoteTags(env, noteId, ids) {
  const want = [...new Set((Array.isArray(ids) ? ids : []).map((v) => String(v || '').trim()).filter(Boolean))]
    .slice(0, 24);
  try {
    const ts = nowISO();
    const stmts = [env.DB.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(noteId)];
    want.forEach((tid) =>
      stmts.push(
        env.DB.prepare('INSERT OR IGNORE INTO note_tags (note_id, tag_id, created_at) VALUES (?, ?, ?)').bind(
          noteId,
          tid,
          ts,
        ),
      ),
    );
    await env.DB.batch(stmts);
  } catch (e) {
    // 还没跑 0004 迁移时不影响保存本身
    console.error('[note_tags]', e && e.message);
  }
  return want;
}

/* 请求体里的分类：优先 category_ids 数组，兼容旧字段 category_id 单值 */
function readCatInput(body) {  if (body && body.category_ids !== undefined) {
    return Array.isArray(body.category_ids) ? body.category_ids : [];
  }
  if (body && body.category_id !== undefined) {
    return body.category_id ? [body.category_id] : [];
  }
  return undefined;
}

/* --------------------------------- 路由 ---------------------------------- */

async function handleApi(request, env, url) {
  const method = request.method.toUpperCase();
  const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
  const [resource, id, action] = parts;

  if (resource === 'health') return json({ ok: true });
  if (resource === 'login' && method === 'POST') return handleLogin(request, env, url);
  if (resource === 'logout' && method === 'POST') {
    return json({ ok: true }, 200, {
      'set-cookie': `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
    });
  }

  const session = await verifySession(request, env);
  if (!session) return json({ error: 'unauthorized' }, 401);

  if (resource === 'me' && method === 'GET') return json({ ok: true, username: session.u || 'admin' });
  if (resource === 'settings') {
    if (method === 'GET' && !id) return getSettings(env, session, url);
    if (method === 'POST' && !id) return updateSettings(request, env, session, url);
    if (method === 'POST' && id === 'mcp-key') return rotateMcpKey(env, url);
  }
  /* 多 MCP 密钥：每条对应一台接入设备 */
  if (resource === 'mcp-keys') {
    if (method === 'GET' && !id) return listMcpKeys(env, url);
    if (method === 'POST' && !id) return createMcpKey(request, env, url);
    if (method === 'POST' && id && action === 'rotate') return rotateMcpKeyById(env, url, id);
    if (method === 'DELETE' && id) return deleteMcpKey(env, url, id);
    return json({ error: 'not_found' }, 404);
  }
  if (resource === 'bootstrap' && method === 'GET') return handleBootstrap(env, url);

  /* ------------------------------- 备份 / 恢复 ------------------------------ */
  if (resource === 'backup') {
    if (id === 'export' && method === 'GET') return exportBackupFile(env);
    if (id === 'import' && method === 'POST') {
      let body = {};
      try {
        body = await request.json();
      } catch {
        body = {};
      }
      try {
        const result = await restoreBackup(env, body.backup || body);
        return json({ ok: true, ...result });
      } catch (e) {
        return json({ error: 'bad_backup', message: String((e && e.message) || e) }, 400);
      }
    }
    if (id === 'webdav') {
      if (method === 'GET') return json(await webdavPublicConfig(env));
      if (method === 'POST' && !action) {
        const res = await saveWebdavConfig(request, env);
        return res.error ? json(res, 400) : json(res);
      }
      if (method === 'POST' && action === 'test') {
        const res = await testWebdavConnection(env);
        return res.error ? json(res, 502) : json(res);
      }
      if (method === 'POST' && action === 'list') {
        let body = {};
        try {
          body = await request.json();
        } catch {
          body = {};
        }
        const res = await listWebdavDirectories(env, body);
        return res.error ? json(res, res.error === 'webdav_error' || res.error === 'webdav_failed' ? 502 : 400) : json(res);
      }
      if (method === 'POST' && action === 'run') {
        const res = await runBackupNow(env);
        return res.error ? json(res, 502) : json(res);
      }
      if (method === 'POST' && action === 'prune') {
        const res = await pruneOldBackups(env);
        return res.error ? json(res, 400) : json(res);
      }
    }
  }

  /* ---------------------------- 2.0 搜索与关联 ---------------------------- */
  if (resource === 'search' && method === 'GET') return handleSearch(request, env, url);
  if (resource === 'stats' && method === 'GET') return json(await knowledgeStats(env));
  if (resource === 'insights' && method === 'GET') return handleInsights(env, url);
  if (resource === 'tags' && method === 'GET') return listTagsApi(env);

  if (resource === 'links') {
    if (method === 'POST') return handleLinkCreate(request, env);
    if (method === 'DELETE') return handleLinkDelete(env, url);
  }

  /* 关联类型：用户可自己加/删（'related' 是默认类型，禁删） */
  if (resource === 'relation-types') {
    if (method === 'GET' && !id) return json({ types: await listRelationTypes(env) });
    if (method === 'POST' && !id) {
      const body = await request.json().catch(() => ({}));
      const res = await createRelationType(env, { label: body.label, reverse_label: body.reverse_label });
      return res.error ? json(res, 400) : json(res, 201);
    }
    if (method === 'DELETE' && (id || url.searchParams.get('key'))) {
      const res = await deleteRelationType(env, id || url.searchParams.get('key'));
      return res.error ? json(res, res.error === 'not_found' ? 404 : 400) : json(res);
    }
  }

  if (resource === 'admin') {
    if (id === 'reindex' && method === 'POST') return handleReindex(env, url);
    if (id === 'links' && method === 'POST') return handleRebuildLinks(env, url);
    if (id === 'dedupe' && method === 'POST') return json(await dedupeLinks(env));
  }

  if (resource === 'notes') {
    if (method === 'GET' && !id) return listNotes(env, url);
    if (method === 'POST' && !id) return saveNote(request, env, null);
    if (method === 'GET' && id && action === 'links') return json(await getNoteLinks(env, id));
    if (method === 'GET' && id) return getNote(env, id);
    if (method === 'PATCH' && id) return saveNote(request, env, id);
    if (method === 'DELETE' && id) {
      await env.DB.batch([
        env.DB.prepare('DELETE FROM note_categories WHERE note_id = ?').bind(id),
        env.DB.prepare('DELETE FROM note_tags WHERE note_id = ?').bind(id),
        env.DB.prepare('DELETE FROM notes WHERE id = ?').bind(id),
      ]);
      // 它作为来源的关联一并删掉；指向它的关联保留 → 由「失效关联」检测暴露出来
      try {
        await detachNote(env, id);
        await removeFromIndex(env, id);
      } catch (e) {
        console.error('[delete cleanup]', e && e.message);
      }
      return json({ ok: true });
    }
  }

  if (resource === 'categories') {
    if (method === 'POST' && !id) return createCategory(request, env);
    if (method === 'PATCH' && id) return updateCategory(request, env, id);
    if (method === 'DELETE' && id) return deleteCategory(env, id);
  }

  if (resource === 'groups') {
    if (method === 'POST' && !id) return createGroup(request, env);
    if (method === 'PATCH' && id) return updateGroup(request, env, id);
    if (method === 'DELETE' && id) return deleteGroup(env, id);
  }

  if (resource === 'tags') {
    if (method === 'POST' && !id) return createTag(request, env);
    if (method === 'PATCH' && id) return updateTag(request, env, id);
    if (method === 'DELETE' && id) return deleteTag(env, id);
  }

  if (resource === 'nav' && id === 'reorder' && method === 'POST') return reorderNav(request, env);
  if (resource === 'nav' && id === 'reset' && method === 'POST') return resetNav(env);

  return json({ error: 'not_found' }, 404);
}

async function handleLogin(request, env, url) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (isBlocked(ip)) return json({ error: 'too_many_attempts', message: '尝试次数过多，请稍后再试' }, 429);

  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const username = String(body.username || '').trim();
  const password = String(body.password || '');
  if (!username || !password) {
    return json({ error: 'missing_fields', message: '请填写账号和密码' }, 400);
  }

  // 库里还没有凭据时，先落一份初始账号（admin / admin123）
  const auth = await ensureAuth(env);
  const ok = username === auth.username && (await verifyPassword(password, auth));

  if (!ok) {
    recordFailure(ip);
    await new Promise((r) => setTimeout(r, 300));
    return json({ error: 'bad_credentials', message: '账号或密码不正确' }, 401);
  }

  clearFailures(ip);
  return json({ ok: true, username: auth.username }, 200, {
    'set-cookie': await createSessionCookie(env, url, auth.username),
  });
}

async function updateSettings(request, env, session, url) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }

  const username = String(body.username || '').trim().slice(0, 40);
  const current = String(body.current_password || '');
  const nextPw = body.new_password ? String(body.new_password) : '';

  if (!username) return json({ error: 'invalid_username', message: '账号不能为空' }, 400);
  if (nextPw && nextPw.length < 8) {
    return json({ error: 'weak_password', message: '新密码至少 8 位' }, 400);
  }

  const auth = await ensureAuth(env);
  const okCurrent = !!current && (await verifyPassword(current, auth));
  if (!okCurrent) {
    await new Promise((r) => setTimeout(r, 200));
    return json({ error: 'bad_password', message: '当前密码不正确' }, 403);
  }

  if (nextPw) {
    await writeAuth(env, username, nextPw);
  } else {
    await env.DB.prepare('UPDATE auth SET username = ?, updated_at = ? WHERE id = 1')
      .bind(username, nowISO())
      .run();
  }

  return json({ ok: true, username }, 200, {
    'set-cookie': await createSessionCookie(env, url, username),
  });
}

/* 轻量失败限流（单 isolate 内存，够挡住脚本爆破） */
const failures = new Map();
const MAX_FAILURES = 10;
const BLOCK_MS = 10 * 60 * 1000;

function isBlocked(ip) {
  const rec = failures.get(ip);
  if (!rec) return false;
  if (Date.now() > rec.until) {
    failures.delete(ip);
    return false;
  }
  return rec.count >= MAX_FAILURES;
}

function recordFailure(ip) {
  const now = Date.now();
  const rec = failures.get(ip);
  if (!rec || now > rec.until) {
    failures.set(ip, { count: 1, until: now + BLOCK_MS });
  } else {
    rec.count += 1;
    rec.until = now + BLOCK_MS;
  }
}

function clearFailures(ip) {
  failures.delete(ip);
}

async function handleBootstrap(env, url) {
  await ensureSeed(env);
  // lean=1：不返回正文（本站前端用这个，10k 篇时首屏不再是几十 MB）
  const lean = url && /^(1|true)$/i.test(url.searchParams.get('lean') || '');
  const cols = lean
    ? 'id, title, excerpt, category_id, tags, kind, status, pinned, source_url, word_count, created_at, updated_at'
    : 'id, title, content, excerpt, category_id, tags, kind, status, pinned, source_url, word_count, created_at, updated_at';
  const [groups, categories, tags, notes, noteCats] = await env.DB.batch([
    env.DB.prepare('SELECT * FROM nav_groups ORDER BY sort ASC, created_at ASC'),
    env.DB.prepare('SELECT * FROM categories ORDER BY sort ASC, created_at ASC'),
    env.DB.prepare('SELECT * FROM tags ORDER BY sort ASC, created_at ASC'),
    env.DB.prepare(`SELECT ${cols} FROM notes ORDER BY updated_at DESC`),
    env.DB.prepare('SELECT note_id, category_id FROM note_categories ORDER BY sort ASC, rowid ASC'),
  ]);
  const catMap = new Map();
  (noteCats.results || []).forEach((r) => {
    if (!r || !r.note_id || !r.category_id) return;
    if (!catMap.has(r.note_id)) catMap.set(r.note_id, []);
    catMap.get(r.note_id).push(r.category_id);
  });
  return json({
    groups: groups.results || [],
    categories: categories.results || [],
    tags: tags.results || [],
    notes: (notes.results || []).map((n) => withCats(n, catMap)),
    relation_types: await listRelationTypes(env),
    lean,
  });
}

async function listNotes(env, url) {
  const lean = url && /^(1|true)$/i.test(url.searchParams.get('lean') || '');
  const cols = lean
    ? 'id, title, excerpt, category_id, tags, kind, status, pinned, source_url, word_count, created_at, updated_at'
    : 'id, title, content, excerpt, category_id, tags, kind, status, pinned, source_url, word_count, created_at, updated_at';
  const [{ results }, catMap] = await Promise.all([
    env.DB.prepare(`SELECT ${cols} FROM notes ORDER BY updated_at DESC`).all(),
    noteCategoryMap(env),
  ]);
  return json({ notes: (results || []).map((n) => withCats(n, catMap)), lean });
}

async function getNote(env, id) {
  const row = await env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first();
  if (!row) return json({ error: 'not_found' }, 404);
  const ids = await noteCategoryIds(env, id);
  let links = { out: [], back: [], broken: [], counts: { out: 0, back: 0, broken: 0 } };
  try {
    links = await getNoteLinks(env, id);
  } catch (e) {
    console.error('[getNote links]', e && e.message);
  }
  return json({ note: { ...row, tags: parseTags(row.tags), category_ids: ids, links } });
}

/* ------------------------- 2.0：搜索 / 统计接口 ------------------------- */

/* 搜索限流：单 isolate 内存滑动窗口，够挡住脚本刷接口；单用户正常用不会触发。
   上限可用环境变量 SEARCH_RATE_LIMIT 调整（压测/本地测试会调高）。 */
const SEARCH_WINDOW_MS = 60 * 1000;
const searchBuckets = new Map();

function searchRateLimited(env, ip) {
  const max = Math.max(Number(env && env.SEARCH_RATE_LIMIT) || 120, 1);
  const now = Date.now();
  const rec = searchBuckets.get(ip);
  if (!rec || now > rec.reset) {
    searchBuckets.set(ip, { n: 1, reset: now + SEARCH_WINDOW_MS });
    return 0;
  }
  rec.n += 1;
  if (rec.n > max) return Math.max(1, Math.ceil((rec.reset - now) / 1000));
  return 0;
}

function splitParams(url, key) {
  const out = [];
  url.searchParams.getAll(key).forEach((v) => {
    String(v)
      .split(',')
      .forEach((s) => {
        const t = s.trim();
        if (t) out.push(t);
      });
  });
  return out;
}

/* 筛选参数既接受 id 也接受名字（名字按不区分大小写匹配） */
async function resolveIdOrName(env, table, values) {
  if (!values.length) return [];
  const ids = [];
  const names = [];
  for (const v of values) {
    if (/^[0-9a-fA-F-]{8,40}$/.test(v)) ids.push(v);
    else names.push(v.toLowerCase());
  }
  if (names.length) {
    const { results } = await env.DB.prepare(
      `SELECT id FROM ${table} WHERE lower(name) IN (${names.map(() => '?').join(',')})`,
    )
      .bind(...names)
      .all();
    (results || []).forEach((r) => ids.push(r.id));
  }
  return [...new Set(ids)];
}

/* 给结果补上标签 / 分类（前端卡片直接用，避免 N+1） */
async function enrichNoteMeta(env, ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  const map = new Map();
  if (!list.length) return map;
  const marks = list.map(() => '?').join(',');
  try {
    const [tagRes, catRes] = await env.DB.batch([
      env.DB.prepare(
        `SELECT nt.note_id, t.id, t.name, t.hue FROM note_tags nt JOIN tags t ON t.id = nt.tag_id
          WHERE nt.note_id IN (${marks}) ORDER BY t.sort`,
      ).bind(...list),
      env.DB.prepare(
        `SELECT nc.note_id, c.id, c.name FROM note_categories nc JOIN categories c ON c.id = nc.category_id
          WHERE nc.note_id IN (${marks}) ORDER BY nc.sort`,
      ).bind(...list),
    ]);
    list.forEach((id) => map.set(id, { tags: [], categories: [] }));
    (tagRes.results || []).forEach((r) => {
      const slot = map.get(r.note_id);
      if (slot) slot.tags.push({ id: r.id, name: r.name, hue: r.hue });
    });
    (catRes.results || []).forEach((r) => {
      const slot = map.get(r.note_id);
      if (slot) slot.categories.push({ id: r.id, name: r.name });
    });
  } catch (e) {
    console.error('[enrich]', e && e.message);
  }
  return map;
}

async function handleSearch(request, env, url) {
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const retry = searchRateLimited(env, ip);
  if (retry) {
    return json({ error: 'rate_limited', message: '搜索太频繁，请稍后再试', retry_after: retry }, 429, {
      'retry-after': String(retry),
    });
  }

  const p = url.searchParams;
  const pinnedRaw = p.get('pinned');
  const linksRaw = p.get('has_links');
  const opts = {
    q: p.get('q') || '',
    categoryIds: await resolveIdOrName(env, 'categories', splitParams(url, 'category')),
    tagIds: await resolveIdOrName(env, 'tags', splitParams(url, 'tag')),
    kind: splitParams(url, 'type').filter((k) => KINDS.includes(k)),
    status: splitParams(url, 'status').filter((s) => STATUSES.includes(s)),
    pinned: pinnedRaw === '1' ? 1 : pinnedRaw === '0' ? 0 : undefined,
    hasLinks: linksRaw === '1' ? 1 : linksRaw === '0' ? 0 : undefined,
    from: String(p.get('from') || '').slice(0, 32),
    to: String(p.get('to') || '').slice(0, 32),
    timeField: p.get('time') === 'created' ? 'created' : 'updated',
    sort: SEARCH_SORTS.includes(p.get('sort')) ? p.get('sort') : '',
    cursor: p.get('cursor') || '',
    limit: p.get('limit') || 20,
    withTotal: p.get('with_total') !== '0',
  };

  let data;
  try {
    data = await searchNotes(env, opts);
  } catch (e) {
    console.error('[search]', e && e.stack ? e.stack : e);
    return json({ error: 'search_failed', message: String((e && e.message) || e) }, 500);
  }

  const meta = await enrichNoteMeta(env, data.results.map((r) => r.id));
  const results = data.results.map((r) => {
    const extra = meta.get(r.id) || { tags: [], categories: [] };
    return { ...r, tags: extra.tags, categories: extra.categories };
  });

  return json({
    results,
    total: data.total,
    nextCursor: data.nextCursor,
    hasMore: data.hasMore,
    backend: data.backend,
    sort: data.sort,
    terms: data.terms,
    query: { q: opts.q, categories: opts.categoryIds, tags: opts.tagIds, kind: opts.kind, status: opts.status },
  });
}

async function handleInsights(env, url) {
  const kind = String(url.searchParams.get('kind') || 'all');
  const limit = Number(url.searchParams.get('limit') || 50);
  const out = {};
  if (kind === 'all' || kind === 'orphans') out.orphans = await findOrphanNotes(env, { limit });
  if (kind === 'all' || kind === 'broken') out.broken = await findBrokenLinks(env, { limit });
  if (kind === 'all' || kind === 'duplicates') out.duplicates = await findDuplicateNotes(env, { limit });
  return json(out);
}

async function listTagsApi(env) {
  return json(await tagCatalog(env));
}

async function tagCatalog(env) {
  const [tagRes, catRes] = await env.DB.batch([
    env.DB.prepare(
      `SELECT t.id, t.name, t.hue, t.sort, COUNT(nt.note_id) AS note_count
         FROM tags t LEFT JOIN note_tags nt ON nt.tag_id = t.id
        GROUP BY t.id ORDER BY t.sort ASC, t.name ASC`,
    ),
    env.DB.prepare(
      `SELECT c.id, c.group_id, c.name, c.icon, c.sort, COUNT(nc.note_id) AS note_count
         FROM categories c LEFT JOIN note_categories nc ON nc.category_id = c.id
        GROUP BY c.id ORDER BY c.sort ASC, c.name ASC`,
    ),
  ]);
  return { tags: tagRes.results || [], categories: catRes.results || [] };
}

async function handleLinkCreate(request, env) {
  const body = await request.json().catch(() => ({}));
  const source = body.source || body.source_note_id || body.from;
  const target = body.target || body.target_note_id || body.to;
  const res = await linkNotes(env, {
    source,
    target,
    relation: body.relation || body.relation_type || 'related',
    label: body.label || '',
  });
  if (res.error) return json(res, 400);
  return json(res, 201);
}

async function handleLinkDelete(env, url) {
  const source = url.searchParams.get('source') || url.searchParams.get('source_note_id');
  const target = url.searchParams.get('target') || url.searchParams.get('target_note_id');
  const relation = url.searchParams.get('relation');
  const res = await unlinkNotes(env, { source, target, relation });
  if (res.error) return json(res, 400);
  return json(res);
}

/** 重建索引：FTS（正文）与 note_links（[[标题]]），可分页重复跑 */
async function handleReindex(env, url) {
  const offset = Number(url.searchParams.get('offset') || 0);
  const limit = Number(url.searchParams.get('limit') || 200);
  const what = String(url.searchParams.get('what') || 'all');

  const out = {};
  if (what === 'all' || what === 'fts') out.fts = await reindexBatch(env, { offset, limit });
  if (what === 'all' || what === 'links') out.links = await rebuildAllLinks(env, { offset, limit });
  out.fts_ready = await ftsReady(env);
  return json(out);
}

async function handleRebuildLinks(env, url) {
  const offset = Number(url.searchParams.get('offset') || 0);
  const limit = Number(url.searchParams.get('limit') || 200);
  return json(await rebuildAllLinks(env, { offset, limit }));
}


async function insertNote(
  env,
  { title, content, category_ids, tags = [], kind, status, pinned, source_url },
) {
  const id = crypto.randomUUID();
  const ts = nowISO();
  const text = String(content || '');
  await env.DB.prepare(
    `INSERT INTO notes (id, title, content, excerpt, category_id, tags, kind, status, pinned, source_url, word_count, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      id,
      String(title || '无标题笔记').slice(0, 200),
      text,
      makeExcerpt(text),
      null,
      JSON.stringify(tags),
      safeKind(kind),
      safeStatus(status),
      pinned ? 1 : 0,
      safeUrl(source_url),
      countWords(text),
      ts,
      ts,
    )
    .run();
  await setNoteCategories(env, id, category_ids);
  await setNoteTags(env, id, tags);
  await indexNote(env, id);
  await syncNoteLinks(env, id);
  return env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first();
}

async function saveNote(request, env, id) {
  let body = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const ts = nowISO();

  if (!id) {
    const catIds = readCatInput(body) || [];
    const row = await insertNote(env, {
      title: body.title,
      content: body.content,
      category_ids: catIds,
      tags: parseTags(body.tags),
      kind: body.kind,
      status: body.status,
      pinned: body.pinned,
      source_url: body.source_url,
    });
    const ids = await noteCategoryIds(env, row.id);
    return json({ note: { ...row, tags: parseTags(row.tags), category_ids: ids } }, 201);
  }

  const current = await env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first();
  if (!current) return json({ error: 'not_found' }, 404);

  const catIds = readCatInput(body);
  const keepCatIds = catIds === undefined ? await noteCategoryIds(env, id) : catIds;

  const content = body.content === undefined ? current.content : String(body.content);
  const next = {
    title: body.title === undefined ? current.title : String(body.title || '无标题笔记').slice(0, 200),
    content,
    excerpt: makeExcerpt(content),
    tags: JSON.stringify(body.tags === undefined ? parseTags(current.tags) : parseTags(body.tags)),
    kind: body.kind === undefined ? current.kind : safeKind(body.kind),
    status: body.status === undefined ? current.status : safeStatus(body.status),
    pinned: body.pinned === undefined ? current.pinned : body.pinned ? 1 : 0,
    source_url: body.source_url === undefined ? current.source_url : safeUrl(body.source_url),
    word_count: countWords(content),
    updated_at: ts,
  };

  await env.DB.prepare(
    `UPDATE notes SET title = ?, content = ?, excerpt = ?, tags = ?,
            kind = ?, status = ?, pinned = ?, source_url = ?, word_count = ?, updated_at = ?
       WHERE id = ?`,
  )
    .bind(
      next.title,
      next.content,
      next.excerpt,
      next.tags,
      next.kind,
      next.status,
      next.pinned,
      next.source_url,
      next.word_count,
      next.updated_at,
      id,
    )
    .run();

  // 改标题时顺带把别处指向旧标题的关联改过来（失败不影响本次保存）
  if (current.title && current.title !== next.title) {
    try {
      await renameBacklinks(env, id, current.title, next.title);
    } catch (e) {
      console.error('[rename backlinks]', e && e.message);
    }
  }

  // 分类放在正文更新之后写，避免关联表校验失败把正文也回滚掉
  const ids = await setNoteCategories(env, id, keepCatIds);
  await setNoteTags(env, id, parseTags(next.tags));

  // 搜索索引 + 正文里的 [[标题]] → note_links（失败不影响本次保存）
  try {
    await indexNote(env, id);
    await syncNoteLinks(env, id);
  } catch (e) {
    console.error('[index/link sync]', e && e.message);
  }

  const row = await env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first();
  return json({ note: { ...row, tags: parseTags(row.tags), category_ids: ids } });
}

/* 改了标题：把别的笔记里指向旧标题的 [[旧标题]] / [[旧标题|文字]] 一起改掉，
   否则关联会变成「未找到」。关联靠标题匹配，这一步是它唯一的维护成本。 */
async function renameBacklinks(env, id, oldTitle, newTitle) {
  const from = String(oldTitle || '');
  const to = String(newTitle || '');
  if (!from.trim() || !to.trim() || from === to) return;
  await env.DB.batch([
    env.DB.prepare(
      'UPDATE notes SET content = REPLACE(content, ?, ?) WHERE id <> ? AND instr(content, ?) > 0',
    ).bind(`[[${from}]]`, `[[${to}]]`, id, `[[${from}]]`),
    env.DB.prepare(
      'UPDATE notes SET content = REPLACE(content, ?, ?) WHERE id <> ? AND instr(content, ?) > 0',
    ).bind(`[[${from}|`, `[[${to}|`, id, `[[${from}|`),
  ]);
}

/* ------------------------------ 导航自定义 ------------------------------- */

async function createCategory(request, env) {
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || '').trim() || '新分类';
  const groupId = String(body.group_id || '');
  if (!groupId) return json({ error: 'group_required' }, 400);
  const cat = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM categories WHERE group_id = ?')
    .bind(groupId)
    .first();
  const id = crypto.randomUUID();
  await env.DB.prepare(
    'INSERT INTO categories (id, group_id, name, icon, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)',
  )
    .bind(id, groupId, name, String(body.icon || 'folder'), (cat?.m ?? -1) + 1, nowISO())
    .run();
  const row = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
  return json({ category: row }, 201);
}

async function updateCategory(request, env, id) {
  const body = await request.json().catch(() => ({}));
  const current = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
  if (!current) return json({ error: 'not_found' }, 404);
  await env.DB.prepare('UPDATE categories SET name = ?, icon = ? WHERE id = ?')
    .bind(
      body.name !== undefined ? String(body.name).trim() || current.name : current.name,
      body.icon !== undefined ? String(body.icon) : current.icon,
      id,
    )
    .run();
  // 分类名进了 FTS（cats 列），改名后刷新受影响笔记的索引
  if (body.name !== undefined && String(body.name).trim() && String(body.name).trim() !== current.name) {
    const ids = await notesUsingCategory(env, id);
    for (const nid of ids) await indexNote(env, nid);
  }
  const row = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
  return json({ category: row });
}

async function deleteCategory(env, id) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM note_categories WHERE category_id = ?').bind(id),
    env.DB.prepare('UPDATE notes SET category_id = NULL WHERE category_id = ?').bind(id),
    env.DB.prepare('DELETE FROM categories WHERE id = ?').bind(id),
  ]);
  return json({ ok: true });
}

async function createGroup(request, env) {
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || '').trim() || '新分组';
  const kind = body.kind === 'tag' ? 'tag' : 'category';
  const max = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM nav_groups').first();
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO nav_groups (id, name, kind, sort, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, name, kind, (max?.m ?? -1) + 1, nowISO())
    .run();
  const row = await env.DB.prepare('SELECT * FROM nav_groups WHERE id = ?').bind(id).first();
  return json({ group: row }, 201);
}

async function updateGroup(request, env, id) {
  const body = await request.json().catch(() => ({}));
  const current = await env.DB.prepare('SELECT * FROM nav_groups WHERE id = ?').bind(id).first();
  if (!current) return json({ error: 'not_found' }, 404);
  await env.DB.prepare('UPDATE nav_groups SET name = ? WHERE id = ?')
    .bind(body.name !== undefined ? String(body.name).trim() || current.name : current.name, id)
    .run();
  return json({ ok: true });
}

async function deleteGroup(env, id) {
  const cats = await env.DB.prepare('SELECT id FROM categories WHERE group_id = ?').bind(id).all();
  const stmts = [
    env.DB.prepare(
      'DELETE FROM note_categories WHERE category_id IN (SELECT id FROM categories WHERE group_id = ?)',
    ).bind(id),
    env.DB.prepare('UPDATE notes SET category_id = NULL WHERE category_id IN (SELECT id FROM categories WHERE group_id = ?)').bind(id),
    env.DB.prepare('DELETE FROM categories WHERE group_id = ?').bind(id),
    env.DB.prepare('DELETE FROM nav_groups WHERE id = ?').bind(id),
  ];
  await env.DB.batch(stmts);
  return json({ ok: true, removed_categories: (cats.results || []).length });
}

async function createTag(request, env) {
  const body = await request.json().catch(() => ({}));
  const name = String(body.name || '').trim().replace(/^#/, '') || '新标签';
  const max = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM tags').first();
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO tags (id, name, hue, sort, created_at) VALUES (?, ?, ?, ?, ?)')
    .bind(id, name, Number(body.hue ?? 210) % 360, (max?.m ?? -1) + 1, nowISO())
    .run();
  const row = await env.DB.prepare('SELECT * FROM tags WHERE id = ?').bind(id).first();
  return json({ tag: row }, 201);
}

async function updateTag(request, env, id) {
  const body = await request.json().catch(() => ({}));
  const current = await env.DB.prepare('SELECT * FROM tags WHERE id = ?').bind(id).first();
  if (!current) return json({ error: 'not_found' }, 404);
  await env.DB.prepare('UPDATE tags SET name = ?, hue = ? WHERE id = ?')
    .bind(
      body.name !== undefined ? String(body.name).trim().replace(/^#/, '') || current.name : current.name,
      body.hue !== undefined ? Number(body.hue) % 360 : current.hue,
      id,
    )
    .run();
  if (body.name !== undefined && String(body.name).trim().replace(/^#/, '') !== current.name) {
    const ids = await notesUsingTag(env, id);
    for (const nid of ids) await indexNote(env, nid);
  }
  return json({ ok: true });
}

async function deleteTag(env, id) {
  const { results } = await env.DB.prepare('SELECT id, tags FROM notes WHERE tags LIKE ?')
    .bind(`%"${id}"%`)
    .all();
  const stmts = (results || []).map((row) => {
    const kept = parseTags(row.tags).filter((t) => t !== id);
    return env.DB.prepare('UPDATE notes SET tags = ? WHERE id = ?').bind(JSON.stringify(kept), row.id);
  });
  stmts.push(env.DB.prepare('DELETE FROM note_tags WHERE tag_id = ?').bind(id));
  stmts.push(env.DB.prepare('DELETE FROM tags WHERE id = ?').bind(id));
  await env.DB.batch(stmts);
  // 标签名从索引里消失，相关笔记重建（失败不影响删除）
  for (const row of results || []) {
    try {
      await indexNote(env, row.id);
    } catch (e) {
      console.error('[deleteTag reindex]', e && e.message);
    }
  }
  return json({ ok: true, affected: (results || []).length });
}

async function reorderNav(request, env) {
  const body = await request.json().catch(() => ({}));
  const map = {
    categories: 'categories',
    tags: 'tags',
    groups: 'nav_groups',
  };
  const table = map[body.type];
  if (!table || !Array.isArray(body.ids)) return json({ error: 'bad_request' }, 400);
  const stmts = body.ids.slice(0, 500).map((id, index) =>
    env.DB.prepare(`UPDATE ${table} SET sort = ? WHERE id = ?`).bind(index, String(id)),
  );
  if (stmts.length) await env.DB.batch(stmts);
  return json({ ok: true });
}

async function resetNav(env) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM note_categories'),
    env.DB.prepare('DELETE FROM categories'),
    env.DB.prepare('DELETE FROM nav_groups'),
  ]);
  await ensureSeed(env, true);
  return json({ ok: true });
}

/* ------------------------------ 首次初始化 ------------------------------- */
/* 只建两个空分组骨架，不塞任何分类 / 标签 / 示例笔记 */
async function ensureSeed(env, force = false) {
  const row = await env.DB.prepare('SELECT COUNT(*) AS c FROM nav_groups').first();
  if (!force && row && Number(row.c) > 0) return;

  const ts = nowISO();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO nav_groups (id, name, kind, sort, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind('g-notes', '笔记', 'category', 0, ts),
    env.DB.prepare('INSERT INTO nav_groups (id, name, kind, sort, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind('g-tags', '标签', 'tag', 1, ts),
  ]);
}

/* ------------------------------- 键值配置 -------------------------------- */
async function getSetting(env, key) {
  const row = await env.DB.prepare('SELECT value FROM app_settings WHERE key = ?').bind(key).first();
  return row ? row.value : null;
}

async function setSetting(env, key, value) {
  await env.DB.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
  )
    .bind(key, value, nowISO())
    .run();
}

const MCP_KEY_MAX = 50;
const MCP_KEY_FIELDS = 'id, name, key, created_at, last_used_at, last_used_ip';

function newMcpKey() {
  return b64url(crypto.getRandomValues(new Uint8Array(24)));
}

function mcpUrlOf(url, key) {
  return `${url.origin}/mcp?key=${key}`;
}

function publicMcpKey(row, url) {
  return {
    id: row.id,
    name: row.name,
    key: row.key,
    mcp_url: mcpUrlOf(url, row.key),
    created_at: row.created_at,
    last_used_at: row.last_used_at || null,
    last_used_ip: row.last_used_ip || null,
  };
}

/* 首次升级 / 首次打开：播种一条默认密钥。用户主动删光后（mcp_keys_seeded=1）不再自动补 */
async function ensureMcpKeys(env) {
  try {
    const seeded = await getSetting(env, 'mcp_keys_seeded');
    const any = await env.DB.prepare('SELECT id FROM mcp_keys LIMIT 1').first();
    if (any) {
      if (seeded !== '1') {
        await setSetting(env, 'mcp_keys_seeded', '1');
        await env.DB.prepare("DELETE FROM app_settings WHERE key = 'mcp_key'").run();
      }
      return;
    }
    if (seeded === '1') return;
    const legacy = await getSetting(env, 'mcp_key');
    const key = legacy || newMcpKey();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO mcp_keys (id, name, key, created_at) VALUES ('mk_default', '默认设备', ?, ?)",
    ).bind(key, nowISO()).run();
    await setSetting(env, 'mcp_keys_seeded', '1');
    if (legacy) await env.DB.prepare("DELETE FROM app_settings WHERE key = 'mcp_key'").run();
  } catch (e) {
    console.error('[mcp_keys]', e && e.message);
  }
}

async function listMcpKeyRows(env) {
  await ensureMcpKeys(env);
  const { results } = await env.DB.prepare(
    `SELECT ${MCP_KEY_FIELDS} FROM mcp_keys ORDER BY created_at DESC, rowid DESC`,
  ).all();
  return results || [];
}

async function listMcpKeys(env, url) {
  const rows = await listMcpKeyRows(env);
  return json({ keys: rows.map((r) => publicMcpKey(r, url)) });
}

async function createMcpKey(request, env, url) {
  await ensureMcpKeys(env);
  const body = await request.json().catch(() => ({}));
  let name = String((body && body.name) || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(name);
  if (chars.length > 40) name = chars.slice(0, 40).join('');

  const { results } = await env.DB.prepare('SELECT id, name FROM mcp_keys').all();
  const rows = results || [];
  if (rows.length >= MCP_KEY_MAX) {
    return json({ error: 'too_many', message: `最多创建 ${MCP_KEY_MAX} 条密钥` }, 400);
  }
  if (name) {
    if (rows.some((r) => String(r.name).toLowerCase() === name.toLowerCase())) {
      return json({ error: 'duplicate_name', message: `已有同名密钥「${name}」，换个设备名称再试` }, 400);
    }
  } else {
    let n = 1;
    while (rows.some((r) => String(r.name).toLowerCase() === `设备 ${n}`.toLowerCase())) n += 1;
    name = `设备 ${n}`;
  }

  const row = {
    id: crypto.randomUUID(),
    name,
    key: newMcpKey(),
    created_at: nowISO(),
    last_used_at: null,
    last_used_ip: null,
  };
  await env.DB.prepare('INSERT INTO mcp_keys (id, name, key, created_at) VALUES (?, ?, ?, ?)')
    .bind(row.id, row.name, row.key, row.created_at)
    .run();
  return json({ ok: true, mcp_key: publicMcpKey(row, url) }, 201);
}

async function deleteMcpKey(env, url, id) {
  const res = await env.DB.prepare('DELETE FROM mcp_keys WHERE id = ?').bind(id).run();
  if (!res.meta || !Number(res.meta.changes)) {
    return json({ error: 'not_found', message: '密钥不存在或已删除' }, 404);
  }
  return json({ ok: true });
}

async function rotateMcpKeyById(env, url, id) {
  const row = await env.DB.prepare('SELECT id, name, created_at FROM mcp_keys WHERE id = ?')
    .bind(id)
    .first();
  if (!row) return json({ error: 'not_found', message: '密钥不存在或已删除' }, 404);
  const key = newMcpKey();
  await env.DB.prepare(
    'UPDATE mcp_keys SET key = ?, last_used_at = NULL, last_used_ip = NULL WHERE id = ?',
  )
    .bind(key, id)
    .run();
  return json({
    ok: true,
    mcp_key: publicMcpKey({ ...row, key, last_used_at: null, last_used_ip: null }, url),
  });
}

/* 兼容旧接口：重置最新的一条密钥（没有则新建一条），返回单密钥形状 */
async function rotateMcpKey(env, url) {
  await ensureMcpKeys(env);
  const key = newMcpKey();
  const row = await env.DB.prepare(
    'SELECT id FROM mcp_keys ORDER BY created_at DESC, rowid DESC LIMIT 1',
  ).first();
  if (row) {
    await env.DB.prepare(
      'UPDATE mcp_keys SET key = ?, last_used_at = NULL, last_used_ip = NULL WHERE id = ?',
    )
      .bind(key, row.id)
      .run();
  } else {
    await env.DB.prepare('INSERT INTO mcp_keys (id, name, key, created_at) VALUES (?, ?, ?, ?)')
      .bind(crypto.randomUUID(), '默认设备', key, nowISO())
      .run();
  }
  return json({ ok: true, mcp_url: mcpUrlOf(url, key), mcp_key: key });
}

async function getSettings(env, session, url) {
  const auth = await ensureAuth(env);
  const rows = await listMcpKeyRows(env);
  const primary = rows[0] || null;
  return json({
    username: auth.username,
    default_password: await verifyPassword(DEFAULT_PASSWORD, auth),
    /* 旧字段：取最新一条，保持旧客户端可用；新前端用 mcp_keys */
    mcp_url: primary ? mcpUrlOf(url, primary.key) : '',
    mcp_key: primary ? primary.key : '',
    mcp_keys: rows.map((r) => publicMcpKey(r, url)),
  });
}

/* --------------------------------- MCP ----------------------------------- */
const MCP_PROTOCOL = '2025-06-18';

const MCP_TOOLS = [
  {
    name: 'create_note',
    title: '创建笔记',
    description:
      '把整理好的内容写成一篇笔记。典型用法：用户分享一个链接（GitHub 仓库、文章、文档）或一段文字时，先用你自己的抓取能力读取原内容，整理成 Markdown（如「简介 / 特色 / 用法」小节），再调用本工具落库。category 传分类名，不存在会自动创建；tags 传标签名数组，也会自动创建。正文里可以用 [[另一篇笔记的标题]] 建立关联（也可 [[标题|显示文字]]），详情页会显示双向关联，所以写正文时如提到库里已有的笔记，优先用这种写法而不是纯文字。正文里的外部链接写 Markdown 链接 [显示文字](https://...)（也支持裸网址 https://... / www.... 与 <https://...>），阅读页会自动渲染成可点击链接并在新窗口打开，仅放行 http(s) 与 mailto；不要写 HTML <a> 标签（会被转义为纯文本）。',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: '笔记标题，例如仓库名或文章标题' },
        content: {
          type: 'string',
          description:
            'Markdown 正文。站内关联用 [[另一篇笔记的标题]]；外部链接用 [显示文字](https://...) 或直接写裸网址 https://... / www....，渲染后点击在新窗口打开（仅 http(s) / mailto）',
        },
        category: {
          type: 'string',
          description:
            '分类名（单个），如「开源项目」「阅读摘录」。不传 = 落在侧栏虚拟的「未分类」入口（推荐默认）。要挂多个分类用 categories。不要传「未分类」——它会被当成普通分类自动创建，笔记进不了那个虚拟入口。',
        },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: '分类名数组（一篇笔记可归多个分类），如 ["Docker","Win"]，不存在会自动创建。与 category 同时传时会合并。',
        },
        tags: { type: 'array', items: { type: 'string' }, description: '标签名数组，如 ["GitHub","工具"]' },
        kind: {
          type: 'string',
          enum: ['doc', 'code', 'idea', 'todo', 'clip'],
          description: '类型：doc 文档 / code 代码 / idea 灵感 / todo 待办 / clip 摘录，默认 doc',
        },
        status: { type: 'string', enum: ['active', 'draft', 'archived'], description: '状态，默认 active' },
        pinned: { type: 'boolean', description: '是否置顶' },
        source_url: {
          type: 'string',
          description:
            '原始文章 / GitHub 仓库链接，如 https://github.com/owner/repo。会单独存进「原文」字段并显示在详情页元信息里（可点击打开），正文里不要再重复贴这个地址。',
        },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'search_notes',
    title: '搜索笔记',
    description: '按关键词（标题 + 正文）或分类名查找笔记，返回 id、标题和摘要。用于判断某条内容是否已经记录过。',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: '关键词' },
        category: { type: 'string', description: '限定分类名' },
        limit: { type: 'number', description: '返回条数，默认 10，最大 50' },
      },
    },
  },
  {
    name: 'get_note',
    title: '读取笔记',
    description: '按 id 读取一篇笔记的完整正文。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: '笔记 id' } },
      required: ['id'],
    },
  },
  {
    name: 'update_note',
    title: '更新笔记',
    description:
      '修改已有笔记的标题、正文、分类、标签或状态。只传需要改的字段。正文里可用 [[另一篇笔记的标题]] 建立关联（也可 [[标题|显示文字]]）；外部链接写 [显示文字](https://...) 或裸网址 https://... / www....，渲染后点击在新窗口打开（仅 http(s) / mailto）。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '笔记 id' },
        title: { type: 'string' },
        content: {
          type: 'string',
          description:
            '完整的新正文（Markdown）。站内关联用 [[另一篇笔记的标题]]；外部链接用 [显示文字](https://...) 或裸网址，渲染为可点击的新窗口外链（仅 http(s) / mailto）',
        },
        category: { type: 'string', description: '分类名；不传 = 保持原值，传空字符串 = 移回「未分类」' },
        categories: {
          type: 'array',
          items: { type: 'string' },
          description: '分类名数组（整体替换，可多个）；传空数组 = 移回「未分类」。不传 = 保持原值。',
        },
        tags: { type: 'array', items: { type: 'string' }, description: '标签名数组（会整体替换）' },
        kind: { type: 'string', enum: ['doc', 'code', 'idea', 'todo', 'clip'] },
        status: { type: 'string', enum: ['active', 'draft', 'archived'] },
        pinned: { type: 'boolean' },
        source_url: {
          type: 'string',
          description: '原始文章 / 仓库链接；传空字符串表示清空',
        },
      },
      required: ['id'],
    },
  },
  {
    name: 'list_categories',
    title: '列出分类与标签',
    description: '返回现有分类和标签及各自笔记数量，写入前可先看有哪些分类可用。',
    inputSchema: { type: 'object', properties: {} },
  },
  /* ------------------------- 2.0 新增工具（旧工具保持不动） ------------------------- */
  {
    name: 'search_notes_advanced',
    title: '高级搜索',
    description:
      '服务端全文搜索（中文按字、英文按词，支持标题优先、相关度排序）。可按分类/标签/类型/状态/置顶/时间/是否有关系组合筛选，游标分页。默认不返回正文，只给标题、摘要片段与命中词。',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: '关键词，支持中英文混排；短语用英文双引号包裹' },
        category: { type: 'string', description: '分类名或 id，多个用英文逗号分隔' },
        tag: { type: 'string', description: '标签名或 id，多个用英文逗号分隔' },
        type: { type: 'string', description: '类型，逗号分隔：doc/code/idea/todo/clip' },
        status: { type: 'string', description: '状态，逗号分隔：active/draft/archived' },
        pinned: { type: 'boolean', description: '只返回置顶 / 只看非置顶（不传=不限）' },
        from: { type: 'string', description: '起始时间（ISO，按更新时间）' },
        to: { type: 'string', description: '结束时间（ISO，按更新时间）' },
        time: { type: 'string', enum: ['updated', 'created'], description: 'from/to 作用在哪个时间字段' },
        has_links: { type: 'boolean', description: '只返回有关联的笔记（false = 只看孤立的）' },
        sort: { type: 'string', enum: ['relevance', 'updated', 'created'], description: '默认 relevance（无关键词时 updated）' },
        limit: { type: 'number', description: '每页条数，默认 10，最大 50' },
        cursor: { type: 'string', description: '翻页游标，用上次返回的 nextCursor' },
      },
    },
  },
  {
    name: 'list_notes',
    title: '列出笔记',
    description: '按条件列出笔记（不含正文），适合盘点、按分类/标签浏览、配合分页做批量处理。',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string', description: '分类名或 id' },
        tag: { type: 'string', description: '标签名或 id' },
        type: { type: 'string', description: '类型，逗号分隔' },
        status: { type: 'string', description: '状态，逗号分隔' },
        sort: { type: 'string', enum: ['updated', 'created'], description: '默认 updated' },
        limit: { type: 'number', description: '默认 20，最大 50' },
        cursor: { type: 'string', description: '翻页游标' },
      },
    },
  },
  {
    name: 'list_tags',
    title: '列出标签',
    description: '返回所有标签（含笔记数、色相）和分类（含笔记数），用于筛选和整理。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'manage_tags',
    title: '管理标签',
    description: '新建 / 改名 / 删除标签。删除只影响标签本身，不删笔记。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'rename', 'delete'], description: '操作' },
        id: { type: 'string', description: 'rename / delete 时必填' },
        name: { type: 'string', description: 'create / rename 时的名称（可带 #）' },
        hue: { type: 'number', description: '色相 0-359，可选' },
      },
      required: ['action'],
    },
  },
  {
    name: 'manage_categories',
    title: '管理分类',
    description: '新建 / 改名 / 删除分类。删除分类时，里面的笔记会变成未分类（不删笔记）。',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['create', 'rename', 'delete'], description: '操作' },
        id: { type: 'string', description: 'rename / delete 时必填' },
        name: { type: 'string', description: 'create / rename 时的名称' },
        group: { type: 'string', description: 'create 时可指定所属分组名，默认第一个分类分组' },
      },
      required: ['action'],
    },
  },
  {
    name: 'link_notes',
    title: '建立关联',
    description:
      '在两篇笔记之间建立一条有向关联（按 id，稳定不丢）。relation_type：related 相关 / references 引用 / parent 上级主题 / child 子主题 / derived_from 来源于 / supplements 补充说明；用户在界面上自定义的类型也可直接用它的 key。同一对笔记同一类型重复调用不会产生重复记录。',
    inputSchema: {
      type: 'object',
      properties: {
        source_id: { type: 'string', description: '来源笔记 id' },
        target_id: { type: 'string', description: '目标笔记 id' },
        relation_type: { type: 'string', description: '关联类型，默认 related' },
        label: { type: 'string', description: '可选说明文字' },
      },
      required: ['source_id', 'target_id'],
    },
  },
  {
    name: 'unlink_notes',
    title: '删除关联',
    description: '删除两篇笔记之间的关联；不传 relation_type 时删除两者之间所有类型的手动关联。',
    inputSchema: {
      type: 'object',
      properties: {
        source_id: { type: 'string', description: '来源笔记 id' },
        target_id: { type: 'string', description: '目标笔记 id' },
        relation_type: { type: 'string', description: '可选，不传则全删' },
      },
      required: ['source_id', 'target_id'],
    },
  },
  {
    name: 'get_backlinks',
    title: '查看反向链接',
    description: '列出所有指向这篇笔记的其他笔记（谁引用了它），含关联类型与来源（正文解析 / 手动）。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: '笔记 id' } },
      required: ['id'],
    },
  },
  {
    name: 'get_related_notes',
    title: '查看关联',
    description: '同时返回这篇笔记的出边（它关联了谁）和入边（谁关联了它），以及正文里未解析的 [[标题]]。',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: '笔记 id' } },
      required: ['id'],
    },
  },
  {
    name: 'find_orphan_notes',
    title: '找孤立笔记',
    description: '列出没有任何关联（既没引用别人，也没被别人引用）的笔记，适合补关联。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '默认 20，最大 200' } },
    },
  },
  {
    name: 'find_broken_links',
    title: '找失效关联',
    description: '列出正文里写了 [[标题]] 但找不到目标（或目标已删除）的引用，用于修链。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '默认 20，最大 200' } },
    },
  },
  {
    name: 'get_knowledge_stats',
    title: '知识库统计',
    description: '笔记数、关联数、孤立数、失效引用数、平均关联度、最常被引用的笔记、最活跃标签。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'find_duplicate_notes',
    title: '找重复笔记',
    description: '按标题（忽略大小写与首尾空白）或原文链接找出疑似重复的笔记。',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'number', description: '默认 20，最大 200' } },
    },
  },
  {
    name: 'get_backup_config',
    title: '查看备份配置',
    description:
      '查看 WebDAV 自动备份的当前配置（地址、账号、目录、频率、执行时间、旧备份保留天数）和最近一次备份结果。密码只返回「是否已设置」，不返回明文。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'configure_webdav_backup',
    title: '配置 WebDAV 自动备份',
    description:
      '替用户把 WebDAV 自动备份配好：支持坚果云（dav.jianguoyun.com/dav/）、Nextcloud、群晖、OpenList 等。只传需要改的字段，其余保持不变；verify 默认 true，会先上传一个测试文件确认地址与凭据可用，失败则不保存。用户说「帮我自动备份到坚果云 / 网盘」时用这个工具，配完可以用 run_backup_now 立刻跑一次。密码 / 令牌保存在服务端，返回只显示是否已设置。',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'WebDAV 根地址，例如 https://dav.jianguoyun.com/dav/' },
        username: { type: 'string', description: 'WebDAV 用户名（坚果云填登录邮箱）' },
        password: { type: 'string', description: 'WebDAV 密码 / 应用密码；不传表示沿用已保存的密码' },
        token: { type: 'string', description: 'WebDAV 令牌（OpenList 的管理员 Token）；不传表示沿用已保存的令牌' },
        auth_mode: { type: 'string', enum: ['password', 'token'], description: '认证方式：password 用账号密码（Basic）/ token 用令牌（Bearer，OpenList 可用），默认沿用当前设置' },
        dir: { type: 'string', description: '备份目录（相对地址，默认 notes；不存在会自动创建）' },
        frequency: { type: 'string', enum: ['daily', 'weekly'], description: '备份频率：daily 每天 / weekly 每周，默认 daily' },
        hour: { type: 'number', description: '执行时间的小时（0-23，按 tz_offset 时区算），默认 3 点' },
        minute: { type: 'number', description: '执行时间的分钟（0-59，按 tz_offset 时区算），默认 0 分' },
        weekday: { type: 'number', description: '每周模式下星期几：0=周日、1=周一 … 6=周六，默认 1' },
        keep_days: { type: 'number', description: '旧备份保留天数，0 表示永久保留，默认 30' },
        tz_offset: { type: 'number', description: '用户时区相对 UTC 的分钟数（中国是 480），默认 480' },
        enabled: { type: 'boolean', description: '是否开启自动备份，默认沿用当前状态' },
        verify: { type: 'boolean', description: '保存前先测试连接，默认 true（传了地址或密码时）' },
      },
    },
  },
  {
    name: 'run_backup_now',
    title: '立即备份到 WebDAV',
    description: '不等定时，马上把整库备份上传到 WebDAV，并按保留天数清理过期备份。返回文件名、体积和清理数量。',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'prune_backups',
    title: '清理远程旧备份',
    description: '按当前「保留天数」手动清理 WebDAV 上的旧备份文件（只删本站 notes-backup-*.json），返回删除数量。',
    inputSchema: { type: 'object', properties: {} },
  },
];

const MCP_TOOL_MAP = Object.fromEntries(MCP_TOOLS.map((t) => [t.name, t]));

function rpcResult(id, result) {
  return { jsonrpc: '2.0', id, result };
}

function rpcError(id, code, message) {
  return { jsonrpc: '2.0', id, error: { code, message } };
}

/* 逐条常量时间比对多密钥；表不存在时回退到旧版单密钥 */
async function matchMcpKey(env, key) {
  try {
    const { results } = await env.DB.prepare('SELECT id, name, key FROM mcp_keys').all();
    for (const row of results || []) {
      if (timingEqual(key, String(row.key))) return row;
    }
  } catch (e) {
    console.error('[mcp_keys]', e && e.message);
  }
  const legacy = await getSetting(env, 'mcp_key').catch(() => null);
  if (legacy && timingEqual(key, String(legacy))) return { id: null, name: '', key: legacy };
  return null;
}

async function touchMcpKey(env, row, request) {
  if (!row || !row.id) return;
  try {
    const ip = (request.headers.get('cf-connecting-ip') || '').trim().slice(0, 64);
    const stale = new Date(Date.now() - 60 * 1000).toISOString();
    await env.DB.prepare(
      'UPDATE mcp_keys SET last_used_at = ?, last_used_ip = ? WHERE id = ? AND (last_used_at IS NULL OR last_used_at < ?)',
    )
      .bind(nowISO(), ip, row.id, stale)
      .run();
  } catch (e) {
    console.error('[mcp_keys] touch', e && e.message);
  }
}

async function handleMcp(request, env, url) {
  const cors = {
    'access-control-allow-origin': '*',
    'access-control-allow-headers': 'content-type, authorization, mcp-protocol-version, mcp-session-id',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
  };

  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  const bearer = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const key = url.searchParams.get('key') || bearer;
  const matched = key ? await matchMcpKey(env, String(key)) : null;
  if (!matched) {
    return jsonRpcRaw(rpcError(null, -32001, '未授权：key 不正确或已被删除'), 401, cors);
  }
  await touchMcpKey(env, matched, request);

  if (request.method === 'DELETE') return new Response(null, { status: 204, headers: cors });
  if (request.method !== 'POST') {
    return jsonRpcRaw(rpcError(null, -32000, 'MCP 只支持 POST（Streamable HTTP，非 SSE 长连接）'), 405, cors);
  }

  let payload;
  try {
    payload = await request.json();
  } catch {
    return jsonRpcRaw(rpcError(null, -32700, 'Parse error'), 400, cors);
  }

  const list = Array.isArray(payload) ? payload : [payload];
  const out = [];
  for (const msg of list) {
    if (!msg || typeof msg !== 'object') continue;
    // 通知（没有 id）直接忽略
    if (msg.id === undefined || msg.id === null) continue;
    out.push(await mcpDispatch(msg, env, url));
  }

  if (!out.length) return new Response(null, { status: 202, headers: cors });
  return jsonRpcRaw(Array.isArray(payload) ? out : out[0], 200, cors);
}

function jsonRpcRaw(body, status, cors) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...cors },
  });
}

async function mcpDispatch(msg, env) {
  const { id, method, params } = msg;
  try {
    if (method === 'initialize') {
      return rpcResult(id, {
        protocolVersion: (params && params.protocolVersion) || MCP_PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'notes-workers', version: '1.0.0' },
        instructions:
          '这是一个私人笔记库。用户分享链接或文字时：先用你自己的能力读取原文，整理成 Markdown（简介 / 特色 / 用法等小节），再调用 create_note 写入（原文 / 仓库地址放进 source_url，正文别再重复贴）；不确定是否已记录时先 search_notes。正文里提到库里已有的笔记时，用 [[笔记标题]] 建立关联（也可 [[标题|显示文字]]），详情页会显示双向关联。正文里的外部链接写 [显示文字](https://...) 或直接写裸网址（也支持 <https://...>），阅读页会自动渲染成可点击链接并在新窗口打开；只放行 http(s) / mailto，不要写 HTML <a> 标签。',
      });
    }
    if (method === 'ping') return rpcResult(id, {});
    if (method === 'tools/list') return rpcResult(id, { tools: MCP_TOOLS });
    if (method === 'tools/call') return await mcpCallTool(id, params, env);
    if (method === 'prompts/list') return rpcResult(id, { prompts: [] });
    if (method === 'resources/list') return rpcResult(id, { resources: [] });
    return rpcError(id, -32601, `Method not found: ${method}`);
  } catch (e) {
    console.error('[mcp]', e && e.stack ? e.stack : e);
    return rpcError(id, -32603, String((e && e.message) || e));
  }
}

async function mcpCallTool(id, params, env) {
  const name = params && params.name;
  const args = (params && params.arguments) || {};
  const tool = MCP_TOOL_MAP[name];
  if (!tool) return rpcError(id, -32602, `未知工具：${name}`);

  const result = await tool.run(args, env);
  return rpcResult(id, {
    content: [{ type: 'text', text: result.text }],
    isError: !!result.error,
  });
}

/* ------------------------------- MCP 工具实现 ----------------------------- */
async function resolveCategory(env, name) {
  const clean = String(name || '').trim().slice(0, 40);
  // 「未分类」是前端按 category_id IS NULL 算出来的虚拟入口，不是 categories 表里的一行。
  // 传这个名字一律按「不分类」处理，否则会建出一个同名真实分类，侧栏「未分类」永远是 0。
  if (!clean || clean === '未分类' || clean.toLowerCase() === 'uncategorized') return null;
  const found = await env.DB.prepare('SELECT * FROM categories WHERE lower(name) = lower(?)').bind(clean).first();
  if (found) return found;

  let group = await env.DB.prepare(
    "SELECT id FROM nav_groups WHERE kind = 'category' ORDER BY sort ASC, created_at ASC LIMIT 1",
  ).first();
  if (!group) {
    // 还没初始化过导航：补一个空骨架再挂分类
    await ensureSeed(env);
    group = await env.DB.prepare(
      "SELECT id FROM nav_groups WHERE kind = 'category' ORDER BY sort ASC, created_at ASC LIMIT 1",
    ).first();
  }
  if (!group) return null;

  const max = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM categories WHERE group_id = ?')
    .bind(group.id)
    .first();
  const id = crypto.randomUUID();
  await env.DB.prepare('INSERT INTO categories (id, group_id, name, icon, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(id, group.id, clean, 'folder', (max?.m ?? -1) + 1, nowISO())
    .run();
  return { id, name: clean };
}

/* 解析请求里的分类名：categories 数组 + category 单值合并去重 */
async function resolveCategories(env, args) {
  const names = [];
  if (Array.isArray(args.categories)) names.push(...args.categories);
  if (args.category !== undefined) names.push(args.category);
  const out = [];
  for (const raw of names.slice(0, MAX_CATS_PER_NOTE)) {
    const cat = await resolveCategory(env, raw);
    if (cat && !out.some((c) => c.id === cat.id)) out.push(cat);
  }
  return out;
}

async function resolveTags(env, names) {
  const out = [];
  for (const raw of (Array.isArray(names) ? names : []).slice(0, 12)) {
    const name = String(raw).replace(/^#/, '').trim().slice(0, 30);
    if (!name) continue;
    const found = await env.DB.prepare('SELECT id FROM tags WHERE lower(name) = lower(?)').bind(name).first();
    if (found) {
      if (!out.includes(found.id)) out.push(found.id);
      continue;
    }
    const max = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM tags').first();
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO tags (id, name, hue, sort, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, name, Math.floor(Math.random() * 360), (max?.m ?? -1) + 1, nowISO())
      .run();
    out.push(id);
  }
  return out;
}

async function toolCreateNote(args, env) {
  const title = String(args.title || '').trim();
  const content = String(args.content || '').trim();
  if (!title) return { error: true, text: '缺少 title' };
  if (!content) return { error: true, text: '缺少 content' };

  const cats = await resolveCategories(env, args);
  const tags = await resolveTags(env, args.tags);

  const note = await insertNote(env, {
    title,
    content,
    category_ids: cats.map((c) => c.id),
    tags,
    kind: args.kind,
    status: args.status,
    pinned: args.pinned,
    source_url: args.source_url,
  });

  return {
    text: [
      `已写入笔记《${note.title}》`,
      `id：${note.id}`,
      `分类：${cats.length ? cats.map((c) => c.name).join('、') : '未分类'}`,
      `标签：${tags.length ? tags.length + ' 个' : '无'}`,
      `原文：${note.source_url || '未填写'}`,
      `字数：${note.word_count}`,
    ].join('\n'),
  };
}

async function toolSearchNotes(args, env) {
  const q = String(args.query || '').trim();
  const limit = Math.min(Math.max(Number(args.limit) || 10, 1), 50);
  const where = [];
  const binds = [];
  if (q) {
    where.push('(title LIKE ? OR content LIKE ?)');
    binds.push(`%${q}%`, `%${q}%`);
  }
  // 分类过滤：任意命中即可（一篇笔记可能挂在多个分类下）
  const catNames = []
    .concat(Array.isArray(args.categories) ? args.categories : [])
    .concat(args.category !== undefined && args.category !== null ? [args.category] : [])
    .map((v) => String(v || '').trim())
    .filter(Boolean)
    .slice(0, MAX_CATS_PER_NOTE);
  if (catNames.length) {
    where.push(
      `id IN (SELECT nc.note_id FROM note_categories nc JOIN categories c ON c.id = nc.category_id
               WHERE lower(c.name) IN (${catNames.map(() => '?').join(',')}))`,
    );
    binds.push(...catNames.map((n) => n.toLowerCase()));
  }
  let sql = 'SELECT id, title, excerpt, category_id, updated_at FROM notes';
  if (where.length) sql += ' WHERE ' + where.join(' AND ');
  sql += ' ORDER BY updated_at DESC LIMIT ?';
  binds.push(limit);

  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  if (!results || !results.length) return { text: '没有找到匹配的笔记。' };

  const [cats, links] = await Promise.all([
    env.DB.prepare('SELECT id, name FROM categories').all(),
    env.DB.prepare('SELECT note_id, category_id FROM note_categories ORDER BY sort ASC, rowid ASC').all(),
  ]);
  const catName = new Map((cats.results || []).map((c) => [c.id, c.name]));
  const byNote = new Map();
  (links.results || []).forEach((r) => {
    if (!byNote.has(r.note_id)) byNote.set(r.note_id, []);
    byNote.get(r.note_id).push(r.category_id);
  });
  const label = (n) => {
    const ids = byNote.get(n.id) || (n.category_id ? [n.category_id] : []);
    const names = ids.map((id) => catName.get(id)).filter(Boolean);
    return names.length ? names.join('、') : '未分类';
  };
  const lines = results.map(
    (n, i) => `${i + 1}. ${n.title}（id: ${n.id}）\n   分类：${label(n)} · 更新：${String(n.updated_at).slice(0, 10)}\n   摘要：${n.excerpt || '—'}`,
  );
  return { text: `找到 ${results.length} 篇：\n\n${lines.join('\n')}` };
}

async function toolGetNote(args, env) {
  const id = String(args.id || '').trim();
  const note = await env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first();
  if (!note) return { error: true, text: `没有找到 id 为 ${id} 的笔记` };
  const ids = await noteCategoryIds(env, id);
  let catLabel = '未分类';
  if (ids.length) {
    const { results } = await env.DB.prepare(
      `SELECT name FROM categories WHERE id IN (${ids.map(() => '?').join(',')})`,
    )
      .bind(...ids)
      .all();
    const names = (results || []).map((r) => r.name);
    if (names.length) catLabel = names.join('、');
  }
  return {
    text: `# ${note.title}\n\n分类：${catLabel} · 类型：${note.kind} · 状态：${note.status}${note.source_url ? `\n原文：${note.source_url}` : ''}\n更新：${note.updated_at}\n\n---\n\n${note.content}`,
  };
}

async function toolUpdateNote(args, env) {
  const id = String(args.id || '').trim();
  const current = await env.DB.prepare('SELECT * FROM notes WHERE id = ?').bind(id).first();
  if (!current) return { error: true, text: `没有找到 id 为 ${id} 的笔记` };

  const content = args.content === undefined ? current.content : String(args.content);
  const touchCats = args.categories !== undefined || args.category !== undefined;
  const cats = touchCats ? await resolveCategories(env, args) : null;
  const tags = args.tags === undefined ? parseTags(current.tags) : await resolveTags(env, args.tags);

  await env.DB.prepare(
    `UPDATE notes SET title = ?, content = ?, excerpt = ?, tags = ?, kind = ?, status = ?, pinned = ?, source_url = ?, word_count = ?, updated_at = ?
      WHERE id = ?`,
  )
    .bind(
      args.title === undefined ? current.title : String(args.title).slice(0, 200),
      content,
      makeExcerpt(content),
      JSON.stringify(tags),
      args.kind === undefined ? current.kind : safeKind(args.kind),
      args.status === undefined ? current.status : safeStatus(args.status),
      args.pinned === undefined ? current.pinned : args.pinned ? 1 : 0,
      args.source_url === undefined ? current.source_url : safeUrl(args.source_url),
      countWords(content),
      nowISO(),
      id,
    )
    .run();

  if (cats) await setNoteCategories(env, id, cats.map((c) => c.id));
  await setNoteTags(env, id, tags);
  try {
    await indexNote(env, id);
    await syncNoteLinks(env, id);
  } catch (e) {
    console.error('[mcp index/link sync]', e && e.message);
  }

  const nextTitle = args.title === undefined ? current.title : String(args.title).slice(0, 200);
  if (current.title && current.title !== nextTitle) {
    try {
      await renameBacklinks(env, id, current.title, nextTitle);
    } catch (e) {
      console.error('[rename backlinks]', e && e.message);
    }
  }

  const catLine = cats
    ? `，分类：${cats.length ? cats.map((c) => c.name).join('、') : '未分类'}`
    : '';
  return { text: `已更新笔记《${nextTitle}》${catLine}` };
}

async function toolListCategories(args, env) {
  const cats = await env.DB.prepare(
    `SELECT c.name, COUNT(DISTINCT nc.note_id) AS c
       FROM categories c LEFT JOIN note_categories nc ON nc.category_id = c.id
      GROUP BY c.id ORDER BY c.sort ASC`,
  ).all();
  const tags = await env.DB.prepare(
    `SELECT name FROM tags ORDER BY sort ASC`,
  ).all();
  const catLines = (cats.results || []).map((c) => `- ${c.name}（${c.c} 篇）`).join('\n') || '（还没有分类）';
  const tagLines = (tags.results || []).map((t) => `#${t.name}`).join(' ') || '（还没有标签）';
  return { text: `分类：\n${catLines}\n\n标签：${tagLines}` };
}

/* --------------------------- 2.0 新增 MCP 工具实现 --------------------------- */

function splitList(v) {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean);
  return String(v || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

function noteLine(n, i) {
  const cats = (n.categories || []).map((c) => c.name).join('、') || '未分类';
  const tags = (n.tags || []).map((t) => `#${t.name}`).join(' ') || '无标签';
  const snippet = n.snippet ? `\n   命中：${String(n.snippet).slice(0, 120)}` : '';
  return `${i + 1}. ${n.title}（id: ${n.id}）\n   分类：${cats} · 标签：${tags} · 更新：${String(n.updated_at).slice(0, 10)}${snippet}`;
}

function searchOptsFromArgs(args) {
  return {
    q: String(args.q || args.query || ''),
    categoryIds: [],
    tagIds: [],
    kind: splitList(args.type).filter((k) => KINDS.includes(k)),
    status: splitList(args.status).filter((s) => STATUSES.includes(s)),
    pinned: typeof args.pinned === 'boolean' ? (args.pinned ? 1 : 0) : undefined,
    hasLinks: typeof args.has_links === 'boolean' ? (args.has_links ? 1 : 0) : undefined,
    from: String(args.from || '').slice(0, 32),
    to: String(args.to || '').slice(0, 32),
    timeField: args.time === 'created' ? 'created' : 'updated',
    sort: SEARCH_SORTS.includes(args.sort) ? args.sort : '',
    cursor: String(args.cursor || ''),
    limit: Math.min(Math.max(Number(args.limit) || 10, 1), 50),
    withTotal: true,
  };
}

async function toolSearchNotesAdvanced(args, env) {
  const opts = searchOptsFromArgs(args);
  opts.categoryIds = await resolveIdOrName(env, 'categories', splitList(args.category));
  opts.tagIds = await resolveIdOrName(env, 'tags', splitList(args.tag));

  const data = await searchNotes(env, opts);
  if (!data.results.length) return { text: `没有找到匹配的笔记（搜索后端：${data.backend}）。` };

  const meta = await enrichNoteMeta(env, data.results.map((r) => r.id));
  const rows = data.results.map((r) => ({ ...r, ...(meta.get(r.id) || {}) }));
  const head = `找到 ${data.total ?? rows.length} 篇（后端 ${data.backend}${data.hasMore ? '，还有下一页' : ''}）：`;
  const tail = data.nextCursor ? `\n\n下一页游标：${data.nextCursor}` : '';
  return { text: `${head}\n\n${rows.map(noteLine).join('\n')}${tail}` };
}

async function toolListNotesMcp(args, env) {
  const opts = searchOptsFromArgs({ ...args, q: '' });
  opts.categoryIds = await resolveIdOrName(env, 'categories', splitList(args.category));
  opts.tagIds = await resolveIdOrName(env, 'tags', splitList(args.tag));
  if (opts.sort === 'relevance') opts.sort = 'updated';

  const data = await searchNotes(env, opts);
  if (!data.results.length) return { text: '没有符合条件的笔记。' };
  const meta = await enrichNoteMeta(env, data.results.map((r) => r.id));
  const rows = data.results.map((r) => ({ ...r, ...(meta.get(r.id) || {}) }));
  const tail = data.nextCursor ? `\n\n下一页游标：${data.nextCursor}` : '';
  return { text: `共 ${data.total ?? rows.length} 篇：\n\n${rows.map(noteLine).join('\n')}${tail}` };
}

async function toolListTags(args, env) {
  const { tags, categories } = await tagCatalog(env);
  const tagLines = tags.map((t) => `- #${t.name}（${t.note_count} 篇，id: ${t.id}）`).join('\n') || '（还没有标签）';
  const catLines = categories.map((c) => `- ${c.name}（${c.note_count} 篇，id: ${c.id}）`).join('\n') || '（还没有分类）';
  return { text: `标签：\n${tagLines}\n\n分类：\n${catLines}` };
}

async function toolManageTags(args, env) {
  const action = String(args.action || '').trim();
  if (action === 'create') {
    const name = String(args.name || '').trim().replace(/^#/, '');
    if (!name) return { error: true, text: '缺少 name' };
    const found = await env.DB.prepare('SELECT * FROM tags WHERE lower(name) = lower(?)').bind(name).first();
    if (found) return { text: `标签已存在：#${found.name}（id: ${found.id}）` };
    const max = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM tags').first();
    const id = crypto.randomUUID();
    const hue = Number.isFinite(Number(args.hue)) ? Number(args.hue) % 360 : Math.floor(Math.random() * 360);
    await env.DB.prepare('INSERT INTO tags (id, name, hue, sort, created_at) VALUES (?, ?, ?, ?, ?)')
      .bind(id, name, hue, (max?.m ?? -1) + 1, nowISO())
      .run();
    return { text: `已创建标签 #${name}（id: ${id}）` };
  }
  const id = String(args.id || '').trim();
  if (!id) return { error: true, text: '缺少 id' };
  const current = await env.DB.prepare('SELECT * FROM tags WHERE id = ?').bind(id).first();
  if (!current) return { error: true, text: `没有找到 id 为 ${id} 的标签` };
  if (action === 'rename') {
    const name = String(args.name || '').trim().replace(/^#/, '');
    if (!name) return { error: true, text: '缺少 name' };
    await env.DB.prepare('UPDATE tags SET name = ? WHERE id = ?').bind(name, id).run();
    const ids = await notesUsingTag(env, id);
    for (const nid of ids) await indexNote(env, nid);
    return { text: `已把标签 #${current.name} 改名为 #${name}（影响 ${ids.length} 篇笔记的索引）` };
  }
  if (action === 'delete') {
    const res = await deleteTag(env, id);
    return { text: `已删除标签 #${current.name}` };
  }
  return { error: true, text: `未知 action：${action}` };
}

async function toolManageCategories(args, env) {
  const action = String(args.action || '').trim();
  if (action === 'create') {
    const name = String(args.name || '').trim();
    if (!name) return { error: true, text: '缺少 name' };
    const found = await env.DB.prepare('SELECT * FROM categories WHERE lower(name) = lower(?)').bind(name).first();
    if (found) return { text: `分类已存在：${found.name}（id: ${found.id}）` };
    let groupId = '';
    if (args.group) {
      const g = await env.DB.prepare("SELECT id FROM nav_groups WHERE kind = 'category' AND lower(name) = lower(?)")
        .bind(String(args.group))
        .first();
      if (g) groupId = g.id;
    }
    if (!groupId) {
      const g = await env.DB.prepare(
        "SELECT id FROM nav_groups WHERE kind = 'category' ORDER BY sort ASC, created_at ASC LIMIT 1",
      ).first();
      groupId = g ? g.id : '';
    }
    if (!groupId) return { error: true, text: '还没有可用的分类分组，先在前端「编辑导航」里建一个' };
    const max = await env.DB.prepare('SELECT COALESCE(MAX(sort), -1) AS m FROM categories WHERE group_id = ?')
      .bind(groupId)
      .first();
    const id = crypto.randomUUID();
    await env.DB.prepare('INSERT INTO categories (id, group_id, name, icon, sort, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(id, groupId, name, 'folder', (max?.m ?? -1) + 1, nowISO())
      .run();
    return { text: `已创建分类「${name}」（id: ${id}）` };
  }
  const id = String(args.id || '').trim();
  if (!id) return { error: true, text: '缺少 id' };
  const current = await env.DB.prepare('SELECT * FROM categories WHERE id = ?').bind(id).first();
  if (!current) return { error: true, text: `没有找到 id 为 ${id} 的分类` };
  if (action === 'rename') {
    const name = String(args.name || '').trim();
    if (!name) return { error: true, text: '缺少 name' };
    await env.DB.prepare('UPDATE categories SET name = ? WHERE id = ?').bind(name, id).run();
    const ids = await notesUsingCategory(env, id);
    for (const nid of ids) await indexNote(env, nid);
    return { text: `已把分类「${current.name}」改名为「${name}」（影响 ${ids.length} 篇笔记的索引）` };
  }
  if (action === 'delete') {
    await deleteCategory(env, id);
    return { text: `已删除分类「${current.name}」，其中的笔记变成未分类` };
  }
  return { error: true, text: `未知 action：${action}` };
}

async function toolLinkNotes(args, env) {
  const res = await linkNotes(env, {
    source: args.source_id || args.source,
    target: args.target_id || args.target,
    relation: args.relation_type || args.relation || 'related',
    label: args.label || '',
  });
  if (res.error) return { error: true, text: res.message || res.error };
  return { text: `已建立关联：${res.source} --${res.relation}--> ${res.target}` };
}

async function toolUnlinkNotes(args, env) {
  const res = await unlinkNotes(env, {
    source: args.source_id || args.source,
    target: args.target_id || args.target,
    relation: args.relation_type || args.relation,
  });
  if (res.error) return { error: true, text: res.message || res.error };
  return { text: `已删除关联（${res.removed ?? 0} 条）` };
}

function linkLine(l) {
  const n = l.note || {};
  const dir = l.direction === 'out' ? '→' : '←';
  return `- ${dir} ${n.title || '（已删除）'}（id: ${n.id || l.note_id}）· ${l.relation_label || l.relation}${
    l.origin === 'wikilink' ? ' · 正文链接' : ''
  }`;
}

async function toolGetBacklinks(args, env) {
  const id = String(args.id || '').trim();
  if (!id) return { error: true, text: '缺少 id' };
  const links = await getNoteLinks(env, id);
  if (!links.back.length) return { text: '这篇笔记还没有被其他笔记引用。' };
  return { text: `被 ${links.back.length} 篇笔记引用：\n${links.back.map(linkLine).join('\n')}` };
}

async function toolGetRelatedNotes(args, env) {
  const id = String(args.id || '').trim();
  if (!id) return { error: true, text: '缺少 id' };
  const links = await getNoteLinks(env, id);
  const parts = [];
  parts.push(links.out.length ? `本文关联（${links.out.length}）：\n${links.out.map(linkLine).join('\n')}` : '本文没有主动关联其他笔记。');
  parts.push(links.back.length ? `被关联（${links.back.length}）：\n${links.back.map(linkLine).join('\n')}` : '没有被其他笔记关联。');
  if (links.broken.length) parts.push(`未解析引用（${links.broken.length}）：${links.broken.map((b) => `「${b.raw_title}」`).join('、')}`);
  return { text: parts.join('\n\n') };
}

async function toolFindOrphans(args, env) {
  const rows = await findOrphanNotes(env, { limit: Number(args.limit) || 20 });
  if (!rows.length) return { text: '没有孤立笔记，所有笔记都有至少一条关联。' };
  return { text: `有 ${rows.length} 篇孤立笔记：\n${rows.map((n, i) => `${i + 1}. ${n.title}（id: ${n.id}）· 更新 ${String(n.updated_at).slice(0, 10)}`).join('\n')}` };
}

async function toolFindBrokenLinks(args, env) {
  const rows = await findBrokenLinks(env, { limit: Number(args.limit) || 20 });
  if (!rows.length) return { text: '没有失效引用，正文里的 [[标题]] 全部解析成功。' };
  return {
    text: `有 ${rows.length} 条失效引用：\n${rows
      .map((r, i) => `${i + 1}. 《${r.source_title || r.source_note_id}》里的「${r.raw_title}」找不到目标`)
      .join('\n')}`,
  };
}

async function toolGetKnowledgeStats(args, env) {
  const s = await knowledgeStats(env);
  const top = s.top_referenced.length
    ? s.top_referenced.map((n, i) => `${i + 1}. ${n.title}（被引用 ${n.c} 次）`).join('\n')
    : '（还没有被引用的笔记）';
  const tags = s.top_tags.length ? s.top_tags.map((t) => `#${t.name}(${t.c})`).join(' ') : '（还没有标签）';
  return {
    text: [
      `笔记 ${s.notes} 篇（置顶 ${s.pinned}，归档 ${s.archived}）`,
      `关联 ${s.links} 条，已关联笔记 ${s.linked_notes} 篇，孤立 ${s.orphan_notes} 篇，平均度 ${s.avg_degree}`,
      `失效引用 ${s.broken_refs} 条`,
      `分类 ${s.categories} 个，标签 ${s.tags} 个`,
      `最常被引用：\n${top}`,
      `最活跃标签：${tags}`,
    ].join('\n'),
  };
}

async function toolFindDuplicateNotes(args, env) {
  const d = await findDuplicateNotes(env, { limit: Number(args.limit) || 20 });
  const lines = [];
  if (d.by_title.length) {
    lines.push('标题重复：');
    d.by_title.forEach((g) => lines.push(`- 「${g.key}」${g.count} 篇：${g.note_ids.join(', ')}`));
  }
  if (d.by_url.length) {
    lines.push('原文链接重复：');
    d.by_url.forEach((g) => lines.push(`- ${g.key} ${g.count} 篇：${g.note_ids.join(', ')}`));
  }
  return { text: lines.length ? lines.join('\n') : '没有发现重复笔记。' };
}

/* ---------------------------- 备份配置相关 MCP ---------------------------- */
const WEEKDAY_NAMES = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

function tzText(off) {
  const abs = Math.abs(Number(off) || 0);
  return `UTC${off >= 0 ? '+' : '-'}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

function backupScheduleText(cfg) {
  const at = `${String(cfg.hour).padStart(2, '0')}:${String(cfg.minute || 0).padStart(2, '0')}`;
  const when = cfg.freq === 'weekly' ? `每周${WEEKDAY_NAMES[cfg.weekday] || ''} ${at}` : `每天 ${at}`;
  return `${when}（${tzText(cfg.tz)}）`;
}

function backupConfigText(cfg) {
  const last =
    cfg.last && cfg.last.at
      ? `${new Date(cfg.last.at).toLocaleString('zh-CN', { hour12: false })} · ${cfg.last.status === 'ok' ? '成功' : '失败'}${
          cfg.last.name ? ` · ${cfg.last.name}` : ''
        }${cfg.last.msg ? ` · ${cfg.last.msg}` : ''}`
      : '还没有执行过';
  const authMode = cfg.auth_mode === 'token' ? 'token' : 'password';
  const credential =
    authMode === 'token'
      ? `认证：令牌登录（Bearer）｜令牌：${cfg.has_token ? '已保存' : '未设置'}`
      : `认证：账号密码（Basic）｜账号：${cfg.user || '（未配置）'}｜密码：${cfg.has_pass ? '已保存' : '未设置'}`;
  return [
    `自动备份：${cfg.enabled ? '已开启' : '未开启'}`,
    `地址：${cfg.url || '（未配置）'}`,
    credential,
    `目录：${cfg.dir || 'notes'}（相对地址）`,
    `时间：${backupScheduleText(cfg)}`,
    `保留：${cfg.keep ? `${cfg.keep} 天` : '永久保留'}`,
    `最近一次：${last}`,
  ].join('\n');
}

async function toolGetBackupConfig(args, env) {
  const cfg = await webdavPublicConfig(env);
  return { text: backupConfigText(cfg) };
}

async function toolConfigureWebdav(args, env) {
  const patch = {};
  if (args.url !== undefined) patch.url = String(args.url);
  if (args.username !== undefined) patch.user = String(args.username);
  if (args.password !== undefined) patch.pass = String(args.password);
  if (args.token !== undefined) patch.token = String(args.token);
  if (args.auth_mode !== undefined) patch.authMode = String(args.auth_mode);
  if (args.dir !== undefined) patch.dir = String(args.dir);
  if (args.frequency !== undefined) patch.freq = String(args.frequency);
  if (args.hour !== undefined) patch.hour = Number(args.hour);
  if (args.minute !== undefined) patch.minute = Number(args.minute);
  if (args.weekday !== undefined) patch.weekday = Number(args.weekday);
  if (args.keep_days !== undefined) patch.keepDays = Number(args.keep_days);
  if (args.tz_offset !== undefined) patch.tzOffset = Number(args.tz_offset);
  if (args.enabled !== undefined) patch.enabled = !!args.enabled;

  // 传了地址或密码，默认先验一次连接；只想改时间/保留天数就不折腾网盘
  const verify =
    args.verify !== undefined
      ? !!args.verify
      : args.url !== undefined || args.password !== undefined || args.token !== undefined;

  const res = await applyWebdavConfig(env, patch, { verify });
  if (res.error) return { error: true, text: `配置没有保存：${res.message}` };

  return {
    text: [
      'WebDAV 自动备份已更新',
      backupConfigText(res.config),
      res.verified ? '连接测试：通过（测试文件已删除）' : '',
    ]
      .filter(Boolean)
      .join('\n'),
  };
}

async function toolRunBackupNow(args, env) {
  const res = await runBackupNow(env);
  if (res.error) return { error: true, text: `备份失败：${res.message}` };
  return {
    text: [
      `已备份：${res.name}（${(res.size / 1024).toFixed(0)} KB）`,
      res.deleted ? `清理旧备份 ${res.deleted} 份` : '没有需要清理的旧备份',
    ].join('\n'),
  };
}

async function toolPruneBackups(args, env) {
  const res = await pruneOldBackups(env);
  if (res.error) return { error: true, text: `清理失败：${res.message}` };
  return {
    text: res.deleted ? `已清理 ${res.deleted} 份超过 ${res.keep} 天的旧备份。` : '没有超过保留期的旧备份，不用清理。',
  };
}

MCP_TOOL_MAP.create_note.run = toolCreateNote;
MCP_TOOL_MAP.search_notes.run = toolSearchNotes;
MCP_TOOL_MAP.get_note.run = toolGetNote;
MCP_TOOL_MAP.update_note.run = toolUpdateNote;
MCP_TOOL_MAP.list_categories.run = toolListCategories;

/* 2.0 新工具 */
MCP_TOOL_MAP.search_notes_advanced.run = toolSearchNotesAdvanced;
MCP_TOOL_MAP.list_notes.run = toolListNotesMcp;
MCP_TOOL_MAP.list_tags.run = toolListTags;
MCP_TOOL_MAP.manage_tags.run = toolManageTags;
MCP_TOOL_MAP.manage_categories.run = toolManageCategories;
MCP_TOOL_MAP.link_notes.run = toolLinkNotes;
MCP_TOOL_MAP.unlink_notes.run = toolUnlinkNotes;
MCP_TOOL_MAP.get_backlinks.run = toolGetBacklinks;
MCP_TOOL_MAP.get_related_notes.run = toolGetRelatedNotes;
MCP_TOOL_MAP.find_orphan_notes.run = toolFindOrphans;
MCP_TOOL_MAP.find_broken_links.run = toolFindBrokenLinks;
MCP_TOOL_MAP.get_knowledge_stats.run = toolGetKnowledgeStats;
MCP_TOOL_MAP.find_duplicate_notes.run = toolFindDuplicateNotes;

/* 备份 / WebDAV 配置 */
MCP_TOOL_MAP.get_backup_config.run = toolGetBackupConfig;
MCP_TOOL_MAP.configure_webdav_backup.run = toolConfigureWebdav;
MCP_TOOL_MAP.run_backup_now.run = toolRunBackupNow;
MCP_TOOL_MAP.prune_backups.run = toolPruneBackups;
