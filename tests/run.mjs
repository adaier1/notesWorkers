/**
 * 端到端测试：跑在独立的本地 D1（.wrangler/test-state）上，不碰开发库。
 *
 *   node tests/run.mjs            # 全部
 *   node tests/run.mjs --keep     # 跑完不删测试库（排查用）
 *
 * 覆盖：迁移幂等 / 搜索（中英混排、特殊字符、筛选、分页、高亮）/ 关联（正反向、
 *       手动增删、自关联、失效链接、删除目标）/ 兼容性（旧 API、旧 MCP 工具、lean bootstrap）
 */
import { spawn, spawnSync } from 'node:child_process';

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PERSIST = path.join(ROOT, '.wrangler', 'test-state');
const PORT = Number(process.env.TEST_PORT || 8790);
const BASE = `http://127.0.0.1:${PORT}`;
const KEEP = process.argv.includes('--keep');

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, ok: !!cond, detail });
  console.log(`${cond ? '  ✓' : '  ✗'} ${name}${cond || !detail ? '' : ` — ${detail}`}`);
}
function section(title) {
  console.log(`\n${title}`);
}

function sh(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: true, ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} 失败：\n${r.stdout}\n${r.stderr}`);
  return r.stdout;
}

let cookie = '';
async function req(pathname, opts = {}) {
  const res = await fetch(BASE + pathname, {
    ...opts,
    headers: { 'content-type': 'application/json', cookie, ...(opts.headers || {}) },
  });
  const set = res.headers.getSetCookie?.() || [];
  if (set.length) cookie = set.map((c) => c.split(';')[0]).join('; ');
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data, headers: res.headers };
}

async function waitForServer(ms = 60000) {
  const until = Date.now() + ms;
  while (Date.now() < until) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return true;
    } catch {
      /* not ready */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('本地测试服务器启动超时');
}

/* ---------------------------------- 启动 ---------------------------------- */
console.log('准备独立的测试数据库…');
sh('npx', ['wrangler', 'd1', 'migrations', 'apply', 'notes-db', '--local', `--persist-to=${PERSIST}`, '--force']);

/* 目录不一定删得掉（Windows 上文件可能被占），所以先迁移再清空数据，保证每次从干净库开始 */
const resetSql = path.join(ROOT, '.wrangler', 'test-reset.sql');
fs.writeFileSync(
  resetSql,
  [
    'DELETE FROM note_links;',
    'DELETE FROM note_link_refs;',
    'DELETE FROM notes_fts;',
    'DELETE FROM notes;',
    'DELETE FROM note_categories;',
    'DELETE FROM note_tags;',
    'DELETE FROM tags;',
    'DELETE FROM categories;',
    'DELETE FROM nav_groups;',
    'DELETE FROM mcp_keys;',
    "DELETE FROM app_settings WHERE key IN ('mcp_key', 'mcp_keys_seeded');",
  ].join('\n'),
);
sh('npx', ['wrangler', 'd1', 'execute', 'notes-db', '--local', `--persist-to=${PERSIST}`, '--file', resetSql]);

const server = spawn(
  'npx',
  ['wrangler', 'dev', '--local', '--port', String(PORT), `--persist-to=${PERSIST}`],
  { cwd: ROOT, shell: true, env: { ...process.env, WRANGLER_SEND_METRICS: 'false' } },
);
server.stdout.on('data', () => {});
server.stderr.on('data', () => {});

let failed = 0;
try {
  await waitForServer();
  console.log(`测试服务已就绪：${BASE}`);

  await req('/api/login', { method: 'POST', body: JSON.stringify({ username: 'admin', password: 'admin123' }) });
  check('登录成功', !!cookie);

  /* ------------------------------ 数据准备 ------------------------------ */
  const boot0 = await req('/api/bootstrap?lean=1');
  const groupId = boot0.data.groups.find((g) => g.kind === 'category')?.id;
  const catRes = await req('/api/categories', { method: 'POST', body: JSON.stringify({ name: '技术', group_id: groupId }) });
  const catId = catRes.data.category.id;
  const tagA = (await req('/api/tags', { method: 'POST', body: JSON.stringify({ name: '检索' }) })).data.tag;
  const tagB = (await req('/api/tags', { method: 'POST', body: JSON.stringify({ name: '图谱' }) })).data.tag;

  const mk = async (body) => {
    const r = await req('/api/notes', { method: 'POST', body: JSON.stringify(body) });
    if (r.status !== 201) throw new Error('create failed: ' + JSON.stringify(r.data));
    return r.data.note;
  };

  const nSearch = await mk({
    title: '全文搜索设计',
    content: '## 结论\n中文全文搜索必须先分词，否则 unicode61 把整段当成一个词。\n我们采用逐字切分 + 短语查询，英文支持前缀 prefix。\n参考 [[FTS5 实验]]。',
    category_ids: [catId],
    tags: [tagA.id],
  });
  const nFts = await mk({
    title: 'FTS5 实验',
    content: 'trigram 对两字中文无效，unicode61 需要预切分。CJK tokenizer 与 English 混排要能搜到。',
    category_ids: [catId],
    tags: [tagA.id],
  });
  const nRel = await mk({
    title: '笔记关联方案',
    content: 'Stable IDs replace title matching. Backlinks come from note_links instead of scanning content.',
    category_ids: [catId],
    tags: [tagA.id, tagB.id],
    kind: 'idea',
  });
  const nOrphan = await mk({ title: '孤立笔记', content: '没有任何关联的随笔，用来测试孤立检测。' });
  // 早期 agent 的老写法：「（id `uuid`）」，必须也能解析成关联
  const nLegacy = await mk({
    title: '旧式 id 引用',
    content: `这段是老写法：（id \`${nFts.id}\`），应该和 [[标题]] 一样被识别成关联。`,
  });

  /* ------------------------------ 迁移幂等 ------------------------------ */
  section('迁移与索引');
  const re1 = await req('/api/admin/reindex?what=all&limit=500', { method: 'POST' });
  check('reindex 成功', re1.status === 200 && re1.data.fts_ready === true, JSON.stringify(re1.data));
  check('reindex 幂等（再跑一次数量不变）', (await req('/api/admin/reindex?what=all&limit=500', { method: 'POST' })).data.fts.total === re1.data.fts.total);
  const sqlFile = path.join(ROOT, '.wrangler', 'mig-check.sql');
  fs.writeFileSync(sqlFile, 'SELECT count(*) AS c, max(name) AS last FROM d1_migrations;');
  const migOut = sh('npx', ['wrangler', 'd1', 'execute', 'notes-db', '--local', `--persist-to=${PERSIST}`, '--json', '--file', sqlFile]);
  let migRows = {};
  try {
    const jsonStart = migOut.indexOf('[');
    migRows = JSON.parse(migOut.slice(jsonStart))[0].results[0];
  } catch {
    migRows = {};
  }
  check('迁移全部应用（0001-0006）', Number(migRows.c) >= 6 && /0006/.test(String(migRows.last)), JSON.stringify(migRows));

  /* -------------------------------- 搜索 -------------------------------- */
  section('全文搜索');
  const s = (qs) => req('/api/search?' + qs);

  const r1 = await s('q=' + encodeURIComponent('搜索'));
  check('中文关键词命中', r1.data.results.length === 1, JSON.stringify(r1.data.results.map((x) => x.title)));
  check('搜索结果有相关度分', typeof r1.data.results[0].score === 'number' && r1.data.results[0].score > 0);
  check('标题精确匹配排第一', r1.data.results[0].title === '全文搜索设计');
  check('返回匹配片段', !!r1.data.results[0].snippet && r1.data.results[0].snippet.length > 0);
  check('返回命中词表', (r1.data.terms || []).includes('搜索'));
  check('结果带分类与标签', r1.data.results[0].categories.length > 0 && r1.data.results[0].tags.length > 0);

  const r2 = await s('q=' + encodeURIComponent('分词 短语'));
  check('多关键词 AND', r2.data.results.length === 1 && r2.data.results[0].title === '全文搜索设计');

  const r3 = await s('q=unicode61');
  check('英文关键词命中两篇', r3.data.results.length === 2);

  const r4 = await s('q=' + encodeURIComponent('搜索 unicode61'));
  check('中英混排', r4.data.results.length >= 1 && r4.data.results[0].title === '全文搜索设计');

  const r5 = await s('q=prefix');
  check('英文前缀匹配', r5.data.results.length === 1 && r5.data.results[0].title === '全文搜索设计');

  const r6 = await s('q=' + encodeURIComponent('"中文全文"'));
  check('短语搜索', r6.data.results.length === 1);

  for (const bad of ['AND', 'OR "(*)', 'a:b', '-x', 'NEAR(a b)', '"', '*', '%_', '\\', '((((']) {
    const rb = await s('q=' + encodeURIComponent(bad));
    check(`特殊字符不报错：${bad}`, rb.status === 200 && Array.isArray(rb.data.results), `status=${rb.status}`);
  }

  const r7 = await s('q=');
  check('空查询返回列表模式', r7.status === 200 && r7.data.backend === 'none' && r7.data.results.length >= 5);

  const r8 = await s('q=' + encodeURIComponent('搜索') + '&tag=' + encodeURIComponent('图谱'));
  check('标签筛选生效', r8.data.results.length === 0, JSON.stringify(r8.data.results.map((x) => x.title)));

  const r9 = await s('q=&tag=' + encodeURIComponent('图谱'));
  check('空关键词 + 标签筛选', r9.data.results.length === 1 && r9.data.results[0].title === '笔记关联方案');

  const r10 = await s('q=' + encodeURIComponent('关联') + '&category=' + encodeURIComponent('技术'));
  check('分类筛选 + 关键词', r10.data.results.length === 1 && r10.data.results[0].title === '笔记关联方案');

  const r11 = await s('q=&type=idea');
  check('类型筛选', r11.data.results.every((x) => x.kind === 'idea') && r11.data.results.length >= 1);

  const r12 = await s('q=&has_links=1');
  check('仅有关联筛选', r12.data.results.length >= 2 && r12.data.results.every((x) => x.title !== '孤立笔记'));

  const p1 = await s('q=&limit=3');
  const p2 = await s('q=&limit=3&cursor=' + encodeURIComponent(p1.data.nextCursor));
  const idsP = [...p1.data.results, ...p2.data.results].map((x) => x.id);
  check('游标分页不重不漏（3+2=5 篇）', idsP.length === 5 && new Set(idsP).size === 5, JSON.stringify(idsP));
  check('分页 hasMore/nextCursor', p1.data.hasMore === true && !!p1.data.nextCursor && p2.data.hasMore === false);

  const q1 = await s('q=&limit=1');
  const q2 = await s('q=&limit=1&cursor=' + encodeURIComponent(q1.data.nextCursor));
  const q3 = await s('q=&limit=1&cursor=' + encodeURIComponent(q2.data.nextCursor));
  const idsQ = [q1, q2, q3].flatMap((x) => x.data.results.map((r) => r.id));
  check('逐条翻页三页不重复', idsQ.length === 3 && new Set(idsQ).size === 3, JSON.stringify(idsQ));

  const tooBig = await s('q=&limit=999');
  check('limit 上限生效（≤50）', tooBig.data.results.length <= 50);

  /* -------------------------------- 关联 -------------------------------- */
  section('笔记关联');
  const legacyLinks = await req(`/api/notes/${nLegacy.id}/links`);
  check('旧式（id `uuid`）也能解析成关联', legacyLinks.data.out.some((o) => o.note_id === nFts.id), JSON.stringify(legacyLinks.data.counts));

  const links1 = await req(`/api/notes/${nSearch.id}/links`);
  check('正文 [[标题]] 解析成 ID 关联', links1.data.out.some((o) => o.note_id === nFts.id), JSON.stringify(links1.data.counts));
  check('关联类型为 references', links1.data.out[0].relation === 'references' && links1.data.out[0].origin === 'wikilink');

  const back1 = await req(`/api/notes/${nFts.id}/links`);
  check('反向关联可取到', back1.data.back.some((b) => b.note_id === nSearch.id));
  check('反向关系标为 referenced_by', back1.data.back[0].reverse_relation === 'referenced_by');

  const stats = await req('/api/stats');
  check('统计：笔记数正确', stats.data.notes === 5, String(stats.data.notes));
  check('统计：孤立笔记数正确', stats.data.orphan_notes === 2, String(stats.data.orphan_notes));

  const orph = await req('/api/insights?kind=orphans');
  check('孤立笔记检测命中「孤立笔记」', orph.data.orphans.some((o) => o.id === nOrphan.id));

  const selfLink = await req('/api/links', { method: 'POST', body: JSON.stringify({ source: nSearch.id, target: nSearch.id }) });
  check('自关联被拒绝', selfLink.status === 400 && selfLink.data.error === 'self_link');

  const missLink = await req('/api/links', { method: 'POST', body: JSON.stringify({ source: nSearch.id, target: 'not-exist' }) });
  check('不存在的目标被拒绝', missLink.status === 400 && missLink.data.error === 'target_not_found');

  const man1 = await req('/api/links', { method: 'POST', body: JSON.stringify({ source: nRel.id, target: nOrphan.id, relation: 'supplements' }) });
  check('手动关联创建成功', man1.status === 201);
  const man2 = await req('/api/links', { method: 'POST', body: JSON.stringify({ source: nRel.id, target: nOrphan.id, relation: 'supplements' }) });
  const links2 = await req(`/api/notes/${nRel.id}/links`);
  check(
    '重复关联不产生重复记录',
    man2.status === 201 && links2.data.out.filter((o) => o.note_id === nOrphan.id).length === 1,
  );

  /* 改标题：ID 关联不丢 */
  await req(`/api/notes/${nFts.id}`, { method: 'PATCH', body: JSON.stringify({ title: 'FTS5 实验（改名）' }) });
  const links3 = await req(`/api/notes/${nSearch.id}/links`);
  check('目标改名后关联仍在', links3.data.out.some((o) => o.note_id === nFts.id));

  /* 失效链接：删掉目标 */
  await req(`/api/notes/${nFts.id}`, { method: 'DELETE' });
  const broken = await req('/api/insights?kind=broken');
  check('删除目标后能检测失效引用', broken.data.broken.some((b) => b.source_note_id === nSearch.id));

  const unl = await req(`/api/links?source=${nRel.id}&target=${nOrphan.id}&relation=supplements`, { method: 'DELETE' });
  check('删除关联成功', unl.status === 200 && Number(unl.data.removed) === 1);

  /* ------------------------------ 关联类型 ------------------------------ */
  section('关联类型（可增删）');
  const rt0 = await req('/api/relation-types');
  check('内置类型齐全', ['related', 'references', 'parent', 'child', 'derived_from', 'supplements'].every((k) => rt0.data.types.some((t) => t.key === k)));
  check('类型带使用计数', Number(rt0.data.types.find((t) => t.key === 'related').used) >= 0);

  const rtAdd = await req('/api/relation-types', { method: 'POST', body: JSON.stringify({ label: '对比', reverse_label: '被对比' }) });
  const rtKey = rtAdd.data.type && rtAdd.data.type.key;
  check('新增自定义类型', rtAdd.status === 201 && /^t_/.test(rtKey || ''), JSON.stringify(rtAdd.data));

  const rtDup = await req('/api/relation-types', { method: 'POST', body: JSON.stringify({ label: '对比' }) });
  check('同名类型被拒绝', rtDup.status === 400 && rtDup.data.error === 'duplicate_label');

  const cusLink = await req('/api/links', { method: 'POST', body: JSON.stringify({ source: nRel.id, target: nOrphan.id, relation: rtKey }) });
  check('可用自定义类型建关联', cusLink.status === 201);
  const cusLinks = await req(`/api/notes/${nRel.id}/links`);
  const cusEdge = cusLinks.data.out.find((o) => o.note_id === nOrphan.id && o.relation === rtKey);
  check('自定义类型的展示名来自表', cusEdge && cusEdge.relation_label === '对比', JSON.stringify(cusEdge));

  const rtDelUsed = await req(`/api/relation-types/${encodeURIComponent(rtKey)}`, { method: 'DELETE' });
  check('使用中的类型不能删', rtDelUsed.status === 400 && rtDelUsed.data.error === 'in_use' && rtDelUsed.data.count === 1);

  await req(`/api/links?source=${nRel.id}&target=${nOrphan.id}&relation=${encodeURIComponent(rtKey)}`, { method: 'DELETE' });
  const rtDel = await req(`/api/relation-types/${encodeURIComponent(rtKey)}`, { method: 'DELETE' });
  check('空闲后可以删掉自定义类型', rtDel.status === 200);

  const rtDelRelated = await req('/api/relation-types/related', { method: 'DELETE' });
  check('默认类型 related 不能删', rtDelRelated.status === 400 && rtDelRelated.data.error === 'protected');

  const bootRt = await req('/api/bootstrap?lean=1');
  check('bootstrap 带出关联类型', Array.isArray(bootRt.data.relation_types) && bootRt.data.relation_types.length >= 6);

  /* ------------------------------ 兼容性 ------------------------------ */
  section('兼容性');
  const boot1 = await req('/api/bootstrap');
  check('旧 bootstrap 仍带 content 字段', Object.prototype.hasOwnProperty.call(boot1.data.notes[0], 'content'));
  const boot2 = await req('/api/bootstrap?lean=1');
  check('lean bootstrap 不带 content', !Object.prototype.hasOwnProperty.call(boot2.data.notes[0], 'content'));

  const legacyList = await req('/api/notes');
  check('旧 /api/notes 可用且带正文', legacyList.status === 200 && !!legacyList.data.notes[0].content);

  const noteRes = await req(`/api/notes/${nSearch.id}`);
  check('旧 getNote 形状保留（id/title/content/tags/category_ids）',
    noteRes.data.note.id === nSearch.id && typeof noteRes.data.note.content === 'string' && Array.isArray(noteRes.data.note.tags));
  check('getNote 附带 links（新增字段，不破坏旧字段）', !!noteRes.data.note.links);

  /* MCP：旧工具行为 + 新工具存在 */
  const settings0 = await req('/api/settings');
  const key = settings0.data.mcp_key;
  check('首次打开设置自动播种一条默认密钥', Array.isArray(settings0.data.mcp_keys) && settings0.data.mcp_keys.length === 1 && settings0.data.mcp_keys[0].name === '默认设备', JSON.stringify(settings0.data.mcp_keys));
  const mcp = async (method, params, k = key) => {
    const res = await fetch(`${BASE}/mcp?key=${encodeURIComponent(k)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    });
    return res.json();
  };
  const tools = await mcp('tools/list', {});
  const names = tools.result.tools.map((t) => t.name);
  const OLD = ['create_note', 'search_notes', 'get_note', 'update_note', 'list_categories'];
  const NEW = [
    'search_notes_advanced', 'list_notes', 'list_tags', 'manage_tags', 'manage_categories',
    'link_notes', 'unlink_notes', 'get_backlinks', 'get_related_notes',
    'find_orphan_notes', 'find_broken_links', 'get_knowledge_stats', 'find_duplicate_notes',
  ];
  check('旧 MCP 工具全部保留', OLD.every((n) => names.includes(n)));
  check('新 MCP 工具全部注册', NEW.every((n) => names.includes(n)), names.join(','));

  const legacySearch = await mcp('tools/call', { name: 'search_notes', arguments: { query: '搜索' } });
  check('旧 search_notes 仍返回带 id 的文本', /id:/.test(legacySearch.result?.content?.[0]?.text || ''));

  const adv = await mcp('tools/call', { name: 'search_notes_advanced', arguments: { q: '搜索', limit: 3 } });
  check('search_notes_advanced 可用', !adv.result?.isError && /找到/.test(adv.result.content[0].text));

  const st = await mcp('tools/call', { name: 'get_knowledge_stats', arguments: {} });
  check('get_knowledge_stats 有真实数字', /笔记 \d+ 篇/.test(st.result?.content?.[0]?.text || '') && !/笔记 0 篇/.test(st.result.content[0].text));

  const badTool = await mcp('tools/call', { name: 'nope', arguments: {} });
  check('未知工具返回 JSON-RPC 错误', !!badTool.error);

  const noAuth = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  check('MCP 无 key 被拒绝', noAuth.status === 401);

  const badKey = await fetch(`${BASE}/mcp?key=not-a-real-key`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  check('MCP 错误 key 被拒绝', badKey.status === 401);

  /* 多设备密钥：每条独立创建 / 使用 / 重置 / 删除 */
  section('多 MCP 密钥');
  const mk1 = await req('/api/mcp-keys', {
    method: 'POST',
    body: JSON.stringify({ name: '笔记本 · Cursor' }),
  });
  const k1 = mk1.data.mcp_key;
  check('新建密钥成功并带独立地址', mk1.status === 201 && k1 && k1.name === '笔记本 · Cursor' && /\/mcp\?key=/.test(k1.mcp_url) && k1.key && k1.key !== key, JSON.stringify(mk1.data));
  const list2 = await req('/api/mcp-keys');
  check('列表返回两条密钥', list2.status === 200 && list2.data.keys.length === 2 && list2.data.keys.some((x) => x.id === k1.id), JSON.stringify(list2.data));

  const mkDup = await req('/api/mcp-keys', { method: 'POST', body: JSON.stringify({ name: '笔记本 · cursor' }) });
  check('同名密钥被拒绝', mkDup.status === 400 && mkDup.data.error === 'duplicate_name');

  const mkAuto = await req('/api/mcp-keys', { method: 'POST', body: JSON.stringify({}) });
  const k2 = mkAuto.data.mcp_key;
  check('不填名称自动起名', mkAuto.status === 201 && k2.name === '设备 1', JSON.stringify(mkAuto.data));

  check('新密钥可独立调用 MCP', (await mcp('tools/list', {}, k1.key)).result?.tools?.length >= 18);
  check('旧密钥不受新密钥影响', (await mcp('tools/list', {}, key)).result?.tools?.length >= 18);
  const bearerRes = await fetch(`${BASE}/mcp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${k1.key}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  });
  check('新密钥支持 Bearer 认证', bearerRes.status === 200);
  const listUsed = await req('/api/mcp-keys');
  const k1Used = listUsed.data.keys.find((x) => x.id === k1.id);
  check('MCP 调用后记录最近使用时间', !!k1Used.last_used_at, JSON.stringify(k1Used));

  const rot = await req(`/api/mcp-keys/${encodeURIComponent(k1.id)}/rotate`, { method: 'POST' });
  const k1New = rot.data.mcp_key;
  check('重置单条密钥返回新地址', rot.status === 200 && k1New.key && k1New.key !== k1.key && k1New.name === k1.name);
  const oldK1Status = await fetch(`${BASE}/mcp?key=${encodeURIComponent(k1.key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  });
  check('重置后该设备旧密钥立即失效', oldK1Status.status === 401);
  check('重置后新密钥可用', (await mcp('ping', {}, k1New.key)).result !== undefined);
  check('重置一台设备不影响其他设备', (await mcp('ping', {}, key)).result !== undefined && (await mcp('ping', {}, k2.key)).result !== undefined);

  const del = await req(`/api/mcp-keys/${encodeURIComponent(k1.id)}`, { method: 'DELETE' });
  check('删除单条密钥成功', del.status === 200 && del.data.ok === true);
  const delGoneStatus = await fetch(`${BASE}/mcp?key=${encodeURIComponent(k1New.key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
  });
  check('删除后该设备密钥失效', delGoneStatus.status === 401);
  check('删除后其余设备仍可用', (await mcp('ping', {}, key)).result !== undefined && (await mcp('ping', {}, k2.key)).result !== undefined);
  const delAgain = await req(`/api/mcp-keys/${encodeURIComponent(k1.id)}`, { method: 'DELETE' });
  check('删除不存在的密钥返回 404', delAgain.status === 404 && delAgain.data.error === 'not_found');

  cookie = '';
  const keysNoLogin = await req('/api/mcp-keys');
  check('密钥接口需要登录', keysNoLogin.status === 401);

  const noSession = await fetch(`${BASE}/api/search?q=x`);
  check('搜索接口需要登录', noSession.status === 401);
} catch (e) {
  failed += 1;
  console.error('\n测试执行出错：', e && e.message);
} finally {
  server.kill();
  await new Promise((r) => setTimeout(r, 1200));
  if (!KEEP) {
    try {
      sh('rm', ['-rf', PERSIST]);
    } catch {
      /* Windows 上偶尔被占用，留着也无妨 */
    }
  }
}

const total = results.length;
const pass = results.filter((r) => r.ok).length;
console.log(`\n${pass}/${total} 通过${failed ? '，执行中断' : ''}`);
process.exit(pass === total && !failed ? 0 : 1);
