#!/usr/bin/env node
// 预览工坊的 MCP 服务：任何支持 MCP 的 Agent（Claude Code / Cursor / Cline /
// Windsurf / Codex …）把它挂上，就能直接读用户在预览里提的改动、在被改的元素上
// 画框，并回报处理进度。
//
// 用法（stdio）：
//   node tools/mcp-server.mjs
//
// 环境变量：
//   PP_PORT  工坊端口，默认 8900

import { createInterface } from 'node:readline';
import { request } from 'node:http';

const PORT = Number(process.env.PP_PORT || 8900);

function call(method, path, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = request({
      host: '127.0.0.1', port: PORT, path, method,
      headers: payload
        ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
        : {},
      timeout: 15000,
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        let parsed = null;
        try { parsed = JSON.parse(data); } catch (_) { parsed = { raw: data }; }
        if (res.statusCode >= 400) {
          const err = new Error(parsed && parsed.error ? parsed.error : 'HTTP ' + res.statusCode);
          err.payload = parsed;
          reject(err);
        } else resolve(parsed);
      });
    });
    req.on('error', reject);
    req.end(payload);
  });
}

const TOOLS = [
  {
    name: 'preview_requests',
    description: '读取用户在「手机预览工坊」里点选元素并提出、但还没处理的改动请求。每条包含 selector（元素 CSS 选择器）、tag、text（元素当前文字）、html、note（用户要求怎么改）以及项目 id。做需求前先调用它。',
    inputSchema: {
      type: 'object',
      properties: {
        project: { type: 'string', description: '项目 id；不填就用工坊当前正在预览的项目' },
        all: { type: 'boolean', description: 'true 时连已处理的也返回' },
      },
    },
  },
  {
    name: 'preview_done',
    description: '把一条改动请求标记为已处理。改完文件后调用，工坊的对话栏会跟着更新。',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: '请求 id（preview_requests 返回的 #id）' },
        project: { type: 'string', description: '项目 id，可省略' },
      },
      required: ['id'],
    },
  },
  {
    name: 'preview_focus',
    description: '在用户的预览窗口里高亮某个元素并滚动过去，让用户看到你正在改哪里。改之前或改的时候调用。',
    inputSchema: {
      type: 'object',
      properties: {
        selector: { type: 'string', description: '要框出来的元素 CSS 选择器' },
        label: { type: 'string', description: '浮在元素旁边的一句说明，比如「卡片圆角 24px」' },
        file: { type: 'string', description: '你正在改的文件（相对路径）' },
        line: { type: 'number', description: '行号' },
        project: { type: 'string', description: '项目 id，可省略' },
      },
    },
  },
  {
    name: 'preview_status',
    description: '看工坊现在打开的是哪个项目、哪台手机、视口尺寸，以及预览地址。',
    inputSchema: { type: 'object', properties: {} },
  },
];

async function runTool(name, args = {}) {
  if (name === 'preview_requests') {
    const qs = [];
    if (args.project) qs.push('project=' + encodeURIComponent(args.project));
    if (args.all) qs.push('all=1');
    const data = await call('GET', '/api/agent/requests' + (qs.length ? '?' + qs.join('&') : ''));
    const items = data.items || [];
    if (!items.length) return '没有待处理的改动请求。';
    const lines = items.map((it) => {
      const when = new Date(it.at).toLocaleString('zh-CN', { hour12: false });
      return [
        `#${it.id}  ${it.done ? '[已处理]' : '[待处理]'}  ${when}`,
        `项目: ${it.project}`,
        `元素: ${it.tag || ''} ${it.selector ? '(' + it.selector + ')' : ''}`,
        it.text ? `文字: ${String(it.text).slice(0, 120)}` : '',
        `要求: ${it.note}`,
        it.html ? `HTML: ${String(it.html).slice(0, 240)}` : '',
      ].filter(Boolean).join('\n');
    });
    return `项目 ${data.project}，${items.length} 条：\n\n` + lines.join('\n\n');
  }

  if (name === 'preview_done') {
    if (!args.id) throw new Error('缺少 id');
    const r = await call('POST', '/api/agent/request/done', { id: args.id, project: args.project });
    return r.item ? `已标记完成：#${r.item.id} ${r.item.note}` : '没有找到这条请求。';
  }

  if (name === 'preview_focus') {
    const r = await call('POST', '/api/agent/event', {
      selector: args.selector, label: args.label, file: args.file, line: args.line, project: args.project,
    });
    return r.ok ? `已在预览里标出 ${args.selector || '元素'}（项目 ${r.project}）` : '上报失败';
  }

  if (name === 'preview_status') {
    const [state, projects] = await Promise.all([call('GET', '/api/studio/state'), call('GET', '/api/projects')]);
    const cur = (projects.items || []).find((p) => p.id === state.projectId);
    return [
      `项目: ${cur ? cur.name + ' (' + cur.id + ')' : state.projectId || '未打开'}`,
      `入口: ${cur ? cur.url : '—'}`,
      `机型: ${state.deviceId || '—'}  视口: ${state.width} × ${state.height}`,
      `预览: http://127.0.0.1:${PORT}${cur ? cur.url : '/'}`,
    ].join('\n');
  }

  throw new Error('未知工具: ' + name);
}

function send(msg) {
  process.stdout.write(JSON.stringify(msg) + '\n');
}

const rl = createInterface({ input: process.stdin });
rl.on('line', async (line) => {
  const text = line.trim();
  if (!text) return;
  let msg;
  try { msg = JSON.parse(text); } catch (_) { return; }

  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  try {
    if (method === 'initialize') {
      send({
        jsonrpc: '2.0', id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: { tools: {} },
          serverInfo: { name: 'preview-studio', version: '1.0.0' },
        },
      });
      return;
    }
    if (method === 'notifications/initialized' || method === 'initialized') return;
    if (method === 'ping') { send({ jsonrpc: '2.0', id, result: {} }); return; }
    if (method === 'tools/list') {
      send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
      return;
    }
    if (method === 'tools/call') {
      const name = params && params.name;
      const args = (params && params.arguments) || {};
      try {
        const text = await runTool(name, args);
        send({ jsonrpc: '2.0', id, result: { content: [{ type: 'text', text: String(text) }] } });
      } catch (err) {
        send({
          jsonrpc: '2.0', id,
          result: { content: [{ type: 'text', text: '出错了：' + err.message }], isError: true },
        });
      }
      return;
    }
    if (!isNotification) {
      send({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found: ' + method } });
    }
  } catch (err) {
    if (!isNotification) send({ jsonrpc: '2.0', id, error: { code: -32603, message: err.message } });
  }
});
