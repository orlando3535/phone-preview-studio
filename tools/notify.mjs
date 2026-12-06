#!/usr/bin/env node
// Agent → 工坊：把「正在改哪个文件、哪一行、要高亮哪个元素」推给预览窗口。
//
//   node tools/notify.mjs --file src/App.tsx --line 42 --selector ".bill-card" --label "账单卡片"
//   node tools/notify.mjs --file src/App.tsx --text "把卡片圆角从 12 改成 20"
//
// 不传 --selector 就只记一条动态（活动面板里能看到），传了就在预览里描边并滚动过去。

import { request } from 'node:http';

const args = process.argv.slice(2);
const arg = (name, def = null) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] !== undefined ? args[i + 1] : def;
};

const payload = {
  file: arg('file'),
  line: arg('line') ? Number(arg('line')) : null,
  selector: arg('selector'),
  label: arg('label'),
  text: arg('text'),
  project: arg('project'),
};

const body = JSON.stringify(payload);
const port = Number(process.env.PP_PORT || 8900);

const req = request({
  host: '127.0.0.1',
  port,
  path: '/api/agent/event',
  method: 'POST',
  headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
}, (res) => {
  let data = '';
  res.on('data', (c) => (data += c));
  res.on('end', () => {
    if (res.statusCode !== 200) {
      console.error('上报失败：', data);
      process.exit(1);
    }
    console.log('已通知预览窗口：', data);
  });
});

req.on('error', (err) => {
  console.error('连不上工坊（先双击 启动.cmd）：', err.message);
  process.exit(1);
});
req.end(body);
