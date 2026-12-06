# 手机预览工坊

**把 AI 写给你的 App 丢进来，看它在 111 台真机上长什么样。**

本地跑 · 不上传 · 不打包 · 不装模拟器 · 零依赖（只要 Node.js 22+）

![预览界面](docs/screenshot.png)

---

## 为什么做这个

AI 现在能把一整个 App 写出来。但你拿到 `dist/` 之后，第一件事永远是问同一个问题：

> 它在我手机上，到底长什么样？

这一步的工具是断的：

- Chrome 的设备模式翻来覆去就那几台 iPhone，**华为、小米、OPPO、vivo 的机器一台没有**，折叠屏更不用说；
- 真机调试要数据线、要装 SDK、要会 `adb`，而用 AI 写 App 的人多半不是干这个的；
- 截个图发回给 AI，它看不见「哪一行溢出了」「刘海是不是压住了标题」。

于是就有了这个：**一个本地网页，左边是你跟 AI 的对话，右边是一台真的手机。**

## 它其实是个「取件台」

这个工具自己不改你的代码，也不产生智能。它只做两件事，一正一反：

| 方向 | 谁发起 | 怎么走 |
|---|---|---|
| **改文件 → 预览** | 你的 Agent / 编辑器 | 监听目录 → SSE 推送 → 刷新 + 改动节点橙色描边 |
| **预览 → 你的 Agent** | 用户在画布上点元素 | 进队列 → 你的 Agent 用 MCP / HTTP / 文件取走 |

第二条是它跟别的预览工具最不一样的地方：**用户在预览里指着某个按钮说「这里改成圆角」，这句话会变成一条带选择器的任务，等你正在用的那个 Agent 来取。**

![选元素提需求](docs/pick.png)

## 三个它做对了的地方

**1. 国产机型真的全**

111 台，不是从 Chrome 抄来的十条。华为 Mate/P 系、小米数字系和 MIX Fold、OPPO Find N、vivo X Fold 都在里面，折叠屏能切「展开 / 合上」，展开时中间画一道折痕。

**2. 反过来也能说话**

右下角准心一点，鼠标扫过的地方虚线描边，点下去弹出小卡片：这是哪个元素、里面什么字，你写一句「这个卡片改成浅蓝底、圆角再大点」，发送。你的 Agent 一条命令就拿到选择器 + 元素原文 + 你的原话。

**3. 真的零依赖**

没有 `npm install`，没有构建，没有 node_modules。一行 `node server.mjs`，浏览器打开 `http://127.0.0.1:8900`。整个后端只用了 Node 标准库。

## 30 秒上手

```bash
git clone <repo> && cd studio
node server.mjs      # 或者双击 启动.cmd
```

打开 `http://127.0.0.1:8900`，把下面任意一样拖进画布：

| 方式 | 说明 |
|---|---|
| 拖进窗口 | zip 压缩包、单个 `.html`、整个文件夹 |
| 打开 | 选一个 zip 或 html |
| 文件夹 | 选一个目录（比如 Vite 打出来的 `dist`） |
| **链接文件夹** | 填绝对路径（如 `D:\my-app\dist`），**不复制**，读的就是源目录 |
| 本地路径 | 复制一份进来，适合一次性快照 |
| 示例 | 内置示例页面 |

之后：画布上方的机型胶囊点开换机器，右下角切横竖屏、看安全区、重新加载、缩放。

## 接上你自己的 Agent

工坊顶栏点 **接入 Agent**，里面按你用的工具给了现成配置，复制即可。

![接入 Agent](docs/agent.png)

**MCP（推荐）**：Claude Code / Cursor / Cline / Roo / Windsurf / Codex 都支持。

```bash
# Claude Code
claude mcp add preview-studio -- node "<绝对路径>/studio/tools/mcp-server.mjs"
```

```json
// Cursor: ~/.cursor/mcp.json
// Cline: 设置 → MCP Servers
// Windsurf: ~/.codeium/windsurf/mcp_config.json
{
  "mcpServers": {
    "preview-studio": { "command": "node", "args": ["<绝对路径>/studio/tools/mcp-server.mjs"] }
  }
}
```

挂上之后，Agent 里多出四个工具：

| 工具 | 作用 |
|---|---|
| `preview_requests` | 取用户在预览里提的改动（选择器 + 元素文字 + 用户原话） |
| `preview_focus` | 在用户屏幕上把那个元素高亮、滚过去，让他看见你在改哪 |
| `preview_done` | 改完标记，工坊对话栏跟着更新 |
| `preview_status` | 当前项目 / 机型 / 视口 / 预览地址 |

**不接 MCP 也行**：每次有人提需求，工坊会把待办写进项目目录的 `PREVIEW_REQUESTS.md`。把文件丢给 Agent，或者在它旁边说一句「读 PREVIEW_REQUESTS.md」，正在改这个仓库的 Agent 就能接手。

**命令行 / 脚本**：

```bash
node tools/inbox.mjs              # 看待处理
node tools/inbox.mjs --all        # 连已处理的
node tools/inbox.mjs --done <id>  # 标记完成
node tools/notify.mjs --file src/App.tsx --line 42 --selector ".bill-card" --label "账单卡片"
```

HTTP 接口都留着，可以自己接一层：

| 接口 | 用途 |
|---|---|
| `GET /api/events?project=<id>` | SSE：`hello` / `change` / `focus` / `note` / `request` |
| `POST /api/agent/event` | Agent 上报「正在改哪个文件、哪一行、哪个元素」 |
| `GET /api/agent/activity?project=` | 最近动态 |
| `POST /api/agent/request` | 用户在预览里提的改动请求 |
| `GET /api/agent/requests?project=` | 读请求（不带 `project` 返回所有项目待办；`all=1` 连已处理的） |
| `POST /api/agent/request/done` | 标记处理完 |
| `GET /api/agent/setup` | 接入信息：端口、MCP 脚本绝对路径、node 路径 |
| `POST /api/studio/state` | 工坊把当前项目 / 机型 / 尺寸告诉 Agent |

## 覆盖的机型

一共 111 台，全在 `public/devices.js` 里，一行加一台。

- **Apple**：iPhone 11 / 11 Pro / 11 Pro Max、SE、12 mini~Pro Max、13 / 14 / 15 / 16（含 16e）/ 17（含 17 Air）/ 18 全系，以及折叠屏 **iPhone Duo**
- **华为**：Mate 40 Pro / 50 / 60 / 70、P50 / P60 / Pura 70、nova 11~13，折叠屏 Mate X2 / X3 / X5 / X6 / XT 三折叠 / Pocket 2
- **小米**：Xiaomi 12~15 全系、12S Ultra、13 / 14 Ultra、Redmi K60 / K70、Note 12，折叠屏 MIX Fold 2 / 3 / 4、MIX Flip
- **OPPO**：Find X3~X8、Reno 9~13，折叠屏 Find N2 / N3 / N5 / N Flip
- **vivo**：X70~X200、S16~S19，折叠屏 X Fold / X Fold2 / 3 / 3 Pro / X Flip

> 标「预测」的是还没正式发布的机型（iPhone 18 系列、iPhone Duo），参数按现有爆料估的，真机出来以真机为准。

## 它到底在预览什么

预览的是**这台手机浏览器视口的 CSS 像素尺寸**，也就是页面里 `window.innerWidth / innerHeight` 拿到的数字：

| 机型 | 视口 |
|---|---|
| iPhone 15 Pro | 393 × 852 |
| iPhone 11 | 414 × 896 |
| 华为 Mate 60 Pro | 420 × 907 |
| 小米 14 | 393 × 873 |

Android 各家的 dp 是按「物理分辨率 ÷ 系统密度」算的出厂默认值；用户调过「显示大小」还会变，所以同一台机器有人看到 393、有人看到 412，这是正常的。

安全区（刘海 / 灵动岛 / 挖孔 / 底部手势条）用红色斜纹叠层标出来，方便确认内容有没有被挡住。

## 已知限制（诚实版）

1. **不模拟 `env(safe-area-inset-*)`**。浏览器里这个值恒为 0，只有真机才有。靠它让开刘海的页面，这里看不出效果——红色斜纹就是给你手动比对的。
2. **不是真机渲染**。内核还是你电脑上的 Chromium，字体、滚动惯性、键盘弹起跟真机有差异。
3. **不跑后端**。只托管静态文件，页面里的 `fetch('/api/...')` 会 404。全栈项目只适合看前端。
4. **绝对路径会打到工坊自己**。预览地址是 `http://127.0.0.1:8900/p/<id>/`，页面里 `/assets/x.js` 这类绝对路径会指错，构建产物请用相对路径（Vite 里 `base: './'`）。白屏九成是这个原因。
5. **GBK 文件名的 zip 会乱码**，用 UTF-8 打包即可。

## 目录

```
studio/
├─ server.mjs          本地服务：静态托管 + 解压 + 预览 + 热刷新 / SSE
├─ public/
│  ├─ index.html       工坊界面
│  ├─ studio.css       样式（亮色）
│  ├─ app.js           机型、热刷新、改动高亮、选元素提需求
│  ├─ devices.js       机型库（111 台）
│  └─ demo/index.html  内置示例
├─ tools/
│  ├─ mcp-server.mjs   MCP 服务：任何 MCP Agent 挂上就能取需求 / 标元素 / 回进度
│  ├─ notify.mjs       Agent 告诉预览「我在改这个元素」
│  └─ inbox.mjs        Agent 读用户提的改动（命令行 / 脚本）
├─ uploads/            拖进来的项目，删了不影响使用
└─ 启动.cmd            双击启动
```

## 想加机型

```js
phone('小米', 'Xiaomi 16', 2025, 393, 873, 3, 'punch');
```

参数依次是品牌、名字、年份、宽、高、像素比、屏幕形态（`none` / `notch` / `island` / `punch` / `water`）。
折叠屏用 `fold('品牌', '名字', 年份, [展开宽, 展开高], [合上宽, 合上高])`。

## Roadmap

- [ ] 多机型并排对比（一台页面，三块屏同时看）
- [ ] 版本快照：每次 Agent 改完存一版，能回滚、能前后对比
- [ ] 截图导出（带机身边框，直接发群里）
- [ ] 与 `vite dev` 联动：直接代理 HMR，而不是整页刷新
- [ ] 打包成桌面 App（Electron / Tauri），双击即用

## License

MIT
