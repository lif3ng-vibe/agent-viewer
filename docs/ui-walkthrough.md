# AgentViewer v1 前端 — UI 走查记录

> **工作项**: issue-1796961539312655955（requirement #5：会话列表与对话详情 Web UI）
> **执行日期**: 2026-12-11
> **分支**: feature/requirement-5-20261211-0600
> **驱动方式**: 沙箱为 headless 环境（无图形浏览器）。走查用 `scripts/ui-walkthrough.mjs`
> 把 **生产构建产物**（`public/assets/index-*.js`）装入 jsdom、对接**真实运行中的后端**
> 执行 —— 即「真实 bundle + 真实 HTTP API + 真实 DOM」，而非 mock。复现方式见文末。

## 结果总览

| 走查 | 服务端 | 结果 |
|------|--------|------|
| 旅程 A（fixtures home） | `node dist/cli.js --home tests/fixtures/home` | ✅ 全部通过 |
| 旅程 A + B + 安全 + 响应式/键盘（fixtures home） | 同上 | ✅ 全部通过 |
| 旅程 A/B/安全（真实 $HOME，10 个真实 Claude Code 会话） | `node dist/cli.js`（默认 OS home） | ✅ 全部通过 |
| 旅程 C（**npx 打包产物**） | `npx -y file:./agent-viewer-0.1.0.tgz --home tests/fixtures/home` | ✅ 全部通过 |
| 冒烟（含新「首页可访问」断言 + `limit=0`→400 断言） | `npm run smoke`（npx 双 pass） | ✅ SMOKE PASSED |
| **评审修复复测轮**（2026-12-11 测试验证节点：M-1/M-2/M-3 修复后，fixtures + 真实 $HOME + npx 产物三环境重跑全量走查，新增抽屉焦点走查与对比度走查） | 同上三环境 | ✅ 全部通过（fixtures 54 项断言 / 真实 $HOME 39 项 / npx 54 项，exit 0） |

---

## 旅程 A：选 Agent → 看列表 → 点开详情

### fixtures home（数据摘录为脚本原样输出）

- Agent 概览（`aria-label` 原文，含名称/会话数）：
  `筛选 Agent：Claude Code（7 个会话） | 筛选 Agent：Codex CLI（2 个会话） | 筛选 Agent：PI（5 个会话）`
- 目录归并选项（来自已加载会话，计数降序）：
  `筛选目录：/workspace/a（6 个会话） | 筛选目录：/workspace/demo（4 个会话） | 筛选目录：/workspace（1 个会话） | …`
- 列表首行（摘要 + 目录 + 时间 + 消息数）：
  `<script>alert(1)</script> please render this <img src=x onerror=alert(1)> safely · Claude Code · /workspace/xss · 2026/12/11 07:03 · 4 条`
- 详情头部：`← 返回列表 · Claude Code · 会话详情 · 目录 /workspace/xss · 开始 2026/12/11 08:50 · 消息 4 条（合并后）`
  （**M-1 修复后**：默认「全部会话」路径打开详情时，头部按 `detail.agentId` 经 `/api/agents` 反查补齐 Agent 名称；
  走查脚本已把「头部含 Agent 名」作为常驻断言。）
- 打开会话后 hash：`#/session/Y2xhdWRlLWNvZGU6LXdvcmtzcGFjZS14c3M6…`（可刷新/分享）
- 「← 返回列表」后列表恢复，筛选状态保持在 hash 中。

### 真实 $HOME（真实 Claude Code 会话）

- Agent 概览：`筛选 Agent：Claude Code（10 个会话）`；目录选项 `/workspace（10 个会话）`
- 列表首行（真实会话，更新时间倒序首位）：
  `# 节点任务书 ## 执行角色 开发实现 … · Claude Code · /workspace · 2026/12/11 07:17 · 698 条`
- 详情头部：`目录 /workspace · 开始 2026/12/11 06:16 · 消息 473 条（合并后）`（修复前记录，缺 Agent 名 —— 即评审 M-1 的证据）
- **复测轮（M-1/M-2/M-3 修复后）**：真实 $HOME 重扫到 13 个会话，打开详情头部为
  `← 返回列表 · Claude Code · 会话详情 · 目录 /workspace · 开始 2026/12/11 07:40 · 消息 139 条（合并后）`；
  分页实测 50 → 100 条，抽屉焦点 / 对比度走查同轮通过（39 项断言全过，exit 0）。
- **分页实测**：首屏 `limit=50` 渲染 50 条 → 点击「加载更多」追加至 **100 条**，已有消息不重置、不跳顶
  （AC-F3.6）。`totalMessages=473`（合并后口径）与列表 `messageCount=698`（原始行数口径）分别标注，未混用。

## 旅程 B：目录筛选 → 过滤会话 → 工具调用链路

- 目录筛选（fixtures home）：点击 `筛选目录：/workspace/a（6 个会话）` → hash 变为 `#/?dirName=-workspace-a`，
  主区出现生效筛选 chips 与「清除筛选」入口。
- Agent 收窄：再点击 Agent 卡片 → hash `#/?agentId=pi&dirName=-workspace-a`（组合筛选）；「清除筛选」一键复位到 `#/`。
  （真实 $HOME 只检测到 Claude Code 一个 Agent，脚本自动记录「跳过收窄」，属环境差异非缺陷。）
- **工具链路**（PI rich fixture，`--workspace-demo--`，6 消息）：
  - `toolCall` 卡片：`工具调用 · read`（JSON 参数折叠，可展开）✅
  - `toolResult` 卡片：`工具结果 · read`，内容 `- a.txt / - b.txt` ✅
  - `bashExecution` 卡片：`$ grep missing a.txt` + `退出码 1` + 「错误」徽标（文字+颜色双通道）✅
- `isError` 维度核实（接口直查）：fixtures Claude rich 会话的 toolResults 为
  `[{"name":"Read","isError":false},{"name":"Bash","isError":false}]`，PI 的 `bashExecution exitCode=1, isError=true`
  在 UI 中以 rose 边框 + 错误徽标呈现（组件测试覆盖 isError=true 的 toolResult 路径）。

## 旅程 C：npx 启动打包产物（AC-4.1′ / AC-4.2′）

```
npx -y file:./agent-viewer-0.1.0.tgz --no-browser --port 0 --home tests/fixtures/home
  → URL: http://127.0.0.1:<port>
```

- `GET /` → 200 `text/html`，真实 UI 入口页（含 `/assets/` bundle 引用与 `#root`）✅
- 走查驱动以该服务器完成旅程 A 全流程（选 Agent → 列表 → 详情）✅
- `npm run smoke` 双 pass 通过，其中新增断言：
  - `GET / -> 200 text/html Web UI entry page`（含 `/assets/` 引用）
  - `GET /assets/index-<hash>.js -> 200 text/javascript`（入口 bundle 可达）
  - `GET /api/sessions?limit=0 -> 400 (F-3 guard)`

## 安全走查（AC-F5.1，验收硬性项）

注入样本会话（`tests/fixtures/home/.claude/projects/-workspace-xss/9999…9999.jsonl`，覆盖
`<script>`、`<img onerror>`、`javascript:` 链接、`<iframe>`、外链图片、`<svg onload>` 等 payload）
在**生产 bundle** 中打开，逐项断言：

- ✅ React 树（`#root`）内 **无** `script / iframe / img / svg / embed / object / link` 节点
- ✅ 全文档无任何 `href`/`src` 以 `javascript:` / `data:` / `http` 开头（无导航与外发通道）
- ✅ payload 以**可见文本**呈现：`alert(1)`、`点我`、`evil.example` 均可在 DOM 文本中找到（不静默丢弃）
- ✅ 列表摘要行同样以文本呈现注入样本
- ✅ 渲染期间 `console.error` 为空（React 未崩溃）
- 另有组件级注入套件 `web/src/security/xss.test.tsx`（13 断言）与生产构建共同构成两道防线。

## 移动端抽屉焦点走查（AC-F8.2 / 评审 M-3 修复项）

> 复测轮新增。把 jsdom 的 `matchMedia` 钉在断点以下（jsdom 自带实现按默认 1024px 视口求值，
> 会命中 `min-width: 64rem`），在**生产 bundle** 中驱动 <1024px 抽屉的真实开合：

- ✅ 抽屉关闭时主区无 `inert`；打开后主区 `inert`（Tab 不穿透到遮罩后的主区内容）
- ✅ 打开抽屉后焦点自动移入「关闭筛选面板」按钮（`document.activeElement` 实测）
- ✅ `Escape` 关闭抽屉，焦点归还汉堡按钮（`aria-expanded` true → false 实测切换）
- ✅ 关闭后主区 `inert` 移除
- 组件级等价断言在 `web/src/App.test.tsx`（`stubMatchMedia(false)` + userEvent 键盘）

## 对比度走查（NFR-3 对比度 AA / 评审 M-2 修复项）

> 复测轮新增。解析**构建 CSS** 中的 Tailwind v4 调色板变量（oklch → sRGB 换算），
> 按 WCAG 公式独立计算替换后的前后景对比度：

| 前景 / 背景（实际搭配） | 实测对比度 | 判定（≥ 4.5:1） |
|------|------|------|
| `text-slate-500` / white（浅色正文小字、头部） | 4.77:1 | ✅ |
| `text-slate-500` / slate-50（浅色卡片底，toolResult 折叠提示） | ≥ 4.5:1 | ✅ |
| `dark:text-slate-400` / slate-900（深色正文小字、侧栏） | 6.79:1 | ✅ |
| `dark:text-slate-400` / slate-950（深色页面底） | ≥ 4.5:1 | ✅ |

修复前的 `text-slate-400 dark:text-slate-500` 组合（浅 2.56:1 / 深 3.75:1）已全量替换，源码中不再出现
（该组合在两主题下均低于 4.5:1，其中几处连 3:1 大字标准都不满足）；输入框 `placeholder:` 同步收紧。

## 响应式与键盘走查（AC-F8.1 / AC-F8.2）

**说明**：jsdom 无布局引擎，无法做逐像素视口断点验证；以下为「产物级 + 结构级」验证，
视觉档位以 Tailwind 断点类与构建 CSS 规则为准（这是 headless 沙箱下的验证边界，如实记录）。
**焦点行为**（打开详情落点 / 返回还原 / 抽屉 Escape）自复测轮起以真实 `document.activeElement` 观测与
`KeyboardEvent` 派发断言（生产 bundle 实测），不再是纯结构枚举；真实读屏播报与真实焦点环可见性仍需真机人工复核。

- ✅ 构建 CSS 含 `@media (min-width: 64rem)`（= 1024px，`lg:` 双栏档）
- ✅ 构建产物含抽屉定位类（`fixed inset-y-0`，<1024px 时侧栏收纳为抽屉，`lg:static` 双栏）
- ✅ `<768px` 单栏：布局为默认纵向堆叠（`flex flex-col`），无页面级横向滚动（仅代码块内部 `overflow-x-auto`）
- ✅ 移动端抽屉开关：`aria-expanded` + `aria-controls="filter-sidebar"`，面板内含关闭按钮
- ✅ **键盘焦点顺序**（DOM 序 = Tab 序，摘录）：
  `☰ 筛选 → 关闭筛选面板 → 筛选 Agent：Claude Code… → … → 全部目录 → 筛选目录：… → 关键词输入 → 会话行…`
- ✅ 列表行全部是原生 `<button>`（浏览器原生 Enter/Space 激活；组件测试佐证）
- ✅ 折叠控件为 `<button aria-expanded>`，点击后 `aria-expanded` 由 `false → true`（生产 bundle 实测切换）
- ✅ 状态面板 `role="status"` / 错误 `role="alert"`（aria-live polite/assertive）
- ✅ `prefers-reduced-motion` 降级规则存在于构建 CSS（加载动画静态化）

## 已知限制（走查中确认，均为 v1 既定口径）

- F-6 顺序观感：Claude Code 同一助手消息的补充说明显示在工具结果卡片之前（后端合并策略，前端按接口序渲染，不重排）。
- 目录筛选项来自**已加载**会话：未加载页的目录暂不可选（随翻页增长）。
- Markdown 链接/图片被刻意降级为文本（无导航与外发通道）；代码块等宽呈现、无语法高亮。
- 视觉级（像素）响应式验证受 headless 沙箱限制，以产物断点规则 + 结构断言为口径。

## 复现方式

```bash
npm run build
node dist/cli.js --no-browser --port 0 --home tests/fixtures/home   # 终端打印 URL
node scripts/ui-walkthrough.mjs --url http://127.0.0.1:<port>       # fixtures 全量走查
node dist/cli.js --no-browser --port 0                              # 真实 $HOME
node scripts/ui-walkthrough.mjs --url http://127.0.0.1:<port>

npm pack   # 打包产物旅程
npx -y file:./agent-viewer-0.1.0.tgz --no-browser --port 0 --home tests/fixtures/home
node scripts/ui-walkthrough.mjs --url http://127.0.0.1:<port> --journey-c
```

脚本对任何断言失败以非零退出码结束，可直接作为回归门。
