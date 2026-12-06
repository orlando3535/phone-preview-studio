#!/usr/bin/env node
// Agent 侧：读取用户在预览里点选并提交的改动请求。
//
//   node tools/inbox.mjs                 # 列出待处理
//   node tools/inbox.mjs --all           # 连已处理的也列出来
//   node tools/inbox.mjs --done <id>     # 处理完标记掉
//
// 每条包含：selector（元素位置）、tag、text（元素文字）、html、note（用户要改成什么）

import { request } from 'node:http';

const args = process.argv.slice(2);
const arg = (name, def = null) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};
const port = Number(process.env.PP_PORT || 8900);

const call = (path, method = 'GET', body) => new Promise((resolve, reject) => {
  const payload = body ? JSON.stringify(body) : null;
  const req = request({
    host: '127.0.0.1', port, path, method,
    headers: payload
      ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) }
      : {},
  }, (res) => {
    let data = '';
    res.on('data', (c) => (data += c));
    res.on('end', () => {
      try { resolve(JSON.parse(data)); } catch (e) { reject(new Error(data)); }
    });
  });
  req.on('error', (e) => reject(e));
  req.end(payload);
});

const project = arg('project');
const all = args.includes('--all');
const doneId = arg('done');

try {
  if (doneId) {
    const r = await call('/api/agent/request/done', 'POST', { id: doneId, project });
    console.log('已标记完成：', JSON.stringify(r.item));
    process.exit(0);
  }
  const qs = [project ? 'project=' + encodeURIComponent(project) : '', all ? 'all=1' : ''].filter(Boolean).join('&');
  const data = await call('/api/agent/requests' + (qs ? '?' + qs : ''));
  const items = data.items || [];
  if (!items.length) {
    console.log('没有待处理的改动请求。');
    process.exit(0);
  }
  console.log(`项目 ${data.project}：${items.length} 条请求\n`);
  for (const it of items) {
    const when = new Date(it.at).toLocaleString('zh-CN', { hour12: false });
    console.log(`#${it.id} ${it.done ? '[已处理]' : '[待处理]'} ${when}`);
    console.log(`  元素  ${it.tag || ''}  ${it.selector || ''}`);
    if (it.text) console.log(`  文字  ${String(it.text).slice(0, 80)}`);
    console.log(`  改成  ${it.note}`);
    if (it.html) console.log(`  HTML  ${String(it.html).slice(0, 160)}`);
    console.log('');
  }
} catch (err) {
  console.error('读不到请求（工坊没开着？）：', err.message);
  process.exit(1);
}
