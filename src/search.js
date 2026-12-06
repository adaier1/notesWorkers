/**
 * 全文搜索（D1 / SQLite）
 *
 * 实测结论（本地 D1，wrangler 4.168.0）：
 *   - FTS5 可用；但默认 unicode61 会把「这是一个中文搜索测试」整段当成一个 token，
 *     MATCH '中文搜索' / MATCH '"中文 搜索"' 都是 0 命中 —— 直接上 FTS5 中文是搜不到的。
 *   - trigram 分词器存在，但 2 字中文（最常见的「搜索」「笔记」）同样 0 命中，不能单独用。
 *   - 把 CJK 逐字拆开、字间加空格后写入 unicode61，则：
 *       '"中 文 搜 索"'（短语）、'"搜 索"'（词中片段）、'索'（单字）、
 *       '"中 文" AND english'（混排）、'eng*'（英文前缀）全部命中。
 *
 * 所以这里：
 *   - 索引侧：CJK 逐字切分，英文/数字按词；
 *   - 查询侧：CJK 段落转短语（保证字序连续），英文词支持前缀；
 *   - 用户输入先解析成 token 再拼 FTS 表达式，原始字符串绝不进 MATCH（防注入 / 防语法错误）；
 *   - FTS 表缺失或条数不足时自动降级 LIKE，返回 backend 字段，接口形状不变。
 */

const CJK_RE = /[\u2e80-\u2fff\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\uac00-\ud7af]/;
const MAX_Q = 200;
const MAX_TERMS = 8;

export const SEARCH_SORTS = ['relevance', 'updated', 'created'];

export function hasCJK(text) {
  return CJK_RE.test(String(text || ''));
}

/** 索引文本：CJK 逐字加空格，其余按词；标点一律当分隔符 */
export function segment(text) {
  const src = String(text || '').slice(0, 60000);
  let out = '';
  let buf = '';
  const flush = () => {
    if (buf) {
      out += buf + ' ';
      buf = '';
    }
  };
  for (const ch of src) {
    if (CJK_RE.test(ch)) {
      flush();
      out += ch + ' ';
    } else if (/\s/.test(ch)) {
      flush();
    } else if (/[\p{L}\p{N}_]/u.test(ch)) {
      buf += ch;
    } else {
      flush();
    }
  }
  flush();
  return out.trim();
}

/**
 * 用户查询 → 安全的 FTS5 表达式 + 高亮词表。
 * 返回 { expr, terms, raw }；expr 为空表示没有可用关键词。
 */
export function buildMatch(input) {
  const raw = String(input || '').trim().slice(0, MAX_Q);
  if (!raw) return { expr: '', terms: [], raw: '' };

  const chunks = [];
  const re = /"([^"]{1,60})"|(\S{1,60})/g;
  let m;
  while ((m = re.exec(raw))) {
    chunks.push(m[1] !== undefined ? { text: m[1], quoted: true } : { text: m[2], quoted: false });
    if (chunks.length >= MAX_TERMS) break;
  }

  const parts = [];
  const terms = [];
  const OPERATOR = /^(and|or|not|near)$/i;
  for (const chunk of chunks) {
    const cleaned = chunk.text.replace(/[^\p{L}\p{N}_+#.\-]/gu, ' ').trim();
    if (!cleaned) continue;
    // 去掉首尾的 +/-（FTS 里 + 是必须、- 是排除，直接当字面量更安全）
    const tokens = cleaned
      .split(/\s+/)
      .map((t) => t.replace(/^[-+]+|[-+]+$/g, ''))
      .filter(Boolean)
      .filter((t) => !OPERATOR.test(t)); // AND / OR / NOT / NEAR 不能裸着进表达式
    if (!tokens.length) continue;
    if (hasCJK(cleaned)) {
      // 「中文搜索」→ "中 文 搜 索"：字序必须连续
      const chars = tokens.map((t) => (hasCJK(t) ? [...t].join(' ') : t)).join(' ');
      parts.push(`"${chars.replace(/"/g, '')}"`);
      terms.push(...tokens);
    } else {
      for (const t of tokens) {
        const safe = t.replace(/"/g, '');
        if (!safe) continue;
        if (/^[\p{L}\p{N}_]+$/u.test(safe) && safe.length >= 2 && !chunk.quoted) parts.push(`${safe}*`);
        else parts.push(`"${safe}"`);
        terms.push(t);
      }
    }
  }

  return { expr: parts.join(' AND '), terms: [...new Set(terms)].slice(0, MAX_TERMS), raw };
}

/* --------------------------------- 索引维护 -------------------------------- */

export async function ftsReady(env) {
  try {
    const row = await env.DB.prepare(
      'SELECT (SELECT COUNT(*) FROM notes_fts) AS f, (SELECT COUNT(*) FROM notes) AS n',
    ).first();
    if (!row) return false;
    const n = Number(row.n) || 0;
    const f = Number(row.f) || 0;
    return n === 0 || f >= n;
  } catch {
    return false; // 表不存在 / 环境未启用 FTS5
  }
}

/** 取一篇笔记的索引素材（标题、剥离 Markdown 的正文、标签名、分类名） */
export async function indexSource(env, noteId) {
  const note = await env.DB.prepare('SELECT id, title, content FROM notes WHERE id = ?').bind(noteId).first();
  if (!note) return null;

  let tagNames = [];
  let catNames = [];
  try {
    const r = await env.DB.prepare(
      'SELECT t.name FROM note_tags nt JOIN tags t ON t.id = nt.tag_id WHERE nt.note_id = ? ORDER BY t.sort',
    )
      .bind(noteId)
      .all();
    tagNames = (r.results || []).map((x) => x.name).filter(Boolean);
  } catch {
    tagNames = [];
  }
  try {
    const r = await env.DB.prepare(
      `SELECT c.name FROM note_categories nc JOIN categories c ON c.id = nc.category_id
        WHERE nc.note_id = ? ORDER BY nc.sort`,
    )
      .bind(noteId)
      .all();
    catNames = (r.results || []).map((x) => x.name).filter(Boolean);
  } catch {
    catNames = [];
  }

  const plain = stripMarkdown(note.content);
  return { id: noteId, title: note.title || '', plain, tags: tagNames.join(' '), cats: catNames.join(' ') };
}

export async function removeFromIndex(env, noteId) {
  try {
    await env.DB.prepare('DELETE FROM notes_fts WHERE note_id = ?').bind(noteId).run();
  } catch {
    /* FTS 不可用时忽略 */
  }
}

/** 重建一篇笔记的索引（幂等：先删后插） */
export async function indexNote(env, noteId) {
  const src = await indexSource(env, noteId);
  if (!src) return false;
  try {
    await env.DB.batch([
      env.DB.prepare('DELETE FROM notes_fts WHERE note_id = ?').bind(noteId),
      env.DB.prepare(
        'INSERT INTO notes_fts (note_id, title, body, tags, cats, body_plain) VALUES (?, ?, ?, ?, ?, ?)',
      ).bind(
        noteId,
        segment(src.title),
        segment(src.plain),
        segment(src.tags),
        segment(src.cats),
        src.plain.slice(0, 8000),
      ),
    ]);
    return true;
  } catch (e) {
    console.error('[fts index]', e && e.message);
    return false;
  }
}

/** 批量重建；返回 { done, offset, total }，供 reindex 脚本分页调用 */
export async function reindexBatch(env, { offset = 0, limit = 200 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 200, 1), 500);
  const start = Math.max(Number(offset) || 0, 0);
  const { results } = await env.DB.prepare('SELECT id FROM notes ORDER BY created_at ASC LIMIT ? OFFSET ?')
    .bind(size, start)
    .all();
  let done = 0;
  for (const row of results || []) {
    if (await indexNote(env, row.id)) done += 1;
  }
  const total = await env.DB.prepare('SELECT COUNT(*) AS c FROM notes').first();
  return { done, offset: start, limit: size, total: Number(total?.c) || 0 };
}

/** 去掉 Markdown / [[链接]]，留可读纯文本（存进 FTS 的 body_plain，也用于摘要片段） */
export function stripMarkdown(src) {
  return String(src || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`\n]*)`/g, '$1')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[\[([^\[\]|\n]+)(?:\|([^\[\]\n]+))?\]\]/g, '$2$1')
    // 旧式「（id `uuid`）」里的 uuid 不进索引，避免搜到一串十六进制
    .replace(/[（(]\s*id[：:]?\s*`?[0-9a-fA-F-]{8,40}`?\s*[）)]/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/[*_~`>#|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/* --------------------------------- 游标分页 -------------------------------- */

export function encodeCursor(payload) {
  const json = JSON.stringify(payload);
  let bin = '';
  for (const b of new TextEncoder().encode(json)) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodeCursor(str) {
  if (!str) return null;
  try {
    const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, '='));
    const bytes = new Uint8Array([...bin].map((c) => c.charCodeAt(0)));
    const obj = JSON.parse(new TextDecoder().decode(bytes));
    return obj && typeof obj === 'object' ? obj : null;
  } catch {
    return null;
  }
}

/* ---------------------------------- 查询 ---------------------------------- */

function likePattern(q) {
  return `%${String(q).replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
}

function filterClause(f = {}) {
  const where = [];
  const binds = [];
  if (f.categoryIds && f.categoryIds.length) {
    where.push(
      `n.id IN (SELECT note_id FROM note_categories WHERE category_id IN (${f.categoryIds.map(() => '?').join(',')}))`,
    );
    binds.push(...f.categoryIds);
  }
  if (f.tagIds && f.tagIds.length) {
    where.push(`n.id IN (SELECT note_id FROM note_tags WHERE tag_id IN (${f.tagIds.map(() => '?').join(',')}))`);
    binds.push(...f.tagIds);
  }
  if (f.kind && f.kind.length) {
    where.push(`n.kind IN (${f.kind.map(() => '?').join(',')})`);
    binds.push(...f.kind);
  }
  if (f.status && f.status.length) {
    where.push(`n.status IN (${f.status.map(() => '?').join(',')})`);
    binds.push(...f.status);
  }
  if (f.pinned === 1 || f.pinned === 0) {
    where.push('n.pinned = ?');
    binds.push(f.pinned);
  }
  if (f.from) {
    where.push(f.timeField === 'created' ? 'n.created_at >= ?' : 'n.updated_at >= ?');
    binds.push(f.from);
  }
  if (f.to) {
    where.push(f.timeField === 'created' ? 'n.created_at <= ?' : 'n.updated_at <= ?');
    binds.push(f.to);
  }
  if (f.hasLinks === 1) {
    where.push(
      '(EXISTS (SELECT 1 FROM note_links l WHERE l.source_note_id = n.id) OR EXISTS (SELECT 1 FROM note_links l WHERE l.target_note_id = n.id))',
    );
  } else if (f.hasLinks === 0) {
    where.push(
      '(NOT EXISTS (SELECT 1 FROM note_links l WHERE l.source_note_id = n.id) AND NOT EXISTS (SELECT 1 FROM note_links l WHERE l.target_note_id = n.id))',
    );
  }
  return { where, binds };
}

function innerOrder(sort) {
  if (sort === 'created') return 'n.created_at DESC, n.id ASC';
  return 'n.updated_at DESC, n.id ASC';
}
function outerOrder(sort) {
  if (sort === 'created') return 't.created_at DESC, t.id ASC';
  if (sort === 'updated') return 't.updated_at DESC, t.id ASC';
  return 't.score DESC, t.updated_at DESC, t.id ASC';
}

function cursorWhere(sort, cursor, prefix) {
  if (!cursor) return { sql: '', binds: [] };
  const p = `${prefix}.`;
  if (sort === 'created') {
    return { sql: `(${p}created_at < ? OR (${p}created_at = ? AND ${p}id > ?))`, binds: [cursor.c, cursor.c, cursor.i] };
  }
  if (sort === 'relevance' && cursor.s !== undefined) {
    return {
      sql: `(${p}score < ? OR (${p}score = ? AND (${p}updated_at < ? OR (${p}updated_at = ? AND ${p}id > ?))))`,
      binds: [cursor.s, cursor.s, cursor.u, cursor.u, cursor.i],
    };
  }
  return { sql: `(${p}updated_at < ? OR (${p}updated_at = ? AND ${p}id > ?))`, binds: [cursor.u, cursor.u, cursor.i] };
}

/**
 * 主入口。
 * opts: q / categoryIds[] / tagIds[] / kind[] / status[] / pinned / from / to / timeField
 *       hasLinks(0|1) / sort(relevance|updated|created) / cursor / limit(1..50) / withTotal
 * 返回 { results, total, nextCursor, hasMore, backend, sort, terms }
 */
export async function searchNotes(env, opts = {}) {
  const q = String(opts.q || '').slice(0, MAX_Q).trim();
  const size = Math.min(Math.max(Number(opts.limit) || 20, 1), 50);
  const sort = SEARCH_SORTS.includes(opts.sort) ? opts.sort : q ? 'relevance' : 'updated';
  const match = buildMatch(q);
  const cursor = decodeCursor(opts.cursor);
  const filters = filterClause(opts);

  if (!q) {
    const page = await listMode(env, { size, sort: sort === 'relevance' ? 'updated' : sort, filters, cursor, withTotal: opts.withTotal });
    return { ...page, sort: sort === 'relevance' ? 'updated' : sort, terms: [] };
  }

  const backend = (await ftsReady(env)) ? 'fts5' : 'like';
  let rows;
  let used = backend;
  if (backend === 'fts5') {
    try {
      rows = await runFts(env, { q, match, sort, size, filters, cursor });
    } catch (e) {
      // 表达式仍有语法风险 / FTS 表损坏：降级 LIKE，绝不让搜索 500
      console.error('[fts query]', e && e.message, match.expr);
      used = 'like';
      rows = await runLike(env, { q, sort, size, filters, cursor });
    }
  } else {
    rows = await runLike(env, { q, sort, size, filters, cursor });
  }

  const hasMore = rows.length > size;
  const page = rows.slice(0, size);
  const last = page[page.length - 1];
  const nextCursor = hasMore && last
    ? encodeCursor(
        sort === 'relevance'
          ? { s: last.score, u: last.updated_at, i: last.id }
          : sort === 'created'
            ? { c: last.created_at, i: last.id }
            : { u: last.updated_at, i: last.id },
      )
    : null;

  return {
    results: page.map((r) => decorate(r, match.terms)),
    total: opts.withTotal === false ? null : await countResults(env, { q, match, filters, backend: used }),
    nextCursor,
    hasMore,
    backend: used,
    sort,
    terms: match.terms,
  };
}

/** 无关键词：按筛选条件列笔记（分页，不返回正文） */
async function listMode(env, { size, sort, filters, cursor, withTotal }) {
  const baseWhere = [...filters.where];
  const baseBinds = [...filters.binds];

  const cur = cursorWhere(sort, cursor, 'n');
  const where = [...baseWhere, ...(cur.sql ? [cur.sql] : [])];
  const binds = [...baseBinds, ...cur.binds];
  binds.push(size + 1);

  const { results } = await env.DB.prepare(
    `SELECT n.id, n.title, n.excerpt, n.kind, n.status, n.pinned, n.word_count,
            n.created_at, n.updated_at, 0 AS score, '' AS snip
       FROM notes n
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      ORDER BY ${innerOrder(sort)}
      LIMIT ?`,
  )
    .bind(...binds)
    .all();

  const rows = results || [];
  const hasMore = rows.length > size;
  const page = rows.slice(0, size);
  const last = page[page.length - 1];

  let total = null;
  if (withTotal !== false) {
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS c FROM notes n ${baseWhere.length ? 'WHERE ' + baseWhere.join(' AND ') : ''}`,
    )
      .bind(...baseBinds)
      .first();
    total = Number(row?.c) || 0;
  }

  return {
    results: page.map((r) => decorate(r, [])),
    total,
    nextCursor:
      hasMore && last
        ? encodeCursor(sort === 'created' ? { c: last.created_at, i: last.id } : { u: last.updated_at, i: last.id })
        : null,
    hasMore,
    backend: 'none',
  };
}

async function runFts(env, { q, match, sort, size, filters, cursor }) {
  const cur = cursorWhere(sort, cursor, 't');
  const binds = [
    q, // score: 标题精确
    q, // score: 标题包含
    q, // snippet 定位
    match.expr,
    ...filters.binds,
    ...cur.binds,
  ];
  const sql = `SELECT * FROM (
      SELECT n.id, n.title, n.excerpt, n.kind, n.status, n.pinned, n.word_count,
             n.created_at, n.updated_at,
             ROUND(-bm25(notes_fts, 8.0, 1.0, 4.0, 3.0)
                   + CASE WHEN lower(n.title) = lower(?) THEN 100 ELSE 0 END
                   + CASE WHEN instr(lower(n.title), lower(?)) > 0 THEN 12 ELSE 0 END, 4) AS score,
             substr(notes_fts.body_plain, MAX(1, instr(lower(notes_fts.body_plain), lower(?)) - 45), 160) AS snip
        FROM notes_fts
        JOIN notes n ON n.id = notes_fts.note_id
       WHERE notes_fts MATCH ?${filters.where.length ? ' AND ' + filters.where.join(' AND ') : ''}
    ) t
    ${cur.sql ? 'WHERE ' + cur.sql : ''}
    ORDER BY ${outerOrder(sort)}
    LIMIT ?`;
  binds.push(size + 1);
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return (results || []).map((r) => ({ ...r, score: Number(r.score) || 0 }));
}

async function runLike(env, { q, sort, size, filters, cursor }) {
  const pat = likePattern(q);
  const cur = cursorWhere(sort, cursor, 't');
  const binds = [
    q, // score: 标题包含
    q, // score: 标题精确
    q, // score: 正文包含
    q, // snippet 定位
    q, // where: 标题
    q, // where: 正文
    pat, // where: 摘要 LIKE
    ...filters.binds,
    ...cur.binds,
  ];
  const sql = `SELECT * FROM (
      SELECT n.id, n.title, n.excerpt, n.kind, n.status, n.pinned, n.word_count,
             n.created_at, n.updated_at,
             (CASE WHEN instr(lower(n.title), lower(?)) > 0 THEN 3 ELSE 0 END
              + CASE WHEN lower(n.title) = lower(?) THEN 6 ELSE 0 END
              + CASE WHEN instr(lower(n.content), lower(?)) > 0 THEN 1 ELSE 0 END) AS score,
             substr(n.content, MAX(1, instr(lower(n.content), lower(?)) - 45), 160) AS snip
        FROM notes n
       WHERE (instr(lower(n.title), lower(?)) > 0
              OR instr(lower(n.content), lower(?)) > 0
              OR lower(n.excerpt) LIKE ? ESCAPE '\\')
         ${filters.where.length ? ' AND ' + filters.where.join(' AND ') : ''}
    ) t
    ${cur.sql ? 'WHERE ' + cur.sql : ''}
    ORDER BY ${outerOrder(sort)}
    LIMIT ?`;
  binds.push(size + 1);
  const { results } = await env.DB.prepare(sql).bind(...binds).all();
  return (results || []).map((r) => ({ ...r, score: Number(r.score) || 0 }));
}

async function countResults(env, { q, match, filters, backend }) {
  try {
    if (backend === 'fts5') {
      const row = await env.DB.prepare(
        `SELECT COUNT(*) AS c FROM notes_fts JOIN notes n ON n.id = notes_fts.note_id
          WHERE notes_fts MATCH ?${filters.where.length ? ' AND ' + filters.where.join(' AND ') : ''}`,
      )
        .bind(match.expr, ...filters.binds)
        .first();
      return Number(row?.c) || 0;
    }
    const pat = likePattern(q);
    const row = await env.DB.prepare(
      `SELECT COUNT(*) AS c FROM notes n
        WHERE (instr(lower(n.title), lower(?)) > 0 OR instr(lower(n.content), lower(?)) > 0
               OR lower(n.excerpt) LIKE ? ESCAPE '\\')
        ${filters.where.length ? ' AND ' + filters.where.join(' AND ') : ''}`,
    )
      .bind(q, q, pat, ...filters.binds)
      .first();
    return Number(row?.c) || 0;
  } catch {
    return null;
  }
}

function decorate(row, terms) {
  return {
    id: row.id,
    title: row.title,
    excerpt: row.excerpt || '',
    snippet: row.snip || '',
    kind: row.kind,
    status: row.status,
    pinned: Number(row.pinned) || 0,
    word_count: Number(row.word_count) || 0,
    created_at: row.created_at,
    updated_at: row.updated_at,
    score: Number(row.score) || 0,
    matched: terms,
  };
}
