// 手机预览工坊 · 本地服务
// 托管工坊页面、接收拖进来的代码、把它们当静态站跑起来，
// 并且把「项目文件被改了」这件事实时推给浏览器（Agent / 编辑器改完，预览立刻跟着变）。

import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, watch, writeFileSync, appendFileSync } from 'node:fs';import { cp, mkdir, writeFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const UPLOADS = path.join(ROOT, 'uploads');
const PORT = Number(process.env.PORT || 8900);
const HOST = '127.0.0.1';

mkdirSync(UPLOADS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.avif': 'image/avif',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg', '.wav': 'audio/wav',
  '.wasm': 'application/wasm', '.txt': 'text/plain; charset=utf-8', '.map': 'application/json; charset=utf-8',
  '.pdf': 'application/pdf',
};

const metaPath = (id) => path.join(UPLOADS, id, 'project.json');
const sitePath = (id) => path.join(UPLOADS, id, 'site');

// 链接模式（不复制）的项目，直接从源目录读；复制进来的项目读 uploads/<id>/site
function projectRoot(id) {
  try {
    const meta = JSON.parse(readFileSync(metaPath(id), 'utf8'));
    if (meta.source && existsSync(meta.source)) return meta.source;
  } catch (_) {}
  return sitePath(id);
}

/* ---------------- 实时通道 ---------------- */
const sseClients = new Set();          // { res, project }
const watchers = new Map();            // id -> { watcher, timer, pending:Set }
const activity = new Map();            // id -> [event]
const lastSeen = new Map();            // id -> 最后一次被预览的时间
const studioState = { projectId: null, deviceId: null, width: 0, height: 0, at: 0 };

function broadcast(payload, projectId) {
  const line = 'data: ' + JSON.stringify(payload) + '\n\n';
  for (const client of sseClients) {
    if (projectId && client.project && client.project !== projectId) continue;
    try { client.res.write(line); } catch (_) { sseClients.delete(client); }
  }
}

function remember(id, event) {
  const list = activity.get(id) || loadActivityFromDisk(id);
  list.unshift(event);
  const kept = list.slice(0, 80);
  activity.set(id, kept);
  try {
    mkdirSync(path.join(UPLOADS, id), { recursive: true });
    writeFileSync(path.join(UPLOADS, id, 'activity.json'), JSON.stringify(kept));
  } catch (_) {}
}

function loadActivityFromDisk(id) {
  try {
    const file = path.join(UPLOADS, id, 'activity.json');
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) || [];
  } catch (_) {}
  return [];
}

function getActivity(id) {
  if (!activity.has(id)) activity.set(id, loadActivityFromDisk(id));
  return activity.get(id);
}

/* 用户在预览里提的改动请求，落盘到项目目录，Agent 用 /api/agent/requests 取 */
function requestsPath(id) { return path.join(UPLOADS, id, 'requests.json'); }

function getRequests(id) {
  try {
    const file = requestsPath(id);
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) || [];
  } catch (_) {}
  return [];
}

function saveRequests(id, list) {
  try {
    mkdirSync(path.join(UPLOADS, id), { recursive: true });
    writeFileSync(requestsPath(id), JSON.stringify(list, null, 2));
  } catch (_) {}
}

function allProjectIds() {
  try {
    return readdirSync(UPLOADS).filter((d) =>
      existsSync(path.join(UPLOADS, d, 'requests.json')) || existsSync(path.join(UPLOADS, d, 'project.json')));
  } catch (_) { return []; }
}

// 没有 MCP 的 Agent：把待办写成项目里的一个 md，让它直接读文件
function writeRequestsMd(id) {
  const root = projectRoot(id);
  if (!existsSync(root) || !statSync(root).isDirectory()) return;
  const items = getRequests(id).filter((r) => !r.done);
  const port = Number(process.env.PORT || 8900);
  const body = ['# 预览工坊 · 待处理的改动', '',
    `> 工坊 http://127.0.0.1:${port} ，项目 \`${id}\`，共 ${items.length} 条`,
    '> 处理完标记：`POST /api/agent/request/done {"id":"..."}`',
    '> 或者把这条 tell 给用户后直接删掉本节', ''];
  if (!items.length) body.push('（没有待处理项）');
  for (const it of items) {
    body.push(`## #${it.id} · ${new Date(it.at).toLocaleString('zh-CN', { hour12: false })}`);
    body.push(`- 元素：\`${it.selector || it.tag || '—'}\``);
    if (it.text) body.push(`- 现在的文字：${String(it.text).slice(0, 160)}`);
    body.push(`- 用户要求：**${it.note}**`);
    if (it.html) body.push(`- HTML：\`${String(it.html).slice(0, 300)}\``);
    body.push('');
  }
  try { writeFileSync(path.join(root, 'PREVIEW_REQUESTS.md'), body.join('\n')); } catch (_) {}
}

function latestProjectId() {
  try {
    const items = readdirSync(UPLOADS, { withFileTypes: true })
      .filter((e) => e.isDirectory() && existsSync(metaPath(e.name)))
      .map((e) => { try { return JSON.parse(readFileSync(metaPath(e.name), 'utf8')); } catch { return null; } })
      .filter(Boolean)
      .sort((a, b) => (lastSeen.get(b.id) || b.createdAt) - (lastSeen.get(a.id) || a.createdAt));
    return items[0] && items[0].id;
  } catch { return null; }
}

// 监听项目目录：Agent 或编辑器一写盘，就把变化推给前端
function ensureWatch(id) {
  if (watchers.has(id)) return;
  const dir = projectRoot(id);
  if (!existsSync(dir)) return;
  const entry = { watcher: null, timer: null, pending: new Set() };
  try {
    entry.watcher = watch(dir, { recursive: true }, (_event, filename) => {
      if (!filename) return;
      const name = String(filename).replace(/\\/g, '/');
      if (name.startsWith('.')) return;
      if (/(^|\/)(node_modules|\.git|\.next|dist\/cache)\//.test(name)) return;
      // 编辑器原子保存会甩出 .TMP / 4913 / ~$xxx 之类的临时文件，别让它刷屏
      const base = name.split('/').pop();
      if (/\.(tmp|temp|swp|swx|bak|log|crswap)$/i.test(base)) return;
      if (base === '4913' || base.startsWith('~$') || base.endsWith('~')) return;
      entry.pending.add(name);
      clearTimeout(entry.timer);
      entry.timer = setTimeout(() => {
        const files = [...entry.pending];
        entry.pending.clear();
        const at = Date.now();
        const payload = { type: 'change', project: id, files, at };
        remember(id, { type: 'change', files, at });
        broadcast(payload, id);
      }, 180);
    });
    entry.watcher.on('error', () => {});
    watchers.set(id, entry);
  } catch (err) {
    console.warn('[watch] 无法监听', id, err.message);
  }
}

/* ---------------- HTTP 工具 ---------------- */
function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'Cache-Control': 'no-store', ...headers });
  res.end(body);
}
const sendJson = (res, status, obj) => send(res, status, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8' });

function readBody(req, limit = 300 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(new Error('文件太大（上限 300MB）')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function pickEntry(dir) {
  const htmls = [];
  const walk = (d, depth, prefix) => {
    if (depth > 3 || htmls.length > 60) return;
    let entries = [];
    try { entries = readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      if (e.name === 'node_modules' || e.name === '.git' || e.name.startsWith('.')) continue;
      const full = path.join(d, e.name);
      const rel = prefix ? prefix + '/' + e.name : e.name;
      if (e.isDirectory()) walk(full, depth + 1, rel);
      else if (/\.html?$/i.test(e.name)) htmls.push(rel);
    }
  };
  walk(dir, 0, '');
  if (!htmls.length) return null;
  const score = (h) => (/(^|\/)index\.html?$/i.test(h) ? 0 : /(^|\/)app\.html?$/i.test(h) ? 1 : /(^|\/)dist\//i.test(h) ? 2 : 3) * 100 + h.split('/').length;
  return htmls.sort((a, b) => score(a) - score(b))[0];
}

function scanFiles(dir, prefix = '', out = []) {
  let entries = [];
  try { entries = readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const rel = prefix ? prefix + '/' + e.name : e.name;
    if (e.isDirectory()) scanFiles(path.join(dir, e.name), rel, out);
    else out.push({ path: rel, size: statSync(path.join(dir, e.name)).size });
    if (out.length > 4000) return out;
  }
  return out;
}

async function makeProject(name) {
  const id = randomUUID().slice(0, 8);
  const dir = path.join(UPLOADS, id);
  await mkdir(path.join(dir, 'site'), { recursive: true });
  return { id, dir, name: name || '未命名项目' };
}

async function finishProject(project) {
  const site = path.join(project.dir, 'site');
  const entry = pickEntry(site);
  if (!entry) {
    await rm(project.dir, { recursive: true, force: true });
    throw new Error('没找到 HTML 入口。压缩包里要有 index.html（或 dist/index.html）。');
  }
  const files = scanFiles(site);
  const meta = {
    id: project.id, name: project.name, entry,
    files: files.length,
    size: files.reduce((n, f) => n + f.size, 0),
    createdAt: Date.now(),
    url: `/p/${project.id}/${entry}`,
  };
  writeFileSync(metaPath(project.id), JSON.stringify(meta, null, 2));
  return meta;
}

function extractZip(zipFile, dest) {
  const r = spawnSync('tar', ['-xf', zipFile, '-C', dest], { windowsHide: true, encoding: 'utf8' });
  if (r.error) throw new Error('解压失败：' + r.error.message);
  if (r.status !== 0) {
    const ps = spawnSync('powershell', ['-NoProfile', '-Command',
      `Expand-Archive -LiteralPath '${zipFile.replace(/'/g, "''")}' -DestinationPath '${dest.replace(/'/g, "''")}' -Force`], { windowsHide: true, encoding: 'utf8' });
    if (ps.status !== 0) throw new Error('解压失败：' + (r.stderr || ps.stderr || '未知错误').slice(0, 300));
  }
}

function safeJoin(base, rel) {
  const target = path.normalize(path.join(base, rel));
  if (!target.startsWith(path.normalize(base))) return null;
  return target;
}

async function serveStatic(res, file, noCache = false) {
  if (!existsSync(file) || !statSync(file).isFile()) return send(res, 404, 'not found');
  const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
  const headers = { 'Content-Type': type };
  if (noCache || /\.html?$/.test(file)) headers['Cache-Control'] = 'no-store';
  res.writeHead(200, headers);
  createReadStream(file).pipe(res);
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  const pathname = decodeURIComponent(url.pathname);
  try {
    /* ---------- 实时事件流 ---------- */
    if (req.method === 'GET' && pathname === '/api/events') {
      const project = url.searchParams.get('project') || latestProjectId();
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 1500\n\n');
      const client = { res, project };
      sseClients.add(client);
      res.write('data: ' + JSON.stringify({ type: 'hello', project, activity: getActivity(project), studio: studioState }) + '\n\n');
      const ping = setInterval(() => { try { res.write(': ping\n\n'); } catch (_) {} }, 25000);
      req.on('close', () => { clearInterval(ping); sseClients.delete(client); });
      return;
    }

    /* ---------- Agent 上报：改哪个文件、改哪一行、要盯哪个元素 ---------- */
    if (req.method === 'POST' && pathname === '/api/agent/event') {
      const body = JSON.parse((await readBody(req, 2 * 1024 * 1024)).toString('utf8') || '{}');
      const project = body.project || studioState.projectId || latestProjectId();
      if (!project) return sendJson(res, 400, { error: '还没有项目' });
      ensureWatch(project);
      const event = {
        type: body.selector ? 'focus' : 'note',
        project,
        file: body.file || null,
        line: body.line ?? null,
        selector: body.selector || null,
        label: body.label || null,
        text: body.text || null,
        at: Date.now(),
      };
      remember(project, event);
      broadcast(event, project);
      return sendJson(res, 200, { ok: true, project, event });
    }

    if (req.method === 'GET' && pathname === '/api/agent/activity') {
      const project = url.searchParams.get('project') || latestProjectId();
      return sendJson(res, 200, { project, items: getActivity(project) });
    }

    /* ---------- 用户在预览里点选元素 + 写一句要改成什么 ---------- */
    if (req.method === 'POST' && pathname === '/api/agent/request') {      const body = JSON.parse((await readBody(req, 256 * 1024)).toString('utf8') || '{}');
      const project = body.project || studioState.projectId || latestProjectId();
      if (!project) return sendJson(res, 400, { error: '还没有项目' });
      const note = String(body.note || '').trim();
      if (!note) return sendJson(res, 400, { error: '没写要改成什么' });
      const item = {
        id: randomUUID().slice(0, 8),
        project,
        selector: body.selector || null,
        tag: body.tag || null,
        text: body.text || null,
        html: body.html || null,
        note,
        at: Date.now(),
        done: false,
      };
      const list = getRequests(project);
      list.unshift(item);
      saveRequests(project, list.slice(0, 200));
      writeRequestsMd(project);
      remember(project, { type: 'request', project, file: item.tag, selector: item.selector, text: note, at: item.at });
      broadcast({ type: 'request', project, ...item }, project);
      return sendJson(res, 200, { ok: true, item });
    }

    /* ---------- 怎么把用户自己的 Agent 接进来 ---------- */
    if (req.method === 'GET' && pathname === '/api/agent/setup') {
      const mcpPath = path.join(ROOT, 'tools', 'mcp-server.mjs');
      const port = Number(process.env.PORT || 8900);
      return sendJson(res, 200, {
        base: 'http://127.0.0.1:' + port,
        port,
        dir: ROOT,
        mcpPath,
        nodePath: process.execPath,
        requestsFile: 'PREVIEW_REQUESTS.md',
      });
    }

    if (req.method === 'GET' && pathname === '/api/agent/requests') {
      const wanted = url.searchParams.get('project');
      const all = url.searchParams.get('all') === '1';
      // 不指定项目时，把所有项目的待办一起给出去（Agent 不知道用户开的是哪个）
      const ids = wanted ? [wanted] : allProjectIds();
      const items = [];
      for (const pid of ids) {
        for (const r of getRequests(pid)) {
          if (!all && r.done) continue;
          items.push({ ...r, project: r.project || pid });
        }
      }
      items.sort((a, b) => (b.at || 0) - (a.at || 0));
      return sendJson(res, 200, { project: wanted || studioState.projectId || latestProjectId(), items });
    }

    if (req.method === 'POST' && pathname === '/api/agent/request/done') {
      const body = JSON.parse((await readBody(req, 1024 * 16)).toString('utf8') || '{}');
      const project = body.project || latestProjectId();
      const list = getRequests(project);
      const hit = list.find((r) => r.id === body.id);
      if (hit) hit.done = true;
      saveRequests(project, list);
      writeRequestsMd(project);
      return sendJson(res, 200, { ok: true, item: hit || null });
    }

    /* ---------- 工坊把「用户正在看哪台机器」告诉 Agent ---------- */
    if (pathname === '/api/studio/state') {
      if (req.method === 'POST') {
        const body = JSON.parse((await readBody(req, 1024 * 64)).toString('utf8') || '{}');
        Object.assign(studioState, { projectId: body.project || null, deviceId: body.device || null, width: body.width || 0, height: body.height || 0, at: Date.now() });
        return sendJson(res, 200, { ok: true });
      }
      const snapshot = studioState.projectId ? studioState : {
        ...studioState, projectId: latestProjectId(), deviceId: studioState.deviceId,
      };
      return sendJson(res, 200, snapshot);
    }

    if (req.method === 'POST' && pathname === '/api/project') {
      const name = url.searchParams.get('name') || '拖进来的代码';
      const body = await readBody(req);
      if (!body.length) return sendJson(res, 400, { error: '没有收到内容' });
      const project = await makeProject(name);
      const isZip = body.length > 4 && body[0] === 0x50 && body[1] === 0x4b;
      if (isZip) {
        const zipFile = path.join(project.dir, 'upload.zip');
        writeFileSync(zipFile, body);
        extractZip(zipFile, path.join(project.dir, 'site'));
        rmSync(zipFile, { force: true });
      } else {
        writeFileSync(path.join(project.dir, 'site', 'index.html'), body);
      }
      const meta = await finishProject(project);
      ensureWatch(meta.id);
      return sendJson(res, 200, meta);
    }

    if (req.method === 'POST' && pathname === '/api/project/files') {
      const payload = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const list = Array.isArray(payload.files) ? payload.files : [];
      if (!list.length) return sendJson(res, 400, { error: '没有文件' });
      const project = await makeProject(payload.name || '拖进来的文件夹');
      for (const f of list) {
        const target = safeJoin(path.join(project.dir, 'site'), String(f.path || '').replace(/\\/g, '/'));
        if (!target) continue;
        await mkdir(path.dirname(target), { recursive: true });
        await writeFile(target, Buffer.from(String(f.data || ''), 'base64'));
      }
      const meta = await finishProject(project);
      ensureWatch(meta.id);
      return sendJson(res, 200, meta);
    }

    // 链接一个本机目录：不复制，直接读源目录，Agent / 编辑器一改就热刷新
    if (req.method === 'POST' && pathname === '/api/project/link') {
      const payload = JSON.parse((await readBody(req, 1024 * 64)).toString('utf8') || '{}');
      const src = String(payload.path || '').trim().replace(/^"|"$/g, '');
      if (!src) return sendJson(res, 400, { error: '请填写本地路径' });
      if (!existsSync(src) || !statSync(src).isDirectory()) return sendJson(res, 400, { error: '这个路径不是文件夹：' + src });
      const entry = pickEntry(src);
      if (!entry) return sendJson(res, 400, { error: '这个目录里没找到 HTML 入口（index.html / dist/index.html）' });
      const id = randomUUID().slice(0, 8);
      await mkdir(path.join(UPLOADS, id), { recursive: true });
      const files = scanFiles(src);
      const meta = {
        id, name: path.basename(src), entry,
        files: Math.min(files.length, 4000),
        size: files.reduce((n, f) => n + f.size, 0),
        createdAt: Date.now(),
        url: `/p/${id}/${entry}`,
        source: src,
        linked: true,
        watch: true,
      };
      writeFileSync(metaPath(id), JSON.stringify(meta, null, 2));
      ensureWatch(id);
      return sendJson(res, 200, meta);
    }

    if (req.method === 'POST' && pathname === '/api/project/local') {
      const payload = JSON.parse((await readBody(req)).toString('utf8') || '{}');
      const src = String(payload.path || '').trim();
      if (!src) return sendJson(res, 400, { error: '请填写本地路径' });
      if (!existsSync(src) || !statSync(src).isDirectory()) return sendJson(res, 400, { error: '这个路径不是文件夹：' + src });
      const project = await makeProject(path.basename(src));
      await cp(src, path.join(project.dir, 'site'), {
        recursive: true,
        filter: (s) => !/(node_modules|\.git|\.next|dist[\\/]cache)(\\|\/|$)/.test(s),
      });
      const meta = await finishProject(project);
      ensureWatch(meta.id);
      return sendJson(res, 200, meta);
    }

    if (req.method === 'GET' && pathname === '/api/projects') {
      const items = readdirSync(UPLOADS, { withFileTypes: true })
        .filter((e) => e.isDirectory() && existsSync(metaPath(e.name)))
        .map((e) => { try { return JSON.parse(readFileSync(metaPath(e.name), 'utf8')); } catch { return null; } })
        .filter(Boolean)
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, 24);
      return sendJson(res, 200, { items });
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/project/')) {
      const id = pathname.slice('/api/project/'.length);
      await rm(path.join(UPLOADS, id), { recursive: true, force: true });
      return sendJson(res, 200, { ok: true });
    }

    if (req.method === 'GET' && pathname.startsWith('/p/')) {
      const rest = pathname.slice(3);
      const slash = rest.indexOf('/');
      const id = slash === -1 ? rest : rest.slice(0, slash);
      const rel = slash === -1 ? 'index.html' : rest.slice(slash + 1);
      ensureWatch(id);
      lastSeen.set(id, Date.now());
      const file = safeJoin(projectRoot(id), rel);
      if (!file) return send(res, 403, 'forbidden');
      if (existsSync(file) && statSync(file).isDirectory()) return serveStatic(res, path.join(file, 'index.html'));
      return serveStatic(res, file);
    }

    if (req.method === 'GET' && pathname === '/') return serveStatic(res, path.join(PUBLIC, 'index.html'), true);
    const file = safeJoin(PUBLIC, pathname.slice(1) || 'index.html');
    if (!file) return send(res, 403, 'forbidden');
    return serveStatic(res, file, true);
  } catch (err) {
    console.error('[error]', pathname, err.message);
    try { appendFileSync(path.join(ROOT, 'error.log'), new Date().toISOString() + ' ' + pathname + '\n' + (err.stack || err.message) + '\n\n'); } catch (_) {}
    return sendJson(res, 500, { error: err.message || String(err) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`手机预览工坊已启动：http://${HOST}:${PORT}`);
  console.log(`拖入的文件放在 ${UPLOADS}`);
  console.log('实时联动：Agent 改文件会自动热刷新，也可以 POST /api/agent/event 指定要高亮的元素');
});
