/**
 * 笔记关联（稳定 ID）
 *
 * 设计要点：
 *   - 权威数据在 note_links，按笔记 id 关联，标题改了不会丢；
 *   - 正文里的 [[标题]] / [[标题|文字]] / [[id:uuid]] 只是「写入口」，
 *     保存时解析成 note_links，正文本身一个字符都不改；
 *   - 反向关系不存两行：A→B 存在时，查 B 的反链即可拿到 A；
 *   - related 在展示层按无向处理，其余（references / parent / child / derived_from / supplements）按方向；
 *   - 解析不到目标的引用写进 note_link_refs（resolved_note_id 为空），用于失效链接检测。
 */

export const RELATION_TYPES = [
  'related',
  'references',
  'parent',
  'child',
  'derived_from',
  'supplements',
];

/** 展示层需要反向呈现的类型：B 的 reverse 里显示为 A --reverse--> B */
export const RELATION_META = {
  related: { label: '相关', bidirectional: true },
  references: { label: '引用', bidirectional: false, reverse: 'referenced_by' },
  parent: { label: '上级主题', bidirectional: false, reverse: 'child' },
  child: { label: '子主题', bidirectional: false, reverse: 'parent' },
  derived_from: { label: '来源于', bidirectional: false, reverse: 'derived' },
  supplements: { label: '补充说明', bidirectional: false, reverse: 'supplemented_by' },
};

/* 关联类型已改成可维护的表（relation_types，见 migrations/0005）。
   下面这份内置清单只在「迁移还没跑」的库上兜底，保证老库不至于 500。 */
const DEFAULT_RELATION_TYPES = [
  { key: 'related', label: '相关', reverse_key: '', reverse_label: '相关', builtin: 1, sort: 0 },
  { key: 'references', label: '引用', reverse_key: 'referenced_by', reverse_label: '被引用', builtin: 1, sort: 1 },
  { key: 'parent', label: '上级主题', reverse_key: 'child', reverse_label: '子主题', builtin: 1, sort: 2 },
  { key: 'child', label: '子主题', reverse_key: 'parent', reverse_label: '上级主题', builtin: 1, sort: 3 },
  { key: 'derived_from', label: '来源于', reverse_key: 'derived', reverse_label: '衍生出', builtin: 1, sort: 4 },
  { key: 'supplements', label: '补充说明', reverse_key: 'supplemented_by', reverse_label: '被补充', builtin: 1, sort: 5 },
];

/**
 * 取全部关联类型（带「被多少条关联使用」的计数）。
 * 表不存在时退回内置清单，避免升级过程中接口报错。
 */
export async function listRelationTypes(env) {
  try {
    const { results } = await env.DB.prepare(
      `SELECT t.key, t.label, t.reverse_key, t.reverse_label, t.builtin, t.sort,
              (SELECT COUNT(*) FROM note_links l WHERE l.relation_type = t.key) AS used
         FROM relation_types t
        ORDER BY t.sort ASC, t.created_at ASC`,
    ).all();
    if (results && results.length) return results;
  } catch (e) {
    console.warn('[relation types] 表不可用，退回内置类型：', e && e.message);
  }
  return DEFAULT_RELATION_TYPES.map((t) => ({ ...t, used: 0 }));
}

export async function createRelationType(env, { label, reverse_label } = {}) {
  const name = String(label || '').trim().slice(0, 12);
  if (!name) return { error: 'label_required', message: '类型名称不能为空' };
  const types = await listRelationTypes(env);
  if (types.some((t) => t.label === name)) return { error: 'duplicate_label', message: `已经有一个叫「${name}」的类型` };

  const key = `t_${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
  const rev = String(reverse_label || '').trim().slice(0, 12) || name;
  const sort = types.reduce((m, t) => Math.max(m, Number(t.sort) || 0), -1) + 1;
  try {
    await env.DB.prepare(
      `INSERT INTO relation_types (key, label, reverse_key, reverse_label, builtin, sort, created_at)
       VALUES (?, ?, '', ?, 0, ?, ?)`,
    )
      .bind(key, name, rev, sort, new Date().toISOString())
      .run();
  } catch (e) {
    console.error('[create relation type]', e && e.message);
    return { error: 'unavailable', message: '关联类型表不可用，请先执行数据库迁移' };
  }
  const row = await env.DB.prepare('SELECT * FROM relation_types WHERE key = ?').bind(key).first();
  return { type: row };
}

export async function deleteRelationType(env, key) {
  const k = String(key || '').trim();
  if (!k) return { error: 'missing_key', message: '缺少类型 key' };
  if (k === 'related') return { error: 'protected', message: '「相关」是默认类型，不能删除' };

  let row = null;
  try {
    row = await env.DB.prepare('SELECT * FROM relation_types WHERE key = ?').bind(k).first();
  } catch (e) {
    return { error: 'unavailable', message: '关联类型表不可用，请先执行数据库迁移' };
  }
  if (!row) return { error: 'not_found', message: '这个类型已经不存在了' };

  const used = await env.DB.prepare('SELECT COUNT(*) AS n FROM note_links WHERE relation_type = ?').bind(k).first();
  const n = Number(used?.n || 0);
  if (n > 0) {
    return {
      error: 'in_use',
      count: n,
      message: `还有 ${n} 条关联在用「${row.label}」，先把它改成别的类型，再回来删。`,
    };
  }
  await env.DB.prepare('DELETE FROM relation_types WHERE key = ?').bind(k).run();
  return { ok: true, key: k };
}


const ID_REF_RE = /\[\[id[:：]\s*([0-9a-fA-F-]{8,40})\]\]/g;
/* 兼容早期 agent 的写法：正文里用「（id `uuid`）」标注关联（没有写成 [[标题]]）。
   前端一直能识别它，服务端也必须认，否则升级后这些老笔记的关联会「消失」。 */
const LEGACY_ID_REF_RE = /[（(]\s*id[：:]?\s*`?([0-9a-fA-F][0-9a-fA-F-]{7,40})`?\s*[）)]/g;
const WIKI_RE = /\[\[([^\[\]|\n]{1,200})(?:\|([^\[\]\n]{1,200}))?\]\]/g;

export function normTitle(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

/** 正文 → 引用列表（代码块 / 行内代码里的不算） */
export function parseRefs(content) {
  const text = String(content || '');
  const noFences = text.replace(/```[\s\S]*?```/g, ' ');
  const clean = noFences.replace(/`[^`\n]*`/g, ' ');
  const out = [];
  const seen = new Set();

  let m;
  ID_REF_RE.lastIndex = 0;
  while ((m = ID_REF_RE.exec(text))) {
    const id = m[1].trim();
    const key = `id:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: 'id', id, title: '', label: '' });
  }

  // 旧式写法里的 id 包在行内代码里（`uuid`），所以要在「只去围栏、保留行内代码」的文本上扫
  LEGACY_ID_REF_RE.lastIndex = 0;
  while ((m = LEGACY_ID_REF_RE.exec(noFences))) {
    const id = m[1].trim();
    const key = `id:${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: 'id', id, title: '', label: '' });
  }

  WIKI_RE.lastIndex = 0;
  while ((m = WIKI_RE.exec(clean))) {
    const title = m[1].trim();
    if (!title) continue;
    if (/^id[:：]\s*[0-9a-fA-F-]{8,40}$/.test(title)) continue; // 已按 id 处理
    const label = (m[2] || '').trim();
    const key = `t:${normTitle(title)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: 'title', id: null, title, label });
  }
  return out.slice(0, 60);
}

/** 标题 → { id, title, updated_at }；同名取最近更新的（与前端旧规则一致） */
export async function titleIndex(env) {
  const { results } = await env.DB.prepare(
    'SELECT id, title, updated_at FROM notes ORDER BY updated_at DESC, id ASC',
  ).all();
  const map = new Map();
  (results || []).forEach((n) => {
    const key = normTitle(n.title);
    if (!key || map.has(key)) return;
    map.set(key, n);
  });
  return map;
}

/** 重建一篇笔记的「正文引用」：note_links(origin=wikilink) + note_link_refs，幂等 */
export async function syncNoteLinks(env, noteId) {
  const note = await env.DB.prepare('SELECT id, content FROM notes WHERE id = ?').bind(noteId).first();
  if (!note) return { linked: 0, unresolved: 0 };

  const refs = parseRefs(note.content);
  const index = await titleIndex(env);
  const ts = new Date().toISOString();

  const stmts = [env.DB.prepare("DELETE FROM note_links WHERE source_note_id = ? AND origin = 'wikilink'").bind(noteId)];
  stmts.push(env.DB.prepare('DELETE FROM note_link_refs WHERE source_note_id = ?').bind(noteId));

  let linked = 0;
  let unresolved = 0;
  const seenTargets = new Set();

  for (const ref of refs) {
    let target = null;
    if (ref.kind === 'id') {
      const row = await env.DB.prepare('SELECT id FROM notes WHERE id = ?').bind(ref.id).first();
      if (row) target = { id: row.id };
    } else {
      const hit = index.get(normTitle(ref.title));
      if (hit) target = { id: hit.id };
    }
    const resolved = target && target.id !== noteId ? target.id : null;

    if (resolved && !seenTargets.has(resolved) && linked < 40) {
      seenTargets.add(resolved);
      linked += 1;
      stmts.push(
        env.DB.prepare(
          `INSERT INTO note_links (id, source_note_id, target_note_id, relation_type, origin, label, created_at, updated_at)
           VALUES (?, ?, ?, 'references', 'wikilink', ?, ?, ?)
           ON CONFLICT(source_note_id, target_note_id, relation_type) DO UPDATE SET
             label = excluded.label, updated_at = excluded.updated_at`,
        ).bind(crypto.randomUUID(), noteId, resolved, ref.label || '', ts, ts),
      );
    }

    const rawTitle = ref.kind === 'id' ? `id:${ref.id}` : ref.title;
    if (!resolved) unresolved += 1;
    stmts.push(
      env.DB.prepare(
        `INSERT INTO note_link_refs (source_note_id, raw_title, resolved_note_id, updated_at)
         VALUES (?, ?, ?, ?)
         ON CONFLICT(source_note_id, raw_title) DO UPDATE SET
           resolved_note_id = excluded.resolved_note_id, updated_at = excluded.updated_at`,
      ).bind(noteId, rawTitle, resolved, ts),
    );
  }

  // D1 单次 batch 有上限，分批执行
  for (let i = 0; i < stmts.length; i += 50) {
    await env.DB.batch(stmts.slice(i, i + 50));
  }
  return { linked, unresolved };
}

/** 手动关联 / Agent 关联：校验两端存在、禁自关联、按 (source,target,type) 幂等 */
export async function linkNotes(env, { source, target, relation = 'related', label = '' }) {
  const types = await listRelationTypes(env);
  const allowed = new Set(types.map((t) => t.key));
  const asked = String(relation || '').trim();
  const rel = allowed.has(asked) ? asked : 'related';
  const src = String(source || '').trim();
  const dst = String(target || '').trim();
  if (!src || !dst) return { error: 'missing_ids', message: 'source 与 target 都必填' };
  if (src === dst) return { error: 'self_link', message: '不能关联到自己' };

  const rows = await env.DB.prepare('SELECT id FROM notes WHERE id IN (?, ?)').bind(src, dst).all();
  const found = new Set((rows.results || []).map((r) => r.id));
  if (!found.has(src)) return { error: 'source_not_found', message: `没有找到来源笔记 ${src}` };
  if (!found.has(dst)) return { error: 'target_not_found', message: `没有找到目标笔记 ${dst}` };

  const ts = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO note_links (id, source_note_id, target_note_id, relation_type, origin, label, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'manual', ?, ?, ?)
     ON CONFLICT(source_note_id, target_note_id, relation_type) DO UPDATE SET
       label = excluded.label, updated_at = excluded.updated_at`,
  )
    .bind(crypto.randomUUID(), src, dst, rel, String(label || '').slice(0, 200), ts, ts)
    .run();
  return { ok: true, source: src, target: dst, relation: rel };
}

export async function unlinkNotes(env, { source, target, relation }) {
  const src = String(source || '').trim();
  const dst = String(target || '').trim();
  if (!src || !dst) return { error: 'missing_ids', message: 'source 与 target 都必填' };
  const rel = relation ? String(relation).trim() : null;
  const sql = rel
    ? 'DELETE FROM note_links WHERE source_note_id = ? AND target_note_id = ? AND relation_type = ?'
    : 'DELETE FROM note_links WHERE source_note_id = ? AND target_note_id = ?';
  const stmt = rel ? env.DB.prepare(sql).bind(src, dst, rel) : env.DB.prepare(sql).bind(src, dst);
  const res = await stmt.run();
  return { ok: true, removed: res?.meta?.changes ?? null };
}

/** 删除笔记时的清理：删掉它作为来源的关联；指向它的关联保留，交给失效链接检测 */
export async function detachNote(env, noteId) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM note_links WHERE source_note_id = ?').bind(noteId),
    env.DB.prepare('UPDATE note_link_refs SET resolved_note_id = NULL WHERE source_note_id = ?').bind(noteId),
    env.DB.prepare('DELETE FROM note_link_refs WHERE source_note_id = ?').bind(noteId),
    env.DB.prepare('UPDATE note_link_refs SET resolved_note_id = NULL WHERE resolved_note_id = ?').bind(noteId),
  ]);
}

/** 批量取「卡片需要的轻量信息」 */
async function noteBriefs(env, ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return new Map();
  const out = new Map();
  for (let i = 0; i < list.length; i += 40) {
    const chunk = list.slice(i, i + 40);
    const { results } = await env.DB.prepare(
      `SELECT id, title, excerpt, kind, status, updated_at FROM notes WHERE id IN (${chunk.map(() => '?').join(',')})`,
    )
      .bind(...chunk)
      .all();
    (results || []).forEach((r) => out.set(r.id, r));
  }
  // 分类名一起带出来，前端卡片不用再查
  try {
    const { results } = await env.DB.prepare(
      `SELECT nc.note_id, c.name FROM note_categories nc JOIN categories c ON c.id = nc.category_id
        WHERE nc.note_id IN (${list.map(() => '?').join(',')}) ORDER BY nc.sort`,
    )
      .bind(...list)
      .all();
    const byNote = new Map();
    (results || []).forEach((r) => {
      if (!byNote.has(r.note_id)) byNote.set(r.note_id, []);
      byNote.get(r.note_id).push(r.name);
    });
    byNote.forEach((names, id) => {
      const n = out.get(id);
      if (n) n.category_names = names;
    });
  } catch {
    /* 分类查询失败不影响主流程 */
  }
  return out;
}

/** 一篇笔记的全部关联：out 出边、back 入边、refs 未解析引用 */
export async function getNoteLinks(env, noteId) {
  const [{ results: outs }, { results: ins }, { results: refsRaw }, types] = await Promise.all([
    env.DB.prepare('SELECT * FROM note_links WHERE source_note_id = ? ORDER BY relation_type, created_at').bind(noteId).all(),
    env.DB.prepare('SELECT * FROM note_links WHERE target_note_id = ? ORDER BY relation_type, created_at').bind(noteId).all(),
    env.DB.prepare('SELECT raw_title, resolved_note_id FROM note_link_refs WHERE source_note_id = ?').bind(noteId).all(),
    listRelationTypes(env),
  ]);
  const typeMap = new Map((types || []).map((t) => [t.key, t]));

  const briefs = await noteBriefs(
    env,
    [...(outs || []).map((r) => r.target_note_id), ...(ins || []).map((r) => r.source_note_id)],
  );

  const shape = (row, otherId, direction) => {
    const n = briefs.get(otherId) || { id: otherId, title: '（笔记已删除）' };
    return {
      id: row.id,
      note_id: otherId,
      note: n,
      relation: row.relation_type,
      relation_label: typeMap.get(row.relation_type)?.label || RELATION_META[row.relation_type]?.label || row.relation_type,
      origin: row.origin,
      label: row.label || '',
      direction,
      created_at: row.created_at,
    };
  };

  const out = (outs || []).map((r) => shape(r, r.target_note_id, 'out')).filter((r) => r.note.title !== undefined);
  const back = (ins || []).map((r) => {
    const item = shape(r, r.source_note_id, 'in');
    const meta = RELATION_META[r.relation_type];
    const t = typeMap.get(r.relation_type);
    item.reverse_relation = t?.reverse_key || meta?.reverse || r.relation_type;
    item.reverse_label = t?.reverse_label || RELATION_META[item.reverse_relation]?.label || item.reverse_relation;
    return item;
  });

  const linkedTitles = new Set((refsRaw || []).filter((r) => r.resolved_note_id).map((r) => normTitle(r.raw_title)));
  const broken = (refsRaw || [])
    .filter((r) => !r.resolved_note_id)
    .map((r) => ({ raw_title: r.raw_title, resolved_note_id: null }))
    .filter((r) => !linkedTitles.has(normTitle(r.raw_title)));

  return {
    out,
    back,
    broken,
    counts: { out: out.length, back: back.length, broken: broken.length },
  };
}

/** 局部图谱：从一篇笔记出发，depth 1–2，节点数有上限 */
export async function noteGraph(env, { id, depth = 1, limit = 40 } = {}) {
  const start = String(id || '').trim();
  const maxDepth = Math.min(Math.max(Number(depth) || 1, 1), 2);
  const maxNodes = Math.min(Math.max(Number(limit) || 40, 2), 80);

  const seed = await env.DB.prepare('SELECT id, title, kind FROM notes WHERE id = ?').bind(start).first();
  if (!seed) return { error: 'not_found', message: '没有找到这篇笔记' };

  const nodes = new Map([[seed.id, { ...seed, depth: 0 }]]);
  const edges = new Map();
  let frontier = [seed.id];

  for (let d = 1; d <= maxDepth && frontier.length; d += 1) {
    const marks = frontier.map(() => '?').join(',');
    const { results } = await env.DB.prepare(
      `SELECT l.id, l.source_note_id, l.target_note_id, l.relation_type, l.origin,
              sn.title AS source_title, tn.title AS target_title, sn.kind AS source_kind, tn.kind AS target_kind
         FROM note_links l
         JOIN notes sn ON sn.id = l.source_note_id
         JOIN notes tn ON tn.id = l.target_note_id
        WHERE l.source_note_id IN (${marks}) OR l.target_note_id IN (${marks})
        LIMIT 200`,
    )
      .bind(...frontier, ...frontier)
      .all();

    const next = [];
    for (const e of results || []) {
      if (nodes.size >= maxNodes) break;
      edges.set(e.id, {
        id: e.id,
        source: e.source_note_id,
        target: e.target_note_id,
        relation: e.relation_type,
        origin: e.origin,
      });
      for (const [nid, title, kind] of [
        [e.source_note_id, e.source_title, e.source_kind],
        [e.target_note_id, e.target_title, e.target_kind],
      ]) {
        if (!nodes.has(nid) && nodes.size < maxNodes) {
          nodes.set(nid, { id: nid, title, kind, depth: d });
          next.push(nid);
        }
      }
    }
    frontier = next;
  }

  const degree = { in: 0, out: 0 };
  const nodeList = [...nodes.values()].map((n) => ({ ...n, degree: 0 }));
  nodeList.forEach((n) => {
    [...edges.values()].forEach((e) => {
      if (e.source === n.id) n.degree += 1;
      if (e.target === n.id) n.degree += 1;
    });
  });
  if (edges.size) {
    [...edges.values()].forEach((e) => {
      if (e.source === seed.id) degree.out += 1;
      if (e.target === seed.id) degree.in += 1;
    });
  }

  return {
    root: seed.id,
    nodes: nodeList,
    edges: [...edges.values()],
    truncated: nodes.size >= maxNodes,
    degree,
  };
}

/** 知识库统计（全部服务端算，前端不加载全库） */
export async function knowledgeStats(env) {
  const one = async (sql, ...binds) => {
    try {
      const r = await env.DB.prepare(sql).bind(...binds).first();
      return r || {};
    } catch {
      return {};
    }
  };

  const totals = await one(
    `SELECT (SELECT COUNT(*) FROM notes) AS notes,
            (SELECT COUNT(*) FROM note_links) AS links,
            (SELECT COUNT(*) FROM notes WHERE pinned = 1) AS pinned,
            (SELECT COUNT(*) FROM notes WHERE status = 'archived') AS archived,
            (SELECT COUNT(*) FROM tags) AS tags,
            (SELECT COUNT(*) FROM categories) AS categories`,
  );

  const linked = await one(
    `SELECT COUNT(*) AS c FROM notes n
      WHERE EXISTS (SELECT 1 FROM note_links l WHERE l.source_note_id = n.id)
         OR EXISTS (SELECT 1 FROM note_links l WHERE l.target_note_id = n.id)`,
  );

  const orphans = await one(
    `SELECT COUNT(*) AS c FROM notes n
      WHERE NOT EXISTS (SELECT 1 FROM note_links l WHERE l.source_note_id = n.id)
        AND NOT EXISTS (SELECT 1 FROM note_links l WHERE l.target_note_id = n.id)`,
  );

  const broken = await one(
    `SELECT COUNT(*) AS c FROM note_link_refs r
      WHERE r.resolved_note_id IS NULL
         OR NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = r.resolved_note_id)`,
  );

  let topReferenced = [];
  let topTags = [];
  try {
    const r = await env.DB.prepare(
      `SELECT n.id, n.title, COUNT(*) AS c FROM note_links l JOIN notes n ON n.id = l.target_note_id
        GROUP BY l.target_note_id ORDER BY c DESC, n.updated_at DESC LIMIT 5`,
    ).all();
    topReferenced = r.results || [];
  } catch {
    topReferenced = [];
  }
  try {
    const r = await env.DB.prepare(
      `SELECT t.id, t.name, COUNT(nt.note_id) AS c FROM note_tags nt JOIN tags t ON t.id = nt.tag_id
        GROUP BY nt.tag_id ORDER BY c DESC, t.name LIMIT 5`,
    ).all();
    topTags = r.results || [];
  } catch {
    topTags = [];
  }

  const noteCount = Number(totals.notes) || 0;
  const linkCount = Number(totals.links) || 0;
  return {
    notes: noteCount,
    links: linkCount,
    tags: Number(totals.tags) || 0,
    categories: Number(totals.categories) || 0,
    pinned: Number(totals.pinned) || 0,
    archived: Number(totals.archived) || 0,
    linked_notes: Number(linked.c) || 0,
    orphan_notes: Number(orphans.c) || 0,
    broken_refs: Number(broken.c) || 0,
    avg_degree: noteCount ? Number((linkCount / noteCount).toFixed(2)) : 0,
    top_referenced: topReferenced,
    top_tags: topTags,
  };
}

export async function findOrphanNotes(env, { limit = 50 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const { results } = await env.DB.prepare(
    `SELECT n.id, n.title, n.updated_at FROM notes n
      WHERE NOT EXISTS (SELECT 1 FROM note_links l WHERE l.source_note_id = n.id)
        AND NOT EXISTS (SELECT 1 FROM note_links l WHERE l.target_note_id = n.id)
      ORDER BY n.updated_at DESC LIMIT ?`,
  )
    .bind(size)
    .all();
  return results || [];
}

export async function findBrokenLinks(env, { limit = 50 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const { results } = await env.DB.prepare(
    `SELECT r.source_note_id, n.title AS source_title, r.raw_title, r.resolved_note_id
       FROM note_link_refs r LEFT JOIN notes n ON n.id = r.source_note_id
      WHERE r.resolved_note_id IS NULL
         OR NOT EXISTS (SELECT 1 FROM notes t WHERE t.id = r.resolved_note_id)
      ORDER BY r.updated_at DESC LIMIT ?`,
  )
    .bind(size)
    .all();
  return results || [];
}

/** 重复笔记：标题相同（忽略大小写/空白）或原文链接相同 */
export async function findDuplicateNotes(env, { limit = 50 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const byTitle = await env.DB.prepare(
    `SELECT lower(trim(title)) AS k, COUNT(*) AS c, GROUP_CONCAT(id) AS ids
       FROM notes GROUP BY k HAVING c > 1 ORDER BY c DESC LIMIT ?`,
  )
    .bind(size)
    .all();
  const byUrl = await env.DB.prepare(
    `SELECT source_url AS k, COUNT(*) AS c, GROUP_CONCAT(id) AS ids
       FROM notes WHERE source_url <> '' GROUP BY source_url HAVING c > 1 ORDER BY c DESC LIMIT ?`,
  )
    .bind(size)
    .all();
  const shape = (rows, type) =>
    (rows.results || []).map((r) => ({ type, key: r.k, count: Number(r.c) || 0, note_ids: String(r.ids || '').split(',') }));
  return { by_title: shape(byTitle, 'title'), by_url: shape(byUrl, 'url') };
}

/** 找出重复的关联记录（理论上 UNIQUE 已挡住，这里做兜底清理） */
export async function dedupeLinks(env) {
  const { results } = await env.DB.prepare(
    `SELECT source_note_id, target_note_id, relation_type, COUNT(*) AS c, MIN(rowid) AS keep
       FROM note_links GROUP BY source_note_id, target_note_id, relation_type HAVING c > 1`,
  ).all();
  let removed = 0;
  for (const r of results || []) {
    const res = await env.DB.prepare(
      `DELETE FROM note_links
        WHERE source_note_id = ? AND target_note_id = ? AND relation_type = ? AND rowid <> ?`,
    )
      .bind(r.source_note_id, r.target_note_id, r.relation_type, r.keep)
      .run();
    removed += Number(res?.meta?.changes) || 0;
  }
  // 指向已删除笔记的行（source 已不存在）也一并清掉
  const res2 = await env.DB.prepare(
    'DELETE FROM note_links WHERE NOT EXISTS (SELECT 1 FROM notes n WHERE n.id = note_links.source_note_id)',
  ).run();
  removed += Number(res2?.meta?.changes) || 0;
  return { candidates: (results || []).length, removed };
}

/** 某篇笔记的关联计数（列表卡片用） */
export async function linkCountsFor(env, ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  const map = new Map();
  if (!list.length) return map;
  try {
    const { results } = await env.DB.prepare(
      `SELECT id,
              (SELECT COUNT(*) FROM note_links l WHERE l.source_note_id = id) AS out_c,
              (SELECT COUNT(*) FROM note_links l WHERE l.target_note_id = id) AS back_c
         FROM notes WHERE id IN (${list.map(() => '?').join(',')})`,
    )
      .bind(...list)
      .all();
    (results || []).forEach((r) => map.set(r.id, { out: Number(r.out_c) || 0, back: Number(r.back_c) || 0 }));
  } catch {
    /* ignore */
  }
  return map;
}

/** 全量重建 [[标题]] → note_links（迁移后跑一次，幂等） */
export async function rebuildAllLinks(env, { offset = 0, limit = 200 } = {}) {
  const size = Math.min(Math.max(Number(limit) || 200, 1), 500);
  const start = Math.max(Number(offset) || 0, 0);
  const { results } = await env.DB.prepare('SELECT id FROM notes ORDER BY created_at ASC LIMIT ? OFFSET ?')
    .bind(size, start)
    .all();
  let resolved = 0;
  let unresolved = 0;
  for (const row of results || []) {
    const r = await syncNoteLinks(env, row.id);
    resolved += r.linked;
    unresolved += r.unresolved;
  }
  const total = await env.DB.prepare('SELECT COUNT(*) AS c FROM notes').first();
  return { done: (results || []).length, offset: start, total: Number(total?.c) || 0, resolved, unresolved };
}

/** 标签改名 / 删除后，重算受影响笔记的 FTS（标签名进了索引，需要刷新） */
export async function notesUsingTag(env, tagId, limit = 200) {
  const { results } = await env.DB.prepare('SELECT note_id FROM note_tags WHERE tag_id = ? LIMIT ?')
    .bind(tagId, limit)
    .all();
  return (results || []).map((r) => r.note_id);
}

/** 分类改名 / 删除后，重算受影响笔记的 FTS */
export async function notesUsingCategory(env, categoryId, limit = 200) {
  const { results } = await env.DB.prepare('SELECT note_id FROM note_categories WHERE category_id = ? LIMIT ?')
    .bind(categoryId, limit)
    .all();
  return (results || []).map((r) => r.note_id);
}
