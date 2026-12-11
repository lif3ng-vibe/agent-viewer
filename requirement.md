# AgentViewer 单机版 v1 — 需求定型文档

> **工作项**: issue-1796955813715844332
> **来源**: 本地
> **仓库**: agent-viewer (github:lif3ng-vibe/agent-viewer)
> **基线**: main
> **工作分支**: feature/requirement-2-20261211-0223
> **阶段**: 需求定型 (clarify)
> **生成时间**: 2026-12-11（本次执行重新生成）

---

## 1. 项目概述

AgentViewer 是一个查看本机各种 Agent 会话记录的工具。本期为最初版本（**单机版 v1**），仅处理本机文件系统中已存在的 Agent 会话数据，不涉及网络通信。

后续版本计划支持联网查看另一个客户端的 Agent 会话（通过主动分享或查看请求），本期不实现，但方案需为其预留扩展空间。

---

## 2. 目标与范围

### 2.1 目标

| # | 目标 | 可验证性 |
|---|------|----------|
| G1 | 自动识别本机已安装/使用过的 Agent | 列出检测到的 Agent 名称及证据路径 |
| G2 | 按 Agent × 目录维度展示会话列表，含基础信息 | 列表行包含 Agent、目录、时间、消息数、摘要 |
| G3 | 查看单个会话的完整对话内容（时间顺序） | 详情页含 user/assistant 消息及工具调用 |
| G4 | 通过 `npx <包名>` 一键启动，无需克隆/构建 | 在干净环境执行 npx 命令后可用 |

### 2.2 范围内（v1）

1. **Agent 识别**：扫描 `HOME` 下的文件，判断本机安装或使用过哪些 Agent。
2. **会话列表**：按 Agent、目录区分展示会话，显示基础信息。
3. **会话详情**：查看会话对话内容，按时间顺序呈现 user/assistant 消息与工具调用。
4. **启动与分发**：`npx <包名>` 直接启动最新版本。

### 2.3 范围外（后续版本）

- 联网查看另一个客户端的 Agent 会话（主动分享 / 查看请求）。
- 会话编辑、删除、导出（v1 只读查看）。
- 远程/多机聚合。
- 会话内容全文搜索、语义分析（v1 不实现）。

---

## 3. 用户场景

### 场景 1：开发者快速回顾自己的 Agent 会话

> 作为一名同时使用 Claude Code 和 PI 的开发者，我想在不打开各 Agent 客户端的情况下，在一个统一界面中浏览我所有项目目录下的历史会话，以便快速回顾之前做过什么、解决了什么问题。

**操作流程**：
1. 执行 `npx <包名>`
2. 工具自动扫描 HOME 目录，识别已使用的 Agent
3. 展示会话列表（可按 Agent / 目录筛选）
4. 点击某个会话，查看完整对话内容

### 场景 2：排查某个项目中的 Agent 操作历史

> 作为开发者，我想查看某个特定项目目录下所有 Agent 会话，了解之前在该项目中 Agent 做了哪些操作。

**操作流程**：
1. 执行 `npx <包名>`
2. 按目录筛选，定位到目标项目
3. 浏览该项目下所有 Agent 的会话列表
4. 选择会话查看详情，包括工具调用过程

### 场景 3：快速启动，零安装

> 作为一名偶尔需要查看会话的用户，我不希望安装额外软件或克隆仓库，只想临时查看一下。

**操作流程**：
1. 确保本机有 Node.js
2. 执行 `npx <包名>`
3. 立即可用，查看完毕后关闭

---

## 4. 功能需求

### FR-1: Agent 识别

**描述**：扫描 `HOME` 目录下各 Agent 的已知会话存储路径，判断哪些 Agent 已被使用。

**首批支持清单**：

| Agent | 会话路径 | 目录名编码规则 | 实测状态 |
|-------|---------|---------------|----------|
| Claude Code | `~/.claude/projects/<dir>/<session-id>.jsonl` | 工作目录路径中 `/` 和 `.` 替换为 `-` | 任务线索称已用 2.1.326 实测；本机沙箱无样本 |
| Codex CLI | `~/.codex/sessions/YYYY/MM/DD/rollout-*.jsonl` | 按日期分目录 | 通用经验，待实测 |
| PI (pi coding agent) | `~/.pi/agent/sessions/<dir>/*.jsonl` | 工作目录路径中 `/`、`.`、`\` 替换为 `-` | **本机已实测**（见下方实测记录） |

> **待确认 [Q1]**：是否纳入 Gemini CLI、OpenCode 等其他 Agent？
> **待确认 [Q2]**：任务描述中 "Cloud" 确认为 Claude Code，"PI" 确认为 pi coding agent。

**PI 实测记录**（2026-12-11，本机沙箱 `$HOME` 下）：
- 会话路径 `~/.pi/agent/sessions/--workspace--/*.jsonl`，对应 `cwd: /workspace`。
- 目录名 `--workspace--` 由工作目录路径 `/workspace` 经编码规则转换得到（实际编码结果与简单逐字符替换存在差异，实现时需以实测样本为准验证逆向解码逻辑）。
- 文件名格式：`<ISO时间戳>_<uuid>.jsonl`，如 `2026-12-11T02-58-43-155Z_8819b2e1-....jsonl`。

**识别逻辑**：
- 检测各 Agent 会话根目录是否存在（`~/.claude/projects`、`~/.codex/sessions`、`~/.pi/agent/sessions`）
- 存在且包含 `.jsonl` 文件则判定该 Agent "已使用"
- 支持 `CODEX_HOME` 等环境变量重定位（Codex）
- 不存在的 Agent 不展示，避免空列表噪音

**验收标准**：
- AC-1.1：在装有 Claude Code 和 PI 的机器上，扫描结果包含这两个 Agent
- AC-1.2：未安装的 Agent 不出现在列表中
- AC-1.3：识别结果展示 Agent 名称及会话存储路径

### FR-2: 会话列表

**描述**：将各 Agent 在各目录（项目）下产生的会话以列表形式展示。

**列表维度与信息**：
- 按目录名解析回可读的工作目录路径（逆向编码规则）
- 每行展示：Agent 名称、所属目录（项目路径）、会话时间（开始/最后更新）、消息数、摘要（首条 user 消息截断或可读摘要）
- 支持按 Agent 筛选、按目录筛选
- 按时间倒序排列（最新会话在前）

**会话元数据提取规则**（各 Agent 格式不同，需适配）：

| Agent | 消息行判定 | 消息角色 | 摘要来源 |
|-------|-----------|---------|---------|
| Claude Code | `type` 为 `user`/`assistant` 的行 | user / assistant | 首条 `user` 行的 `message.content` |
| PI | `type` 为 `message` 且 `message.role` 为 `user`/`assistant`/`toolResult` 的行 | user / assistant / toolResult | 首条 `role:user` 行的 `message.content` |
| Codex | 按通用 jsonl 格式解析 | 待实测确认 | 待实测确认 |

**PI 消息格式补充说明**（本机实测）：
- 顶层行 `type` 仅 4 种：`session`（会话元信息，含 `id`/`version`/`cwd`）、`model_change`、`thinking_level_change`、`message`（对话内容）。
- `message` 行中 `message.role` 取值：`system`（系统提示，展示时应忽略）、`user`、`assistant`、`toolResult`（工具调用结果）。
- `message.content` 为内容块数组，块 `type` 包括 `text`、`thinking`、`toolCall` 等。
- `session`/`model_change`/`thinking_level_change` 为元数据行，展示时忽略。

**性能要求**：
- 扫描阶段仅读取文件元信息（大小、修改时间）和首/尾若干行提取摘要，不全量加载
- 会话列表加载应在数秒内完成（假设单机会话数 < 10000）

**验收标准**：
- AC-2.1：列表按 Agent × 目录正确分组
- AC-2.2：每行显示 Agent、目录、时间、消息数、摘要
- AC-2.3：支持按 Agent 和按目录筛选
- AC-2.4：列表按时间倒序排列

### FR-3: 会话详情

**描述**：点击列表项查看对应会话的完整对话内容。

**内容呈现**：
- 按时间顺序完整呈现 user / assistant 消息
- 展示工具调用过程（tool_use / tool_result 或 toolCall / toolResult）
- 忽略元数据行：
  - Claude Code：queue-operation、attachment、api-request 等
  - PI：session、model_change、thinking_level_change 行；`role:system` 的 message 行
- Claude Code 同一助手消息的多个内容块（相同 `message.id`）合并展示
- 按需加载：会话文件可能很大，详情视图应流式/分页加载而非一次性全量读入内存

**验收标准**：
- AC-3.1：消息按时间顺序排列
- AC-3.2：正确区分 user / assistant 消息
- AC-3.3：工具调用（tool_use/toolCall）及其结果（tool_result/toolResult）正确展示
- AC-3.4：元数据行及 system 提示行不展示
- AC-3.5：同一助手消息的多个内容块正确合并（Claude Code）

### FR-4: 启动与分发

**描述**：通过 `npx <包名>` 直接启动最新版本。

**要求**：
- 发布为 npm 公开包
- `npx <包名>` 自动下载并启动，无需克隆仓库或本地构建
- 启动后自动进入 Agent 扫描 → 会话列表流程

> **待确认 [Q3]**：npm 包名（`agent-viewer` 和 `agents-viewer` 均未占用，`agent-session-viewer` 已存在）、版本号、发布方式与发布权限（需用户提供 npm 账号信息）。

**验收标准**：
- AC-4.1：在未安装本包的机器上执行 `npx <包名>` 可启动
- AC-4.2：启动后无需手动配置即可扫描并展示会话

---

## 5. 非功能需求

### NFR-1: 界面形态

> **待确认 [Q4]**：界面形态为终端 TUI 还是本地 Web UI？

**推荐方案**：本地 Web UI（启动本地 HTTP 服务后自动打开浏览器），理由：
- 会话详情内容较多（长消息、工具调用、代码块），Web 渲染更清晰
- 便于后续版本扩展联网功能（已有 HTTP 服务基础）
- 支持富文本渲染（Markdown、代码高亮）

**备选方案**：TUI，适合轻量快速查看场景。

> 本文档以 **Web UI** 为默认假设继续编写，待确认后调整。

### NFR-2: 安全与隐私

- 本地 HTTP 服务**只监听 `127.0.0.1`**，不接受外部连接
- 所有数据仅在本地读取，不上传任何信息
- 不修改、不删除任何 Agent 原始会话文件（只读）
- 为后续"联网分享 / 查看请求"预留架构空间：
  - 会话数据访问层与展示层解耦
  - 数据源抽象为 Provider 接口，本机文件系统为 LocalProvider，后续可扩展 RemoteProvider

### NFR-3: 性能

- 会话列表加载：扫描阶段不全量读取会话文件，仅读取元信息
- 会话详情加载：按需流式/分页加载大文件
- 扫描范围可配置，默认扫描 HOME 下已知 Agent 路径，不递归扫描整个 HOME

### NFR-4: 可扩展性

- Agent 适配采用插件/策略模式，新增 Agent 只需实现统一的会话解析接口
- 数据源 Provider 接口为后续联网版本预留
- 会话路径解析、消息解析逻辑可独立替换

### NFR-5: 技术栈

> **待确认 [Q5]**：技术栈选择。

**推荐方案**：
- 语言：TypeScript
- 运行时：Node.js
- 前端：React + Vite（Web UI 方案）或 Ink（TUI 方案）
- 后端：Node.js HTTP 服务（Express 或原生 http）
- 构建：tsup / Vite
- 分发：npm 公开包

---

## 6. 业务边界

| 边界 | 说明 |
|------|------|
| 只读 | 不修改、不删除 Agent 会话文件 |
| 本机 | 仅读取本机文件系统，不发起网络请求（v1） |
| 监听 | 本地服务仅绑定 127.0.0.1 |
| 扫描范围 | 仅扫描已知 Agent 会话路径，不全盘扫描 HOME |
| 不解析 | 不对会话内容做语义分析、搜索（v1） |
| 不导出 | 不提供导出功能（v1） |

---

## 7. 架构预留（面向后续版本）

为后续"联网查看另一个客户端的 Agent 会话"预留扩展空间：

```
┌─────────────┐     ┌──────────────────┐     ┌─────────────────┐
│   UI Layer  │ ←→  │  Service Layer   │ ←→  │  Provider Layer  │
│  (Web/TUI)  │     │  (会话聚合/筛选)  │     │  ┌───────────┐  │
└─────────────┘     └──────────────────┘     │  │ LocalProv │  │
                                             │  └───────────┘  │
                                             │  ┌───────────┐  │
                                             │  │RemoteProv │  │ ← 后续版本
                                             │  └───────────┘  │
                                             └─────────────────┘
```

- **Provider 接口**：`listAgents()` → `listSessions(agent, dir)` → `getSessionDetail(id)`
- LocalProvider 读取本机文件系统
- RemoteProvider（后续版本）通过 HTTP/WebSocket 获取远端会话

---

## 8. 验收标准汇总

| ID | 描述 | 关联需求 |
|----|------|---------|
| AC-1.1 | 正确识别已安装的 Agent | FR-1 |
| AC-1.2 | 未安装的 Agent 不展示 | FR-1 |
| AC-1.3 | 识别结果含 Agent 名称和路径 | FR-1 |
| AC-2.1 | 会话列表按 Agent × 目录分组 | FR-2 |
| AC-2.2 | 列表行含 Agent、目录、时间、消息数、摘要 | FR-2 |
| AC-2.3 | 支持按 Agent / 目录筛选 | FR-2 |
| AC-2.4 | 列表按时间倒序 | FR-2 |
| AC-3.1 | 详情按时间顺序排列消息 | FR-3 |
| AC-3.2 | 正确区分 user / assistant | FR-3 |
| AC-3.3 | 工具调用及结果正确展示 | FR-3 |
| AC-3.4 | 元数据行及 system 提示行不展示 | FR-3 |
| AC-3.5 | 同一助手消息多内容块合并（Claude Code） | FR-3 |
| AC-4.1 | `npx <包名>` 可启动 | FR-4 |
| AC-4.2 | 启动后自动扫描展示 | FR-4 |

---

## 9. 待确认项

| # | 问题 | 当前假设 | 影响 |
|---|------|---------|------|
| Q1 | 是否纳入 Gemini CLI、OpenCode 等其他 Agent？ | v1 仅支持 Claude Code、Codex、PI | FR-1 |
| Q2 | "Cloud" = Claude Code，"PI" = pi coding agent？ | 是 | FR-1 |
| Q3 | npm 包名、版本号、发布权限 | 包名 `agent-viewer`（未占用），需用户提供发布账号 | FR-4 |
| Q4 | 界面形态：TUI 还是 Web UI？ | Web UI（本地服务 + 浏览器） | NFR-1 |
| Q5 | 技术栈选择 | TypeScript + Node.js + React | NFR-5 |
| Q6 | 扫描范围是否可配置？默认忽略规则？ | 默认仅扫描已知 Agent 路径，可配置额外路径 | FR-1, NFR-3 |
| Q7 | 摘要提取策略（首条 user 消息截断 vs 其他） | 首条 user 消息前 N 字符 | FR-2 |
| Q8 | PI 目录名编码规则需以实测样本验证逆向解码 | 目录名 `--workspace--` 对应 cwd `/workspace`，编码细节以实测为准 | FR-1, FR-2 |

---

## 10. 假设

1. 用户机器已安装 Node.js（满足 npx 运行条件）。
2. 各 Agent 会话文件格式遵循已知线索中的描述；Codex 格式待实测确认。
3. 会话文件为只读，AgentViewer 不会修改原文件。
4. 单机会话文件数量在合理范围内（< 10000），扫描性能可接受。
5. v1 不需要用户认证/授权（纯本地只读工具）。
6. npm 包名为 `agent-viewer`（截至 2026-12-11 查询未占用），最终以用户确认为准。

---

## 11. 仓库与交付说明

- **仓库**: agent-viewer (github:lif3ng-vibe/agent-viewer)
- **基线**: main（远端仓库初始为空，已在本地创建 main 基线提交）
- **工作分支**: feature/requirement-2-20261211-0223
- **交付物**: 本文件 `requirement.md`，位于工作区根目录

> 本节点为需求定型阶段，不涉及代码实现。requirement.md 已同步提交到工作分支。
> 远端推送受组织 OAuth App 访问限制影响（详见前序执行记录），本地 Git 仓库结构完整。
