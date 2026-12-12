<!-- 本文件与 README.md 必须保持同步：修改任意一份时，请同时更新另一份。 -->
<!-- Keep README.md and README.zh-CN.md in sync: update both when changing either. -->

# AgentViewer

[English](README.md) | **简体中文**

在浏览器里查看本机的 AI 编码 Agent 会话——支持 **Claude Code**、**Codex CLI**（实验性）和
**PI（pi coding agent）**——一条命令启动，零运行时依赖。

```bash
npx agent-viewer
# 或者用本地打包的 tarball：
npm pack                                        # -> agent-viewer-<version>.tgz
npx -y file:./agent-viewer-<version>.tgz
```

> 在 npm 10 下，`npx ./agent-viewer-0.1.0.tgz` 这种裸写法会直接**执行**该本地文件，而不是安装它；
> 使用 `file:` 包规格才能正确安装 tarball 并运行它的可执行入口。

AgentViewer 会启动一个只绑定 `127.0.0.1` 的**只读** HTTP 服务，扫描受支持 Agent 的默认会话目录，
打开浏览器并展示你的对话：Agent 概览（各 Agent 的会话数量）、会话列表（按 Agent、目录、关键词筛选，
最新的排在前）以及对话详情（思考块、工具调用及其结果、bash 执行记录——Markdown 安全渲染，
会话内容永远不会被当作 HTML 执行）。

## 用法

```
agent-viewer [options]

Options:
  --port <n>       TCP port (default 7432; falls back to an ephemeral port when busy)
  --no-browser     do not open a browser automatically
  --home <dir>     home directory to scan (default: OS home)
  --version        print the version and exit
  --help           show this help
```

参数说明：`--port` 指定 TCP 端口（默认 7432，端口被占用时回落到临时端口）；`--no-browser` 不自动打开
浏览器；`--home` 指定要扫描的主目录（默认为操作系统的主目录）；`--version` 打印版本号后退出；
`--help` 显示帮助。

在无图形环境的机器上（SSH、Docker、CI）无法打开浏览器，CLI 会改为打印地址：

```
AgentViewer v0.1.0
  URL: http://127.0.0.1:7432
  Home: /home/you
  Scanning agents...
  Browser: not available (headless) — open the URL manually
  claude-code: 12 session(s)
```

## 支持的 Agent 与扫描范围

v1 只扫描默认的会话位置（无需配置）：

| Agent | 会话根目录 | 说明 |
|-------|------------|------|
| Claude Code | `~/.claude/projects` | `--home` 会整体迁移扫描根目录 |
| Codex CLI | `~/.codex/sessions` 或 `$CODEX_HOME/sessions` | **实验性**：无法解析的会话会被跳过，并在 stderr 输出警告 |
| PI | `~/.pi/agent/sessions` 或 `$PI_CODING_AGENT_SESSION_DIR` | |

## HTTP API

所有响应都是 JSON；错误为 `{ "error": string }`（404 未知的路径，400 参数无效，405 非 GET 方法）。

| 接口 | 说明 |
|------|------|
| `GET /api/health` | `{ status, version, pid }` |
| `GET /api/agents` | 检测到的 Agent：`AgentInfo[]` |
| `GET /api/sessions` | `SessionSummary[]`；查询参数：`agentId`、`dirName`、`q`（对 summary/displayName/workingDir 做子串匹配）、`offset`、`limit`（默认 100，最大 500，**传 0 返回 400**）；按 `lastModified` 倒序 |
| `GET /api/sessions/:id` | `SessionDetail`；查询参数：`offset`、`limit`（默认 50，最大 500，**传 0 返回 400**） |
| `GET /` | Web UI（`public/` 中构建好的前端） |

会话 id 是 `agentId:dirName:fileName` 的 URL 安全 base64url 编码，并且只有当解析出的文件仍位于该
Agent 的会话根目录内时才会被接受（防止路径遍历）。服务严格只读，且从不访问网络。

## 开发

```bash
npm install          # 安装开发依赖（TypeScript、tsup、vite、tailwind、vitest、RTL）
npm run build        # 用 tsup 打包 dist/，并用 vite 把 Web UI 构建到 public/
npm run dev          # Web UI 的 vite 开发服务器（把 /api 代理到本地后端）
npm run typecheck    # tsc --noEmit（后端）+ tsc -p web（前端）
npm run lint         # eslint + typecheck
npm test             # build + vitest（后端测试套件 + 前端/组件/安全测试套件）
npm run smoke        # build + npm pack + 用 npx 验证 tarball（含“首页提供 UI”）
```

单元/集成测试用的 fixtures 位于 `tests/fixtures/home`，模拟真实的 `$HOME`
（`.claude/projects`、`.pi/agent/sessions`、`.codex/sessions`），并包含边界情况：空文件、
只有 header 的文件、写了一半的 JSON 行，以及一个 XSS 注入示例会话。

### Web UI / 前端

前端是一个 React + Vite + Tailwind CSS 4 应用，源码在 `web/`，构建产物输出到 `public/`——
也就是后端静态托管的目录。`public/` 是构建产物，不提交到仓库；
**克隆后请先执行一次 `npm run build`，否则 `GET /` 会返回 404。**

```bash
npm run build      # tsup（后端）+ vite build（web/ -> public/）
npm run dev        # vite 开发服务器（带 HMR）；把 /api 代理到 127.0.0.1:7432
```

对接正在运行的后端进行开发：

```bash
npm run build && node dist/cli.js --no-browser   # 终端 1：后端运行在 127.0.0.1:7432
npm run dev                                      # 终端 2：UI 运行在 vite 的端口，/api 已代理
```

`web/src` 的目录结构：

```
web/src/
├── App.tsx            # 外壳：页头、筛选栏、列表/详情窗格（两者保持挂载）
├── routes.ts          # hash 路由（带筛选参数的 #/，以及 #/session/<id>）——纯函数
├── hooks/             # useHashRoute / useAgents / useSessions / useSessionDetail / useInView
├── lib/               # API 客户端与错误分类、分页守卫、目录归并、
│                      # 格式化、内容块渲染决策、契约校验
└── components/        # 侧边栏、筛选栏、列表、详情、内容块（text/thinking/toolCall/
                       # toolResult/bashExecution）、StatusPanel（五种界面状态）
```

测试与代码放在一起（`web/src/**/*.test.{ts,tsx}`）；组件测试通过
`// @vitest-environment jsdom` 文档块启用 jsdom。安全测试套件是 `web/src/security/xss.test.tsx`。
用于用户旅程走查的驱动脚本（见 `docs/ui-walkthrough.md`）是 `scripts/ui-walkthrough.mjs`。

### 在本地验证 npm 包

```bash
npm run build
npm pack                                  # -> agent-viewer-<version>.tgz（包含 public/）
npx -y file:./agent-viewer-<version>.tgz --no-browser --port 0 --home <dir>
# （npm 10 下，`npx ./file.tgz` 这种裸写法会直接执行该文件；`file:` 才会正确安装）
node scripts/smoke.mjs --real-home        # 对打包好的 tarball 做冒烟验证
```

## 架构

```
src/
├── cli.ts            # 可执行入口：解析参数 → 监听 127.0.0.1 → 打开浏览器 → 预热扫描
├── index.ts          # 库导出（models、provider、adapters）
├── models.ts         # 统一数据模型（AgentInfo / SessionSummary / MessageBlock / …）
├── config.ts         # 可调参数（端口、阈值、分页大小）
├── jsonl.ts          # 流式 JSONL 读取器，容忍写了一半的行
├── sessionId.ts      # base64url 会话 id 编解码
├── pathGuard.ts      # 会话路径校验（防止路径遍历）
├── scanner.ts        # 惰性扫描 + 进程生命周期内缓存
├── registry.ts       # 适配器注册表：新增 Agent = 实现适配器 + 一行注册
├── adapters/         # claudeCode / pi / codex（实验性）+ 共享扫描辅助
├── provider/         # LocalProvider（SessionProvider 的实现；为 RemoteProvider 预留）
└── server/           # HTTP 路由、静态托管（public/）
web/                  # React + Vite + Tailwind 前端（构建到 public/）
```

设计决策以及评审修正的对应关系（`docs/review.md` 的 F1–F14）记录在 `docs/design.md` 和
`docs/delivery.md`。

## 发布到 npm

发布由 `.github/workflows/release.yml` 自动完成：推送 `v*` 标签时触发（也可以在 Actions 页面手动
运行），依次执行安装 → lint → 测试 → 对 tarball 做冒烟验证 → `npm publish`。每个 pull request 和
推送到 `main` 时还会跑一遍常规 CI（lint、测试、冒烟，见 `.github/workflows/ci.yml`）。

一次性配置——两种认证方式任选其一：

- **可信发布（推荐，无需密钥）**：在 npmjs.com 上为包 `agent-viewer` 登记可信发布方，填写 GitHub
  组织 `lif3ng-vibe`、仓库 `agent-viewer`、工作流文件 `release.yml`。之后工作流通过 OIDC 发布，并附上
  来源证明（provenance）。
- **令牌**：在 npmjs.com 上创建一个有权发布 `agent-viewer` 的细粒度访问令牌，添加为仓库密钥
  `NPM_TOKEN`（Settings → Secrets and variables → Actions）。只要这个密钥存在，工作流会自动改用它发布。

发一个版本：

```bash
npm version patch          # 或 minor / major：更新 package.json、提交并打上 vX.Y.Z 标签
git push && git push --tags
```

工作流会检查标签与 `package.json` 的 `version` 是否一致，然后发布；第一次发布会同时在 npm 上占用
`agent-viewer` 这个包名。

## 已知限制（v1）

- Codex 支持是实验性的：rollout 格式尚未在本环境中用真实样本验证；无法解析的会话会被跳过并给出警告。
- PI 会话是树形结构；v1 按行线性渲染，因此有分支的对话会交错出现。
- PI 的 `custom_message(display:true)` 和压缩摘要（compaction）不展示。
- 大于 50MB 的会话文件，消息数为估算值（`messageCountEstimated: true`）。
- 在对话详情中，助手消息的后续文本会显示在工具结果卡片之前（后端把内容块合并到消息首次出现的位置，
  UI 按接口顺序原样渲染）。
- 目录筛选项由列表中**已加载**的会话归并得出——尚未加载的分页里的目录会随着翻页逐步出现。
- Markdown 采用安全渲染：原始 HTML 以文本形式显示，链接和图片不可点击、不会加载，代码块为等宽字体、
  不做语法高亮。
- 列表和详情两个接口的 `limit=0` 都会返回 400（以前会返回一个空页且游标不前进，导致客户端陷入循环
  请求）。
- `public/` 是构建产物，不提交到仓库——在期望 `GET /` 提供 Web UI 之前，请先执行 `npm run build`。
- Windows 路径未在本环境中实际运行过（仅静态审查）。
