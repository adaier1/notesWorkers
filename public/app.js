/* ---------------------------------------------------------------
   私人笔记库 · 前端逻辑（无构建，原生 JS）
   --------------------------------------------------------------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* 原文链接规范化：裸域名补 https://，只接受 http(s)，不合法返回 null */
function normalizeUrl(v) {
  let s = String(v || '').trim();
  if (!s) return '';
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) {
    if (!/^[\w-]+(\.[\w-]+)+/.test(s)) return null;
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    return u.href.slice(0, 500);
  } catch {
    return null;
  }
}

/* --------------------------------- 图标 ---------------------------------- */
const svg = (p) =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;

const ICONS = {
  inbox: svg('<path d="M3 13h4l1.6 2.6h6.8L17 13h4"/><path d="M5.4 5.6h13.2L21 13v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4l2.4-7.4Z"/>'),
  folder: svg('<path d="M3 8.5A2.5 2.5 0 0 1 5.5 6H9l2 2.2h7A2.5 2.5 0 0 1 20.5 10.5v6A2.5 2.5 0 0 1 18 19H5.5A2.5 2.5 0 0 1 3 16.5v-8Z"/>'),
  calendar: svg('<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M8 3v4M16 3v4M3.5 10h17"/>'),
  code: svg('<path d="m9 8-4 4 4 4M15 8l4 4-4 4"/>'),
  bulb: svg('<path d="M9.5 18h5M10.5 21h3"/><path d="M12 3a6 6 0 0 0-3.4 10.9V16h6.8v-2.1A6 6 0 0 0 12 3Z"/>'),
  book: svg('<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H19v15H6.5A2.5 2.5 0 0 0 4 20.5v-15Z"/><path d="M19 18v3H6.5A2.5 2.5 0 0 1 4 18.5"/>'),
  layers: svg('<path d="m12 3 8 4.5-8 4.5-8-4.5L12 3Z"/><path d="m4 12 8 4.5 8-4.5M4 16.5 12 21l8-4.5"/>'),
  grid: svg('<rect x="4" y="4" width="7" height="7" rx="1.8"/><rect x="13" y="4" width="7" height="7" rx="1.8"/><rect x="4" y="13" width="7" height="7" rx="1.8"/><rect x="13" y="13" width="7" height="7" rx="1.8"/>'),
  file: svg('<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>'),
  check: svg('<path d="m5 13 4.5 4.5L19 7"/>'),
  archive: svg('<rect x="3.5" y="4.5" width="17" height="4" rx="1.4"/><path d="M5 8.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19V8.5M10 12.5h4"/>'),
  star: svg('<path d="m12 4 2.5 5.2 5.5.8-4 3.9 1 5.6-5-2.7-5 2.7 1-5.6-4-3.9 5.5-.8L12 4Z"/>'),
  tag: svg('<path d="M4 12.3V5.5A1.5 1.5 0 0 1 5.5 4h6.8a2 2 0 0 1 1.4.6l6 6a2 2 0 0 1 0 2.8l-5.8 5.8a2 2 0 0 1-2.8 0l-6-6a2 2 0 0 1-.6-1.4Z"/><circle cx="8.6" cy="8.6" r="1.2"/>'),
};

const ICON_BACK = svg('<path d="m14 6-6 6 6 6"/>');
const ICON_EXT =
  '<svg class="ext-ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 5h6v6M19 5l-7 7M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/></svg>';
const ICON_PIN = svg('<path d="M9 4h6l-1.2 5.2 3.2 3.3H7l3.2-3.3L9 4Z"/><path d="M12 12.5V20"/>');
const ICON_STAR = svg('<path d="m12 3.8 2.55 5.17 5.7.83-4.12 4.02.97 5.68L12 16.82 6.9 19.5l.97-5.68L3.75 9.8l5.7-.83L12 3.8Z"/>');
const ICON_DOTS =
  '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="1.45"/><circle cx="12" cy="12" r="1.45"/><circle cx="18.5" cy="12" r="1.45"/></svg>';
const ICON_CLOCK = svg('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3.1 1.9"/>');

const ARROW_UP = svg('<path d="m6 14 6-6 6 6"/>');
const ARROW_DOWN = svg('<path d="m6 10 6 6 6-6"/>');
const ICON_X = svg('<path d="m7 7 10 10M17 7 7 17"/>');
const ICON_CHEV = svg('<path d="m6 9 6 6 6-6"/>');
const ICON_PLUS = svg('<path d="M12 5.5v13M5.5 12h13"/>');
/* 侧栏卡片左侧的六点拖拽把手 */
const NAV_GRIP =
  '<svg viewBox="0 0 10 16" aria-hidden="true"><circle cx="2.5" cy="2" r="1.7"/><circle cx="7.5" cy="2" r="1.7"/><circle cx="2.5" cy="8" r="1.7"/><circle cx="7.5" cy="8" r="1.7"/><circle cx="2.5" cy="14" r="1.7"/><circle cx="7.5" cy="14" r="1.7"/></svg>';

const ICON_KEYS = Object.keys(ICONS);
const ICON_HUE = { inbox: 218, folder: 262, calendar: 200, code: 228, bulb: 38, book: 158, layers: 280, file: 210, tag: 330, check: 150, archive: 20, grid: 225, star: 40 };

const KIND_LABEL = { doc: '文档', code: '代码', idea: '灵感', todo: '待办', clip: '摘录' };
const STATUS_LABEL = { active: '正式', draft: '草稿', archived: '归档' };

const SORTS = [
  ['updated', '最近更新'],
  ['words', '字数最多'],
  ['title', '标题排序'],
];

const VIEW_LABEL = { triple: '三平铺', grid: '网格', list: '列表' };

/* --------------------------------- 状态 ---------------------------------- */
const state = {
  groups: [],
  categories: [],
  tags: [],
  notes: [],
  relationTypes: [],
  view: localStorage.getItem('notes.view') || 'grid',
  sort: 'updated',
  nav: { type: 'all', id: null },
  tagFilter: [], // 顶栏「标签」多选筛选的标签 id；空数组 = 不筛选
  q: '',
  editNav: false,
  route: 'list',   // list | detail | edit
  settingsTab: 'basic', // basic | agent | backup
  backupHour: 3,   // 备份时间滚轮当前值（切回备份分页时据此重新滚到正确位置）
  backupMinute: 0,
  mcpKeys: [],     // 设置 → Agent：多 MCP 密钥列表
  currentId: null,
  note: null,      // 详情页用：按需拉回来的完整笔记（含正文与关联）
  draft: null,
  tab: 'write',    // write | preview
  user: 'admin',
  /* 服务端搜索结果（只有有关键词 / 筛选时才用，不再全量在前端过滤正文） */
  search: {
    results: [],
    total: 0,
    cursor: null,
    hasMore: false,
    loading: false,
    error: '',
    backend: '',
    terms: [],
    seq: 0,
    filterKind: '',
    filterLinks: false,
    active: false,
  },
};

/* -------------------------------- 字号控件 -------------------------------- */
/* 设置 → 基础里的一排百分比按钮，80% ~ 150%，选择记在 localStorage */
const FS_KEY = 'notes.fontScale';
const FS_MIN = 80;
const FS_MAX = 150;
const FS_STEP = 10;

function fontSteps() {
  const list = [];
  for (let v = FS_MIN; v <= FS_MAX; v += FS_STEP) list.push(v);
  return list;
}

function readFontScale() {
  const n = Number(localStorage.getItem(FS_KEY));
  if (!Number.isFinite(n) || !n) return 100;
  return Math.min(FS_MAX, Math.max(FS_MIN, Math.round(n)));
}

/* 80/90/…/150；若历史值不在网格上（旧滑块存的 105 之类），也补一个按钮出来 */
function renderFontSteps() {
  const box = $('#fontSteps');
  if (!box) return;
  const cur = readFontScale();
  const list = fontSteps();
  if (!list.includes(cur)) list.push(cur);
  list.sort((a, b) => a - b);
  box.innerHTML = list
    .map(
      (v) =>
        `<button type="button" class="font-step${v === cur ? ' is-active' : ''}" data-fs="${v}" aria-pressed="${
          v === cur
        }">${v}%</button>`,
    )
    .join('');
}

function setFontScale(pct, persist = true) {
  const v = Math.min(FS_MAX, Math.max(FS_MIN, Math.round(pct)));
  document.documentElement.style.setProperty('--fs', String(v / 100));
  const box = $('#fontSteps');
  if (box) {
    box.querySelectorAll('[data-fs]').forEach((btn) => {
      const on = Number(btn.dataset.fs) === v;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  if (persist) localStorage.setItem(FS_KEY, String(v));
}

/* --------------------------------- 请求 ---------------------------------- */
async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch('/api' + path, {
    method,
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (res.status === 401 && path !== '/login') {
    showLogin();
    throw new Error('unauthorized');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.message || data.error || '请求失败');
    err.code = data.error;
    throw err;
  }
  return data;
}

let toastTimer = null;
function toast(msg, isErr = false) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.toggle('err', isErr);
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.hidden = true), 2200);
}

/* -------------------------------- 视图切换 ------------------------------- */
function showLogin() {
  $('#appView').hidden = true;
  $('#loginView').hidden = false;
  setTimeout(() => $('#loginPassword')?.focus(), 60);
}

function showApp() {
  $('#loginView').hidden = true;
  $('#appView').hidden = false;
}

async function doLogout() {
  await api('/logout', { method: 'POST' }).catch(() => {});
  state.route = 'list';
  state.currentId = null;
  state.draft = null;
  showLogin();
}

/* -------------------------------- 数据加载 ------------------------------- */
/* lastLoadAt：最近一次成功拉到数据的时刻，用于「回到页面时补拉」判断 */
let lastLoadAt = 0;
/* 静默刷新时不要把阅读位置甩回顶部 */
let keepScrollOnRender = false;

async function loadData({ silent = false } = {}) {
  // lean=1：不拉正文，只拉卡片需要的字段；正文在打开详情时按需取
  const data = await api('/bootstrap?lean=1');
  state.groups = data.groups || [];
  state.categories = data.categories || [];
  state.tags = data.tags || [];
  /* 已选的筛选标签被删掉时自动剔除，避免筛选一直为空 */
  if (state.tagFilter.length) {
    const alive = new Set(state.tags.map((t) => t.id));
    state.tagFilter = state.tagFilter.filter((id) => alive.has(id));
  }
  state.relationTypes = data.relation_types || DEFAULT_REL_TYPES;
  state.notes = (data.notes || []).map((n) => ({ ...n, tags: n.tags || [] }));
  invalidateLinkIndex();
  lastLoadAt = Date.now();
  if (state.note && state.currentId) {
    const fresh = state.notes.find((n) => n.id === state.currentId);
    if (fresh) state.note = { ...state.note, ...fresh };
  }
  if (!silent) {
    renderAll();
    return;
  }
  const box = $('#content');
  const sc = box ? box.scrollTop : 0;
  const inner = $('#detailView');
  const innerSc = inner ? inner.scrollTop : 0;
  keepScrollOnRender = true;
  try {
    renderAll();
  } finally {
    keepScrollOnRender = false;
  }
  if (box) box.scrollTop = sc;
  // 详情页改成卡片内滚动后，内层位置也要还原，否则刷新一下就被甩回顶部
  if (inner) inner.scrollTop = innerSc;
}

/* 页面被切走时（agent 用 MCP 写库、或别的设备改了）列表会停在旧顺序，
   回到页面时补拉一次，保证「最近更新」永远是最新的在最上面 */
const REFRESH_STALE_MS = 8000;
function refreshIfStale() {
  if (document.hidden || state.route === 'edit' || appModalOpen()) return;
  if (Date.now() - lastLoadAt < REFRESH_STALE_MS) return;
  loadData({ silent: true }).catch((e) => {
    if (e.message !== 'unauthorized') lastLoadAt = 0;
  });
}


/* -------------------------------- 渲染主体 ------------------------------- */
function renderAll() {
  renderNav();
  renderSorts();
  renderViews();
  renderTagFilterBtn();
  renderRoute();
}

function tagById(id) {
  return state.tags.find((t) => t.id === id) || null;
}
function catById(id) {
  return state.categories.find((c) => c.id === id) || null;
}
function tagNames(n) {
  return (n.tags || []).map((id) => tagById(id)?.name || '').join(' ');
}
/* 一篇笔记可挂多个分类；老数据只有 category_id 时兜底成单元素数组 */
function catIdsOf(n) {
  if (!n) return [];
  if (Array.isArray(n.category_ids)) return n.category_ids;
  return n.category_id ? [n.category_id] : [];
}
function catsOf(n) {
  return catIdsOf(n).map(catById).filter(Boolean);
}
function catLabelOf(n) {
  const names = catsOf(n).map((c) => c.name);
  return names.length ? names.join('、') : '未分类';
}

function currentLabel() {
  const nav = state.nav;
  if (nav.type === 'cat') return catById(nav.id)?.name || '分类';
  if (nav.type === 'tag') return `#${tagById(nav.id)?.name || '标签'}`;
  if (nav.type === 'uncat') return '未分类';
  if (nav.type === 'pinned') return '收藏笔记';
  return '全部笔记';
}

function currentSubtitle() {
  const nav = state.nav;
  if (nav.type === 'cat') {
    const name = catById(nav.id)?.name;
    return name ? `分类「${name}」里的笔记，随时翻看与整理` : '这个分类下的笔记';
  }
  if (nav.type === 'tag') {
    const name = tagById(nav.id)?.name;
    return name ? `带有 #${name} 标签的笔记` : '这个标签下的笔记';
  }
  if (nav.type === 'uncat') return '还没有归入分类的笔记都在这里';
  if (nav.type === 'pinned') return '收藏（置顶）的笔记，方便随时快速翻看';
  return '浏览、整理和搜索你的笔记';
}

function renderHead() {
  const label = currentLabel();
  const note = state.route === 'detail' ? noteById(state.currentId) : null;

  $('#pageTitle').textContent = label;
  const sub = $('#pageSubtitle');
  if (sub) sub.textContent = currentSubtitle();

  let crumb = label;
  if (state.route === 'settings') crumb = '设置';
  if (state.route === 'detail') crumb = note ? note.title || '无标题笔记' : label;
  if (state.route === 'edit') crumb = state.draft && state.draft.id ? '编辑笔记' : '新建笔记';
  $('#crumb').textContent = crumb;
  $('#crumb').title = crumb;

  $('#settingsBtn').classList.toggle('is-active', state.route === 'settings');
}

/* 列表页顶部的四格统计卡：白卡分栏，每格右上角一个浅蓝图标 */
function renderStatStrip() {
  const box = $('#statStrip');
  if (!box) return;
  const weekAgo = Date.now() - 7 * 24 * 3600 * 1000;
  const week = state.notes.filter((n) => {
    const t = Date.parse(n.created_at || '');
    return !Number.isNaN(t) && t >= weekAgo;
  }).length;
  const words = state.notes.reduce((sum, n) => sum + (n.word_count || 0), 0);
  const ico = {
    week: ICONS.calendar,
    total: ICONS.file,
    dirs: ICONS.folder,
    words: svg('<path d="M6.5 6.5h11M12 6.5v11M9.2 17.5h5.6"/>'),
  };
  const cells = [
    ['近 7 天新增', fmtNum(week), '按创建时间', ico.week],
    ['笔记总数', fmtNum(state.notes.length), '含所有文件夹', ico.total],
    ['文件夹 / 标签', `${state.categories.length} / ${state.tags.length}`, '仅统计有效分类', ico.dirs],
    ['合计字数', fmtNum(words), '累计笔记正文', ico.words],
  ];
  box.innerHTML = cells
    .map(
      ([label, value, note, icon]) => `<div class="stat-cell">
        <div class="stat-top">
          <span class="stat-label">${label}</span>
          <span class="stat-ico" aria-hidden="true">${icon}</span>
        </div>
        <b class="stat-value">${value}</b>
        <span class="stat-note">${note}</span>
      </div>`,
    )
    .join('');
}

/* --------------------------------- 导航 ---------------------------------- */
function navPrimaryRow({ type, label, count, icon, active }) {
  return `<button type="button" class="nav-primary-item ${active ? 'is-active' : ''}" data-nav="${type}">
    <span class="nav-ico">${ICONS[icon] || ICONS.file}</span>
    <span class="nav-label">${esc(label)}</span>
    <span class="nav-count">${count}</span>
  </button>`;
}

function navFolderRow({ type, id, label, count, icon, active }) {
  return `<button type="button" class="nav-folder ${active ? 'is-active' : ''}" data-nav="${type}"${
    id ? ` data-id="${id}"` : ''
  }>
    <span class="nav-ico">${ICONS[icon] || ICONS.folder}</span>
    <span class="nav-label">${esc(label)}</span>
    <span class="nav-count">${count}</span>
  </button>`;
}

/* editing = true 时输出可编辑的弹框内容（逐行排序 / 改名 / 换图标 / 删除），false 时输出侧边栏只读导航 */
function navHTML(editing) {
  const total = state.notes.length;
  const pinned = state.notes.filter((n) => n.pinned).length;
  const uncat = state.notes.filter((n) => !catIdsOf(n).length).length;

  if (!editing) {
    let html = `<div class="nav-primary">
      ${navPrimaryRow({ type: 'all', label: '全部笔记', count: total, icon: 'file', active: state.nav.type === 'all' })}
      ${navPrimaryRow({ type: 'pinned', label: '收藏笔记', count: pinned, icon: 'star', active: state.nav.type === 'pinned' })}
    </div>`;
    let uncatDone = false;
    state.groups.forEach((g) => {
      const isTagGroup = g.kind === 'tag';
      const items = isTagGroup ? state.tags : state.categories.filter((c) => c.group_id === g.id);
      if (isTagGroup) {
        html += `<div class="nav-group nav-tags">
          <div class="nav-group-head">
            <span class="nav-group-title">${esc(g.name)}</span>
            <button type="button" class="nav-head-add" data-quick-add="tag" data-group="${g.id}" title="新建标签" aria-label="新建标签">${ICON_PLUS}</button>
          </div>
          <div class="nav-tag-grid">${
            items.length
              ? items
                  .map((t) =>
                    navTagRow(t, state.notes.filter((n) => (n.tags || []).includes(t.id)).length, false),
                  )
                  .join('')
              : '<div class="nav-empty">还没有标签，点右上角 + 新建</div>'
          }</div>
        </div>`;
        return;
      }
      const cards = items
        .map((item) =>
          navFolderRow({
            type: 'cat',
            id: item.id,
            label: item.name,
            count: state.notes.filter((n) => catIdsOf(n).includes(item.id)).length,
            icon: item.icon,
            active: state.nav.type === 'cat' && state.nav.id === item.id,
          }),
        )
        .join('');
      html += `<div class="nav-group nav-folders">
        <div class="nav-group-head">
          <span class="nav-group-title">${esc(g.name)}</span>
          <button type="button" class="nav-head-add" data-quick-add="cat" data-group="${g.id}" title="新建分类" aria-label="新建分类">${ICON_PLUS}</button>
        </div>
        <div class="nav-folder-grid">${cards}${
          !uncatDone
            ? ((uncatDone = true),
              navFolderRow({
                type: 'uncat',
                label: '未分类',
                count: uncat,
                icon: 'inbox',
                active: state.nav.type === 'uncat',
              }))
            : ''
        }</div>
      </div>`;
    });
    return html;
  }

  /* 编辑态（弹框内） */
  let html = '';
  state.groups.forEach((g) => {
    const isTagGroup = g.kind === 'tag';
    const items = isTagGroup ? state.tags : state.categories.filter((c) => c.group_id === g.id);
    html += `<div class="nav-group">`;
    html += `<div class="nav-group-head">
        <input class="nav-group-title-input" data-group-name="${g.id}" value="${esc(g.name)}" />
        <button class="mini-btn danger" data-group-del="${g.id}" title="删除分组">${ICON_X}</button>
      </div>`;
    if (!items.length) {
      html += `<div class="nav-empty">还没有${isTagGroup ? '标签' : '分类'}</div>`;
    }
    items.forEach((item) => {
      const count = isTagGroup
        ? state.notes.filter((n) => (n.tags || []).includes(item.id)).length
        : state.notes.filter((n) => catIdsOf(n).includes(item.id)).length;
      if (isTagGroup) {
        html += navTagRow(item, count, editing);
      } else {
        html += navRow({
          type: 'cat',
          id: item.id,
          label: item.name,
          count,
          icon: item.icon,
          hue: ICON_HUE[item.icon] ?? 262,
          active: false,
          editable: editing,
        });
      }
    });
    html += `<button class="nav-add" data-add="${isTagGroup ? 'tag' : 'cat'}" data-group="${g.id}">＋ 新增${isTagGroup ? '标签' : '分类'}</button>`;
    html += '</div>';
  });
  html += '<button class="nav-add nav-add-group" data-add="group">＋ 新增分组</button>';
  return html;
}

function renderNav() {
  $('#navBody').innerHTML = navHTML(false);
  renderNavEditor();
}

/* 弹框打开时同步刷新里面的列表 */
function renderNavEditor() {
  if (!state.editNav) return;
  const box = $('#navEditor');
  if (!box) return;
  const top = box.scrollTop;
  box.innerHTML = navHTML(true);
  box.scrollTop = top;
}

function openNavEditor() {
  state.editNav = true;
  const modal = $('#navModal');
  modal.hidden = false;
  document.body.classList.add('modal-open');
  renderNavEditor();
  const body = $('#navEditor');
  if (body) body.scrollTop = 0;
  setTimeout(() => $('#navModal .modal-card')?.focus(), 30);
}

function closeNavEditor() {
  state.editNav = false;
  const modal = $('#navModal');
  if (modal) modal.hidden = true;
  document.body.classList.remove('modal-open');
  renderHead();
}

/* ------------------------------ 通用弹框 ------------------------------ */
/* 用页面内的居中卡片替代浏览器 confirm / prompt：遮罩点击取消、Esc 取消、Enter 确认 */
let appModalResolve = null;
let appModalRead = null;

function appModalOpen() {
  const m = $('#appModal');
  return !!m && !m.hidden;
}

function closeAppModal(result) {
  const m = $('#appModal');
  if (!m || m.hidden) return;
  m.hidden = true;
  // 下面还压着别的弹框（如「关联笔记」）时，保持 body 不滚动
  const stillOpen = [...document.querySelectorAll('.modal')].some((el) => el !== m && !el.hidden);
  if (!stillOpen) document.body.classList.remove('modal-open');
  appModalRead = null;
  const resolve = appModalResolve;
  appModalResolve = null;
  if (resolve) resolve(result);
}

function openAppModal({
  title,
  desc = '',
  contentHTML = '',
  hint = '',
  okText = '确定',
  cancelText = '取消',
  danger = false,
  read = null,
  onMount = null,
}) {
  if (appModalResolve) closeAppModal(null);

  const modal = $('#appModal');
  const descEl = $('#appModalDesc');
  const body = $('#appModalBody');
  const ok = $('#appModalOk');
  const cancel = $('#appModalCancel');

  $('#appModalTitle').textContent = title;
  descEl.textContent = desc;
  descEl.hidden = !desc;
  body.innerHTML = contentHTML;
  body.hidden = !contentHTML;
  $('#appModalHint').textContent = hint;
  ok.textContent = okText;
  ok.classList.toggle('is-danger', !!danger);
  cancel.textContent = cancelText;
  cancel.hidden = !cancelText;

  appModalRead = read;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  if (onMount) onMount();

  return new Promise((resolve) => {
    appModalResolve = resolve;
    setTimeout(() => {
      const input = $('#appModalInput');
      if (input) {
        input.focus();
        input.select();
      } else {
        ok.focus();
      }
    }, 30);
  });
}

function submitAppModal() {
  const ok = $('#appModalOk');
  if (!ok) return;
  const v = appModalRead ? appModalRead() : true;
  if (v === null) return; // 校验没过，留在弹框里
  closeAppModal(v);
}

async function askConfirm({ title, message = '', hint = '', okText = '删除', cancelText = '取消', danger = true }) {
  const r = await openAppModal({
    title,
    contentHTML: message ? `<p class="app-modal-text">${esc(message)}</p>` : '',
    hint,
    okText,
    cancelText,
    danger,
  });
  return r === true;
}

async function askText({
  title,
  label = '',
  value = '',
  placeholder = '',
  hint = '',
  okText = '确定',
  maxlength = 40,
}) {
  const r = await openAppModal({
    title,
    contentHTML: `<label class="app-field">${
      label ? `<span>${esc(label)}</span>` : ''
    }<input id="appModalInput" type="text" maxlength="${maxlength}" value="${esc(value)}" placeholder="${esc(
      placeholder,
    )}" autocomplete="off" spellcheck="false" /></label>`,
    hint,
    okText,
    read: () => {
      const el = $('#appModalInput');
      const v = (el.value || '').trim();
      if (!v) {
        el.classList.add('is-err');
        el.focus();
        setTimeout(() => el.classList.remove('is-err'), 900);
        return null;
      }
      return v;
    },
  });
  return typeof r === 'string' ? r : null;
}

function navRow({ type, id, label, count, icon, hue, active, editable }) {
  if (editable) {
    const ico = ICONS[icon] || ICONS.folder;
    return `<div class="nav-item is-edit" data-edit-type="cat" data-id="${id}">
      <button class="mini-btn" data-act="icon" title="换图标">${ico}</button>
      <span class="nav-edit-name" title="点击改名">${esc(label)}</span>
      <span class="nav-count">${count}</span>
      <button class="mini-btn" data-act="up" title="上移">${ARROW_UP}</button>
      <button class="mini-btn" data-act="down" title="下移">${ARROW_DOWN}</button>
      <button class="mini-btn danger" data-act="del" title="删除">${ICON_X}</button>
    </div>`;
  }
  const dot = hue ?? ICON_HUE[icon] ?? 262;
  return `<button class="nav-item nav-pill ${active ? 'is-active' : ''}" data-nav="${type}" ${id ? `data-id="${id}"` : ''}>
    <span class="nav-grip" style="--hue:${dot}">${NAV_GRIP}</span>
    <span class="nav-label">${esc(label)}</span>
    <span class="nav-count">${count}</span>
  </button>`;
}

function navTagRow(tag, count, editing) {
  if (editing) {
    return `<div class="nav-item is-edit" data-edit-type="tag" data-id="${tag.id}">
      <span class="nav-ico-dot"><span class="nav-dot" style="--hue:${tag.hue}"></span></span>
      <span class="nav-edit-name" title="点击改名">${esc(tag.name)}</span>
      <span class="nav-count">${count}</span>
      <button class="mini-btn" data-act="up" title="上移">${ARROW_UP}</button>
      <button class="mini-btn" data-act="down" title="下移">${ARROW_DOWN}</button>
      <button class="mini-btn danger" data-act="del" title="删除">${ICON_X}</button>
    </div>`;
  }
  const active = state.nav.type === 'tag' && state.nav.id === tag.id;
  return `<button type="button" class="nav-tag ${active ? 'is-active' : ''}" style="--hue:${tag.hue}" data-nav="tag" data-id="${tag.id}">
    <span class="nav-dot"></span>
    <span class="nav-label">${esc(tag.name)}</span>
    <span class="nav-count">${count}</span>
  </button>`;
}

/* --------------------------------- 排序 ---------------------------------- */
function renderSorts() {
  const clock = svg('<circle cx="12" cy="12" r="8.2"/><path d="M12 7.4V12l3.1 1.9"/>');
  $('#sorts').innerHTML = SORTS.map(
    ([key, label]) =>
      `<button class="sort-btn ${state.sort === key ? 'is-active' : ''}" data-sort="${key}">${
        key === 'updated' ? `<span class="sort-ico">${clock}</span>` : ''
      }${label}</button>`,
  ).join('');
}

function renderViews() {
  $$('#views button').forEach((b) => b.classList.toggle('is-active', b.dataset.view === state.view));
}

/* -------------------------------- 列表渲染 ------------------------------- */
function visibleNotes() {
  let list = state.notes.slice();
  const nav = state.nav;

  if (nav.type === 'cat') list = list.filter((n) => catIdsOf(n).includes(nav.id));
  if (nav.type === 'uncat') list = list.filter((n) => !catIdsOf(n).length);
  if (nav.type === 'tag') list = list.filter((n) => (n.tags || []).includes(nav.id));
  if (nav.type === 'pinned') list = list.filter((n) => n.pinned);

  /* 顶栏多标签筛选：命中任一已选标签即可（和 /api/search 的 tag 多值语义一致） */
  if (state.tagFilter.length) {
    const wanted = new Set(state.tagFilter);
    list = list.filter((n) => (n.tags || []).some((id) => wanted.has(id)));
  }

  /* 关键词不再在前端过滤：列表里已经没有正文了，统一交给 /api/search */

  /* 时间排序：解析成时间戳再比，避免格式差异导致顺序错乱；
     同一秒的再按 id 兜底，保证每次渲染顺序稳定 */
  if (state.sort === 'mix') {
    list.sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || byTime(a, b));
  } else if (state.sort === 'updated') {
    list.sort(byTime);
  } else if (state.sort === 'words') {
    list.sort((a, b) => (b.word_count || 0) - (a.word_count || 0) || byTime(a, b));
  } else if (state.sort === 'title') {
    list.sort((a, b) => String(a.title).localeCompare(String(b.title), 'zh-CN'));
  }
  return list;
}

function renderGrid() {
  renderStatStrip();
  if (isSearchActive()) {
    renderSearchResults();
    return;
  }
  $('#searchTools').hidden = true;
  const list = visibleNotes();
  const grid = $('#grid');
  grid.className = `grid view-${state.view}`;
  $('#resultCount').textContent = `${list.length} 篇笔记`;
  setListFoot(list.length ? `已显示全部 ${list.length} 篇笔记` : '');

  if (!list.length) {
    const msg =
      state.nav.type === 'pinned'
        ? '还没有收藏的笔记'
        : state.notes.length === 0
          ? '笔记库还是空的'
          : '这里还没有笔记';
    const tip =
      state.nav.type === 'pinned'
        ? '把鼠标移到笔记卡片上，点右上角的星标就能收藏。'
        : '点右上角「新建笔记」，写下第一条。';
    grid.innerHTML = `<div class="empty">
      <strong>${msg}</strong>
      <span>${tip}</span>
    </div>`;
    return;
  }

  grid.innerHTML = list.map(noteCard).join('');
}

/* 列表底部的一行状态文字（参考图右下方的「已显示全部…」） */
function setListFoot(text) {
  const foot = $('#listFoot');
  if (!foot) return;
  foot.textContent = text || '';
  foot.hidden = !text;
}

/* 卡片右上角星标：收藏 = 置顶，可随时取消；收藏笔记入口在左侧导航 */
async function togglePin(id) {
  const n = noteById(id);
  if (!n) return;
  const next = !n.pinned;
  try {
    await api(`/notes/${id}`, { method: 'PATCH', body: { pinned: next } });
    n.pinned = next ? 1 : 0;
    renderNav();
    renderGrid();
    toast(next ? '已加入收藏' : '已取消收藏');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message || '操作失败', true);
  }
}

/* ------------------------------- 服务端搜索 ------------------------------ */

function isSearchActive() {
  const s = state.search;
  return !!(state.q.trim() || s.filterKind || s.filterLinks);
}

/* 关键词高亮：先把文本转义，再包 <mark> */
function hl(text, terms) {
  const safe = esc(String(text == null ? '' : text));
  const list = (terms || [])
    .map((t) => String(t || '').trim())
    .filter(Boolean)
    .sort((a, b) => b.length - a.length)
    .map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  if (!list.length) return safe;
  try {
    return safe.replace(new RegExp(`(${list.join('|')})`, 'gi'), '<mark>$1</mark>');
  } catch {
    return safe;
  }
}

let searchTimer2 = null;
function scheduleSearch(delay = 240) {
  clearTimeout(searchTimer2);
  searchTimer2 = setTimeout(() => runSearch({ reset: true }), delay);
}

async function runSearch({ reset = true, append = false } = {}) {
  const s = state.search;
  if (!isSearchActive()) {
    s.active = false;
    s.results = [];
    s.total = 0;
    s.cursor = null;
    s.hasMore = false;
    s.terms = [];
    renderGrid();
    return;
  }

  const seq = ++s.seq;
  s.loading = true;
  s.error = '';
  if (reset) {
    s.results = [];
    s.cursor = null;
    s.total = 0;
  }
  renderSearchResults();

  const params = new URLSearchParams();
  const q = state.q.trim();
  if (q) params.set('q', q);
  if (state.nav.type === 'cat') params.set('category', state.nav.id);
  if (state.nav.type === 'tag') params.set('tag', state.nav.id);
  if (state.tagFilter.length) params.set('tag', state.tagFilter.join(','));
  if (s.filterKind) params.set('type', s.filterKind);
  if (s.filterLinks) params.set('has_links', '1');
  if (append && s.cursor) params.set('cursor', s.cursor);
  params.set('limit', '20');
  params.set('sort', state.sort === 'updated' ? 'updated' : 'relevance');

  try {
    const data = await api('/search?' + params.toString());
    if (seq !== s.seq) return; // 又输入了新词，旧响应丢掉
    s.results = append ? [...s.results, ...data.results] : data.results;
    s.total = data.total == null ? s.results.length : data.total;
    s.cursor = data.nextCursor || null;
    s.hasMore = !!data.hasMore;
    s.backend = data.backend || '';
    s.terms = data.terms || [];
    s.active = true;
  } catch (e) {
    if (seq !== s.seq) return;
    if (e.message !== 'unauthorized') {
      s.error = e.message;
      toast(e.message, true);
    }
  } finally {
    if (seq === s.seq) {
      s.loading = false;
      renderSearchResults();
    }
  }
}

const SEARCH_KINDS = [
  ['doc', '文档'],
  ['code', '代码'],
  ['idea', '灵感'],
  ['todo', '待办'],
  ['clip', '摘录'],
];

function renderSearchTools() {
  const box = $('#searchTools');
  const s = state.search;
  if (!box) return;
  if (!isSearchActive()) {
    box.hidden = true;
    box.innerHTML = '';
    return;
  }
  box.hidden = false;
  box.innerHTML = `
    <div class="st-left">
      <span class="st-label">筛选</span>
      ${SEARCH_KINDS.map(
        ([k, label]) =>
          `<button class="st-chip ${s.filterKind === k ? 'is-on' : ''}" data-fkind="${k}">${label}</button>`,
      ).join('')}
      <button class="st-chip ${s.filterLinks ? 'is-on' : ''}" data-flinks="1" title="只显示有关联的笔记">仅有关联</button>
    </div>
    <div class="st-right">
      ${s.backend ? `<span class="st-backend" title="搜索后端">${s.backend === 'fts5' ? 'FTS5' : s.backend === 'like' ? 'LIKE 兜底' : ''}</span>` : ''}
      <button class="st-clear" data-scancel="1">清空条件</button>
    </div>`;
}

function searchCard(r) {
  const cats = r.categories || [];
  const tags = r.tags || [];
  const words = r.word_count || 0;
  const catHtml = cats.length
    ? cats
        .slice(0, 2)
        .map((c) => `<span class="chip-static cat-chip"><span class="chip-ico">${ICONS.folder}</span>${esc(c.name)}</span>`)
        .join('')
    : `<span class="chip-static cat-chip"><span class="chip-ico">${ICONS.folder}</span>未分类</span>`;
  return `<article class="note-card search-card" data-note="${r.id}">
    <div class="card-top">
      <h3 title="${esc(r.title)}">${hl(r.title || '无标题笔记', r.matched)}</h3>
      <div class="card-tools">
        ${r.pinned ? `<span class="card-star is-on is-static" title="已收藏">${ICON_STAR}</span>` : ''}
        <span class="card-more" aria-hidden="true">${ICON_DOTS}</span>
      </div>
    </div>
    <p class="card-desc">${hl(r.snippet || r.excerpt || '（空白笔记）', r.matched)}</p>
    <div class="card-tags">
      ${catHtml}
      ${r.status === 'draft' ? '<span class="chip-static warn">草稿</span>' : ''}
      ${r.status === 'archived' ? '<span class="chip-static">已归档</span>' : ''}
      ${tags.map((t) => `<span class="tag-pill" style="--hue:${t.hue}">#${esc(t.name)}</span>`).join('')}
    </div>
    <div class="card-foot">
      <span class="card-words">${fmtNum(words)} 字</span>
      <span class="card-updated">${ICON_CLOCK}<span>${esc(dateCn(r.updated_at || r.created_at))} 更新</span></span>
    </div>
  </article>`;
}

function renderSearchResults() {
  renderSearchTools();
  const s = state.search;
  const grid = $('#grid');
  grid.className = `grid view-${state.view}`;

  if (s.loading && !s.results.length) {
    $('#resultCount').textContent = '搜索中…';
    setListFoot('');
    grid.innerHTML = `<div class="empty"><strong>正在搜索…</strong><span>关键词：${esc(state.q || '—')}</span></div>`;
    return;
  }

  $('#resultCount').textContent = `${s.total} 篇结果`;

  if (s.error) {
    setListFoot('');
    grid.innerHTML = `<div class="empty"><strong>搜索出错了</strong><span>${esc(s.error)}</span></div>`;
    return;
  }
  if (!s.results.length) {
    setListFoot('');
    grid.innerHTML = `<div class="empty">
      <strong>没有匹配「${esc(state.q || '当前筛选')}」的笔记</strong>
      <span>换个关键词，或点「清空条件」。</span>
    </div>`;
    return;
  }

  grid.innerHTML =
    s.results.map(searchCard).join('') +
    (s.hasMore
      ? `<div class="more-row"><button class="btn-ghost" data-more="1" ${s.loading ? 'disabled' : ''}>${
          s.loading ? '加载中…' : '加载更多'
        }</button></div>`
      : '');
  setListFoot(
    s.hasMore ? `已显示 ${s.results.length} 篇，共 ${s.total} 篇结果` : `已显示全部 ${s.results.length} 篇结果`,
  );
}

function catChips(n) {
  const cats = catsOf(n);
  if (!cats.length) {
    return `<span class="chip-static cat-chip"><span class="chip-ico">${ICONS.folder}</span>未分类</span>`;
  }
  const shown = cats.slice(0, 2);
  const rest = cats.length - shown.length;
  return (
    shown
      .map(
        (c) =>
          `<span class="chip-static cat-chip"><span class="chip-ico">${ICONS.folder}</span>${esc(c.name)}</span>`,
      )
      .join('') +
    (rest > 0
      ? `<span class="chip-static cat-chip" title="${esc(cats.map((c) => c.name).join('、'))}">+${rest}</span>`
      : '')
  );
}

function noteCard(n) {
  const tags = (n.tags || []).map(tagById).filter(Boolean);
  const words = n.word_count || 0;

  return `<article class="note-card${n.pinned ? ' is-pinned' : ''}" data-note="${n.id}">
    <div class="card-top">
      <h3 title="${esc(n.title)}">${esc(n.title || '无标题笔记')}</h3>
      <div class="card-tools">
        <button type="button" class="card-star${n.pinned ? ' is-on' : ''}" data-pin="${n.id}" title="${
          n.pinned ? '取消收藏' : '收藏笔记'
        }" aria-label="${n.pinned ? '取消收藏' : '收藏笔记'}" aria-pressed="${n.pinned ? 'true' : 'false'}">${ICON_STAR}</button>
        <span class="card-more" aria-hidden="true">${ICON_DOTS}</span>
      </div>
    </div>
    <p class="card-desc">${esc(n.excerpt || '（空白笔记）')}</p>
    <div class="card-tags">
      ${catChips(n)}
      ${n.status === 'draft' ? '<span class="chip-static warn">草稿</span>' : ''}
      ${n.status === 'archived' ? '<span class="chip-static">已归档</span>' : ''}
      ${tags.map((t) => `<span class="tag-pill" style="--hue:${t.hue}">#${esc(t.name)}</span>`).join('')}
    </div>
    <div class="card-foot">
      <span class="card-words">${fmtNum(words)} 字</span>
      <span class="card-updated" title="${esc(dateFull(n.updated_at))}">${ICON_CLOCK}<span>${esc(
        dateCn(n.updated_at),
      )} 更新</span></span>
    </div>
  </article>`;
}

function fmtNum(n) {
  return Number(n || 0).toLocaleString('zh-CN');
}

/* 统一的「最近更新」时间戳：ISO / 日期字符串都能吃，取不到就当最早 */
function tsOf(n) {
  const t = Date.parse(n?.updated_at || n?.created_at || '');
  return Number.isNaN(t) ? 0 : t;
}

/* 倒序：最新的在前；同一毫秒按 id 兜底，避免每次渲染顺序抖动 */
function byTime(a, b) {
  return (
    tsOf(b) - tsOf(a) ||
    String(b.updated_at || '').localeCompare(String(a.updated_at || '')) ||
    String(a.id || '').localeCompare(String(b.id || ''))
  );
}

function dateShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
}

/* 卡片底部的中文日期：12月16日 */
function dateCn(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return `${d.getMonth() + 1}月${d.getDate()}日`;
}

/* 卡片上的「更新」：今天的显示时分（才看得出谁最新），更早的显示月.日 */
function timeShort(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  if (!sameDay) return dateShort(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function dateFull(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/* ------------------------------- 详情 / 编辑 ------------------------------ */
function noteById(id) {
  return state.notes.find((n) => n.id === id) || null;
}

function renderRoute() {
  closeAllDd();
  const isList = state.route === 'list';
  const contentEl = $('#content');
  if (contentEl) contentEl.dataset.route = state.route;
  const isSettings = state.route === 'settings';
  $('#listView').hidden = !isList;
  $('#detailView').hidden = isList || isSettings;
  $('#settingsView').hidden = !isSettings;

  if (isList) renderGrid();
  else if (!isSettings) renderDetailView();

  renderHead();
}

function renderDetailView() {
  const el = $('#detailView');
  if (state.route === 'edit') {
    el.innerHTML = editorHTML(state.draft || emptyDraft());
    afterEditorRender();
  } else {
    const note = currentNote();
    if (!note) {
      goList();
      return;
    }
    el.innerHTML = readHTML(note);
    buildToc();
  }
  if (!keepScrollOnRender) {
    $('#content').scrollTop = 0;
    $('#detailView').scrollTop = 0;
  }
}

function emptyDraft() {
  return {
    id: null,
    title: '',
    content: '',
    category_id: state.nav.type === 'cat' ? state.nav.id : null,
    category_ids: state.nav.type === 'cat' ? [state.nav.id] : [],
    kind: 'doc',
    status: 'active',
    pinned: 0,
    tags: [],
    source_url: '',
    word_count: 0,
    created_at: null,
    updated_at: null,
  };
}

/* 右侧信息栏的一行：左边标签、右边值 */
function sideRow(label, value, valueTitle = '') {
  const title = valueTitle ? ` title="${esc(valueTitle)}"` : '';
  return `<div class="side-row"><span>${label}</span><b class="side-val"${title}>${value}</b></div>`;
}

/* 原文：不铺全链接，只给一个短文字 + 外链图标，真实地址放 href/title */
function sideLinkRow(url) {
  if (!url) return sideRow('原文链接', '<em class="side-none">未添加</em>');
  return sideRow(
    '原文链接',
    `<a class="side-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="${esc(url)}">打开链接${ICON_EXT}</a>`,
  );
}

/* --------------------- 右侧信息栏：标签 / 分类 就地增删 --------------------- */
/* 折叠状态记在 localStorage，刷新后保持上次的选择 */
const SIDE_FOLD_KEY = 'ns.sideFold';
let sideFold = (() => {
  try {
    return JSON.parse(localStorage.getItem(SIDE_FOLD_KEY)) || {};
  } catch {
    return {};
  }
})();

function saveSideFold() {
  try {
    localStorage.setItem(SIDE_FOLD_KEY, JSON.stringify(sideFold));
  } catch {
    /* 隐私模式下写不进去，忽略 */
  }
}

/* 一行小标签：彩色圆点 + 文字 + × 移除按钮，外形与侧栏药丸一致 */
function sideChip(label, offAttr, title, hue) {
  return (
    `<span class="side-chip"><span class="side-chip-dot" style="--hue:${Number(hue) || 220}"></span>` +
    `<span class="side-chip-txt">${label}</span>` +
    `<button class="side-chip-x" ${offAttr} title="${esc(title)}" aria-label="${esc(title)}">×</button></span>`
  );
}

function sideChipsHTML(kind, n) {
  const addBtn =
    kind === 'tag'
      ? '<button class="side-chip-add" data-tag-open title="添加标签" aria-label="添加标签">＋</button>'
      : '<button class="side-chip-add" data-cat-open title="添加分类" aria-label="添加分类">＋</button>';
  if (kind === 'tag') {
    const list = (n.tags || []).map(tagById).filter(Boolean);
    const chips = list
      .map((t) => sideChip(`#${esc(t.name)}`, `data-tag-off="${t.id}"`, `移除标签 ${t.name}`, t.hue))
      .join('');
    return (chips || '<span class="side-chip-empty">未添加</span>') + addBtn;
  }
  const list = catsOf(n);
  const chips = list
    .map((c) => sideChip(esc(c.name), `data-cat-off="${c.id}"`, `移除分类 ${c.name}`, ICON_HUE[c.icon]))
    .join('');
  return (chips || '<span class="side-chip-empty">未分类</span>') + addBtn;
}

function sideSecHTML(kind, title, n) {
  const folded = !!sideFold[kind];
  return `<section class="side-sec">
      <button class="side-sec-head" type="button" data-sec-fold="${kind}" aria-expanded="${folded ? 'false' : 'true'}">
        <span>${title}</span>${ICON_CHEV}
      </button>
      <div class="side-sec-body"${folded ? ' hidden' : ''}>
        <div class="side-chips">${sideChipsHTML(kind, n)}</div>
      </div>
    </section>`;
}

function toggleSideFold(kind) {
  const folded = !sideFold[kind];
  sideFold[kind] = folded;
  saveSideFold();
  const head = document.querySelector(`[data-sec-fold="${kind}"]`);
  const body = head && head.parentElement.querySelector('.side-sec-body');
  if (head) head.setAttribute('aria-expanded', folded ? 'false' : 'true');
  if (!body) return;
  body.hidden = folded;
}

/* 改标签 / 分类都只 PATCH 这两个字段，服务端其余字段原样保留 */
async function patchNoteFields(id, patch, okMsg) {
  try {
    await api(`/notes/${id}`, { method: 'PATCH', body: patch });
    await loadData({ silent: true });
    if (okMsg) toast(okMsg);
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* 列表里点一下就是开关：没挂上就挂上，挂上了就摘掉 */
function toggleTagOnNote(id, tagId) {
  const note = noteById(id);
  if (!note) return;
  const has = (note.tags || []).includes(tagId);
  const tags = has ? (note.tags || []).filter((t) => t !== tagId) : [...(note.tags || []), tagId];
  return patchNoteFields(id, { tags }, has ? '已移除标签' : '已添加标签');
}

function removeTagFromNote(id, tagId) {
  const note = noteById(id);
  if (!note) return;
  return patchNoteFields(id, { tags: (note.tags || []).filter((t) => t !== tagId) }, '已移除标签');
}

function removeCatFromNote(id, catId) {
  const note = noteById(id);
  if (!note) return;
  return patchNoteFields(id, { category_ids: catIdsOf(note).filter((c) => c !== catId) }, '已移除分类');
}

async function createTagOnNote(id, name) {
  const clean = String(name || '').trim();
  if (!clean) return;
  try {
    const { tag } = await api('/tags', { method: 'POST', body: { name: clean, hue: Math.floor(Math.random() * 360) } });
    state.tags.push(tag);
    const note = noteById(id);
    await patchNoteFields(id, { tags: [...(note?.tags || []), tag.id] }, '已新建并添加标签');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

function readHTML(n) {
  const words = n.word_count || 0;
  const mins = Math.max(1, Math.round(words / 320));
  const chips = [
    n.pinned ? '<span class="chip-static pinned">置顶</span>' : '',
    n.status === 'draft' ? '<span class="chip-static warn">草稿</span>' : '',
    n.status === 'archived' ? '<span class="chip-static">已归档</span>' : '',
  ].filter(Boolean).join('');

  return `<div class="detail" id="detailRoot">
    <div class="detail-top">
      <button class="back-btn" data-act="back" title="返回列表">${ICON_BACK}</button>
      <div class="detail-top-actions">
        ${chips}
        <button class="btn-ghost" data-act="edit">编辑</button>
      </div>
    </div>

    <div class="read-body">
      <aside class="toc" id="toc" hidden></aside>

      <div class="read-main">
        <div class="detail-head">
          <div class="detail-titles">
            <h1>${esc(n.title || '无标题笔记')}</h1>
          </div>
        </div>

        <article class="md" id="noteArticle">${
          n.content == null
            ? '<div class="article-skeleton"><span></span><span></span><span></span><span></span></div>'
            : md(n.content)
        }</article>
      </div>

      <aside class="read-side" id="readSide">
        ${sideSecHTML('tag', '标签', n)}
        ${sideSecHTML('cat', '分类', n)}
        <div class="side-block">
          ${sideRow('类型', esc(KIND_LABEL[n.kind] || '文档'))}
          ${sideLinkRow(n.source_url)}
          ${sideRow('字数', fmtNum(words))}
          ${sideRow('阅读', `${mins} 分钟`)}
          ${sideRow('更新', dateShort(n.updated_at), dateFull(n.updated_at))}
        </div>
        ${noteLinksHTML(n)}
      </aside>
    </div>
  </div>`;
}

/* ------------------------------ 章节目录 ------------------------------ */
function slugify(text) {
  return String(text)
    .replace(/[`*_~]/g, '')
    .replace(/[^\w\u4e00-\u9fa5-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .toLowerCase();
}

function buildToc() {
  const root = $('#detailRoot');
  const art = $('#noteArticle');
  const toc = $('#toc');
  if (!root || !art || !toc) return;

  const heads = [...art.querySelectorAll('h1, h2, h3, h4')].filter((h) => h.textContent.trim());
  if (heads.length < 2) {
    toc.hidden = true;
    return;
  }

  const minLv = Math.min(...heads.map((h) => Number(h.tagName.slice(1))));
  const used = new Map();
  const items = heads.map((h) => {
    const text = h.textContent.trim();
    let id = slugify(text) || 'sec';
    const n = used.get(id) || 0;
    used.set(id, n + 1);
    if (n) id = `${id}-${n}`;
    h.id = id;
    return { id, text, depth: Math.min(Number(h.tagName.slice(1)) - minLv, 2) };
  });

  toc.innerHTML =
    `<div class="toc-title">目录</div>` +
    items
      .map(
        (it) =>
          `<a class="toc-link" href="#${it.id}" data-toc="${it.id}" style="--d:${it.depth}"><span>${esc(it.text)}</span></a>`,
      )
      .join('');

  toc.hidden = false;
  updateTocActive();
}

function updateTocActive() {
  const toc = $('#toc');
  const content = $('#content');
  if (!toc || toc.hidden || !content) return;
  const links = [...toc.querySelectorAll('.toc-link')];
  if (!links.length) return;

  // 详情页的滚动容器是卡片本身（#detailView），基准线要跟着换
  const host = document.querySelector('#content[data-route="detail"] #detailView') || content;
  const line = host.getBoundingClientRect().top + 96;
  let current = links[0];
  links.forEach((a) => {
    const h = document.getElementById(a.dataset.toc);
    if (h && h.getBoundingClientRect().top <= line) current = a;
  });
  links.forEach((a) => a.classList.toggle('is-active', a === current));
}

function editorHTML(d) {
  return `<div class="detail editor">
    <div class="detail-top">
      <button class="back-btn" data-act="cancel" title="返回">${ICON_BACK}</button>
      <button class="tool-btn ${d.pinned ? 'is-on' : ''}" data-act="pin" title="置顶">${ICON_PIN}</button>
    </div>

    <input id="noteTitle" class="detail-title-input" placeholder="无标题笔记" maxlength="200" />
    <p class="ed-sub"><span id="noteMeta"></span></p>

    <div class="meta-grid">
      ${ddFieldHTML('cat', '分类')}
      ${ddFieldHTML('kind', '类型')}
      ${ddFieldHTML('status', '状态')}
    </div>

    <label class="link-field">
      <span>原文链接<em>原始文章或仓库地址，留空则不显示</em></span>
      <input id="noteUrl" type="text" spellcheck="false" placeholder="https://github.com/owner/repo" />
    </label>

    <div class="tag-picker" id="tagPicker"></div>

    <div class="ed-bar">
      <div class="ed-tabs">
        <button class="${state.tab === 'write' ? 'is-active' : ''}" data-act="tab" data-tab="write">编辑</button>
        <button class="${state.tab === 'preview' ? 'is-active' : ''}" data-act="tab" data-tab="preview">预览</button>
      </div>
      <div class="ed-bar-right">
        <button type="button" class="ed-tool" data-act="insert-link" title="插入链接（⌘/Ctrl + K）">${ICON_LINK}<span>链接</span></button>
        <span class="ed-count" id="edCount"></span>
      </div>
    </div>

    <textarea id="noteContent" spellcheck="false" placeholder="用 Markdown 写：## 二级标题、**粗体**、- 列表、> 引用、| 表 | 格 |、[文字](https://...) 超链接、[[笔记标题]] 关联、三个反引号包住代码块"></textarea>
    <div class="preview md" id="notePreview" hidden></div>

    <div class="ed-actions">
      <span class="ed-hint">⌘S 保存 · Esc 返回</span>
      <div class="ed-actions-btns">
        ${d.id ? '<button class="btn-ghost danger" data-act="delete">删除</button>' : ''}
        <button class="btn-dark" data-act="save">保存</button>
      </div>
    </div>
  </div>`;
}

function afterEditorRender() {
  const d = state.draft;
  if (!d) return;
  if (!Array.isArray(d.category_ids)) d.category_ids = catIdsOf(d);
  $('#noteTitle').value = d.title || '';
  DD_KEYS.forEach(renderDd);
  $('#noteUrl').value = d.source_url || '';
  $('#noteContent').value = d.content || '';
  $('#noteMeta').textContent = d.id
    ? `创建于 ${dateFull(d.created_at)} · 更新于 ${dateFull(d.updated_at)}`
    : '尚未保存的新笔记';

  renderTagPicker();
  updateCount();
  switchTab(state.tab, true);
  $('#noteContent').addEventListener('input', updateCount);
}

function updateCount() {
  const el = $('#noteContent');
  const c = $('#edCount');
  if (!el || !c) return;
  c.textContent = `${el.value.replace(/\s/g, '').length} 字符`;
}

function switchTab(tab, silent) {
  state.tab = tab;
  const ta = $('#noteContent');
  const pv = $('#notePreview');
  if (!ta || !pv) return;
  if (tab === 'preview') {
    pv.innerHTML = md(ta.value);
    pv.hidden = false;
    ta.hidden = true;
  } else {
    pv.hidden = true;
    ta.hidden = false;
    if (!silent) ta.focus();
  }
  $$('.ed-tabs button').forEach((b) => b.classList.toggle('is-active', b.dataset.tab === tab));
}

/* 在光标处 / 选区上插入 Markdown 超链接：工具栏「链接」按钮与 ⌘/Ctrl+K */
function insertLink() {
  const ta = $('#noteContent');
  if (!ta || state.route !== 'edit') return;
  if (state.tab !== 'write') switchTab('write', true);
  const start = ta.selectionStart ?? ta.value.length;
  const end = ta.selectionEnd ?? start;
  const picked = ta.value.slice(start, end).trim();

  openAppModal({
    title: '插入链接',
    desc: '正文里点击链接会在新窗口打开',
    contentHTML: `<label class="app-field"><span>链接地址</span><input id="appModalInput" type="text" maxlength="2000" placeholder="https://example.com" autocomplete="off" spellcheck="false" /></label>
      <label class="app-field"><span>显示文字<em>留空则直接显示网址</em></span><input id="appModalLinkText" type="text" maxlength="200" value="${esc(
        picked,
      )}" placeholder="链接文字" autocomplete="off" /></label>`,
    hint: '支持 http(s) 与 mailto，裸域名自动补 https://',
    okText: '插入',
    read: () => {
      const urlEl = $('#appModalInput');
      const href = safeLinkHref(urlEl.value);
      if (!href) {
        urlEl.classList.add('is-err');
        urlEl.focus();
        setTimeout(() => urlEl.classList.remove('is-err'), 900);
        return null;
      }
      return { href, label: ($('#appModalLinkText')?.value || '').trim() };
    },
  }).then((res) => {
    if (!res || !res.href) return;
    const cur = $('#noteContent');
    if (!cur) return;
    const label = (res.label || res.href).replace(/\s+/g, ' ').replace(/[\[\]]/g, '');
    const mdLink = `[${label}](${res.href})`;
    const s = Math.min(start, cur.value.length);
    const e = Math.min(end, cur.value.length);
    cur.value = cur.value.slice(0, s) + mdLink + cur.value.slice(e);
    const caret = s + mdLink.length;
    cur.focus();
    cur.setSelectionRange(caret, caret);
    updateCount();
  });
}

function renderTagPicker() {
  const chosen = state.draft?.tags || [];
  const box = $('#tagPicker');
  if (!box) return;
  const chips = chosen
    .map((id) => tagById(id))
    .filter(Boolean)
    .map((t) => `<button class="tag-chip is-on" data-pick="${t.id}" title="点击移除标签">#${esc(t.name)}</button>`)
    .join('');
  box.innerHTML =
    chips + '<button class="tag-chip add" data-tag-open title="添加标签" aria-label="添加标签">＋</button>';
}

/* --------------------- 顶栏「标签」：多选标签筛选弹窗 --------------------- */
let filterTagDraft = []; // 弹窗里的暂存选择，点「确认」才生效
let filterTagQuery = '';

function renderTagFilterBtn() {
  const btn = $('#tagFilterBtn');
  if (!btn) return;
  const n = (state.tagFilter || []).length;
  btn.classList.toggle('is-active', n > 0);
  btn.setAttribute('aria-pressed', n > 0 ? 'true' : 'false');
  btn.title = n ? `已按 ${n} 个标签筛选，点击修改` : '按标签筛选';
  const count = $('#tagFilterCount');
  if (count) {
    count.textContent = n ? String(n) : '';
    count.hidden = !n;
  }
}

function openTagFilterModal() {
  filterTagDraft = [...(state.tagFilter || [])];
  filterTagQuery = '';
  const m = $('#tagFilterModal');
  if (!m) return;
  m.hidden = false;
  document.body.classList.add('modal-open');
  const input = $('#filterTagSearch');
  if (input) input.value = '';
  renderTagFilterModal();
  setTimeout(() => input?.focus(), 60);
}

function closeTagFilterModal() {
  const m = $('#tagFilterModal');
  if (m) m.hidden = true;
  filterTagDraft = [];
  filterTagQuery = '';
  const stillOpen = [...document.querySelectorAll('.modal')].some((el) => !el.hidden);
  if (!stillOpen) document.body.classList.remove('modal-open');
}

function renderTagFilterModal() {
  const list = $('#filterTagList');
  if (!list) return;
  const q = filterTagQuery.trim();
  const ql = q.toLowerCase();
  const chosen = filterTagDraft;
  const countOf = (id) => state.notes.filter((n) => (n.tags || []).includes(id)).length;
  const items = state.tags
    .filter((t) => !ql || String(t.name).toLowerCase().includes(ql))
    .map((t) => ({ t, c: countOf(t.id) }))
    .sort((a, b) => b.c - a.c || String(a.t.name).localeCompare(String(b.t.name), 'zh'));

  list.innerHTML = items.length
    ? items
        .map(({ t, c }) => {
          const on = chosen.includes(t.id);
          return `<button type="button" class="filter-tag-item${on ? ' is-on' : ''}" style="--hue:${
            Number(t.hue) || 220
          }" data-filter-tag="${esc(t.id)}" role="option" aria-selected="${on ? 'true' : 'false'}" title="#${esc(
            t.name,
          )} · ${c} 篇笔记">
            <span class="ft-dot" aria-hidden="true"></span>
            <span class="ft-name">#${esc(t.name)}</span>
            <span class="ft-count">${c}</span>
            <span class="ft-check" aria-hidden="true">✓</span>
          </button>`;
        })
        .join('')
    : `<div class="filter-tag-empty">${
        q ? `没有匹配「${esc(q)}」的标签` : '还没有标签，可以先在笔记里或侧栏添加标签'
      }</div>`;

  const hint = $('#tagFilterHint');
  if (hint) {
    hint.textContent = chosen.length
      ? `已选 ${chosen.length} 个标签 · 显示带有其中任一标签的笔记`
      : '未选择标签（确认后显示全部笔记）';
  }
  const clear = $('#tagFilterClear');
  if (clear) clear.disabled = !chosen.length;
  const apply = $('#tagFilterApply');
  if (apply) apply.textContent = chosen.length ? `确认（${chosen.length}）` : '确认';
}

function toggleFilterTag(id) {
  if (!state.tags.some((t) => t.id === id)) return;
  const i = filterTagDraft.indexOf(id);
  if (i >= 0) filterTagDraft.splice(i, 1);
  else filterTagDraft.push(id);
  renderTagFilterModal();
}

function applyTagFilter() {
  const alive = new Set(state.tags.map((t) => t.id));
  const ids = filterTagDraft.filter((id) => alive.has(id));
  state.tagFilter = ids;
  state.nav = { type: 'all', id: null };
  state.route = 'list';
  state.currentId = null;
  state.draft = null;
  closeTagFilterModal();
  renderNav();
  renderRoute();
  renderTagFilterBtn();
  if (isSearchActive()) runSearch({ reset: true });
  toast(ids.length ? `已按 ${ids.length} 个标签筛选` : '已取消标签筛选');
}

/* 标签弹窗：编辑页改草稿、详情页右栏直接改笔记，两处共用；尺寸与「关联笔记」弹窗一致 */
let tagModal = null; // { mode: 'draft' | 'note', noteId, q }

function tagModalChosen() {
  if (!tagModal) return [];
  if (tagModal.mode === 'draft') return state.draft?.tags || [];
  return noteById(tagModal.noteId)?.tags || [];
}

function openTagModal() {
  if (state.route === 'edit' && state.draft) tagModal = { mode: 'draft', q: '' };
  else if (state.route === 'detail' && state.currentId) tagModal = { mode: 'note', noteId: state.currentId, q: '' };
  else return;
  const m = $('#tagModal');
  if (!m) return;
  closeCatModal();
  m.hidden = false;
  document.body.classList.add('modal-open');
  const input = $('#tagPickSearch');
  if (input) input.value = '';
  renderTagModal();
  setTimeout(() => input?.focus(), 60);
}

function closeTagModal() {
  const m = $('#tagModal');
  if (m) m.hidden = true;
  tagModal = null;
  const stillOpen = [...document.querySelectorAll('.modal')].some((el) => !el.hidden);
  if (!stillOpen) document.body.classList.remove('modal-open');
}

function renderTagModal() {
  const list = $('#tagPickList');
  if (!tagModal || !list) return;
  const chosen = tagModalChosen();
  const q = (tagModal.q || '').trim();
  const ql = q.toLowerCase();
  const countOf = (id) => state.notes.filter((n) => (n.tags || []).includes(id)).length;
  const items = state.tags
    .filter((t) => !ql || String(t.name).toLowerCase().includes(ql))
    .map((t) => ({ t, c: countOf(t.id) }))
    .sort((a, b) => b.c - a.c || String(a.t.name).localeCompare(String(b.t.name), 'zh'));

  const rows = items.map(({ t, c }) => {
    const on = chosen.includes(t.id);
    return `<div class="tag-pick-item ${on ? 'is-on' : ''}">
      <button type="button" class="tp-main" data-tag-toggle="${t.id}" role="option" aria-selected="${on ? 'true' : 'false'}">
        <span class="tp-check" aria-hidden="true">✓</span>
        <span class="tp-dot" style="--hue:${Number(t.hue) || 220}"></span>
        <span class="tp-name">#${esc(t.name)}</span>
      </button>
      <span class="tp-end">
        <span class="tp-count" title="${c} 篇笔记使用">${c}</span>
        <button type="button" class="tp-del" data-tag-del="${t.id}" title="删除标签「${esc(t.name)}」" aria-label="删除标签「${esc(t.name)}」">×</button>
      </span>
    </div>`;
  });

  const exact = q && state.tags.some((t) => String(t.name).trim().toLowerCase() === ql);
  if (q && !exact) {
    rows.unshift(`<button type="button" class="tag-pick-item is-new" data-tag-new-name="${esc(q)}" role="option" aria-selected="false">
      <span class="tp-check" aria-hidden="true">＋</span>
      <span class="tp-name">新建「${esc(q)}」</span>
    </button>`);
  }

  list.innerHTML = rows.join('') || '<div class="tag-pick-empty">还没有标签，输入名称回车即可新建</div>';
  const hint = $('#tagModalHint');
  if (hint) hint.textContent = `已选 ${chosen.length} 个 · 共 ${state.tags.length} 个标签`;
}

async function toggleTagInModal(id) {
  if (!tagModal) return;
  if (tagModal.mode === 'draft') {
    if (!state.draft) return;
    if (!Array.isArray(state.draft.tags)) state.draft.tags = [];
    const i = state.draft.tags.indexOf(id);
    if (i >= 0) state.draft.tags.splice(i, 1);
    else state.draft.tags.push(id);
    renderTagPicker();
    renderTagModal();
    return;
  }
  await toggleTagOnNote(tagModal.noteId, id);
  renderTagModal();
}

async function createTagInModal(name) {
  const clean = String(name || '').trim();
  if (!clean || !tagModal) return;
  const dup = state.tags.find((t) => String(t.name).trim().toLowerCase() === clean.toLowerCase());
  if (dup) {
    await toggleTagInModal(dup.id);
    return;
  }
  if (tagModal.mode === 'note') {
    await createTagOnNote(tagModal.noteId, clean);
  } else {
    try {
      const { tag } = await api('/tags', { method: 'POST', body: { name: clean, hue: Math.floor(Math.random() * 360) } });
      state.tags.push(tag);
      state.draft.tags = [...(state.draft.tags || []), tag.id];
      renderTagPicker();
      renderNav();
    } catch (e) {
      if (e.message !== 'unauthorized') toast(e.message, true);
      return;
    }
  }
  if (!tagModal) return;
  tagModal.q = '';
  const input = $('#tagPickSearch');
  if (input) input.value = '';
  renderTagModal();
}

/* 从标签库直接删除：服务端会把这个标签从所有笔记上摘掉 */
async function deleteTagFromLibrary(id) {
  if (!tagModal) return;
  const tag = state.tags.find((t) => t.id === id);
  if (!tag) return;
  const mode = tagModal.mode;
  try {
    const res = await api(`/tags/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const drop = (arr) => (Array.isArray(arr) ? arr.filter((t) => t !== id) : arr);
    state.tags = state.tags.filter((t) => t.id !== id);
    state.notes.forEach((n) => {
      n.tags = drop(n.tags);
    });
    if (state.note) state.note.tags = drop(state.note.tags);
    if (state.draft) state.draft.tags = drop(state.draft.tags);
    if (mode === 'note') {
      await loadData({ silent: true });
    } else {
      renderTagPicker();
      renderNav();
    }
    const affected = Number(res?.affected) || 0;
    toast(affected ? `已删除标签「${tag.name}」，${affected} 篇笔记同步移除` : `已删除标签「${tag.name}」`);
    if (tagModal) renderTagModal();
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* 分类弹窗：和标签弹窗同一套骨架、同一个尺寸（.tag-modal-card），只服务详情页右栏的「＋」 */
let catModal = null; // { noteId, q }

function catModalChosen() {
  const note = catModal ? noteById(catModal.noteId) : null;
  return note ? catIdsOf(note) : [];
}

function openCatModal() {
  if (state.route !== 'detail' || !state.currentId) return;
  catModal = { noteId: state.currentId, q: '' };
  const m = $('#catModal');
  if (!m) return;
  closeTagModal(); // 两个弹窗互斥，别叠在一起
  m.hidden = false;
  document.body.classList.add('modal-open');
  const input = $('#catPickSearch');
  if (input) input.value = '';
  renderCatModal();
  setTimeout(() => input?.focus(), 60);
}

function closeCatModal() {
  const m = $('#catModal');
  if (m) m.hidden = true;
  catModal = null;
  const stillOpen = [...document.querySelectorAll('.modal')].some((el) => !el.hidden);
  if (!stillOpen) document.body.classList.remove('modal-open');
}

function renderCatModal() {
  const list = $('#catPickList');
  if (!catModal || !list) return;
  const chosen = catModalChosen();
  const q = (catModal.q || '').trim();
  const ql = q.toLowerCase();
  const countOf = (id) => state.notes.filter((n) => catIdsOf(n).includes(id)).length;
  const items = state.categories
    .filter((c) => !ql || String(c.name).toLowerCase().includes(ql))
    .map((c) => ({ c, n: countOf(c.id) }))
    .sort((a, b) => b.n - a.n || String(a.c.name).localeCompare(String(b.c.name), 'zh'));

  const rows = items.map(({ c, n }) => {
    const on = chosen.includes(c.id);
    return `<div class="tag-pick-item ${on ? 'is-on' : ''}">
      <button type="button" class="tp-main" data-cat-toggle="${c.id}" role="option" aria-selected="${on ? 'true' : 'false'}">
        <span class="tp-check" aria-hidden="true">✓</span>
        <span class="tp-dot" style="--hue:${ICON_HUE[c.icon] ?? 262}"></span>
        <span class="tp-name">${esc(c.name)}</span>
      </button>
      <span class="tp-end">
        <span class="tp-count" title="${n} 篇笔记使用">${n}</span>
        <button type="button" class="tp-del" data-cat-del="${c.id}" title="删除分类「${esc(c.name)}」" aria-label="删除分类「${esc(c.name)}」">×</button>
      </span>
    </div>`;
  });

  list.innerHTML =
    rows.join('') || '<div class="tag-pick-empty">还没有分类，可在左栏「编辑导航」里新建</div>';
  const hint = $('#catModalHint');
  if (hint) hint.textContent = `已选 ${chosen.length} 个 · 共 ${state.categories.length} 个分类`;
}

async function toggleCatInModal(id) {
  if (!catModal) return;
  const note = noteById(catModal.noteId);
  if (!note) return;
  const ids = catIdsOf(note);
  const has = ids.includes(id);
  if (!has && ids.length >= MAX_CATS) {
    toast(`最多选 ${MAX_CATS} 个分类`, true);
    return;
  }
  const next = has ? ids.filter((c) => c !== id) : [...ids, id];
  await patchNoteFields(catModal.noteId, { category_ids: next }, has ? '已移除分类' : '已添加分类');
  if (catModal) renderCatModal();
}

/* 直接从分类库里删掉：复用「编辑导航」里的同一套确认 + 删除流程 */
async function deleteCatInModal(id) {
  await removeItem('cat', id);
  if (catModal) renderCatModal();
}

/* ------------------------- 分类 / 类型 / 状态：自绘下拉 ------------------------- */
/* 三者共用同一套外观：圆角触发框 + 圆角浮层 + 勾号。分类是多选（点一下打勾、再点取消，
   「未分类」是互斥项）；类型和状态是单选，点一项即选中并收起。 */
const CAT_NONE = '__none__';
const MAX_CATS = 12;
const DD_KEYS = ['cat', 'kind', 'status'];
const DD_MULTI = { cat: true, kind: false, status: false };

function ddWrap(key) {
  return document.querySelector(`.multi[data-dd="${key}"]`);
}

function draftCatIds() {
  const d = state.draft;
  if (!d) return [];
  if (!Array.isArray(d.category_ids)) d.category_ids = catIdsOf(d);
  return d.category_ids;
}

function ddOptions(key) {
  if (key === 'cat') {
    return [{ id: CAT_NONE, label: '未分类' }].concat(
      state.categories.map((c) => ({ id: c.id, label: c.name })),
    );
  }
  const src = key === 'kind' ? KIND_LABEL : STATUS_LABEL;
  return Object.entries(src).map(([id, label]) => ({ id, label }));
}

function ddChosen(key) {
  const d = state.draft;
  if (!d) return [];
  if (key === 'cat') return draftCatIds();
  if (key === 'kind') return [d.kind || 'doc'];
  return [d.status || 'active'];
}

function ddValue(key) {
  const opts = ddOptions(key);
  const labels = ddChosen(key)
    .map((id) => opts.find((o) => o.id === id)?.label)
    .filter(Boolean);
  if (key === 'cat') return { text: labels.join('、') || '未分类', empty: !labels.length };
  return { text: labels[0] || '', empty: false };
}

function renderDd(key) {
  const wrap = ddWrap(key);
  if (!wrap) return;
  const panel = wrap.querySelector('.multi-panel');
  const chosen = ddChosen(key);
  const isOn = (id) => (key === 'cat' && id === CAT_NONE ? chosen.length === 0 : chosen.includes(id));
  panel.innerHTML =
    ddOptions(key)
      .map((o) => {
        const on = isOn(o.id);
        return `<button type="button" class="multi-opt ${on ? 'is-on' : ''}" role="option"
            aria-selected="${on ? 'true' : 'false'}" data-opt="${esc(o.id)}">
          <span class="multi-tick">${ICONS.check}</span>
          <span class="multi-opt-label">${esc(o.label)}</span>
        </button>`;
      })
      .join('') +
    (key === 'cat' && !state.categories.length
      ? '<div class="multi-empty">还没有分类，侧栏「编辑导航」里可以新增</div>'
      : '');
  const { text, empty } = ddValue(key);
  const valEl = wrap.querySelector('.multi-value');
  valEl.textContent = text;
  valEl.classList.toggle('is-empty', empty);
  valEl.title = text;
}

function closeDd(key) {
  const wrap = ddWrap(key);
  if (!wrap) return;
  wrap.dataset.open = 'false';
  wrap.querySelector('.multi-panel').hidden = true;
  wrap.querySelector('.multi-trigger').setAttribute('aria-expanded', 'false');
}

function closeAllDd() {
  DD_KEYS.forEach(closeDd);
}

function openDd(key) {
  const wrap = ddWrap(key);
  if (!wrap) return;
  const trigger = wrap.querySelector('.multi-trigger');
  const panel = wrap.querySelector('.multi-panel');
  DD_KEYS.forEach((k) => k !== key && closeDd(k));
  renderDd(key);
  wrap.dataset.open = 'true';
  trigger.setAttribute('aria-expanded', 'true');
  panel.hidden = false;

  // 浮层用 fixed 定位，避免被 .content 的滚动容器裁掉
  const r = trigger.getBoundingClientRect();
  const width = Math.max(Math.round(r.width), 176);
  panel.style.width = `${width}px`;
  const h = panel.offsetHeight;
  const left = Math.min(Math.max(8, Math.round(r.left)), window.innerWidth - width - 8);
  const below = r.bottom + 6;
  panel.style.left = `${Math.max(8, left)}px`;
  panel.style.top = `${
    below + h > window.innerHeight - 8 ? Math.max(8, Math.round(r.top - h - 6)) : Math.round(below)
  }px`;
}

function toggleDd(key) {
  const wrap = ddWrap(key);
  if (!wrap) return;
  if (wrap.dataset.open === 'true') closeDd(key);
  else openDd(key);
}

/* 勾选 / 单选一项 */
function pickDd(key, id) {
  const d = state.draft;
  if (!d) return;
  if (!DD_MULTI[key]) {
    if (key === 'kind') d.kind = id;
    else d.status = id;
    renderDd(key);
    closeDd(key);
    return;
  }
  const chosen = draftCatIds();
  if (id === CAT_NONE) {
    chosen.length = 0;
  } else {
    const i = chosen.indexOf(id);
    if (i >= 0) chosen.splice(i, 1);
    else if (chosen.length >= MAX_CATS) {
      toast(`最多选 ${MAX_CATS} 个分类`, true);
      return;
    } else chosen.push(id);
  }
  renderDd('cat');
}

/* 输入框组：分类 / 类型 / 状态 共用 */
function ddFieldHTML(key, label) {
  return `<div class="field">
        <span class="field-label">${label}</span>
        <div class="multi" data-dd="${key}" data-open="false">
          <button type="button" class="multi-trigger" data-dd-trigger="${key}" aria-haspopup="listbox" aria-expanded="false">
            <span class="multi-value"></span>
            <span class="multi-chev">${ICON_CHEV}</span>
          </button>
          <div class="multi-panel" role="listbox" aria-multiselectable="${DD_MULTI[key] ? 'true' : 'false'}" hidden></div>
        </div>
      </div>`;
}

function goList() {
  state.route = 'list';
  state.currentId = null;
  state.draft = null;
  renderRoute();
}

function openNote(id) {
  if (!noteById(id)) return;
  state.route = 'detail';
  state.currentId = id;
  state.draft = null;
  state.note = null;
  renderRoute();
  // 正文与关联按需拉取（列表里只有摘要）
  loadNote(id);
}

async function loadNote(id) {
  try {
    const { note } = await api(`/notes/${encodeURIComponent(id)}`);
    if (state.currentId !== id || state.route !== 'detail') return;
    state.note = note;
    renderRoute();
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* 详情页当前要渲染的数据：优先用刚拉回来的完整笔记 */
function currentNote() {
  if (state.note && state.note.id === state.currentId) return state.note;
  const lean = noteById(state.currentId);
  return lean ? { ...lean, content: null, links: null } : null;
}

function newNote() {
  state.draft = emptyDraft();
  state.route = 'edit';
  state.currentId = null;
  state.tab = 'write';
  renderRoute();
  setTimeout(() => $('#noteTitle')?.focus(), 60);
}

async function startEdit() {
  let n = state.note && state.note.id === state.currentId && state.note.content != null ? state.note : null;
  if (!n) {
    try {
      const res = await api(`/notes/${encodeURIComponent(state.currentId)}`);
      n = res.note;
    } catch (e) {
      if (e.message !== 'unauthorized') toast(e.message, true);
      return;
    }
  }
  state.draft = { ...n, tags: [...(n.tags || [])], category_ids: [...catIdsOf(n)] };
  state.route = 'edit';
  state.tab = 'write';
  renderRoute();
  setTimeout(() => $('#noteTitle')?.focus(), 60);
}

function cancelEdit() {
  if (state.draft && state.draft.id) {
    state.currentId = state.draft.id;
    state.route = 'detail';
    state.draft = null;
    state.note = null;
    renderRoute();
    loadNote(state.currentId);
  } else {
    goList();
  }
}

async function saveNote() {
  const d = state.draft;
  if (!d) return;
  const sourceUrl = normalizeUrl($('#noteUrl').value);
  if (sourceUrl === null) {
    toast('原文链接格式不对，填 http(s) 地址或域名即可', true);
    $('#noteUrl').focus();
    return;
  }
  const payload = {
    title: $('#noteTitle').value.trim() || '无标题笔记',
    content: $('#noteContent').value,
    category_ids: [...draftCatIds()],
    kind: d.kind || 'doc',
    status: d.status || 'active',
    pinned: d.pinned ? 1 : 0,
    tags: d.tags,
    source_url: sourceUrl,
  };
  const btn = $('[data-act="save"]');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '保存中…';
  }
  try {
    const { note } = d.id
      ? await api(`/notes/${d.id}`, { method: 'PATCH', body: payload })
      : await api('/notes', { method: 'POST', body: payload });
    state.draft = null;
    state.currentId = note.id;
    state.route = 'detail';
    state.note = note;                 // 保存接口返回的就是完整笔记
    await loadData({ silent: true });
    loadNote(note.id);                 // 再拉一次带 links 的版本
    toast('已保存');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
    if (btn) {
      btn.disabled = false;
      btn.textContent = '保存';
    }
  }
}

async function deleteNote() {
  const id = state.route === 'edit' ? state.draft?.id : state.currentId;
  if (!id) return;
  const note = noteById(id);
  const ok = await askConfirm({
    title: '删除这篇笔记？',
    message: `《${note?.title || '无标题笔记'}》删除后不可恢复。`,
    hint: '该操作不可撤销',
    okText: '删除',
  });
  if (!ok) return;
  try {
    await api(`/notes/${id}`, { method: 'DELETE' });
    state.draft = null;
    state.currentId = null;
    state.note = null;
    state.route = 'list';
    await loadData();
    toast('已删除');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* ------------------------------ 关联笔记 ------------------------------ */
/* 写法：正文里写 [[另一篇笔记的标题]]，也可以 [[标题|显示文字]]。
   不建表、不加接口：把全部笔记标题建成索引，出链 / 反链都在前端算，
   MCP 写入的笔记同样能被解析。标题改了，链接自动跟着走。 */
let linkIndex = null;

function invalidateLinkIndex() {
  linkIndex = null;
}

function normTitle(s) {
  return String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
}

function unescHtml(s) {
  return String(s)
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/* 兼容 agent 早期写法：正文里用「（id `uuid`）」标注关联（没写成 [[标题]]）。
   这里把 id 引用当成一条关联读出来，渲染时再换成可点击的标题链接。 */
const ID_REF_RE = /[（(]\s*id[：:]?\s*`?([0-9a-fA-F][0-9a-fA-F-]{7,40})`?\s*[）)]/gi;

function idRefs(text) {
  const out = [];
  const re = new RegExp(ID_REF_RE.source, 'gi');
  let m;
  while ((m = re.exec(String(text || '')))) {
    const note = noteById(m[1].trim());
    if (note) out.push({ title: note.title, label: '' });
  }
  return out;
}

/* 把「（id `uuid`）」换成标题链接：
   正文前面已经提到过这篇笔记（写了全标题，或「仓库名 —— 描述」里那段仓库名）时，
   直接把已有文字包成链接，括号里的 id 丢掉，避免同一句话里出现两遍标题 */
function normalizeIdRefs(text) {
  const src = String(text || '');
  const re = new RegExp(ID_REF_RE.source, 'gi');
  let out = '';
  let last = 0;
  let m;
  while ((m = re.exec(src))) {
    const note = noteById(String(m[1]).trim());
    const seg = src.slice(last, m.index);
    last = re.lastIndex;
    if (!note || !note.title) {
      out += seg + m[0];
      continue;
    }
    const title = note.title;
    const trimmed = seg.replace(/[\s\u3000]+$/, '');
    // 全标题优先；「X —— 描述」这种标题退一步用 X 去匹配正文
    const short = title.split(/\s+——\s+/)[0].trim();
    let used = '';
    let at = -1;
    for (const cand of [title, short]) {
      if (!cand || cand.length < 4) continue;
      const i = trimmed.lastIndexOf(cand);
      if (i >= 0) {
        used = cand;
        at = i;
        break;
      }
    }
    const link = used === title ? `[[${title}]]` : `[[${title}|${used}]]`;
    if (used) out += `${trimmed.slice(0, at)}${link}${trimmed.slice(at + used.length)}`;
    else out += `${seg}${link}`;
  }
  return out + src.slice(last);
}

function linkRefs(text) {
  const out = [];
  // 代码块 / 行内代码里的 [[...]] 不算关联
  const clean = String(text || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ');
  const re = /\[\[([^\[\]|\n]{1,200})(?:\|([^\[\]\n]{1,200}))?\]\]/g;
  let m;
  while ((m = re.exec(clean))) {
    const title = m[1].trim();
    if (!title) continue;
    out.push({ title, label: (m[2] || '').trim() });
  }
  out.push(...idRefs(String(text || '')));
  return out;
}

function getLinkIndex() {
  if (linkIndex) return linkIndex;

  const byTitle = new Map();
  state.notes.forEach((n) => {
    const key = normTitle(n.title);
    if (!key) return;
    if (!byTitle.has(key)) byTitle.set(key, n); // 同名时取最新的那条（notes 已按更新时间倒序）
  });

  /* 2.0：列表里已经没有正文，「谁引用了谁」由服务端 note_links 算。
     这里只保留标题索引，供正文里的 [[标题]] 找到对应笔记（跳转用）。 */
  linkIndex = { byTitle, out: new Map(), back: new Map(), missing: new Map() };
  return linkIndex;
}

function resolveNoteByTitle(title) {
  const raw = unescHtml(title).trim();
  // 也支持 [[id:uuid]]，agent 拿不准标题时可以直接按 id 关联
  const byId = raw.match(/^id[:：]\s*([0-9a-fA-F-]{8,40})$/);
  if (byId) return noteById(byId[1].trim()) || null;
  const key = normTitle(raw);
  if (!key) return null;
  return getLinkIndex().byTitle.get(key) || null;
}

/* 一篇笔记的关联：优先用服务端按 ID 算好的 links（正文解析 + 手动关联 + 失效引用） */
function noteLinks(id) {
  const links = (state.note && state.note.id === id && state.note.links) || null;
  if (links) return links;
  // 还没拉到（或旧接口）：退回只显示「正文里提到的」的轻量结果
  const idx = getLinkIndex();
  return {
    out: (idx.out.get(id) || []).map((r) => ({
      note: noteById(r.id),
      relation: 'references',
      relation_label: '引用',
      origin: 'wikilink',
      direction: 'out',
      label: r.label,
    })).filter((r) => r.note),
    back: (idx.back.get(id) || []).map((nid) => ({
      note: noteById(nid),
      relation: 'references',
      relation_label: '引用',
      reverse_label: '被引用',
      origin: 'wikilink',
      direction: 'in',
    })).filter((r) => r.note),
    broken: (idx.missing.get(id) || []).map((t) => ({ raw_title: t })),
    counts: null,
  };
}

const ICON_LINK = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M9.5 14.5 14.5 9.5"/><path d="M11 7.5 12.8 5.7a3.8 3.8 0 0 1 5.4 5.4L16.4 13"/><path d="M13 16.5 11.2 18.3a3.8 3.8 0 0 1-5.4-5.4L7.6 11"/></svg>`;

function linkCardHTML(item, tagLabel) {
  const note = item.note || {};
  const cats = (note.category_names || []).join('、') || '未分类';
  const rel = tagLabel || item.relation_label || '';
  return `<a class="link-card" href="#note-${note.id}" data-note="${note.id}" title="打开《${esc(
    note.title || '无标题笔记',
  )}》">
      <span class="link-card-title">${esc(note.title || '无标题笔记')}</span>
      <span class="link-card-meta">${rel ? `<em class="link-rel">${esc(rel)}</em> · ` : ''}${esc(cats)} · ${esc(
        dateShort(note.updated_at),
      )}</span>
      ${note.excerpt ? `<span class="link-card-ex">${esc(note.excerpt)}</span>` : ''}
    </a>`;
}

function noteLinksHTML(n) {
  if (!n.links && n.content == null) return '';
  const links = noteLinks(n.id);
  const out = links.out || [];
  const back = links.back || [];
  const broken = links.broken || [];
  const loading = !n.links && n.content != null;

  const group = (title, items, labelOf) =>
    items.length
      ? `<div class="link-group">
          <div class="link-group-title">${title}<em>${items.length}</em></div>
          <div class="link-cards">${items.map((it) => linkCardHTML(it, labelOf ? labelOf(it) : '')).join('')}</div>
        </div>`
      : '';

  const brokenLine = broken.length
    ? `<div class="link-missing">未找到：${broken
        .map((b) => `「${esc(String(b.raw_title || '').replace(/^id:/, 'id '))}」`)
        .join('、')}</div>`
    : '';

  return `<section class="note-links" id="noteLinks">
      <div class="note-links-head">
        ${ICON_LINK}<span>关联笔记</span>
        <button class="link-add-btn" data-act="pick-link" title="手动关联另一篇笔记">${ICON_PLUS}</button>
      </div>
      ${
        loading
          ? '<div class="link-loading">正在读取关联…</div>'
          : group('本文关联', out) + group('被这些笔记关联', back, (it) => it.reverse_label) + brokenLine ||
            (!out.length && !back.length && !broken.length
              ? '<div class="link-empty">还没有关联笔记，点右上角「＋」或在正文里写 [[标题]]</div>'
              : '')
      }
    </section>`;
}

/* ------------------------------ 迷你 Markdown ----------------------------- */
/* 正文外链：只放行 http(s) / mailto，裸域名补 https://，非法地址返回 null */
function safeLinkHref(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  if (/^mailto:/i.test(s)) return /^mailto:[^\s<>"']+$/i.test(s) ? s : null;
  return normalizeUrl(s);
}

/* 所有正文外链统一带 target="_blank"，点击在新窗口 / 新标签页打开 */
function extAnchorHTML(href, labelHTML) {
  return `<a class="md-link" href="${esc(href)}" target="_blank" rel="noopener noreferrer">${labelHTML}</a>`;
}

/* 行内强调（输入须是已转义的 HTML 片段） */
function emphHTML(out) {
  return out
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>');
}

/* 去掉裸网址末尾紧跟着的句读 / 不成对的右括号 */
function trimUrlEnd(url) {
  let s = url;
  for (;;) {
    const ch = s[s.length - 1];
    if (!ch) break;
    if (/[.,;:!?'"`]/.test(ch)) {
      s = s.slice(0, -1);
      continue;
    }
    if (ch === ')' || ch === ']') {
      const open = ch === ')' ? '(' : '[';
      const opens = s.split(open).length - 1;
      const closes = s.split(ch).length - 1;
      if (closes > opens) {
        s = s.slice(0, -1);
        continue;
      }
    }
    break;
  }
  return s;
}

function inlineMd(src) {
  const tokens = [];
  const hold = (html) => `\u0000t${tokens.push(html) - 1}\u0000`;
  let text = String(src ?? '');

  // 行内代码先抽出来，避免里面的链接 / [[...]] / ** / * 被当成语法
  text = text.replace(/`([^`\n]+)`/g, (m, code) => hold(`<code>${esc(code)}</code>`));

  // [[笔记标题]] / [[笔记标题|显示文字]] → 站内跳转
  text = text.replace(/\[\[([^\[\]|\n]{1,200})(?:\|([^\[\]\n]{1,200}))?\]\]/g, (m, title, label) => {
    const t = title.trim();
    const labelText = (label || '').trim() || t;
    const target = resolveNoteByTitle(t);
    if (!target) {
      return hold(
        `<span class="wikilink is-missing" title="没有找到标题为「${esc(t)}」的笔记">${esc(labelText)}</span>`,
      );
    }
    return hold(
      `<a class="wikilink" href="#note-${esc(target.id)}" data-note="${esc(target.id)}" title="打开《${esc(
        target.title,
      )}》">${esc(labelText)}</a>`,
    );
  });

  // [文字](https://...) → 外链（支持裸域名、<url> 写法与一层括号）
  text = text.replace(/\[([^\]\n]+)\]\(\s*<?((?:[^()\s<>]|\([^()\s]*\))+)>?\s*\)/g, (m, label, url) => {
    const href = safeLinkHref(url);
    if (!href) return m;
    return hold(extAnchorHTML(href, emphHTML(esc(label))));
  });

  // <https://...> / <mailto:...> 尖括号自动链接
  text = text.replace(/<(https?:\/\/[^\s<>]+|mailto:[^\s<>]+)>/gi, (m, url) => {
    const href = safeLinkHref(url);
    if (!href) return m;
    return hold(extAnchorHTML(href, esc(url)));
  });

  // 正文里直接写的裸网址（https://... / www....）也变成可点击的外链。
  // 只吃 ASCII URL 合法字符，避免把紧跟其后的中文正文 / 标点一起吞进链接里
  text = text.replace(
    /(^|[^A-Za-z0-9@._-])((?:https?:\/\/|www\.)[A-Za-z0-9\-._~:/?#\[\]@!$&'()*+,;=%]+)/gi,
    (m, pre, rawUrl) => {
      const display = trimUrlEnd(rawUrl);
      if (!display) return pre + rawUrl;
      const tail = rawUrl.slice(display.length);
      const href = safeLinkHref(display);
      if (!href) return pre + rawUrl;
      return pre + hold(extAnchorHTML(href, esc(display))) + tail;
    },
  );

  const out = emphHTML(esc(text));
  // 占位符可能嵌套（如链接文字里带行内代码），多还原几轮
  let html = out;
  for (let pass = 0; pass < 4 && html.includes('\u0000t'); pass++) {
    html = html.replace(/\u0000t(\d+)\u0000/g, (m, i) => tokens[Number(i)] || '');
  }
  return html;
}

/* 表格：拆分单元格（支持 \| 转义，[[标题|显示文字]] 里的竖线不算分隔） */
function mdCells(line) {
  let t = String(line).trim();
  t = t.replace(/^\|/, '').replace(/\|$/, '');
  const cells = [];
  let cur = '';
  let inLink = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (ch === '\\' && t[i + 1] === '|') {
      cur += '|';
      i += 1;
      continue;
    }
    if (!inLink && ch === '[' && t[i + 1] === '[') {
      inLink = true;
      cur += '[[';
      i += 1;
      continue;
    }
    if (inLink && ch === ']' && t[i + 1] === ']') {
      inLink = false;
      cur += ']]';
      i += 1;
      continue;
    }
    if (ch === '|' && !inLink) {
      cells.push(cur.trim());
      cur = '';
      continue;
    }
    cur += ch;
  }
  cells.push(cur.trim());
  return cells;
}

function mdIsRow(line) {
  return /^\s*\|/.test(line) || /\|\s*$/.test(line);
}

function mdIsDelim(line) {
  const t = String(line).trim();
  return /\|/.test(t) && /^[\s|:-]+$/.test(t) && /-/.test(t);
}

function mdAligns(cells) {
  return cells.map((c) => {
    const l = c.startsWith(':');
    const r = c.endsWith(':');
    return l && r ? 'center' : r ? 'right' : l ? 'left' : '';
  });
}

function mdTable(header, aligns, rows) {
  const n = header.length;
  const cell = (tag, text, i) => {
    const al = aligns[i] ? ` style="text-align:${aligns[i]}"` : '';
    return `<${tag}${al}>${text === '' ? '' : inlineMd(text)}</${tag}>`;
  };
  const pad = (cells) => {
    const out = cells.slice(0, n);
    while (out.length < n) out.push('');
    return out;
  };
  const head = `<tr>${pad(header).map((c, i) => cell('th', c, i)).join('')}</tr>`;
  const body = rows
    .map((cells) => `<tr>${pad(cells).map((c, i) => cell('td', c, i)).join('')}</tr>`)
    .join('');
  return `<div class="md-table"><table><thead>${head}</thead>${body ? `<tbody>${body}</tbody>` : ''}</table></div>`;
}

function md(src) {
  const blocks = [];
  let text = String(src || '').replace(/\r\n/g, '\n');
  text = text.replace(/```[^\n]*\n([\s\S]*?)```/g, (m, code) => {
    blocks.push(`<pre><code>${esc(code.replace(/\n$/, ''))}</code></pre>`);
    return `\u0000${blocks.length - 1}\u0000`;
  });
  // 老笔记里的「（id `uuid`）」改写成 [[标题]]，渲染成可点击的关联
  text = normalizeIdRefs(text);

  const lines = text.split('\n');
  let html = '';
  let list = null;
  let para = [];
  let quote = [];

  const flushPara = () => {
    if (para.length) {
      html += `<p>${inlineMd(para.join(' '))}</p>`;
      para = [];
    }
  };
  const flushList = () => {
    if (list) {
      html += `</${list}>`;
      list = null;
    }
  };
  const flushQuote = () => {
    if (quote.length) {
      html += `<blockquote>${quote.map((q) => inlineMd(q)).join('<br />')}</blockquote>`;
      quote = [];
    }
  };
  const flushAll = () => {
    flushPara();
    flushList();
    flushQuote();
  };

  for (let li = 0; li < lines.length; li++) {
    const raw = lines[li];
    const line = raw.replace(/\s+$/, '');
    const ph = line.match(/^\u0000(\d+)\u0000$/);
    if (ph) {
      flushAll();
      html += blocks[Number(ph[1])] || '';
      continue;
    }
    if (!line.trim()) {
      flushAll();
      continue;
    }

    /* 表格：当前行是行首，且下一行是分隔行（|---|:--:|） */
    const strictRow = mdIsRow(line);
    const looseRow = !strictRow && /\S\s*\|\s*\S/.test(line);
    if ((strictRow || looseRow) && li + 1 < lines.length && mdIsDelim(lines[li + 1])) {
      flushAll();
      const isRow = strictRow ? mdIsRow : (s) => /\S\s*\|\s*\S/.test(s) && !mdIsDelim(s);
      const header = mdCells(line);
      const aligns = mdAligns(mdCells(lines[li + 1]));
      /* 有些笔记行的换行丢了，行尾 | 和下一行行首 | 粘成 ||，整张表挤成一行。
         这里把 || 还原成换行再逐行切分，避免单元格错位。 */
      const rows = [];
      let j = li + 2;
      for (; j < lines.length; j++) {
        if (!isRow(lines[j])) break;
        const parts = lines[j].replace(/\|\|/g, '|\n|').split('\n');
        for (const part of parts) {
          const cells = mdCells(part);
          if (cells.some((c) => c !== '')) rows.push(cells);
        }
      }
      html += mdTable(header, aligns, rows);
      li = j - 1;
      continue;
    }

    const h = line.match(/^(#{1,6})\s+(.*)$/);
    if (h) {
      flushAll();
      const level = Math.min(h[1].length + 1, 4);
      html += `<h${level}>${inlineMd(h[2])}</h${level}>`;
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(line.trim())) {
      flushAll();
      html += '<hr />';
      continue;
    }

    const bq = line.match(/^>\s?(.*)$/);
    if (bq) {
      flushPara();
      flushList();
      quote.push(bq[1]);
      continue;
    }
    flushQuote();

    const ul = line.match(/^\s*[-*+]\s+(.*)$/);
    const ol = line.match(/^\s*\d+\.\s+(.*)$/);
    if (ul || ol) {
      flushPara();
      const want = ul ? 'ul' : 'ol';
      if (list !== want) {
        flushList();
        html += `<${want}>`;
        list = want;
      }
      let item = (ul || ol)[1];
      const check = item.match(/^\[( |x|X)\]\s*(.*)$/);
      if (check) {
        const done = check[1].toLowerCase() === 'x';
        item = `${done ? '☑' : '☐'} ${check[2]}`;
      }
      html += `<li>${inlineMd(item)}</li>`;
      continue;
    }
    flushList();

    para.push(line);
  }
  flushAll();
  return html || '<p style="color:#b3b9c8">（空白）</p>';
}

/* ------------------------------ 导航编辑逻辑 ------------------------------ */
function moveItem(type, id, delta) {
  const arr = type === 'tag' ? state.tags : state.categories;
  const idx = arr.findIndex((x) => x.id === id);
  const to = idx + delta;
  if (idx < 0 || to < 0 || to >= arr.length) return;
  const [item] = arr.splice(idx, 1);
  arr.splice(to, 0, item);
  renderNav();
  api('/nav/reorder', { method: 'POST', body: { type: type === 'tag' ? 'tags' : 'categories', ids: arr.map((x) => x.id) } }).catch(
    (e) => e.message !== 'unauthorized' && toast(e.message, true),
  );
}

function startRename(el) {
  const row = el.closest('.nav-item');
  const type = row.dataset.editType;
  const id = row.dataset.id;
  const nameEl = row.querySelector('.nav-edit-name');
  const input = document.createElement('input');
  input.className = 'nav-rename-input';
  input.value = nameEl.textContent;
  nameEl.replaceWith(input);
  input.focus();
  input.select();

  const commit = async () => {
    const name = input.value.trim();
    const target = type === 'tag' ? state.tags.find((t) => t.id === id) : state.categories.find((c) => c.id === id);
    if (name && target && name !== target.name) {
      try {
        await api(`/${type === 'tag' ? 'tags' : 'categories'}/${id}`, { method: 'PATCH', body: { name } });
        target.name = name;
      } catch (e) {
        if (e.message !== 'unauthorized') toast(e.message, true);
      }
    }
    await loadData();
  };
  input.addEventListener('blur', commit, { once: true });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') input.blur();
    if (e.key === 'Escape') {
      input.value = nameEl.textContent;
      input.blur();
    }
  });
}

async function cycleIcon(id) {
  const cat = state.categories.find((c) => c.id === id);
  if (!cat) return;
  const i = ICON_KEYS.indexOf(cat.icon);
  const next = ICON_KEYS[(i + 1) % ICON_KEYS.length];
  try {
    await api(`/categories/${id}`, { method: 'PATCH', body: { icon: next } });
    cat.icon = next;
    renderNav();
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

async function addItem(kind, groupId) {
  const label = kind === 'tag' ? '标签' : '分类';
  const name = await askText({
    title: `新建${label}`,
    label: `${label}名称`,
    value: kind === 'tag' ? '新标签' : '新分类',
    placeholder: `给这个${label}起个名字`,
    hint: kind === 'tag' ? '标签可以挂到多篇笔记上' : '分类只属于一个分组',
    okText: '创建',
  });
  if (!name) return;
  try {
    if (kind === 'tag') {
      await api('/tags', { method: 'POST', body: { name, hue: Math.floor(Math.random() * 360) } });
    } else {
      await api('/categories', {
        method: 'POST',
        body: { name, group_id: groupId, icon: 'folder' },
      });
    }
    await loadData();
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

async function removeItem(type, id) {
  const target = type === 'tag' ? state.tags.find((t) => t.id === id) : state.categories.find((c) => c.id === id);
  if (!target) return;
  const ok = await askConfirm({
    title: type === 'tag' ? '删除这个标签？' : '删除这个分类？',
    message:
      type === 'tag'
        ? `标签「${target.name}」会被从所有笔记上移除，笔记本身不受影响。`
        : `分类「${target.name}」会被删除，里面的笔记会变成「未分类」。`,
    okText: '删除',
  });
  if (!ok) return;
  try {
    await api(`/${type === 'tag' ? 'tags' : 'categories'}/${id}`, { method: 'DELETE' });
    await loadData();
    toast('已删除');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* --------------------------------- 设置 ---------------------------------- */
function updateUserChrome() {
  const el = $('.avatar');
  if (el) el.textContent = (state.user || 'admin').slice(0, 1).toUpperCase();
  el?.setAttribute('title', `已登录：${state.user || 'admin'}`);
  const session = $('#setSessionUser');
  if (session) session.textContent = state.user || '—';
}

async function leaveEditOk() {
  if (state.route !== 'edit') return true;
  const title = ($('#noteTitle')?.value || '').trim();
  const body = ($('#noteContent')?.value || '').trim();
  if (!title && !body) return true;
  return await askConfirm({
    title: '离开编辑？',
    message: '这篇笔记还没保存，离开会丢失刚才的修改。',
    hint: '可以先点「取消」回去保存',
    okText: '离开',
    danger: false,
  });
}

function fmtMcpTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

function renderMcpKeys() {
  const box = $('#mcpKeyList');
  if (!box) return;
  const keys = state.mcpKeys || [];
  if (!keys.length) {
    box.innerHTML = '<div class="mcp-empty">还没有密钥。在上面起个设备名称，点「新建密钥」后把地址填进 MCP 客户端即可。</div>';
    return;
  }
  box.innerHTML = keys
    .map((k) => {
      const meta = [`创建于 ${fmtMcpTime(k.created_at) || '—'}`];
      meta.push(
        k.last_used_at
          ? `最近使用 ${fmtMcpTime(k.last_used_at)}${k.last_used_ip ? ` · ${k.last_used_ip}` : ''}`
          : '尚未使用',
      );
      return `<article class="mcp-key" data-mcp-id="${esc(k.id)}">
        <div class="mcp-key-head">
          <div class="mcp-key-title">
            <span class="mcp-key-name">${esc(k.name)}</span>
            <span class="mcp-key-meta">${esc(meta.join(' · '))}</span>
          </div>
          <div class="mcp-key-actions">
            <button type="button" class="btn-ghost sm" data-mcp-rotate="${esc(k.id)}">重置密钥</button>
            <button type="button" class="btn-ghost sm danger" data-mcp-del="${esc(k.id)}">删除</button>
          </div>
        </div>
        <div class="copy-field">
          <input readonly value="${esc(k.mcp_url || '')}" data-mcp-url="${esc(k.id)}" aria-label="${esc(k.name)} 的 MCP 地址" />
          <button type="button" class="btn-dark sm" data-mcp-copy="${esc(k.id)}">复制</button>
        </div>
      </article>`;
    })
    .join('');
}

async function loadMcpInfo() {
  try {
    const info = await api('/settings');
    state.mcpKeys = info.mcp_keys || [];
    $('#pwdWarn').hidden = !info.default_password;
    renderMcpKeys();
  } catch (e) {
    if (e.message !== 'unauthorized') {
      $('#mcpMsg').textContent = '获取 MCP 密钥失败';
      $('#mcpKeyList').innerHTML = '<div class="mcp-empty">加载失败，请稍后重试。</div>';
    }
  }
}

async function copyText(text, inputEl) {
  if (!text) return false;
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    if (!inputEl) return false;
    const prev = inputEl.hasAttribute('readonly');
    inputEl.removeAttribute('readonly');
    inputEl.select();
    inputEl.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {
      ok = false;
    }
    if (prev) inputEl.setAttribute('readonly', 'readonly');
    return ok;
  }
}

async function copyMcpUrl(id, btn) {
  const item = (state.mcpKeys || []).find((k) => k.id === id);
  const input = btn?.closest('.mcp-key')?.querySelector('input');
  const text = item?.mcp_url || input?.value || '';
  if (!text) return;
  const ok = await copyText(text, input);
  toast(ok ? `已复制「${item ? item.name : 'MCP'}」的地址` : '复制失败，请手动选择复制', !ok);
  if (ok && btn) {
    const old = btn.textContent;
    btn.textContent = '已复制';
    setTimeout(() => {
      if (btn.isConnected) btn.textContent = old;
    }, 1200);
  }
}

async function createMcpKey() {
  const input = $('#mcpNewName');
  const btn = $('#mcpCreate');
  const msg = $('#mcpMsg');
  if (!btn || btn.disabled) return;
  const name = (input?.value || '').trim();
  msg.textContent = '';
  btn.disabled = true;
  btn.textContent = '创建中…';
  try {
    const res = await api('/mcp-keys', { method: 'POST', body: { name } });
    const item = res.mcp_key;
    state.mcpKeys = [item, ...(state.mcpKeys || [])];
    if (input) input.value = '';
    renderMcpKeys();
    toast(`已为「${item.name}」创建密钥`);
  } catch (e) {
    if (e.message !== 'unauthorized') {
      msg.textContent = e.message || '创建失败';
      toast(e.message || '创建失败', true);
    }
  } finally {
    btn.disabled = false;
    btn.textContent = '新建密钥';
  }
}

async function rotateMcpKey(id) {
  const item = (state.mcpKeys || []).find((k) => k.id === id);
  if (!item) return;
  const ok = await askConfirm({
    title: `重置「${item.name}」的密钥？`,
    message: '重置后这台设备原来的 MCP 地址会立即失效，需要把新地址重新填进客户端；其他设备不受影响。',
    okText: '重置密钥',
  });
  if (!ok) return;
  try {
    const res = await api(`/mcp-keys/${encodeURIComponent(id)}/rotate`, { method: 'POST' });
    const updated = res.mcp_key;
    state.mcpKeys = (state.mcpKeys || []).map((k) => (k.id === id ? updated : k));
    renderMcpKeys();
    toast(`已重置「${updated.name}」的密钥`);
  } catch (e) {
    if (e.message === 'unauthorized') return;
    if (e.code === 'not_found') {
      await loadMcpInfo();
      toast('这条密钥已不存在，已刷新列表', true);
      return;
    }
    toast(e.message || '重置失败', true);
  }
}

async function deleteMcpKey(id) {
  const item = (state.mcpKeys || []).find((k) => k.id === id);
  if (!item) return;
  const ok = await askConfirm({
    title: `删除「${item.name}」的密钥？`,
    message: '删除后这台设备的 MCP 地址立即失效，需要重新创建密钥并填进客户端；其他设备不受影响。',
    okText: '删除密钥',
  });
  if (!ok) return;
  try {
    await api(`/mcp-keys/${encodeURIComponent(id)}`, { method: 'DELETE' });
    state.mcpKeys = (state.mcpKeys || []).filter((k) => k.id !== id);
    renderMcpKeys();
    toast(`已删除「${item.name}」的密钥`);
  } catch (e) {
    if (e.message === 'unauthorized') return;
    if (e.code === 'not_found') {
      state.mcpKeys = (state.mcpKeys || []).filter((k) => k.id !== id);
      renderMcpKeys();
      toast('这条密钥已不存在，已从列表移除');
      return;
    }
    toast(e.message || '删除失败', true);
  }
}

/* ---------------------------- 设置页分页导航 ---------------------------- */
/* 基础（账号 / 会话）· Agent（MCP）· 备份（导出）；默认停在基础页 */
const SETTINGS_TABS = ['basic', 'agent', 'backup'];

function setSettingsTab(name) {
  const tab = SETTINGS_TABS.includes(name) ? name : 'basic';
  state.settingsTab = tab;
  /* 先记下滚轮目标值：面板从隐藏变可见时浏览器可能触发一次 scrollTop=0 的 scroll 事件 */
  const backupHour = state.backupHour ?? 3;
  const backupMinute = state.backupMinute ?? 0;
  const nav = $('#settingsTabs');
  if (nav) {
    nav.querySelectorAll('[data-stab]').forEach((btn) => {
      const on = btn.dataset.stab === tab;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }
  document.querySelectorAll('.settings-panel[data-spanel]').forEach((el) => {
    el.hidden = el.dataset.spanel !== tab;
  });
  // 面板隐藏时无法设置 scrollTop，切到备份分页后再把时间滚轮滚到当前值
  if (tab === 'backup') {
    requestAnimationFrame(() => setTimeWheel(backupHour, backupMinute, false));
  }
}

/* 导出：走后端 /api/backup/export（全表备份，含正文 / 标签 / 关联） */
async function exportBackup() {
  const btn = $('#exportBackup');
  const msg = $('#backupMsg');
  if (msg) msg.textContent = '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '打包中…';
  }
  try {
    const res = await fetch('/api/backup/export', { credentials: 'same-origin' });
    if (res.status === 401) {
      showLogin();
      throw new Error('登录已过期，请重新登录');
    }
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.message || data.error || '导出失败');
    }
    const blob = await res.blob();
    const dispo = res.headers.get('content-disposition') || '';
    const hit = /filename="?([^";]+)"?/.exec(dispo);
    const name = hit ? hit[1] : `notes-backup-${Date.now()}.json`;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
    toast(`已导出 ${(blob.size / 1024).toFixed(0)} KB`);
  } catch (e) {
    if (msg) msg.textContent = e.message || '导出失败';
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '导出 JSON';
    }
  }
}

/* 导入：整体替换现有内容，先确认再传 */
async function importBackupFile(file) {
  const msg = $('#backupMsg');
  if (msg) msg.textContent = '';
  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    if (msg) msg.textContent = '这个文件不是合法的 JSON';
    return;
  }

  const noteCount =
    (payload && payload.counts && payload.counts.notes) ||
    (payload && payload.tables && Array.isArray(payload.tables.notes) && payload.tables.notes.length) ||
    (payload && Array.isArray(payload.notes) ? payload.notes.length : 0);
  const when = payload && payload.exported_at ? new Date(payload.exported_at).toLocaleString() : '未知时间';

  const ok = await openAppModal({
    title: '用备份覆盖当前笔记库？',
    contentHTML:
      `<p class="app-modal-text">备份时间：${esc(when)}，包含 ${esc(String(noteCount))} 篇笔记。</p>` +
      `<p class="app-modal-text">导入后，现在的分组、分类、标签、笔记和关联都会被这份备份整体替换；账号与密码不受影响。此操作无法撤销。</p>`,
    hint: '想留个后路的话，先取消并点「导出 JSON」存一份',
    okText: '覆盖并导入',
    cancelText: '取消',
    danger: true,
  });
  if (ok !== true) {
    const input = $('#importFile');
    if (input) input.value = '';
    return;
  }

  const btn = $('#importBackup');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '导入中…';
  }
  try {
    const res = await api('/backup/import', { method: 'POST', body: { backup: payload } });
    await loadData();
    renderNav();
    toast(`已导入 ${res.notes || noteCount} 篇笔记`);
  } catch (e) {
    if (msg) msg.textContent = e.message === 'unauthorized' ? '登录已过期，请重新登录' : e.message || '导入失败';
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '选择文件…';
    }
    const input = $('#importFile');
    if (input) input.value = '';
  }
}

/* --------------------------- WebDAV 自动备份 ---------------------------- */

function tzOffsetMinutes() {
  return -new Date().getTimezoneOffset();
}

function tzLabel(off) {
  const sign = off >= 0 ? '+' : '-';
  const abs = Math.abs(off);
  const hh = String(Math.floor(abs / 60)).padStart(2, '0');
  const mm = String(abs % 60).padStart(2, '0');
  let name = '';
  try {
    name = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    name = '';
  }
  return `UTC${sign}${hh}:${mm}${name ? ` · ${name}` : ''}`;
}

/* WebDAV 地址自动补全：路径里没有 dav 就补 /dav/（和 src/backup.js 的 normalizeWebdavUrl 保持一致） */
function normalizeWebdavUrlInput(raw) {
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

function autoCompleteWebdavUrl(showToast = true) {
  const input = $('#bkUrl');
  if (!input) return;
  const raw = input.value.trim();
  if (!raw) return;
  const fixed = normalizeWebdavUrlInput(raw);
  if (fixed !== input.value) {
    input.value = fixed;
    if (showToast) toast('已自动补全 WebDAV 地址');
  }
}

/* 分段胶囊控件（备份频率 / 星期几 / 清理旧备份）：沿用首页排序 Tab 的白底胶囊样式 */
function segValue(id) {
  const box = $(id);
  const on = box?.querySelector('.sort-btn.is-active');
  return on ? on.dataset.value : '';
}

function setSegValue(id, value) {
  const box = $(id);
  if (!box) return;
  const btns = [...box.querySelectorAll('[data-value]')];
  let matched = false;
  btns.forEach((btn) => {
    const on = btn.dataset.value === String(value);
    if (on) matched = true;
    btn.classList.toggle('is-active', on);
    btn.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  if (!matched && btns[0]) {
    btns[0].classList.add('is-active');
    btns[0].setAttribute('aria-selected', 'true');
  }
}

/* 备份时间滚轮：时、分两列横向排列，每列数字上下滑动选择（滚轮 / 触摸 / 点击 / 方向键） */
const WHEEL_ITEM_H = 42;
let timeWheelReady = false;

function paintTimeColumn(scroll, value, max) {
  const v = Math.min(max, Math.max(0, Math.round(Number(value) || 0)));
  scroll.querySelectorAll('.wheel-item').forEach((el) => {
    const on = Number(el.dataset.value) === v;
    el.classList.toggle('is-active', on);
    el.setAttribute('aria-selected', on ? 'true' : 'false');
  });
  return v;
}

function setHourWheel(hour, smooth = false) {
  const h = Math.min(23, Math.max(0, Math.round(Number(hour) || 0)));
  state.backupHour = h;
  const hidden = $('#bkHour');
  if (hidden) hidden.value = String(h);
  const scroll = $('#bkHourScroll');
  if (!scroll) return;
  paintTimeColumn(scroll, h, 23);
  const top = h * WHEEL_ITEM_H;
  if (Math.abs(scroll.scrollTop - top) > 1) {
    scroll.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  }
}

function setMinuteWheel(minute, smooth = false) {
  const m = Math.min(59, Math.max(0, Math.round(Number(minute) || 0)));
  state.backupMinute = m;
  const hidden = $('#bkMinute');
  if (hidden) hidden.value = String(m);
  const scroll = $('#bkMinuteScroll');
  if (!scroll) return;
  paintTimeColumn(scroll, m, 59);
  const top = m * WHEEL_ITEM_H;
  if (Math.abs(scroll.scrollTop - top) > 1) {
    scroll.scrollTo({ top, behavior: smooth ? 'smooth' : 'auto' });
  }
}

function setTimeWheel(hour, minute, smooth = false) {
  setHourWheel(hour, smooth);
  setMinuteWheel(minute, smooth);
}

function buildTimeColumn(scroll, max) {
  scroll.innerHTML = Array.from(
    { length: max + 1 },
    (_, v) =>
      `<button type="button" class="wheel-item" data-value="${v}" role="option" aria-selected="false">${String(v).padStart(2, '0')}</button>`,
  ).join('');
}

function bindTimeColumn(scroll, hiddenId, max, setter, stateKey) {
  scroll.addEventListener('click', (e) => {
    const item = e.target.closest('.wheel-item');
    if (item) setter(Number(item.dataset.value), true);
  });
  scroll.addEventListener(
    'scroll',
    () => {
      const v = Math.min(max, Math.max(0, Math.round(scroll.scrollTop / WHEEL_ITEM_H)));
      const hidden = $(hiddenId);
      if (hidden) hidden.value = String(v);
      state[stateKey] = v;
      paintTimeColumn(scroll, v, max);
    },
    { passive: true },
  );
  // 鼠标滚轮一次走一格；触屏上下滑动由原生滚动 + CSS scroll-snap 吸附到整格
  let wheelAcc = 0;
  let wheelLock = 0;
  scroll.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const now = Date.now();
      wheelAcc += e.deltaY;
      if (now < wheelLock || Math.abs(wheelAcc) < 24) return;
      const dir = wheelAcc > 0 ? 1 : -1;
      wheelAcc = 0;
      wheelLock = now + 70;
      const cur = Number($(hiddenId)?.value) || 0;
      const next = Math.min(max, Math.max(0, cur + dir));
      if (next !== cur) setter(next, true);
    },
    { passive: false },
  );
}

/* 24 小时 + 60 分钟两列，加载时铺一次 */
function fillBackupHours() {
  const hourScroll = $('#bkHourScroll');
  const minScroll = $('#bkMinuteScroll');
  if (!hourScroll || !minScroll || timeWheelReady) return;
  timeWheelReady = true;
  buildTimeColumn(hourScroll, 23);
  buildTimeColumn(minScroll, 59);
  const hv = Number($('#bkHour')?.value);
  const mv = Number($('#bkMinute')?.value);
  const h = Number.isFinite(hv) ? Math.min(23, Math.max(0, Math.round(hv))) : 3;
  const m = Number.isFinite(mv) ? Math.min(59, Math.max(0, Math.round(mv))) : 0;
  state.backupHour = h;
  state.backupMinute = m;
  paintTimeColumn(hourScroll, h, 23);
  paintTimeColumn(minScroll, m, 59);
  hourScroll.scrollTop = h * WHEEL_ITEM_H;
  minScroll.scrollTop = m * WHEEL_ITEM_H;
  bindTimeColumn(hourScroll, '#bkHour', 23, setHourWheel, 'backupHour');
  bindTimeColumn(minScroll, '#bkMinute', 59, setMinuteWheel, 'backupMinute');
  $('#bkHourWheel')?.addEventListener('keydown', (e) => {
    const up = e.key === 'ArrowUp';
    const down = e.key === 'ArrowDown';
    const left = e.key === 'ArrowLeft';
    const right = e.key === 'ArrowRight';
    if (!up && !down && !left && !right) return;
    e.preventDefault();
    if (up || down) {
      const cur = Number($('#bkHour')?.value) || 0;
      setHourWheel(cur + (down ? 1 : -1), true);
    } else {
      const cur = Number($('#bkMinute')?.value) || 0;
      setMinuteWheel(cur + (right ? 1 : -1), true);
    }
  });
}

function syncBackupWeekdayRow() {
  const row = $('#bkWeekdayRow');
  const freq = segValue('#bkFreq');
  if (row && freq) row.hidden = freq !== 'weekly';
}

/* 认证方式切换：令牌登录时收起账号 / 密码行，露出令牌行 */
function syncBackupAuthMode() {
  const isToken = segValue('#bkAuthMode') === 'token';
  const tokenRow = $('#bkTokenRow');
  if (tokenRow) tokenRow.hidden = !isToken;
  const userRow = $('#bkUser')?.closest('.row');
  const passRow = $('#bkPass')?.closest('.row');
  if (userRow) userRow.hidden = isToken;
  if (passRow) passRow.hidden = isToken;
  const userLabel = $('#bkUserLabel');
  if (userLabel) userLabel.textContent = isToken ? '账号（令牌登录时不用填）' : 'WebDAV 用户名';
  const passLabel = $('#bkPassLabel');
  if (passLabel) passLabel.textContent = isToken ? '令牌登录时不需要密码' : '留空表示沿用已保存的密码';
}

function backupFormBody() {
  const authMode = segValue('#bkAuthMode') === 'token' ? 'token' : 'password';
  const body = {
    enabled: $('#bkEnabled').checked,
    url: $('#bkUrl').value.trim(),
    user: $('#bkUser').value.trim(),
    dir: $('#bkDir').value.trim(),
    freq: segValue('#bkFreq') || 'daily',
    hour: Number($('#bkHour').value) || 0,
    minute: Number($('#bkMinute').value) || 0,
    weekday: Number(segValue('#bkWeekday')) || 0,
    keepDays: Number(segValue('#bkKeep')) || 0,
    tzOffset: tzOffsetMinutes(),
    authMode,
  };
  if (authMode === 'token') {
    const token = $('#bkToken').value.trim();
    if (token) body.token = token; // 留空 = 沿用已保存的令牌
  } else {
    const pass = $('#bkPass').value;
    if (pass) body.pass = pass; // 留空 = 沿用已保存的密码
  }
  return body;
}

function renderBackupLast(last) {
  const el = $('#bkLast');
  if (!el) return;
  el.classList.remove('is-ok', 'is-err');
  if (!last || !last.at) {
    el.textContent = '最近一次备份：还没有';
    return;
  }
  const when = new Date(last.at).toLocaleString();
  if (last.status === 'ok') {
    el.classList.add('is-ok');
    const size = last.size ? ` · ${(last.size / 1024).toFixed(0)} KB` : '';
    el.textContent = `最近一次备份：${when} · 成功${size}${last.name ? ` · ${last.name}` : ''}`;
  } else {
    el.classList.add('is-err');
    el.textContent = `最近一次备份：${when} · 失败${last.msg ? ` · ${last.msg}` : ''}`;
  }
}

async function loadBackupConfig() {
  try {
    const cfg = await api('/backup/webdav');
    fillBackupHours();
    $('#bkEnabled').checked = !!cfg.enabled;
    $('#bkUrl').value = cfg.url || '';
    $('#bkUser').value = cfg.user || '';
    $('#bkDir').value = cfg.dir || 'notes';
    setSegValue('#bkAuthMode', cfg.auth_mode === 'token' ? 'token' : 'password');
    setSegValue('#bkFreq', cfg.freq === 'weekly' ? 'weekly' : 'daily');
    setTimeWheel(
      typeof cfg.hour === 'number' ? cfg.hour : 3,
      typeof cfg.minute === 'number' ? cfg.minute : 0,
      false,
    );
    setSegValue('#bkWeekday', String(typeof cfg.weekday === 'number' ? cfg.weekday : 1));
    setSegValue('#bkKeep', String(typeof cfg.keep === 'number' ? cfg.keep : 30));
    $('#bkTz').value = tzLabel(tzOffsetMinutes());
    $('#bkPass').value = '';
    $('#bkPass').placeholder = cfg.has_pass ? '已保存的密码（留空不改）' : '还没设置密码';
    $('#bkToken').value = '';
    $('#bkToken').placeholder = cfg.has_token ? '已保存的令牌（留空不改）' : '还没设置令牌';
    syncBackupAuthMode();
    syncBackupWeekdayRow();
    renderBackupLast(cfg.last);
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

async function pushBackupConfig() {
  const res = await api('/backup/webdav', { method: 'POST', body: backupFormBody() });
  if (res.config) {
    if (res.config.url) $('#bkUrl').value = res.config.url;
    if (res.config.dir) $('#bkDir').value = res.config.dir;
    $('#bkPass').value = '';
    $('#bkPass').placeholder = res.config.has_pass ? '已保存的密码（留空不改）' : '还没设置密码';
    $('#bkToken').value = '';
    $('#bkToken').placeholder = res.config.has_token ? '已保存的令牌（留空不改）' : '还没设置令牌';
    setSegValue('#bkAuthMode', res.config.auth_mode === 'token' ? 'token' : 'password');
    syncBackupAuthMode();
  }
  return res;
}

async function saveBackupConfig() {
  const msg = $('#bkMsg');
  const btn = $('#bkSave');
  if (msg) msg.textContent = '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '保存中…';
  }
  try {
    await pushBackupConfig();
    toast('已保存');
  } catch (e) {
    if (msg) msg.textContent = e.message || '保存失败';
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '保存配置';
    }
  }
}

async function testBackupConnection() {
  const msg = $('#bkMsg');
  const btn = $('#bkTest');
  if (msg) msg.textContent = '正在测试…';
  if (btn) btn.disabled = true;
  try {
    await pushBackupConfig();
    const res = await api('/backup/webdav/test', { method: 'POST' });
    if (msg) msg.textContent = res.message || '连接正常';
    toast('WebDAV 连接正常');
  } catch (e) {
    if (msg) msg.textContent = e.message || '连接失败';
    toast(e.message || '连接失败', true);
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function runBackupNow() {
  const msg = $('#bkMsg');
  const btn = $('#bkRun');
  if (msg) msg.textContent = '正在打包上传…';
  if (btn) {
    btn.disabled = true;
    btn.textContent = '上传中…';
  }
  try {
    await pushBackupConfig();
    const res = await api('/backup/webdav/run', { method: 'POST' });
    if (msg) msg.textContent = res.message || '已上传';
    renderBackupLast({ at: new Date().toISOString(), status: 'ok', name: res.name, size: res.size });
    toast('自动备份已完成');
  } catch (e) {
    if (msg) msg.textContent = e.message || '备份失败';
    toast(e.message || '备份失败', true);
    loadBackupConfig();
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '立即备份';
    }
  }
}

/* ---------------------- WebDAV 备份目录选择弹窗 ---------------------- */
let dirPickerPath = '';

function dirPickerClose() {
  const m = $('#dirPickerModal');
  if (m) m.hidden = true;
  const stillOpen = [...document.querySelectorAll('.modal')].some((el) => !el.hidden);
  if (!stillOpen) document.body.classList.remove('modal-open');
}

function dirPickerRender(res) {
  const dirs = Array.isArray(res.dirs) ? res.dirs : [];
  const cur = String(res.path || '').replace(/^\/+|\/+$/g, '');
  dirPickerPath = cur;
  const list = $('#dirPickerList');
  const crumb = $('#dirPickerCrumb');
  const hint = $('#dirPickerHint');
  const upBtn = $('#dirPickerUp');
  const chooseBtn = $('#dirPickerChoose');
  if (crumb) crumb.textContent = '/' + cur;
  if (upBtn) upBtn.disabled = !cur;
  if (chooseBtn) chooseBtn.disabled = false;
  if (hint) hint.textContent = `当前：/${cur}${dirs.length ? ` · ${dirs.length} 个子文件夹` : ''}`;
  if (!list) return;
  list.innerHTML = dirs.length
    ? dirs
        .map(
          (d) => `<div class="dirpicker-row">
            <button type="button" class="dirpicker-open" data-dir-open="${esc(d.path)}" title="打开文件夹「${esc(d.name)}」">
              <span class="dirpicker-ico">${ICONS.folder}</span>
              <span class="dirpicker-name">${esc(d.name)}</span>
              <span class="dirpicker-arrow" aria-hidden="true">›</span>
            </button>
            <button type="button" class="btn-ghost sm dirpicker-pick" data-dir-choose="${esc(d.path)}">选择</button>
          </div>`,
        )
        .join('')
    : `<div class="dirpicker-empty">${cur ? '这个目录下没有子文件夹，可以直接选当前目录' : '这里没有子文件夹，可以直接选当前目录'}</div>`;
}

async function dirPickerLoad(path) {
  dirPickerPath = String(path || '').replace(/^\/+|\/+$/g, '');
  const list = $('#dirPickerList');
  const crumb = $('#dirPickerCrumb');
  const hint = $('#dirPickerHint');
  const upBtn = $('#dirPickerUp');
  const chooseBtn = $('#dirPickerChoose');
  if (crumb) crumb.textContent = '/' + dirPickerPath;
  if (hint) hint.textContent = `当前：/${dirPickerPath}`;
  if (upBtn) upBtn.disabled = !dirPickerPath;
  if (chooseBtn) chooseBtn.disabled = true;
  if (list) list.innerHTML = '<div class="dirpicker-empty">正在读取目录…</div>';
  try {
    const res = await api('/backup/webdav/list', {
      method: 'POST',
      body: {
        url: $('#bkUrl').value.trim(),
        user: $('#bkUser').value.trim(),
        pass: $('#bkPass').value,
        token: $('#bkToken').value.trim(),
        authMode: segValue('#bkAuthMode') === 'token' ? 'token' : 'password',
        dir: dirPickerPath,
      },
    });
    dirPickerRender(res);
    return true;
  } catch (e) {
    if (e.message === 'unauthorized') {
      dirPickerClose();
      return false;
    }
    if (crumb) crumb.textContent = '/' + dirPickerPath;
    if (hint) hint.textContent = `当前：/${dirPickerPath}`;
    if (list) list.innerHTML = `<div class="dirpicker-empty is-err">${esc(e.message || '读取目录失败')}</div>`;
    if (chooseBtn) chooseBtn.disabled = true;
    return false;
  }
}

function openDirPicker() {
  autoCompleteWebdavUrl(false);
  const url = $('#bkUrl').value.trim();
  const user = $('#bkUser').value.trim();
  const isToken = segValue('#bkAuthMode') === 'token';
  if (!url) {
    toast('先填写 WebDAV 地址', true);
    $('#bkUrl').focus();
    return;
  }
  if (!/^https?:\/\//i.test(url)) {
    toast('WebDAV 地址要以 http:// 或 https:// 开头', true);
    $('#bkUrl').focus();
    return;
  }
  if (!isToken && !user) {
    toast('先填写 WebDAV 账号', true);
    $('#bkUser').focus();
    return;
  }
  if (isToken && !$('#bkToken').value.trim()) {
    toast('先填写 WebDAV 令牌', true);
    $('#bkToken').focus();
    return;
  }
  const modal = $('#dirPickerModal');
  if (!modal) return;
  modal.hidden = false;
  document.body.classList.add('modal-open');
  const initial = ($('#bkDir').value || '').trim().replace(/^\/+|\/+$/g, '');
  (async () => {
    const ok = await dirPickerLoad(initial);
    // 当前目录不存在（如默认 notes 还没建）时回到根目录，方便重新选
    if (!ok && initial) await dirPickerLoad('');
  })();
  setTimeout(() => modal.querySelector('.modal-card')?.focus(), 40);
}

function dirPickerParent() {
  const parts = dirPickerPath.split('/').filter(Boolean);
  parts.pop();
  dirPickerLoad(parts.join('/'));
}

function chooseDirPath(path) {
  const p = String(path || '').replace(/^\/+|\/+$/g, '');
  const input = $('#bkDir');
  if (input) input.value = p;
  dirPickerClose();
  toast(p ? `已选择备份目录：${p}` : '已选择 WebDAV 根目录');
}

async function openSettings() {
  if (!(await leaveEditOk())) return;
  state.route = 'settings';
  state.draft = null;
  $('#setUser').value = state.user || '';
  $('#setCurrent').value = '';
  $('#setNew').value = '';
  $('#setConfirm').value = '';
  $('#setErr').textContent = '';
  $('#setSessionUser').textContent = state.user || '—';
  $('#backupMsg').textContent = '';
  setSettingsTab(state.settingsTab);
  renderRoute();
  $('#content').scrollTop = 0;
  $('#mcpMsg').textContent = '';
  $('#mcpNewName').value = '';
  state.mcpKeys = [];
  $('#mcpKeyList').innerHTML = '<div class="mcp-empty">加载中…</div>';
  $('#bkMsg').textContent = '';
  loadMcpInfo();
  loadBackupConfig();
}

function closeSettings() {
  goList();
}

async function saveSettings() {
  const username = $('#setUser').value.trim();
  const current = $('#setCurrent').value;
  const next = $('#setNew').value;
  const confirmPw = $('#setConfirm').value;
  const err = $('#setErr');
  err.textContent = '';

  if (!username) { err.textContent = '账号不能为空'; return; }
  if (!current) { err.textContent = '请输入当前密码以确认修改'; return; }
  if (next && next.length < 8) { err.textContent = '新密码至少 8 位'; return; }
  if (next !== confirmPw) { err.textContent = '两次输入的新密码不一致'; return; }

  const btn = $('#saveSettings');
  btn.disabled = true;
  btn.textContent = '保存中…';
  try {
    const res = await api('/settings', {
      method: 'POST',
      body: { username, current_password: current, new_password: next || undefined },
    });
    state.user = res.username || username;
    updateUserChrome();
    $('#setCurrent').value = '';
    $('#setNew').value = '';
    $('#setConfirm').value = '';
    $('#pwdWarn').hidden = true;
    toast('已保存，下次用新账号登录');
  } catch (e) {
    err.textContent =
      e.code === 'bad_password'
        ? '当前密码不正确'
        : e.code === 'weak_password'
          ? '新密码至少 8 位'
          : e.message || '保存失败';
  } finally {
    btn.disabled = false;
    btn.textContent = '保存';
  }
}

/* ------------------------------- 事件绑定 -------------------------------- */
function bindEvents() {
  // 内容区滚动：更新章节目录高亮
  $('#content').addEventListener('scroll', updateTocActive, { passive: true });
  $('#detailView').addEventListener('scroll', updateTocActive, { passive: true });

  // 登录
  $('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const username = $('#loginUser').value.trim() || 'admin';
    const pwd = $('#loginPassword').value;
    const btn = $('#loginBtn');
    $('#loginErr').textContent = '';
    btn.disabled = true;
    btn.textContent = '验证中…';
    try {
      const res = await api('/login', { method: 'POST', body: { username, password: pwd } });
      state.user = res.username || username;
      updateUserChrome();
      $('#loginPassword').value = '';
      await loadData();
      showApp();
    } catch (e2) {
      $('#loginErr').textContent =
        e2.code === 'too_many_attempts' ? '尝试次数过多，请 10 分钟后再试' : '账号或密码不正确';
    } finally {
      btn.disabled = false;
      btn.textContent = '进入';
    }
  });

  // 右上角头像 → 设置页（退出登录在「设置 → 基础 → 会话」里）
  $('#avatarBtn')?.addEventListener('click', () => {
    if (state.route !== 'settings') openSettings();
  });

  // 面包屑「笔记库」：从详情 / 编辑 / 设置随时回列表
  $('.crumbs')?.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-crumb-home]')) return;
    if (state.route === 'list') return;
    if (!(await leaveEditOk())) return;
    goList();
    $('#content').scrollTop = 0;
    const inner = $('#detailView');
    if (inner) inner.scrollTop = 0;
  });

  // 导航点击（只读态：切换分类 / 标签；已选中的标签再点一次取消，回到「全部笔记」）
  $('#navBody').addEventListener('click', async (e) => {
    const quickAdd = e.target.closest('[data-quick-add]');
    if (quickAdd) {
      e.preventDefault();
      addItem(quickAdd.dataset.quickAdd, quickAdd.dataset.group);
      return;
    }
    const navBtn = e.target.closest('[data-nav]');
    if (!navBtn) return;
    if (!(await leaveEditOk())) return;
    /* 点侧栏导航时清掉顶栏的多标签筛选，避免两套筛选叠在一起 */
    if (state.tagFilter.length) {
      state.tagFilter = [];
      renderTagFilterBtn();
    }
    const type = navBtn.dataset.nav;
    const id = navBtn.dataset.id || null;
    if (type === 'tag' && state.nav.type === 'tag' && state.nav.id === id) {
      state.nav = { type: 'all', id: null };
    } else {
      state.nav = { type, id };
    }
    state.route = 'list';
    state.currentId = null;
    state.draft = null;
    renderNav();
    renderRoute();
    // 正在搜索时，切换分类/标签也要重新查一次（服务端筛选）
    if (isSearchActive()) runSearch({ reset: true });
  });

  // 编辑导航弹框
  $('#editNavBtn').addEventListener('click', openNavEditor);

  // 通用确认 / 输入弹框
  $('#appModal').addEventListener('click', (e) => {
    if (e.target.closest('[data-app-close]') || e.target.closest('[data-app-cancel]')) {
      closeAppModal(null);
      return;
    }
    if (e.target.closest('[data-app-ok]')) submitAppModal();
  });
  $('#appModal').addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeAppModal(null);
      return;
    }
    if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA') {
      e.preventDefault();
      e.stopPropagation();
      submitAppModal();
    }
  });
  $('#navModal').addEventListener('click', async (e) => {
    if (e.target.closest('[data-modal-close]')) {
      closeNavEditor();
      return;
    }
    const addBtn = e.target.closest('[data-add]');
    if (addBtn) {
      const kind = addBtn.dataset.add;
      if (kind === 'group') {
        const name = await askText({
          title: '新建分组',
          label: '分组名称',
          value: '新分组',
          hint: '分组用来归拢左侧导航里的分类',
          okText: '创建',
        });
        if (name) {
          try {
            await api('/groups', { method: 'POST', body: { name, kind: 'category' } });
            await loadData();
          } catch (err) {
            if (err.message !== 'unauthorized') toast(err.message, true);
          }
        }
        return;
      }
      addItem(kind, addBtn.dataset.group);
      return;
    }

    const groupDel = e.target.closest('[data-group-del]');
    if (groupDel) {
      const id = groupDel.dataset.groupDel;
      const g = state.groups.find((x) => x.id === id);
      const okDelete = await askConfirm({
        title: '删除这个分组？',
        message: `分组「${g?.name || ''}」里的分类会一并删除，相关笔记会变成「未分类」。`,
        okText: '删除',
      });
      if (okDelete) {
        try {
          await api(`/groups/${id}`, { method: 'DELETE' });
          await loadData();
          toast('分组已删除');
        } catch (err) {
          if (err.message !== 'unauthorized') toast(err.message, true);
        }
      }
      return;
    }

    const act = e.target.closest('[data-act]');
    if (act) {
      const row = act.closest('.nav-item');
      if (!row) return;
      const type = row.dataset.editType;
      const id = row.dataset.id;
      const action = act.dataset.act;
      if (action === 'up') moveItem(type, id, -1);
      if (action === 'down') moveItem(type, id, 1);
      if (action === 'del') removeItem(type, id);
      if (action === 'icon') cycleIcon(id);
      return;
    }

    const nameEl = e.target.closest('.nav-edit-name');
    if (nameEl) startRename(nameEl);
  });

  // 分组名修改
  $('#navModal').addEventListener('change', async (e) => {
    const input = e.target.closest('[data-group-name]');
    if (!input) return;
    const id = input.dataset.groupName;
    const name = input.value.trim();
    if (!name) return;
    try {
      await api(`/groups/${id}`, { method: 'PATCH', body: { name } });
      const g = state.groups.find((x) => x.id === id);
      if (g) g.name = name;
      renderHead();
    } catch (err) {
      if (err.message !== 'unauthorized') toast(err.message, true);
    }
  });

  // 排序
  $('#sorts').addEventListener('click', (e) => {
    const b = e.target.closest('[data-sort]');
    if (!b) return;
    state.sort = b.dataset.sort;
    renderSorts();
    if (isSearchActive()) runSearch({ reset: true });
    else renderGrid();
  });

  // 视图
  $('#views').addEventListener('click', (e) => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    state.view = b.dataset.view;
    localStorage.setItem('notes.view', state.view);
    renderViews();
    renderGrid();
  });

  // 卡片点击 → 打开详情页
  $('#grid').addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) {
      runSearch({ reset: false, append: true });
      return;
    }
    const pinBtn = e.target.closest('[data-pin]');
    if (pinBtn) {
      e.preventDefault();
      e.stopPropagation();
      togglePin(pinBtn.dataset.pin);
      return;
    }
    const card = e.target.closest('[data-note]');
    if (!card) return;
    openNote(card.dataset.note);
  });

  // 搜索结果里的筛选（类型 / 仅有关联 / 清空）
  const tools = $('#searchTools');
  if (tools) {
    tools.addEventListener('click', (e) => {
      const kind = e.target.closest('[data-fkind]');
      if (kind) {
        state.search.filterKind = state.search.filterKind === kind.dataset.fkind ? '' : kind.dataset.fkind;
        runSearch({ reset: true });
        return;
      }
      if (e.target.closest('[data-flinks]')) {
        state.search.filterLinks = !state.search.filterLinks;
        runSearch({ reset: true });
        return;
      }
      if (e.target.closest('[data-scancel]')) {
        state.q = '';
        $('#search').value = '';
        state.search.filterKind = '';
        state.search.filterLinks = false;
        state.tagFilter = [];
        renderTagFilterBtn();
        runSearch({ reset: true });
      }
    });
  }

  // 搜索：输入即时过滤（防抖 260ms），回车 / 点「搜索」立刻查
  let searchTimer = null;
  const searchNow = () => {
    state.q = $('#search').value;
    if (state.route !== 'list') {
      state.route = 'list';
      state.currentId = null;
      state.draft = null;
      renderRoute();
    }
    return runSearch({ reset: true });
  };
  $('#search').addEventListener('input', (e) => {
    state.q = e.target.value;
    if (state.route !== 'list') {
      state.route = 'list';
      state.currentId = null;
      state.draft = null;
      renderRoute();
    }
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch({ reset: true }), 260);
  });
  $('#searchForm')?.addEventListener('submit', (e) => {
    e.preventDefault();
    clearTimeout(searchTimer);
    searchNow();
  });

  // 手动关联弹窗
  const linkModal = $('#linkModal');
  if (linkModal) {
    linkModal.addEventListener('click', (e) => {
      if (e.target.closest('[data-link-close]')) {
        closeLinkModal();
        return;
      }
      const catBtn = e.target.closest('[data-link-cat]');
      if (catBtn) {
        linkCat = catBtn.dataset.linkCat;
        renderLinkModal($('#linkPickSearch')?.value || '');
        return;
      }
      if (e.target.closest('[data-rel-manage]')) {
        openRelTypeManager();
        return;
      }
      const rel = e.target.closest('[data-rel]');
      if (rel) {
        linkRel = rel.dataset.rel;
        renderLinkModal($('#linkPickSearch')?.value || '');
        return;
      }
      const pick = e.target.closest('[data-toggle-link]');
      if (pick) toggleLink(pick.dataset.toggleLink);
    });
    $('#linkPickSearch')?.addEventListener('input', (e) => renderLinkModal(e.target.value));
  }

  // 标签弹窗
  const tagModalEl = $('#tagModal');
  if (tagModalEl) {
    tagModalEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-tag-close]')) {
        closeTagModal();
        return;
      }
      const del = e.target.closest('[data-tag-del]');
      if (del) {
        deleteTagFromLibrary(del.dataset.tagDel);
        return;
      }
      const row = e.target.closest('[data-tag-toggle]');
      if (row) {
        toggleTagInModal(row.dataset.tagToggle);
        return;
      }
      const add = e.target.closest('[data-tag-new-name]');
      if (add) createTagInModal(add.dataset.tagNewName);
    });
    $('#tagPickSearch')?.addEventListener('input', (e) => {
      if (!tagModal) return;
      tagModal.q = e.target.value;
      renderTagModal();
    });
    $('#tagPickSearch')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !tagModal) return;
      e.preventDefault();
      const q = (tagModal.q || '').trim();
      if (!q) return;
      const exact = state.tags.find((t) => String(t.name).trim().toLowerCase() === q.toLowerCase());
      if (exact) toggleTagInModal(exact.id);
      else createTagInModal(q);
    });
  }

  // 顶栏「标签」多选筛选
  $('#tagFilterBtn')?.addEventListener('click', async () => {
    if (!(await leaveEditOk())) return;
    openTagFilterModal();
  });
  const tagFilterModalEl = $('#tagFilterModal');
  if (tagFilterModalEl) {
    tagFilterModalEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-tag-filter-close]')) {
        closeTagFilterModal();
        return;
      }
      const item = e.target.closest('[data-filter-tag]');
      if (item) toggleFilterTag(item.dataset.filterTag);
    });
    $('#filterTagSearch')?.addEventListener('input', (e) => {
      filterTagQuery = e.target.value;
      renderTagFilterModal();
    });
    $('#filterTagSearch')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const q = filterTagQuery.trim().toLowerCase();
      if (!q) return;
      const exact = state.tags.find((t) => String(t.name).trim().toLowerCase() === q);
      const hits = state.tags.filter((t) => String(t.name).toLowerCase().includes(q));
      const target = exact || (hits.length === 1 ? hits[0] : null);
      if (target) toggleFilterTag(target.id);
    });
    $('#tagFilterClear')?.addEventListener('click', () => {
      filterTagDraft = [];
      renderTagFilterModal();
    });
    $('#tagFilterApply')?.addEventListener('click', applyTagFilter);
  }

  // 分类弹窗（与标签弹窗同一套交互）
  const catModalEl = $('#catModal');
  if (catModalEl) {
    catModalEl.addEventListener('click', (e) => {
      if (e.target.closest('[data-cat-close]')) {
        closeCatModal();
        return;
      }
      const del = e.target.closest('[data-cat-del]');
      if (del) {
        deleteCatInModal(del.dataset.catDel);
        return;
      }
      const row = e.target.closest('[data-cat-toggle]');
      if (row) toggleCatInModal(row.dataset.catToggle);
    });
    $('#catPickSearch')?.addEventListener('input', (e) => {
      if (!catModal) return;
      catModal.q = e.target.value;
      renderCatModal();
    });
    $('#catPickSearch')?.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || !catModal) return;
      e.preventDefault();
      const q = (catModal.q || '').trim();
      if (!q) return;
      const exact = state.categories.find((c) => String(c.name).trim().toLowerCase() === q.toLowerCase());
      if (exact) toggleCatInModal(exact.id);
    });
  }

  // 全页面字号：设置页里的一排百分比按钮
  const fsBox = $('#fontSteps');
  if (fsBox) {
    fsBox.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-fs]');
      if (btn) setFontScale(Number(btn.dataset.fs));
    });
  }

  // 设置页
  $('#settingsBtn').addEventListener('click', openSettings);
  $('#settingsBack').addEventListener('click', closeSettings);
  $('#saveSettings').addEventListener('click', saveSettings);
  $('#settingsLogout').addEventListener('click', doLogout);
  $('#mcpCreate').addEventListener('click', createMcpKey);
  $('#mcpNewName').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      createMcpKey();
    }
  });
  $('#mcpKeyList').addEventListener('click', (e) => {
    const copyBtn = e.target.closest('[data-mcp-copy]');
    if (copyBtn) {
      copyMcpUrl(copyBtn.dataset.mcpCopy, copyBtn);
      return;
    }
    const rotBtn = e.target.closest('[data-mcp-rotate]');
    if (rotBtn) {
      rotateMcpKey(rotBtn.dataset.mcpRotate);
      return;
    }
    const delBtn = e.target.closest('[data-mcp-del]');
    if (delBtn) deleteMcpKey(delBtn.dataset.mcpDel);
  });
  $('#settingsView').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.target.tagName === 'INPUT' && e.target.closest('[data-spanel="basic"]')) {
      e.preventDefault();
      saveSettings();
    }
  });
  // 设置内分页：基础 / Agent / 备份
  $('#settingsTabs').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-stab]');
    if (btn) setSettingsTab(btn.dataset.stab);
  });
  $('#exportBackup').addEventListener('click', exportBackup);
  $('#importBackup').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) importBackupFile(file);
  });
  $('#bkSave').addEventListener('click', saveBackupConfig);
  $('#bkTest').addEventListener('click', testBackupConnection);
  $('#bkRun').addEventListener('click', runBackupNow);
  $('#bkUrl')?.addEventListener('blur', () => autoCompleteWebdavUrl(true));
  $('#bkDirPick')?.addEventListener('click', openDirPicker);
  $$('.seg-tabs').forEach((box) => {
    box.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-value]');
      if (!btn) return;
      setSegValue('#' + box.id, btn.dataset.value);
      if (box.id === 'bkFreq') syncBackupWeekdayRow();
      if (box.id === 'bkAuthMode') syncBackupAuthMode();
    });
  });
  const dirPickerModal = $('#dirPickerModal');
  if (dirPickerModal) {
    dirPickerModal.addEventListener('click', (e) => {
      if (e.target.closest('[data-dirpicker-close]')) {
        dirPickerClose();
        return;
      }
      const open = e.target.closest('[data-dir-open]');
      if (open) {
        dirPickerLoad(open.dataset.dirOpen);
        return;
      }
      const choose = e.target.closest('[data-dir-choose]');
      if (choose) chooseDirPath(choose.dataset.dirChoose);
    });
    $('#dirPickerUp')?.addEventListener('click', dirPickerParent);
    $('#dirPickerRefresh')?.addEventListener('click', () => dirPickerLoad(dirPickerPath));
    $('#dirPickerChoose')?.addEventListener('click', () => chooseDirPath(dirPickerPath));
  }

  // 新建（直接进入编辑页）
  $('#newNoteBtn').addEventListener('click', () => newNote());

  // 详情 / 编辑页内的所有操作
  $('#detailView').addEventListener('click', async (e) => {
    // 关联笔记：正文里的 [[...]] 和底部关联卡片都带 data-note
    const noteLink = e.target.closest('[data-note]');
    if (noteLink) {
      e.preventDefault();
      openNote(noteLink.dataset.note);
      return;
    }

    const tocLink = e.target.closest('[data-toc]');
    if (tocLink) {
      e.preventDefault();
      const target = document.getElementById(tocLink.dataset.toc);
      if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }

    // 标签：编辑页标签行的「＋」和详情页右栏的「＋」都开同一个弹窗
    if (e.target.closest('[data-tag-open]')) {
      openTagModal();
      return;
    }

    // 分类：与标签一致，同一套弹窗（尺寸也一样）
    if (e.target.closest('[data-cat-open]')) {
      openCatModal();
      return;
    }

    // 右侧信息栏：标签 / 分类就地增删（只动这两个字段，不进编辑器）
    if (state.route === 'detail' && state.currentId) {
      const fold = e.target.closest('[data-sec-fold]');
      if (fold) {
        toggleSideFold(fold.dataset.secFold);
        return;
      }

      const tagOff = e.target.closest('[data-tag-off]');
      if (tagOff) {
        removeTagFromNote(state.currentId, tagOff.dataset.tagOff);
        return;
      }

      const catOff = e.target.closest('[data-cat-off]');
      if (catOff) {
        removeCatFromNote(state.currentId, catOff.dataset.catOff);
        return;
      }

    }

    // 分类 / 类型 / 状态下拉：选项与触发器
    const opt = e.target.closest('[data-opt]');
    if (opt) {
      const wrap = opt.closest('.multi');
      const key = wrap && wrap.dataset.dd;
      if (!key || !state.draft) return;
      pickDd(key, opt.dataset.opt);
      return;
    }

    const ddTrigger = e.target.closest('[data-dd-trigger]');
    if (ddTrigger) {
      toggleDd(ddTrigger.dataset.ddTrigger);
      return;
    }

    const chip = e.target.closest('[data-pick]');
    if (chip) {
      if (!state.draft) return;
      if (!Array.isArray(state.draft.tags)) state.draft.tags = [];
      const id = chip.dataset.pick;
      const idx = state.draft.tags.indexOf(id);
      if (idx >= 0) state.draft.tags.splice(idx, 1);
      else state.draft.tags.push(id);
      renderTagPicker();
      return;
    }

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'back') goList();
    else if (act === 'edit') startEdit();
    else if (act === 'cancel') cancelEdit();
    else if (act === 'save') saveNote();
    else if (act === 'delete') deleteNote();
    else if (act === 'tab') switchTab(btn.dataset.tab);
    else if (act === 'insert-link') insertLink();
    else if (act === 'pick-link') openLinkModal();
    else if (act === 'pin') {
      if (!state.draft) return;
      state.draft.pinned = state.draft.pinned ? 0 : 1;
      btn.classList.toggle('is-on', !!state.draft.pinned);
    }
  });

  // 编辑区粘贴链接：选中文字后直接粘贴网址 → 变成 [选中文字](网址)
  $('#detailView').addEventListener('paste', (e) => {
    const ta = e.target;
    if (!ta || ta.id !== 'noteContent') return;
    const start = ta.selectionStart;
    const end = ta.selectionEnd;
    if (start == null || start === end) return;
    const text = (e.clipboardData?.getData('text') || '').trim();
    if (!text || /\s/.test(text)) return;
    const href = safeLinkHref(text);
    if (!href) return;
    e.preventDefault();
    const label = ta.value.slice(start, end).replace(/\s+/g, ' ').replace(/[\[\]]/g, '');
    const mdLink = `[${label}](${href})`;
    ta.value = ta.value.slice(0, start) + mdLink + ta.value.slice(end);
    const caret = start + mdLink.length;
    ta.setSelectionRange(caret, caret);
    updateCount();
  });

  // 三个下拉的浮层：点外部 / 页面滚动 / 窗口变化时收起
  document.addEventListener('click', (e) => {
    const t = e.target;
    // 勾选后浮层内容会被重渲染，旧节点已不在文档里，跳过这次判断
    if (!(t instanceof Element) || !document.contains(t)) return;
    if (t.closest('.multi')) return;
    closeAllDd();
  });
  $('#content').addEventListener('scroll', closeAllDd, { passive: true });
  $('#detailView').addEventListener('scroll', closeAllDd, { passive: true });
  window.addEventListener('resize', closeAllDd);

  // 切走再回来 / 重新聚焦时补拉数据：别人（agent、另一台设备）改过库，
  // 列表也能立刻按最新时间重排，不会停在旧顺序上
  window.addEventListener('focus', refreshIfStale);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) refreshIfStale();
  });

  // 快捷键
  document.addEventListener('keydown', (e) => {
    if (appModalOpen()) return; // 弹框自己处理 Esc / Enter
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
      if (state.route === 'edit') {
        e.preventDefault();
        saveNote();
      }
      return;
    }
    if (e.key === 'Escape') {
      if ($('#dirPickerModal') && !$('#dirPickerModal').hidden) {
        dirPickerClose();
        return;
      }
      if ($('#tagFilterModal') && !$('#tagFilterModal').hidden) {
        closeTagFilterModal();
        return;
      }
      if (!$('#tagModal').hidden) {
        closeTagModal();
        return;
      }
      if (!$('#catModal').hidden) {
        closeCatModal();
        return;
      }
      if (!$('#linkModal').hidden) {
        closeLinkModal();
        return;
      }
      if (DD_KEYS.some((k) => ddWrap(k)?.dataset.open === 'true')) {
        closeAllDd();
        return;
      }
      if (state.editNav) {
        closeNavEditor();
        return;
      }
      if (state.route === 'settings') {
        closeSettings();
        return;
      }
      if (state.route === 'edit') cancelEdit();
      else if (state.route === 'detail') goList();
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      if (state.route === 'edit' && document.activeElement?.id === 'noteContent') {
        e.preventDefault();
        insertLink();
        return;
      }
      e.preventDefault();
      $('#search').focus();
      return;
    }
    if (e.key === '/' && !typing && $('#loginView').hidden) {
      e.preventDefault();
      $('#search').focus();
    }
  });
}

/* ------------------------------ 手动关联 ------------------------------ */
/* 关联类型来自服务端 relation_types 表，用户可增删；这份只在迁移没跑时兜底 */
const DEFAULT_REL_TYPES = [
  { key: 'related', label: '相关', reverse_label: '相关', builtin: 1 },
  { key: 'references', label: '引用', reverse_label: '被引用', builtin: 1 },
  { key: 'parent', label: '上级主题', reverse_label: '子主题', builtin: 1 },
  { key: 'child', label: '子主题', reverse_label: '上级主题', builtin: 1 },
  { key: 'derived_from', label: '来源于', reverse_label: '衍生出', builtin: 1 },
  { key: 'supplements', label: '补充说明', reverse_label: '被补充', builtin: 1 },
];
function relTypes() {
  const list = (state.relationTypes || []).filter(Boolean);
  return list.length ? list : DEFAULT_REL_TYPES;
}

let linkRel = 'related';
let linkCat = 'all'; // 'all' | 'none'（未分类） | 分类 id

async function openLinkModal() {
  const note = currentNote();
  if (!note) return;
  linkRel = 'related';
  linkCat = 'all';
  $('#linkModal').hidden = false;
  document.body.classList.add('modal-open');
  renderLinkModal('');
  setTimeout(() => $('#linkPickSearch')?.focus(), 60);

  /* 关联可能被 Agent / 另一个标签页改过，开窗时对一次，免得勾选状态是旧的 */
  try {
    const fresh = await api(`/notes/${encodeURIComponent(note.id)}/links`);
    if (state.note && state.note.id === note.id) {
      state.note.links = fresh;
      if (!$('#linkModal').hidden) renderLinkModal($('#linkPickSearch')?.value || '');
    }
  } catch (e) {
    if (e.message !== 'unauthorized') console.error('[link refresh]', e.message);
  }
}

function closeLinkModal() {
  $('#linkModal').hidden = true;
  document.body.classList.remove('modal-open');
}

/* 左侧「文件夹」列：按分类快速缩小候选范围 */
function renderLinkFolders(pool) {
  const box = $('#linkFolders');
  if (!box) return;
  const uncat = pool.filter((n) => !catIdsOf(n).length).length;
  const rows = [
    { key: 'all', name: '全部笔记', icon: ICONS.layers, count: pool.length },
    ...(uncat ? [{ key: 'none', name: '未分类', icon: ICONS.file, count: uncat }] : []),
    ...state.categories
      .map((c) => ({
        key: c.id,
        name: c.name,
        icon: ICONS[c.icon] || ICONS.folder,
        count: pool.filter((n) => catIdsOf(n).includes(c.id)).length,
      }))
      .filter((r) => r.count > 0),
  ];
  // 当前选中的分类没笔记了（被删/被改名）就退回「全部」
  if (linkCat !== 'all' && !rows.some((r) => r.key === linkCat)) linkCat = 'all';

  box.innerHTML = rows
    .map(
      (r) => `<button type="button" class="fold-row ${linkCat === r.key ? 'is-on' : ''}" data-link-cat="${esc(r.key)}" title="${esc(r.name)}">
        <span class="fold-ico" aria-hidden="true">${r.icon}</span>
        <span class="fold-name">${esc(r.name)}</span>
        <span class="fold-num">${r.count}</span>
      </button>`,
    )
    .join('');
}

function renderLinkModal(keyword) {
  const note = currentNote();
  if (!note) return;
  const relBox = $('#relPicker');
  const types = relTypes();
  if (!types.some((t) => t.key === linkRel)) linkRel = types[0].key;
  relBox.innerHTML =
    '<span class="rel-label">关联类型</span>' +
    types
      .map(
        (t) =>
          `<button type="button" class="rel-chip ${linkRel === t.key ? 'is-on' : ''}" data-rel="${esc(t.key)}" title="${
            t.reverse_label && t.reverse_label !== t.label ? `被关联时显示「${esc(t.reverse_label)}」` : '双向显示同名'
          }">${esc(t.label)}</button>`,
      )
      .join('') +
    '<button type="button" class="rel-manage" data-rel-manage="1" title="自定义关联类型">管理</button>';

  const list = $('#linkPickList2');
  const kw = String(keyword || '').trim().toLowerCase();
  const pool = state.notes.filter((n) => n.id !== note.id);
  renderLinkFolders(pool);

  const inCat = (n) =>
    linkCat === 'all'
      ? true
      : linkCat === 'none'
        ? !catIdsOf(n).length
        : catIdsOf(n).includes(linkCat);

  const others = pool
    .filter(inCat)
    .filter((n) => !kw || `${n.title} ${n.excerpt || ''}`.toLowerCase().includes(kw))
    .slice(0, 60);

  /* 出边按目标归组：手动关联可以取消，正文里的 [[标题]] 会随正文重建，不能单独删 */
  const edges = new Map();
  ((note.links && note.links.out) || []).forEach((l) => {
    if (!l || !l.note_id) return;
    const rec = edges.get(l.note_id) || { manual: [], wikilink: [] };
    (l.origin === 'wikilink' ? rec.wikilink : rec.manual).push(l);
    edges.set(l.note_id, rec);
  });

  list.innerHTML = others.length
    ? others
        .map((n) => {
          const rec = edges.get(n.id);
          const on = !!rec;
          const manual = rec ? rec.manual : [];
          const onlyRef = on && !manual.length;
          const tip = on
            ? onlyRef
              ? '这条关联来自正文里的 [[标题]]，删掉引用才会取消'
              : '再点一次取消关联'
            : '点击建立关联';
          return `<button type="button" class="link-pick-item link-pick-toggle ${on ? 'is-on' : ''}"
            data-toggle-link="${n.id}" aria-pressed="${on ? 'true' : 'false'}" title="${esc(tip)}">
            <span class="link-pick-tick" aria-hidden="true">${ICONS.check}</span>
            <span class="link-pick-text">
              <span class="link-pick-title">${esc(n.title || '无标题笔记')}</span>
              <span class="link-pick-sub">${esc(catLabelOf(n))} · ${esc(dateShort(n.updated_at))}</span>
            </span>
            <span class="link-pick-act ${onlyRef ? 'is-static' : ''}">${on ? (onlyRef ? '正文引用' : '取消') : '关联'}</span>
          </button>`;
        })
        .join('')
    : `<div class="link-pick-empty">${
        kw ? `没有匹配「${esc(kw)}」的笔记` : linkCat === 'all' ? '没有可关联的笔记' : '这个分类里还没有可以关联的笔记'
      }</div>`;
}

/* 关联类型管理：列表 + 新增 + 删除（被使用中的不让删） */
async function reloadRelationTypes() {
  try {
    const d = await api('/relation-types');
    state.relationTypes = d.types || [];
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

function openRelTypeManager() {
  // 使用计数要现取：刚建的关联会让「未使用」变成「N 条在用」
  return (async () => {
    await reloadRelationTypes();
    const body = $('#linkModal');
    if (body && !body.hidden) renderLinkModal($('#linkPickSearch')?.value || '');
    showRelTypeModal();
  })();
}

function showRelTypeModal() {
  const rowsHTML = () =>
    relTypes()
      .map((t) => {
        const used = Number(t.used || 0);
        const canDel = t.key !== 'related' && !used;
        const tip = t.key === 'related' ? '默认类型，不能删除' : used ? `还有 ${used} 条关联在用` : '删除这个类型';
        return `<div class="rt-row">
          <div class="rt-row-main">
            <div class="rt-row-line">
              <span class="rt-row-name">${esc(t.label)}</span>
              ${t.builtin ? '<span class="rt-badge">内置</span>' : ''}
            </div>
            ${t.reverse_label && t.reverse_label !== t.label ? `<div class="rt-row-rev">被关联时叫「${esc(t.reverse_label)}」</div>` : ''}
          </div>
          <span class="rt-row-used">${used ? `${used} 条在用` : '未使用'}</span>
          <button type="button" class="rt-row-del" data-rt-del="${esc(t.key)}" ${canDel ? '' : 'disabled'} title="${esc(tip)}">删除</button>
        </div>`;
      })
      .join('') || '<div class="link-pick-empty">还没有任何类型</div>';

  openAppModal({
    title: '关联类型',
    desc: '可以加自己常用的类型。「相关」是默认类型不能删；正在被关联使用的类型也删不掉，先把它改成别的类型。',
    contentHTML: `<div class="rt-manage">
      <div class="rt-add">
        <input id="rtLabel" type="text" maxlength="12" placeholder="新类型名称，如「对比」" />
        <input id="rtReverse" type="text" maxlength="12" placeholder="被关联时叫法（可留空）" />
        <button class="btn-dark sm" id="rtAddBtn" type="button">添加</button>
      </div>
      <div class="rt-list" id="rtList">${rowsHTML()}</div>
    </div>`,
    hint: '改完立刻生效，已经建好的关联不受影响',
    okText: '完成',
    cancelText: '',
    onMount: () => {
      const paint = () => {
        const box = $('#rtList');
        if (box) box.innerHTML = rowsHTML();
      };
      const addOne = async () => {
        const label = $('#rtLabel')?.value.trim();
        const reverse = $('#rtReverse')?.value.trim();
        if (!label) {
          toast('先给新类型起个名字', true);
          $('#rtLabel')?.focus();
          return;
        }
        try {
          await api('/relation-types', { method: 'POST', body: { label, reverse_label: reverse } });
          await reloadRelationTypes();
          paint();
          if ($('#rtLabel')) $('#rtLabel').value = '';
          if ($('#rtReverse')) $('#rtReverse').value = '';
          toast(`已添加「${label}」`);
          renderLinkModal($('#linkPickSearch')?.value || '');
        } catch (e) {
          if (e.message !== 'unauthorized') toast(e.message, true);
        }
      };
      $('#rtAddBtn')?.addEventListener('click', addOne);
      $('#rtLabel')?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          addOne();
        }
      });
      $('#rtList')?.addEventListener('click', async (e) => {
        const del = e.target.closest('[data-rt-del]');
        if (!del || del.disabled) return;
        const name = del.closest('.rt-row')?.querySelector('.rt-row-name')?.textContent || '这个类型';
        try {
          await api(`/relation-types/${encodeURIComponent(del.dataset.rtDel)}`, { method: 'DELETE' });
          await reloadRelationTypes();
          paint();
          toast(`已删除「${name}」`);
          renderLinkModal($('#linkPickSearch')?.value || '');
        } catch (err) {
          if (err.message !== 'unauthorized') toast(err.message, true);
        }
      });
      setTimeout(() => $('#rtLabel')?.focus(), 40);
    },
  });
}

async function createLink(targetId) {
  const note = currentNote();
  if (!note || !targetId) return;
  try {
    await api('/links', {
      method: 'POST',
      body: { source: note.id, target: targetId, relation: linkRel },
    });
    toast('已建立关联');
    await loadNote(note.id);
    renderLinkModal($('#linkPickSearch')?.value || '');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* 点已关联的那条：取消手动关联；纯正文引用只提示，不删 */
async function toggleLink(targetId) {
  const note = currentNote();
  if (!note || !targetId) return;
  const edges = ((note.links && note.links.out) || []).filter((l) => l && l.note_id === targetId);
  if (!edges.length) return createLink(targetId);
  const manual = edges.filter((l) => l.origin !== 'wikilink');
  const keptRef = edges.length > manual.length;
  if (!manual.length) {
    toast('这条关联来自正文里的 [[标题]]，删掉引用才会取消');
    return;
  }
  try {
    const rels = [...new Set(manual.map((l) => l.relation).filter(Boolean))];
    for (const rel of rels.length ? rels : ['']) {
      const qs = new URLSearchParams({ source: note.id, target: targetId });
      if (rel) qs.set('relation', rel);
      await api(`/links?${qs}`, { method: 'DELETE' });
    }
    toast(keptRef ? '已取消手动关联，正文引用仍在' : '已取消关联');
    await loadNote(note.id);
    renderLinkModal($('#linkPickSearch')?.value || '');
  } catch (e) {
    if (e.message !== 'unauthorized') toast(e.message, true);
  }
}

/* --------------------------------- 启动 ---------------------------------- */
async function boot() {
  renderFontSteps();
  setFontScale(readFontScale(), false);
  bindEvents();
  try {
    const me = await api('/me');
    state.user = me.username || 'admin';
    updateUserChrome();
    await loadData();
    showApp();
  } catch (e) {
    if (e.message !== 'unauthorized') {
      showLogin();
      $('#loginErr').textContent = e.message === 'Failed to fetch' ? '无法连接服务，请检查部署' : '';
    }
  }
}

boot();
