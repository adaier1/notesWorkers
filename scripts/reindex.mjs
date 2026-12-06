#!/usr/bin/env node
/**
 * 重建搜索索引与笔记关联（迁移后跑一次；幂等，可重复执行、可续跑）。
 *
 *   node scripts/reindex.mjs --base https://notes.example.com --user admin --password xxx
 *   node scripts/reindex.mjs --base http://127.0.0.1:8787 --cookie "ns_session=..."
 *   node scripts/reindex.mjs --base ... --what links --batch 500
 *
 * 参数：
 *   --base     站点地址，默认 http://127.0.0.1:8787
 *   --user / --password  登录拿会话（不传则必须传 --cookie）
 *   --cookie   已有的 Cookie 字符串，如 "ns_session=eyJ..."
 *   --what     fts | links | all（默认 all）
 *   --batch    每次处理的笔记数（默认 200，服务端上限 500）
 */
const args = process.argv.slice(2);
const opt = {};
for (let i = 0; i < args.length; i += 1) {
  const a = args[i];
  if (a.startsWith('--')) opt[a.slice(2)] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : true;
}

const BASE = String(opt.base || 'http://127.0.0.1:8787').replace(/\/$/, '');
const WHAT = ['all', 'fts', 'links'].includes(opt.what) ? opt.what : 'all';
const BATCH = Math.min(Math.max(Number(opt.batch) || 200, 1), 500);

let cookie = String(opt.cookie || '');

async function login() {
  if (cookie) return;
  const user = String(opt.user || 'admin');
  const password = String(opt.password || '');
  if (!password) {
    console.error('需要 --password（或直接传 --cookie）');
    process.exit(2);
  }
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: user, password }),
  });
  if (!res.ok) {
    console.error('登录失败：', res.status, await res.text());
    process.exit(1);
  }
  const setCookie = res.headers.getSetCookie?.() || [];
  cookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  console.log('已登录，开始重建…');
}

async function run(offset) {
  const url = `${BASE}/api/admin/reindex?what=${WHAT}&offset=${offset}&limit=${BATCH}`;
  const res = await fetch(url, { method: 'POST', headers: { cookie } });
  if (res.status === 401) throw new Error('会话无效，请重新登录（Cookie 过期或密码已改）');
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
  return res.json();
}

await login();

let offset = 0;
let total = Infinity;
let round = 0;
while (offset < total) {
  round += 1;
  const data = await run(offset);
  const fts = data.fts || {};
  const links = data.links || {};
  total = Number(fts.total ?? links.total ?? 0);
  const done = Number(fts.done ?? links.done ?? 0);
  console.log(
    `第 ${round} 批：offset=${offset} 处理 ${done} 篇 / 共 ${total} 篇` +
      (fts.done !== undefined ? ` · FTS ${fts.done}` : '') +
      (links.resolved !== undefined ? ` · 关联 ${links.resolved}（未解析 ${links.unresolved}）` : '') +
      ` · fts_ready=${data.fts_ready}`,
  );
  if (!done) break;
  offset += BATCH;
}

const last = await run(offset);
console.log(`\n完成：fts_ready=${last.fts_ready}，已处理到 offset=${offset}`);
