/**
 * 性能测试：真实本地 D1（独立 test-state），真实 HTTP 查询路径。
 *
 *   node tests/perf.mjs            # 100 / 1000 / 5000 / 10000 四档
 *   node tests/perf.mjs 1000 5000  # 只跑指定档位
 *
 * 结果写入 docs/perf.json，并打印 markdown 表格，供 docs/PERF.md 引用。
 * 注意：这是本地 miniflare + 本机磁盘，不代表生产 D1 的网络延迟；只用来观察
 *       「查询是否随数据量劣化」和「有没有全表扫描 / N+1」。
 */
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { segment, stripMarkdown } from '../src/search.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PERSIST = path.join(ROOT, '.wrangler', 'perf-state');
const PORT = Number(process.env.PERF_PORT || 8791);
const BASE = `http://127.0.0.1:${PORT}`;
const SIZES = process.argv.slice(2).map(Number).filter(Boolean);
const TARGETS = SIZES.length ? SIZES : [100, 1000, 5000, 10000];

function sh(cmd, args, retry = 1) {
  const env = { ...process.env, NO_UPDATE_NOTIFIER: '1', WRANGLER_SEND_METRICS: 'false', CI: '1' };
  for (let attempt = 0; attempt <= retry; attempt += 1) {
    const r = spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: true, maxBuffer: 1024 * 1024 * 64, env });
    if (r.status === 0) return r.stdout;
    if (attempt === retry) throw new Error(`${cmd} ${args.join(' ')}\n${r.stdout}\n${r.stderr}`);
    console.log('  （命令失败，重试一次）');
  }
  return '';
}
function q(s) {
  return `'${String(s).replace(/'/g, "''")}'`;
}

const FILLER = [
  '这个笔记记录了本地推理工具的选型过程，对比了 Vulkan 与 CUDA 两条路线。',
  '服务端搜索需要处理中文分词，否则默认分词器会把整段中文当成一个词。',
  '知识图谱要按需展开，不能一次渲染整个库的节点。',
  'SQLite 的 FTS5 支持短语查询与前缀匹配，适合个人知识库。',
  'The quick brown fox jumps over the lazy dog. Search relevance matters.',
  'D1 的 migration 必须可重复执行，避免部署时卡住。',
  '关联笔记按稳定 ID 存储，标题改动不会丢关系。',
  '标签与分类在列表页做筛选时要走索引，不能全表 LIKE。',
];

function noteRow(i) {
  const id = `perf-${String(i).padStart(6, '0')}`;
  const title = i % 7 === 0 ? `性能测试笔记 ${i} 全文搜索` : `性能测试笔记 ${i} 本地推理与知识图谱`;
  const parts = [];
  for (let k = 0; k < 6; k += 1) parts.push(FILLER[(i + k) % FILLER.length]);
  const content = `## 摘要\n${parts.join('\n')}\n\n## 细节\n性能测试样本 ${i}，关键词：搜索、分词、图谱、Vulkan。`;
  const plain = stripMarkdown(content);
  const ts = new Date(Date.UTC(2026, 0, 1) + i * 60000).toISOString();
  const kind = i % 10 === 0 ? 'idea' : 'doc';
  return { id, title, content, plain, ts, kind, wc: content.replace(/\s/g, '').length };
}

function writeSeedFile(file, rows, links) {
  const stmts = [];
  for (const r of rows) {
    stmts.push(
      `INSERT INTO notes (id,title,content,excerpt,category_id,tags,kind,status,pinned,word_count,created_at,updated_at,source_url) VALUES (${q(
        r.id,
      )},${q(r.title)},${q(r.content)},${q(r.plain.slice(0, 180))},NULL,'[]',${q(r.kind)},'active',0,${r.wc},${q(r.ts)},${q(r.ts)},'');`,
    );
    stmts.push(
      `INSERT INTO notes_fts (note_id,title,body,tags,cats,body_plain) VALUES (${q(r.id)},${q(
        segment(r.title),
      )},${q(segment(r.plain))},'','',${q(r.plain.slice(0, 4000))});`,
    );
  }
  for (const l of links) {
    stmts.push(
      `INSERT OR IGNORE INTO note_links (id,source_note_id,target_note_id,relation_type,origin,label,created_at,updated_at) VALUES (${q(
        `pl-${l.a}-${l.b}`,
      )},${q(l.a)},${q(l.b)},'references','wikilink','',${q(l.ts)},${q(l.ts)});`,
    );
  }
  fs.writeFileSync(file, stmts.join('\n'));
  return stmts.length;
}

async function req(pathname) {
  const t0 = performance.now();
  const res = await fetch(BASE + pathname, { headers: { cookie } });
  const text = await res.text();
  const ms = performance.now() - t0;
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { ms, status: res.status, data };
}

let cookie = '';
async function login() {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'admin', password: 'admin123' }),
  });
  const set = res.headers.getSetCookie?.() || [];
  cookie = set.map((c) => c.split(';')[0]).join('; ');
}

function stats(list) {
  const arr = [...list].sort((a, b) => a - b);
  const at = (p) => arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))] || 0;
  return {
    n: arr.length,
    p50: +at(50).toFixed(1),
    p95: +at(95).toFixed(1),
    max: +Math.max(...arr).toFixed(1),
    avg: +(arr.reduce((a, b) => a + b, 0) / arr.length).toFixed(1),
  };
}

async function measure(label, pathname, rounds = 10) {
  const times = [];
  let last = null;
  for (let i = 0; i < rounds; i += 1) {
    let r;
    try {
      r = await req(pathname);
    } catch {
      await new Promise((res) => setTimeout(res, 300));
      r = await req(pathname); // 重试一次，避开 miniflare 偶发 ECONNRESET
    }
    times.push(r.ms);
    last = r;
    await new Promise((res) => setTimeout(res, 8));
  }
  const s = stats(times);
  const count = Array.isArray(last.data.results) ? last.data.results.length : undefined;
  console.log(`  ${label.padEnd(26)} p50 ${String(s.p50).padStart(6)}ms  p95 ${String(s.p95).padStart(6)}ms  rows ${count ?? '-'}`);
  return { label, ...s, rows: count, backend: last.data.backend };
}

/* ---------------------------------- 启动 ---------------------------------- */
console.log('准备性能测试库…');
sh('npx', ['wrangler', 'd1', 'migrations', 'apply', 'notes-db', '--local', `--persist-to=${PERSIST}`, '--force']);
const reset = path.join(ROOT, '.wrangler', 'perf-reset.sql');
fs.writeFileSync(
  reset,
  'DELETE FROM note_links;DELETE FROM note_link_refs;DELETE FROM notes_fts;DELETE FROM notes;DELETE FROM note_categories;DELETE FROM note_tags;DELETE FROM tags;DELETE FROM categories;DELETE FROM nav_groups;',
);
sh('npx', ['wrangler', 'd1', 'execute', 'notes-db', '--local', `--persist-to=${PERSIST}`, '--file', reset]);

const server = spawn(
  'npx',
  ['wrangler', 'dev', '--local', '--port', String(PORT), `--persist-to=${PERSIST}`, '--var', 'SEARCH_RATE_LIMIT:1000000'],
  {
  cwd: ROOT,
  shell: true,
  env: { ...process.env, WRANGLER_SEND_METRICS: 'false' },
});
server.stdout.on('data', () => {});
server.stderr.on('data', () => {});

const waitFor = async () => {
  for (let i = 0; i < 120; i += 1) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {
      /* not ready */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('服务启动超时');
};

const out = [];
try {
  await waitFor();
  await login();
  console.log('服务就绪，开始逐档灌数据…\n');

  const env = {
    node: process.version,
    platform: `${process.platform} ${process.arch}`,
    wrangler: sh('npx', ['wrangler', '--version']).trim().split('\n').pop().trim(),
    storage: 'local D1 (miniflare, 单机磁盘)',
    time: new Date().toISOString(),
  };

  let seeded = 0;
  for (const N of TARGETS) {
    const rows = [];
    const links = [];
    for (let i = seeded; i < N; i += 1) {
      const r = noteRow(i);
      rows.push(r);
      if (i > 0 && i % 3 === 0) links.push({ a: r.id, b: `perf-${String(i - 1).padStart(6, '0')}`, ts: r.ts });
    }
    // 每 1000 条一个 SQL 文件，避免单次 execute 过大
    for (let i = 0; i < rows.length; i += 1000) {
      const chunk = rows.slice(i, i + 1000);
      const chunkLinks = links.slice(i, i + 1000);
      const file = path.join(ROOT, '.wrangler', `perf-seed-${seeded + i}.sql`);
      const n = writeSeedFile(file, chunk, chunkLinks);
      const t0 = Date.now();
      sh('npx', ['wrangler', 'd1', 'execute', 'notes-db', '--local', `--persist-to=${PERSIST}`, '--file', file]);
      console.log(`  灌入 ${chunk.length} 条（${n} 条 SQL），耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    }
    seeded = N;

    console.log(`\n【${N} 篇】`);
    const prefix = 'perf-0';
    const row = {
      notes: N,
      search_cn: await measure('中文关键词「分词」', '/api/search?q=' + encodeURIComponent('分词')),
      search_cn_phrase: await measure('中文短语「知识图谱」', '/api/search?q=' + encodeURIComponent('"知识 图谱"')),
      search_en: await measure('英文「relevance」', '/api/search?q=relevance'),
      search_mixed: await measure('中英混排「搜索 FTS5」', '/api/search?q=' + encodeURIComponent('搜索 FTS5')),
      search_paged: await measure('关键词 + 第 2 页', '/api/search?q=' + encodeURIComponent('分 词') + '&limit=20'),
      filter_type: await measure('类型筛选（idea）', '/api/search?q=&type=idea'),
      filter_links: await measure('仅有关联筛选', '/api/search?q=&has_links=1'),
      list_page: await measure('列表第 1 页（20 条）', '/api/search?q=&limit=20'),
      backlinks: await measure('反向链接查询', `/api/notes/${prefix}00003/links`),
      graph: await measure('图谱展开 depth=1', `/api/notes/${prefix}00003/graph?depth=1`),
      stats: await measure('知识库统计', '/api/stats'),
    };
    const p1 = await req('/api/search?q=&limit=20');
    const cur = p1.data.nextCursor;
    row.list_deep = cur ? await measure('列表第 2 页（游标）', '/api/search?q=&limit=20&cursor=' + encodeURIComponent(cur)) : null;
    out.push(row);
    console.log('  ' + JSON.stringify({ notes: N, search_cn: row.search_cn.p50, list: row.list_page.p50, stats: row.stats.p50 }));
  }

  fs.writeFileSync(path.join(ROOT, 'docs', 'perf.json'), JSON.stringify({ env, rows: out }, null, 2));
  console.log('\n已写入 docs/perf.json');
} finally {
  server.kill();
  await new Promise((r) => setTimeout(r, 800));
}
