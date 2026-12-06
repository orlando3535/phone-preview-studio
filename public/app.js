import { DEVICES, BRANDS } from './devices.js';

const $ = (s) => document.querySelector(s);
const state = {
  brand: '全部',
  query: '',
  deviceId: localStorage.getItem('pp-device') || 'apple-iphone-15-pro',
  rotated: false,
  stateIndex: 0,
  safe: false,
  zoom: 'fit',
  scale: 1,
  project: null,
  iframe: null,
};

const host = $('#frameHost');
const stage = $('#stage');
const empty = $('#emptyState');

/* ---------------- 小工具 ---------------- */
function toast(text, ms = 2400) {
  const el = $('#toast');
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => el.classList.remove('show'), ms);
}
function busy(on, text) {
  $('#busy').classList.toggle('show', !!on);
  if (text) $('#busyText').textContent = text;
}
const fmtSize = (n) => (n > 1024 * 1024 ? (n / 1024 / 1024).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const currentDevice = () => DEVICES.find((d) => d.id === state.deviceId) || DEVICES[0];
function currentState(d = currentDevice()) {
  return d.states[Math.min(state.stateIndex, d.states.length - 1)];
}

/* ---------------- 机型列表 ---------------- */
function renderChips() {
  const wrap = $('#brandChips');
  wrap.innerHTML = BRANDS.map((b) =>
    `<button class="chip${b === state.brand ? ' on' : ''}" data-brand="${b}">${b}</button>`).join('');
  wrap.querySelectorAll('[data-brand]').forEach((btn) => {
    btn.addEventListener('click', () => { state.brand = btn.dataset.brand; renderChips(); renderList(); });
  });
}

function renderList() {
  const q = state.query.trim().toLowerCase();
  const list = DEVICES.filter((d) => {
    if (state.brand !== '全部' && d.brand !== state.brand) return false;
    if (!q) return true;
    return (d.name + ' ' + d.brand).toLowerCase().includes(q);
  });
  const groups = new Map();
  for (const d of list) {
    if (!groups.has(d.brand)) groups.set(d.brand, []);
    groups.get(d.brand).push(d);
  }
  const html = [...groups.entries()].map(([brand, items]) => {
    const rows = items.map((d) => {
      const st = d.states[0];
      const on = d.id === state.deviceId ? ' on' : '';
      const fold = d.foldable ? ' fold' : '';
      const est = d.est ? '<span class="est">预测</span>' : '';
      return `<div class="dev${on}" data-id="${d.id}">
        <span class="ico${fold}"></span>
        <span class="txt"><span class="nm">${d.name}${est}</span>
        <span class="mt">${st.w} × ${st.h}${d.dpr ? ' · @' + d.dpr + 'x' : ''}</span></span>
      </div>`;
    }).join('');
    return `<div class="dev-group">${brand}</div>${rows}`;
  }).join('');
  $('#deviceList').innerHTML = html || '<div class="dev-group">没有匹配的机型</div>';
  $('#deviceList').querySelectorAll('.dev').forEach((el) => {
    el.addEventListener('click', () => selectDevice(el.dataset.id));
  });
}

/* ---------------- 画手机 ---------------- */
function renderDevice() {
  const d = currentDevice();
  const st = currentState(d);
  const w = state.rotated ? st.h : st.w;
  const h = state.rotated ? st.w : st.h;
  const r = d.radius || 26;

  $('#barName').textContent = d.name + (d.est ? '（预测）' : '');
  $('#barMeta').textContent = `${w} × ${h}`;
  $('#deviceBtn').title =
    `${d.name} · ${w} × ${h} CSS px · ${d.dpr || 2}x · 安全区 ${st.safeTop}/${st.safeBottom}` +
    (d.note ? ' · ' + d.note : '');

  if (!state.project) {
    host.hidden = true;
    empty.hidden = false;
    renderRecent();
    return;
  }

  host.hidden = false;
  empty.hidden = true;

  host.innerHTML = `
    <div class="frame-label">${d.name}${d.foldable && d.states.length > 1 ? ' · ' + d.states[state.stateIndex].label : ''} · ${w} × ${h}</div>
    <div class="device c-${d.notch}${state.rotated ? ' rot' : ''}${d.foldable && state.stateIndex === 0 ? ' foldopen' : ''}" style="--r:${r}px;width:${w + 24}px;height:${h + 24}px">
      <div class="screen" style="width:${w}px;height:${h}px"></div>
      <div class="cutout"></div>
      <div class="safe top" style="height:${st.safeTop}px"><span>${st.safeTop}px 状态栏</span></div>
      <div class="safe bottom" style="height:${st.safeBottom}px"><span>${st.safeBottom}px 手势区</span></div>
      <div class="homebar"></div>
    </div>`;

  const box = host.querySelector('.device');
  const screen = host.querySelector('.screen');
  const frame = document.createElement('iframe');
  frame.setAttribute('title', d.name);
  frame.setAttribute('loading', 'eager');
  frame.src = projectSrc();
  screen.appendChild(frame);
  state.iframe = frame;
  frame.addEventListener('load', () => setTimeout(() => {
    diagnose();
    if (picker.on) attachPicker();
    if (pendingBefore) { flashDiff(pendingBefore); pendingBefore = null; }
  }, 260));
  box.classList.toggle('show-safe', state.safe);

  // 状态栏与手势条要跟机身内边距对齐（12px）
  host.querySelector('.safe.top').style.top = '12px';
  host.querySelector('.safe.bottom').style.bottom = '12px';

  renderStateSeg(d);
  fit();
  reportState();
}

/* 换一个 iframe 但不丢「改动前」的快照，加载完用来对比高亮 */
function reloadFrame(opts = {}) {
  const screen = host.querySelector('.screen');
  if (!screen || !state.project) return;
  if (opts.diff) pendingBefore = snapshotDoc(state.iframe && state.iframe.contentDocument);
  const frame = document.createElement('iframe');
  frame.setAttribute('title', 'preview');
  frame.src = projectSrc();
  screen.innerHTML = '';
  screen.appendChild(frame);
  state.iframe = frame;
  frame.addEventListener('load', () => setTimeout(() => {
    diagnose();
    if (picker.on) attachPicker();
    if (pendingBefore) { flashDiff(pendingBefore); pendingBefore = null; }
  }, 260));
}

function renderStateSeg(d) {
  const seg = $('#stateSeg');
  if (d.states.length <= 1) { seg.hidden = true; seg.innerHTML = ''; return; }
  seg.hidden = false;
  seg.innerHTML = d.states.map((s, i) =>
    `<button data-i="${i}" class="${i === state.stateIndex ? 'on' : ''}">${s.label} ${s.w}×${s.h}</button>`).join('');
  seg.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    state.stateIndex = Number(b.dataset.i);
    renderDevice();
  }));
}

function projectSrc() {
  const base = state.project ? state.project.url : 'about:blank';
  return base + (base.includes('?') ? '&' : '?') + 't=' + Date.now();
}

function fit() {
  const box = host.querySelector('.device');
  if (!box) return;
  const w = box.offsetWidth, h = box.offsetHeight;
  const availW = stage.clientWidth - 48;
  const availH = stage.clientHeight - 48;
  const fitScale = Math.min(availW / w, availH / h);
  const k = state.zoom === 'fit' ? Math.min(fitScale, 1.6) : state.zoom;
  state.scale = k;
  box.style.transform = `scale(${k})`;
  box.style.transformOrigin = 'top left';
  host.style.width = w * k + 'px';
  host.style.height = h * k + 'px';
  $('#zoomLabel').textContent = Math.round(k * 100) + '%';
}

/* 同源预览，所以能直接量页面有没有溢出——小白最容易踩的坑 */
function diagnose() {
  const chip = $('#diagChip');
  const frame = state.iframe;
  if (!frame || !state.project) { chip.hidden = true; return; }
  let doc = null;
  try { doc = frame.contentDocument; } catch (_) {}
  if (!doc || !doc.documentElement) { chip.hidden = true; return; }
  const de = doc.documentElement;
  const overX = de.scrollWidth - de.clientWidth;
  if (overX > 1) {
    chip.hidden = false;
    chip.className = 'diag';
    chip.textContent = `⚠ 横向溢出 ${overX}px`;
    chip.title = `页面宽 ${de.scrollWidth}px，屏幕只有 ${de.clientWidth}px，真机上会被左右拖动或截断`;
  } else {
    chip.hidden = false;
    chip.className = 'diag ok';
    chip.textContent = '✓ 宽度刚好，无横向溢出';
    chip.title = '页面宽度没有超过屏幕，横向不会出现滚动条';
  }
}

/* ---------------- 和 Agent 的实时联动 ---------------- */
let es = null;
let activityItems = [];
let pendingBefore = null;
let reloadTimer = null;
let sseEnabled = true;
let liveOn = false;

function setLive(on) {
  liveOn = !!on;
  $('#liveDot').classList.toggle('on', liveOn);
}

function connectSSE(projectId) {
  if (es) { es.close(); es = null; }
  if (!projectId || !sseEnabled) { setLive(false); return; }
  es = new EventSource('/api/events?project=' + encodeURIComponent(projectId));
  es.onopen = () => setLive(true);
  es.onerror = () => setLive(false);
  es.onmessage = (e) => {
    try { handleEvent(JSON.parse(e.data)); } catch (_) {}
  };
}

function handleEvent(ev) {
  if (ev.type === 'hello') {
    setLive(true);
    if (ev.project) $('#actProject').textContent = '监听中 · ' + ev.project;
    activityItems = (ev.activity || []).slice();
    renderActivity();
    return;
  }
  if (ev.type === 'change') {
    const files = ev.files || [];
    // Agent 动了文件：把「正在改…」换成结果
    activityItems = activityItems.filter((x) => x.type !== 'waiting');
    addActivity({ type: 'change', files, at: ev.at });
    scheduleReload(files);
    return;
  }
  if (ev.type === 'focus') {
    addActivity({ type: 'focus', file: ev.file, line: ev.line, selector: ev.selector, label: ev.label, at: ev.at });
    applyFocus(ev.selector, ev.label || ev.file);
    return;
  }
  if (ev.type === 'note') {
    addActivity({ type: 'note', file: ev.file, line: ev.line, text: ev.text, at: ev.at });
    return;
  }
  if (ev.type === 'request') {
    if (!activityItems.some((x) => x.type === 'request' && x.at === ev.at)) {
      addActivity({ type: 'request', file: ev.tag, text: ev.note, at: ev.at });
      toast('收到一条改动请求：' + String(ev.note || '').slice(0, 30), 3600);
    }
  }
}

function addActivity(item, fresh = true) {
  activityItems.unshift(item);
  activityItems = activityItems.slice(0, 60);
  renderActivity(fresh);
  if (item.type === 'change' && item.files) {
    const list = item.files.slice(0, 2).join('、');
    toast(`文件更新：${list}${item.files.length > 2 ? ' 等 ' + item.files.length + ' 个' : ''}`, 1800);
  }
}

function renderActivity(fresh = false) {
  const list = $('#actList');
  if (!activityItems.length) {
    list.innerHTML = `<div class="log-empty"><b>从这里开始</b>把 AI 写的页面拖进右边画布，或者直接在下面写你要的改动。<br>Agent 改文件时，这里会实时显示它在改哪里。</div>`;
    return;
  }
  const clock = (t) => new Date(t || Date.now()).toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' });
  const rows = activityItems.slice().reverse().map((it, i, arr) => {
    const last = i === arr.length - 1 && fresh;
    if (it.type === 'request') {
      const meta = it.file && it.file !== '对话' ? it.file : '';
      return `<div class="msg user">
        <span class="avatar">你</span>
        <div class="bubble">${escapeHtml(it.text || '')}
          ${meta || it.at ? `<span class="meta">${meta ? escapeHtml(meta) + ' · ' : ''}${clock(it.at)}</span>` : ''}
        </div></div>`;
    }
    if (it.type === 'change') {
      const files = (it.files || []).slice(0, 3).join(' · ');
      return `<div class="msg agent">
        <span class="avatar">AI</span>
        <div class="bubble change">改好了，预览已跟着刷新
          <span class="meta">${escapeHtml(files)} · ${clock(it.at)}</span></div></div>`;
    }
    if (it.type === 'waiting') {
      return `<div class="msg agent">
        <span class="avatar">AI</span>
        <div class="bubble">收到，正在改…<span class="meta">${clock(it.at)}</span></div></div>`;
    }
    if (it.type === 'focus') {
      return `<div class="msg agent">
        <span class="avatar">AI</span>
        <div class="bubble focus">正在改：${escapeHtml(it.label || it.selector || '页面元素')}
          <span class="meta">${escapeHtml((it.file || '') + (it.line ? ':' + it.line : ''))} · ${clock(it.at)}</span></div></div>`;
    }
    return `<div class="msg agent">
      <span class="avatar">AI</span>
      <div class="bubble note">${escapeHtml(it.text || '')}
        <span class="meta">${escapeHtml((it.file || '') + (it.line ? ':' + it.line : '') || 'Agent')} · ${clock(it.at)}</span></div></div>`;
  }).join('');
  list.innerHTML = rows;
  list.scrollTop = list.scrollHeight;
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function scheduleReload(files) {
  clearTimeout(reloadTimer);
  reloadTimer = setTimeout(() => reloadFrame({ files, diff: true }), 260);
}

function snapshotDoc(doc) {
  const map = new Map();
  if (!doc || !doc.body) return map;
  const visit = (el, path) => {
    const cls = String(el.className || '').replace(/\bpp-(flash|focus)\b/g, '').trim();
    map.set(path, { sig: el.tagName + '|' + cls + '|' + (el.textContent || '').trim().slice(0, 80), node: el });
    let i = 0;
    for (const child of el.children) {
      visit(child, path + '>' + child.tagName.toLowerCase() + ':' + i);
      i++;
    }
  };
  visit(doc.body, 'body');
  return map;
}

function injectFrameStyle(doc, css) {
  if (!doc || !doc.head) return;
  const style = doc.createElement('style');
  style.textContent = css;
  doc.head.appendChild(style);
}

const FLASH_CSS = `
  .pp-flash{outline:2px solid #ff8a3d !important;outline-offset:2px;border-radius:4px;
    animation:ppflash 2.4s ease-out forwards}
  @keyframes ppflash{0%,55%{box-shadow:0 0 0 6px rgba(255,138,61,.22)}
    100%{box-shadow:0 0 0 0 rgba(255,138,61,0)}}
  .pp-focus{outline:2px solid #ff8a3d !important;outline-offset:3px;border-radius:6px;
    box-shadow:0 0 0 8px rgba(255,138,61,.16) !important}
  .pp-tag{position:fixed;z-index:2147483647;background:#ff8a3d;color:#231000;font:600 11px/1
    -apple-system,"Microsoft YaHei UI",system-ui,sans-serif;padding:5px 8px;border-radius:6px;
    pointer-events:none;white-space:nowrap;box-shadow:0 4px 14px rgba(0,0,0,.25)}
`;

function flashDiff(before) {
  const doc = state.iframe && state.iframe.contentDocument;
  if (!doc || !before) return;
  const after = snapshotDoc(doc);
  const changed = [];
  for (const [p, rec] of after) {
    const old = before.get(p);
    if (!old || old.sig !== rec.sig) changed.push(rec.node);
  }
  if (!changed.length) return;
  injectFrameStyle(doc, FLASH_CSS);
  changed.slice(0, 12).forEach((n) => n.classList.add('pp-flash'));
  setTimeout(() => changed.slice(0, 12).forEach((n) => n.classList.remove('pp-flash')), 2400);
  toast(`这次改了 ${changed.length} 处，橙色描边的就是`, 2600);
}

function applyFocus(selector, label) {
  const doc = state.iframe && state.iframe.contentDocument;
  if (!doc || !selector) return;
  injectFrameStyle(doc, FLASH_CSS);
  let el = null;
  try { el = doc.querySelector(selector); } catch (_) {}
  if (!el) { toast('页面上没找到 ' + selector); return; }
  doc.querySelectorAll('.pp-focus').forEach((n) => n.classList.remove('pp-focus'));
  doc.querySelectorAll('.pp-tag').forEach((n) => n.remove());
  el.classList.add('pp-focus');
  try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (_) {}
  setTimeout(() => {
    const rect = el.getBoundingClientRect();
    const tag = doc.createElement('div');
    tag.className = 'pp-tag';
    tag.textContent = label || selector;
    const top = Math.max(4, rect.top - 26);
    const left = Math.min(Math.max(4, rect.left), Math.max(4, doc.documentElement.clientWidth - 120));
    tag.style.top = top + 'px';
    tag.style.left = left + 'px';
    doc.body.appendChild(tag);
  }, 320);
}

function reportState() {
  if (!state.project) return;
  const d = currentDevice();
  const st = currentState(d);
  fetch('/api/studio/state', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ project: state.project.id, device: d.id, width: st.w, height: st.h }),
  }).catch(() => {});
}

/* ---------------- 在预览里选元素，直接提改动 ---------------- */
const picker = { on: false, doc: null, selected: null, hovered: null };

const PE_CSS = `
  .pe-hover{outline:2px dashed rgba(47,107,255,.6) !important;outline-offset:2px;cursor:crosshair !important}
  .pe-selected{outline:2px solid #2f6bff !important;outline-offset:2px;border-radius:4px;
    box-shadow:0 0 0 6px rgba(47,107,255,.14) !important}
`;

function setPicker(on) {
  picker.on = on;
  $('#pickBtn').classList.toggle('on', on);
  $('#pickerHint').classList.toggle('show', on && !picker.selected);
  if (on) attachPicker();
  else { clearHover(); }
}

function attachPicker() {
  const doc = state.iframe && state.iframe.contentDocument;
  if (!doc || !doc.body) return;
  if (picker.doc === doc) return;
  picker.doc = doc;
  injectFrameStyle(doc, PE_CSS);
  doc.addEventListener('mousemove', onPickMove, true);
  doc.addEventListener('click', onPickClick, true);
}

function clearHover() {
  if (picker.hovered) { try { picker.hovered.classList.remove('pe-hover'); } catch (_) {} }
  picker.hovered = null;
}

function onPickMove(e) {
  if (!picker.on) return;
  const el = e.target;
  if (!el || el === picker.hovered) return;
  clearHover();
  if (el.nodeType === 1 && el !== picker.selected) {
    picker.hovered = el;
    try { el.classList.add('pe-hover'); } catch (_) {}
  }
}

function onPickClick(e) {
  if (!picker.on) return;
  e.preventDefault();
  e.stopPropagation();
  selectElement(e.target);
}

function cssPath(el) {
  const parts = [];
  let node = el;
  while (node && node.nodeType === 1 && node.tagName.toLowerCase() !== 'html') {
    const tag = node.tagName.toLowerCase();
    if (node.id) { parts.unshift(tag + '#' + node.id); break; }
    let seg = tag;
    const cls = String(node.className || '').trim().split(/\s+/).filter((c) => c && !/^pe-/.test(c));
    if (cls.length) seg += '.' + cls[0];
    const parent = node.parentElement;
    if (parent) {
      const same = [...parent.children].filter((c) => c.tagName === node.tagName);
      if (same.length > 1) seg += ':nth-of-type(' + (same.indexOf(node) + 1) + ')';
    }
    parts.unshift(seg);
    node = parent;
  }
  return parts.join(' > ') || el.tagName.toLowerCase();
}

function selectElement(el) {
  if (!el || el.nodeType !== 1) return;
  const doc = state.iframe.contentDocument;
  if (picker.selected) { try { picker.selected.classList.remove('pe-selected'); } catch (_) {} }
  clearHover();
  picker.selected = el;
  el.classList.add('pe-selected');

  const tag = el.tagName.toLowerCase();
  const cls = String(el.className || '').trim().split(/\s+/).filter((c) => c && !/^pe-/.test(c));
  $('#pcTag').textContent = tag + (el.id ? '#' + el.id : '') + (cls.length ? '.' + cls[0] : '');
  $('#pcText').textContent = (el.textContent || '').trim().slice(0, 120) || '（无文字）';
  $('#pickerHint').classList.remove('show');
  positionCard(el);
  $('#pickerCard').classList.add('show');
  setTimeout(() => $('#pcNote').focus(), 60);
  picker.cssPath = cssPath(el);
  const clone = el.cloneNode(true);
  clone.classList.remove('pe-selected', 'pe-hover');
  picker.html = (clone.outerHTML || '').slice(0, 500);
}

function positionCard(el) {
  const stageRect = stage.getBoundingClientRect();
  const frameRect = state.iframe.getBoundingClientRect();
  const scale = frameRect.width / Math.max(1, state.iframe.clientWidth);
  const r = el.getBoundingClientRect();
  const left = frameRect.left - stageRect.left + r.left * scale;
  const top = frameRect.top - stageRect.top + (r.top + r.height) * scale + 10;
  const card = $('#pickerCard');
  card.style.left = Math.max(8, Math.min(left, stageRect.width - 316)) + 'px';
  const preferDown = top + 210 < stageRect.height;
  card.style.top = (preferDown ? top : Math.max(8, frameRect.top - stageRect.top + r.top * scale - 210)) + 'px';
}

function closePickerCard() {
  $('#pickerCard').classList.remove('show');
  if (picker.selected) { try { picker.selected.classList.remove('pe-selected'); } catch (_) {} }
  picker.selected = null;
  if (picker.on) $('#pickerHint').classList.add('show');
}

async function sendRequest() {
  const note = $('#pcNote').value.trim();
  if (!note) { toast('先写一句要改成什么'); $('#pcNote').focus(); return; }
  if (!state.project) { toast('还没有项目'); return; }
  const payload = {
    project: state.project.id,
    selector: picker.cssPath,
    tag: $('#pcTag').textContent,
    text: $('#pcText').textContent,
    html: picker.html,
    note,
  };
  try {
    const resp = await fetch('/api/agent/request', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || '发送失败');
    if (!liveOn && data.item) addActivity({ type: 'request', file: payload.tag, text: note, at: data.item.at });
    addActivity({ type: 'waiting', at: Date.now() });
    toast('已发给 Agent：' + note.slice(0, 24));
    $('#pcNote').value = '';
    closePickerCard();
  } catch (err) {
    toast('发送失败：' + err.message, 4000);
  }
}

function selectDevice(id) {
  if (!DEVICES.some((d) => d.id === id)) return;
  state.deviceId = id;
  state.stateIndex = 0;
  state.rotated = false;
  localStorage.setItem('pp-device', id);
  renderList();
  const active = $('#deviceList .dev.on');
  if (active && !state.project) active.scrollIntoView({ block: 'nearest' });
  renderDevice();
}

/* ---------------- 项目 ---------------- */
function setProject(meta) {
  state.project = meta;
  $('#projectPill').hidden = false;
  $('#projectName').textContent = meta.name || '未命名项目';
  if (meta.id !== 'demo') remember(meta);
  renderDevice();
  loadActivity(meta.id);
  connectSSE(meta.id);
}

// SSE 断线时也能看到历史：先拉一次最近动态
async function loadActivity(projectId) {
  try {
    const resp = await fetch('/api/agent/activity?project=' + encodeURIComponent(projectId));
    const data = await resp.json();
    activityItems = (data.items || []).slice();
    renderActivity();
  } catch (_) {}
}

function closeProject() {
  state.project = null;
  $('#projectPill').hidden = true;
  host.hidden = true;
  empty.hidden = false;
  if (es) { es.close(); es = null; }
  setLive(false);
  $('#actProject').textContent = '未连接';
  renderRecent();
}

function remember(meta) {
  try {
    const list = JSON.parse(localStorage.getItem('pp-recent') || '[]')
      .filter((x) => x.id !== meta.id);
    list.unshift({ id: meta.id, name: meta.name, url: meta.url, time: Date.now(), files: meta.files, size: meta.size });
    localStorage.setItem('pp-recent', JSON.stringify(list.slice(0, 12)));
  } catch (_) {}
}

function renderRecent() {
  let list = [];
  try { list = JSON.parse(localStorage.getItem('pp-recent') || '[]'); } catch (_) {}
  const wrap = $('#recentWrap');
  if (!list.length) { wrap.hidden = true; return; }
  wrap.hidden = false;
  $('#recentList').innerHTML = list.map((p) =>
    `<div class="item" data-id="${p.id}"><span>${p.name}</span><em style="font-style:normal;color:#6c707a;font-size:11px">${new Date(p.time).toLocaleDateString('zh-CN')}</em></div>`).join('');
  $('#recentList').querySelectorAll('.item').forEach((el) => el.addEventListener('click', () => {
    const p = list.find((x) => x.id === el.dataset.id);
    if (p) setProject(p);
  }));
}

async function uploadRaw(file, name) {
  busy(true, '正在解压并准备预览…');
  try {
    const resp = await fetch('/api/project?name=' + encodeURIComponent(name || file.name), {
      method: 'POST',
      body: file,
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || '上传失败');
    busy(false);
    setProject(data);
    toast(`已载入 ${data.name} · ${data.files} 个文件`);
  } catch (err) {
    busy(false);
    toast('载入失败：' + err.message, 4000);
  }
}

function readAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const buf = new Uint8Array(reader.result);
      let bin = '';
      const chunk = 0x8000;
      for (let i = 0; i < buf.length; i += chunk) bin += String.fromCharCode.apply(null, buf.subarray(i, i + chunk));
      resolve(btoa(bin));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(file);
  });
}

async function uploadFolder(fileList) {
  const files = [...fileList].filter((f) => f.size < 40 * 1024 * 1024);
  if (!files.length) return toast('文件夹里没东西');
  busy(true, `正在读取 ${files.length} 个文件…`);
  try {
    const payload = { name: (files[0].webkitRelativePath || '项目').split('/')[0], files: [] };
    for (let i = 0; i < files.length; i++) {
      const f = files[i];
      payload.files.push({ path: f.webkitRelativePath || f.name, data: await readAsBase64(f) });
      if (i % 20 === 0) $('#busyText').textContent = `正在读取 ${i + 1}/${files.length}…`;
    }
    $('#busyText').textContent = '正在准备预览…';
    const resp = await fetch('/api/project/files', { method: 'POST', body: JSON.stringify(payload) });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || '上传失败');
    busy(false);
    setProject(data);
    toast(`已载入 ${data.name} · ${data.files} 个文件`);
  } catch (err) {
    busy(false);
    toast('载入失败：' + err.message, 4000);
  }
}

/* 拖文件夹：递归拿 File 列表 */
function entryFiles(entry, prefix = '') {
  return new Promise((resolve) => {
    if (entry.isFile) {
      entry.file((f) => {
        try { Object.defineProperty(f, 'webkitRelativePath', { value: prefix + entry.name }); } catch (_) {}
        resolve([f]);
      }, () => resolve([]));
      return;
    }
    const reader = entry.createReader();
    const all = [];
    const read = () => reader.readEntries(async (batch) => {
      if (!batch.length) return resolve(all);
      for (const e of batch) all.push(...await entryFiles(e, prefix + entry.name + '/'));
      read();
    }, () => resolve(all));
    read();
  });
}

async function handleDrop(ev) {
  ev.preventDefault();
  $('#dropzone').classList.remove('show');
  const items = [...(ev.dataTransfer.items || [])];
  const entries = items.map((i) => (i.webkitGetAsEntry ? i.webkitGetAsEntry() : null)).filter(Boolean);

  if (entries.length === 1 && entries[0].isDirectory) {
    busy(true, '正在读取文件夹…');
    const files = await entryFiles(entries[0]);
    return uploadFolder(files);
  }
  const files = [...(ev.dataTransfer.files || [])];
  if (!files.length) return;
  if (files.length === 1) return uploadRaw(files[0]);
  return uploadFolder(files);
}

/* ---------------- 事件 ---------------- */
$('#search').addEventListener('input', (e) => { state.query = e.target.value; renderList(); });

$('#rotateBtn').addEventListener('click', () => { state.rotated = !state.rotated; renderDevice(); });
$('#safeBtn').addEventListener('click', () => {
  state.safe = !state.safe;
  $('#safeBtn').classList.toggle('on', state.safe);
  host.querySelector('.device')?.classList.toggle('show-safe', state.safe);
});
$('#reloadBtn').addEventListener('click', () => {
  if (!state.iframe) return;
  reloadFrame({ diff: true });
  toast('已重新加载');
});
$('#pickBtn').addEventListener('click', () => {
  if (!state.project) { toast('先拖一个项目进来看'); return; }
  if (picker.selected) { closePickerCard(); }
  setPicker(!picker.on);
  if (picker.on) toast('把鼠标移到手机上，点你要改的地方', 2800);
});
$('#pcClose').addEventListener('click', () => { closePickerCard(); setPicker(false); });
$('#pcSend').addEventListener('click', sendRequest);
$('#pcCopy').addEventListener('click', async () => {
  const text = `【改动请求】\n元素：${picker.cssPath || ''}\n内容：${$('#pcText').textContent}\n要求：${$('#pcNote').value.trim() || '（未填写）'}\n${picker.html ? 'HTML：' + picker.html : ''}`;
  try { await navigator.clipboard.writeText(text); toast('已复制，可以直接贴给我'); }
  catch (_) { toast('复制失败，手动选中复制吧'); }
});
$('#pcNote').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendRequest(); }
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && picker.selected) { closePickerCard(); setPicker(false); }
});

$('#deviceBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const pop = $('#devicePop');
  pop.hidden = !pop.hidden;
  if (!pop.hidden) setTimeout(() => $('#search').focus(), 40);
});
$('#devicePop').addEventListener('click', (e) => e.stopPropagation());
window.addEventListener('click', () => { $('#devicePop').hidden = true; });
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('#devicePop').hidden = true;
});

/* 对话输入 */
$('#chatInput').addEventListener('input', (e) => {
  const el = e.target;
  el.style.height = 'auto';
  el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  $('#chatSend').classList.toggle('ready', el.value.trim().length > 0);
});
$('#chatInput').addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); sendChat(); }
});
$('#chatSend').addEventListener('click', sendChat);

async function sendChat() {
  const input = $('#chatInput');
  const note = input.value.trim();
  if (!note) return;
  if (!state.project) { toast('先把项目放进来'); return; }
  input.value = '';
  input.style.height = 'auto';
  $('#chatSend').classList.remove('ready');
  try {
    const resp = await fetch('/api/agent/request', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ project: state.project.id, note }),
    });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || '发送失败');
    if (!liveOn && data.item) addActivity({ type: 'request', file: '对话', text: note, at: data.item.at });
    addActivity({ type: 'waiting', at: Date.now() });
    fit();
  } catch (err) {
    toast('发送失败：' + err.message, 4000);
  }
}

$('#fitBtn').addEventListener('click', () => { state.zoom = 'fit'; fit(); });
$('#zoomLabel').addEventListener('click', () => {
  const steps = ['fit', 0.5, 0.75, 1, 1.25];
  const i = steps.indexOf(state.zoom);
  state.zoom = steps[(i + 1) % steps.length];
  fit();
});

$('#pickFile').addEventListener('click', () => $('#fileInput').click());
$('#pickFolder').addEventListener('click', () => $('#folderInput').click());
$('#emptyPick').addEventListener('click', () => $('#fileInput').click());
$('#emptyFolder').addEventListener('click', () => $('#folderInput').click());
$('#fileInput').addEventListener('change', (e) => {
  const f = e.target.files[0];
  if (f) uploadRaw(f);
  e.target.value = '';
});
$('#folderInput').addEventListener('change', (e) => {
  if (e.target.files.length) uploadFolder(e.target.files);
  e.target.value = '';
});

$('#linkPath').addEventListener('click', async () => {
  const p = prompt('要盯住的文件夹（不复制，改了就刷新）\n例如 D:\\my-app\\dist 或 D:\\my-app');
  if (!p) return;
  busy(true, '正在挂载文件夹…');
  try {
    const resp = await fetch('/api/project/link', { method: 'POST', body: JSON.stringify({ path: p }) });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || '挂载失败');
    busy(false);
    setProject(data);
    toast('已开始监视 ' + data.source + '，改一行就刷新', 3200);
  } catch (err) {
    busy(false);
    toast('挂载失败：' + err.message, 4000);
  }
});

$('#pickPath').addEventListener('click', async () => {
  const p = prompt('本机文件夹的绝对路径（例如 D:\\my-app\\dist）');
  if (!p) return;
  busy(true, '正在复制文件夹…');
  try {
    const resp = await fetch('/api/project/local', { method: 'POST', body: JSON.stringify({ path: p }) });
    const data = await resp.json();
    if (!resp.ok) throw new Error(data.error || '读取失败');
    busy(false);
    setProject(data);
  } catch (err) {
    busy(false);
    toast('读取失败：' + err.message, 4000);
  }
});

$('#demoBtn').addEventListener('click', () => setProject({ id: 'demo', name: '示例 · 一点点记账', url: '/demo/index.html' }));
$('#emptyDemo').addEventListener('click', () => $('#demoBtn').click());
$('#closeProject').addEventListener('click', closeProject);

window.addEventListener('dragover', (e) => { e.preventDefault(); $('#dropzone').classList.add('show'); });
window.addEventListener('dragleave', (e) => {
  if (e.clientX === 0 && e.clientY === 0) $('#dropzone').classList.remove('show');
});
window.addEventListener('drop', handleDrop);
window.addEventListener('resize', () => fit());

/* ---------------- 接入 Agent ---------------- */
let agentSetup = null;
let agentTab = 'claude';

const AGENT_TABS = [
  { id: 'claude', name: 'Claude Code' },
  { id: 'cursor', name: 'Cursor' },
  { id: 'cline', name: 'Cline / Roo' },
  { id: 'windsurf', name: 'Windsurf' },
  { id: 'codex', name: 'Codex CLI' },
  { id: 'http', name: '手动 HTTP' },
];

function agentSnippet(id, s) {
  const p = s.mcpPath;
  const pJson = p.replace(/\\/g, '\\\\');
  const base = s.base;
  if (id === 'claude') {
    return {
      code: `claude mcp add preview-studio -- node "${p}"`,
      note: '在终端跑一次；Claude Code 会记住这个 MCP。',
    };
  }
  if (id === 'cursor') {
    return {
      code: JSON.stringify({ mcpServers: { 'preview-studio': { command: 'node', args: [p] } } }, null, 2),
      note: '存到 ~/.cursor/mcp.json（或项目里的 .cursor/mcp.json），重启 Cursor。',
    };
  }
  if (id === 'cline') {
    return {
      code: JSON.stringify({ mcpServers: { 'preview-studio': { command: 'node', args: [p] } } }, null, 2),
      note: 'Cline 设置 → MCP Servers → Configure，粘进 mcpServers 里。',
    };
  }
  if (id === 'windsurf') {
    return {
      code: JSON.stringify({ mcpServers: { 'preview-studio': { command: 'node', args: [p] } } }, null, 2),
      note: '存到 ~/.codeium/windsurf/mcp_config.json，然后在 Cascade 里刷新 MCP。',
    };
  }
  if (id === 'codex') {
    return {
      code: `[mcp_servers.preview-studio]\ncommand = "node"\nargs = ["${pJson.replace(/"/g, '\\"')}"]`,
      note: '追加到 ~/.codex/config.toml。',
    };
  }
  return {
    code: [
      `# 1. 取用户的改动请求`,
      `curl ${base}/api/agent/requests`,
      ``,
      `# 2. 告诉预览「我正在改哪个元素」`,
      `curl -X POST ${base}/api/agent/event -H "Content-Type: application/json" \\`,
      `  -d '{"selector":".card","label":"圆角改成 20px"}'`,
      ``,
      `# 3. 改完标记完成`,
      `curl -X POST ${base}/api/agent/request/done -H "Content-Type: application/json" \\`,
      `  -d '{"id":"请求id"}'`,
    ].join('\n'),
    note: '任何能发 HTTP 的 Agent / 脚本都行，接口是本机 127.0.0.1。',
  };
}

function renderAgentTabs() {
  const s = agentSetup;
  $('#agentBase').textContent = s.base;
  $('#agentMcp').textContent = s.mcpPath;
  $('#agentFile').textContent = s.requestsFile;
  $('#agentTabs').innerHTML = AGENT_TABS
    .map((t) => `<button class="tab${t.id === agentTab ? ' on' : ''}" data-tab="${t.id}">${t.name}</button>`)
    .join('');
  $('#agentTabs').querySelectorAll('.tab').forEach((el) => {
    el.addEventListener('click', () => { agentTab = el.dataset.tab; renderAgentTabs(); });
  });
  const { code, note } = agentSnippet(agentTab, s);
  $('#agentCode').textContent = code;
  $('#agentNote').textContent = note;
}

async function openAgentModal() {
  const m = $('#agentModal');
  m.hidden = false;
  if (!agentSetup) {
    try {
      agentSetup = await (await fetch('/api/agent/setup')).json();
    } catch (_) {
      agentSetup = { base: location.origin, mcpPath: 'tools/mcp-server.mjs', requestsFile: 'PREVIEW_REQUESTS.md' };
    }
    renderAgentTabs();
  }
}

$('#agentBtn').addEventListener('click', openAgentModal);
$('#agentClose').addEventListener('click', () => { $('#agentModal').hidden = true; });
$('#agentModal').addEventListener('click', (e) => { if (e.target.id === 'agentModal') $('#agentModal').hidden = true; });
$('#agentCopy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText($('#agentCode').textContent);
    toast('已复制');
  } catch (_) { toast('复制失败，手动选中吧'); }
});
window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !$('#agentModal').hidden) $('#agentModal').hidden = true;
});

/* ---------------- 启动 ---------------- */
renderChips();
renderList();
renderRecent();
const params = new URLSearchParams(location.search);
if (params.get('sse') === '0') sseEnabled = false;
if (params.get('device')) state.deviceId = params.get('device');
selectDevice(state.deviceId);
if (params.get('safe') === '1') $('#safeBtn').click();
if (params.get('rotate') === '1') $('#rotateBtn').click();
if (params.get('p')) {
  const p = params.get('p');
  const m = /^\/p\/([^/]+)\//.exec(p);
  setProject({ id: params.get('id') || (m && m[1]) || 'url', name: params.get('name') || '外部页面', url: p });
} else if (params.get('demo')) {
  setProject({ id: 'demo', name: '示例 · 一点点记账', url: '/demo/index.html' });
}
if (params.get('focus')) {
  setTimeout(() => applyFocus(params.get('focus'), params.get('label') || params.get('focus')), 1500);
}
