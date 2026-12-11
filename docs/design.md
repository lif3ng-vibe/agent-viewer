# AgentViewer 单机版 v1 — 产品设计方案

> **工作项**: issue-1796955813715844332
> **仓库**: agent-viewer (github:lif3ng-vibe/agent-viewer)
> **基线**: main | **工作分支**: feature/requirement-2-20261211-0223
> **阶段**: 方案设计 (design)
> **输入**: requirement.md（需求定型文档）
> **生成时间**: 2026-12-11

> **修订（r2，2026-12-11）**：按独立评审报告（`docs/review.md`）落实实现前修正——P0：F2、F3；P1：F1、F4、F11、F12；并细化 P2 项（F5、F6、F7、F8、F13、F14），标注 P3 已知限制（F9、F10）。修正处以「**（评审修正 Fx）**」标记，**与本文其他章节冲突时以修正为准**。修正过程中另用本机真实 Claude Code 会话样本（482KB / 73 行）复核了三处事实：行类型过滤应为白名单制、assistant 行 `message.id` 确实重复（最多 1 id 拆 4 行）、同一会话内 `cwd` 可能变化（需取首条）。

---

## 1. 设计目标

本方案将 requirement.md 中的功能需求转化为可指导工程实现的产品方案，覆盖用户旅程、系统架构、模块划分、数据模型、各 Agent 会话解析策略、交互流程、性能与安全设计、分发方式，并为后续联网版本预留扩展架构。

**设计原则**：
1. **只读优先**：任何操作均不修改 Agent 原始会话文件。
2. **按需加载**：会话列表只读元信息与首条消息，详情页流式分页加载。
3. **适配隔离**：每种 Agent 的路径规则与消息格式通过独立 Adapter 解析，互不耦合。
4. **数据源可替换**：数据访问层抽象为 Provider 接口，本机为 LocalProvider，后续可加 RemoteProvider。
5. **零安装启动**：`npx <包名>` 直接运行，不依赖全局安装或克隆仓库。

---

## 2. 用户旅程

### 旅程 A：统一浏览所有 Agent 会话

```
用户执行 npx agent-viewer
  → 自动扫描 HOME 下已知 Agent 路径
  → 浏览器自动打开本地 Web UI（127.0.0.1:<port>）
  → 左侧展示 Agent 列表 + 目录树
  → 主区域展示会话列表（时间倒序）
  → 点击会话项 → 右侧/新页展示完整对话
  → 查看完毕，关闭浏览器/终端
```

### 旅程 B：按项目目录排查 Agent 操作

```
用户执行 npx agent-viewer
  → 在目录筛选器中输入/选择目标项目路径
  → 会话列表过滤为该项目下所有 Agent 的会话
  → 选择会话 → 查看工具调用过程（tool_use → tool_result 链路）
```

### 旅程 C：临时查看，零安装

```
用户确保有 Node.js → npx agent-viewer
  → npx 自动下载最新版 → 启动 → 即用即走
```

### 状态流转图

```
[启动] → [扫描Agent] → [展示会话列表] ⇄ [查看会话详情]
              ↑                ↓
              └── [切换筛选条件] ──┘
```

---

## 3. 系统架构

### 3.1 分层架构

```
┌──────────────────────────────────────────────────────────┐
│                     UI Layer (React)                      │
│  会话列表 / 筛选器 / 会话详情 / 消息渲染 / 工具调用展示      │
└───────────────────────┬──────────────────────────────────┘
                        │ HTTP (JSON)
┌───────────────────────▼──────────────────────────────────┐
│                  Service Layer (Node.js)                   │
│  扫描调度 / 会话聚合 / 筛选 / 分页 / 摘要提取               │
└───────────────────────┬──────────────────────────────────┘
                        │
┌───────────────────────▼──────────────────────────────────┐
│                Provider Layer (接口抽象)                    │
│  ┌─────────────┐        ┌─────────────────┐              │
│  │ LocalProvider│        │ RemoteProvider  │ ← 后续版本     │
│  │ (本机FS读取) │        │ (HTTP/WS 远端)   │              │
│  └──────┬──────┘        └─────────────────┘              │
└─────────┼─────────────────────────────────────────────────┘
          │
┌─────────▼─────────────────────────────────────────────────┐
│              Agent Adapter Layer (插件式)                   │
│  ┌──────────┐ ┌──────────┐ ┌──────────┐ ┌──────────┐     │
│  │ClaudeCode│ │  Codex   │ │   PI     │ │  ...     │     │
│  │ Adapter  │ │ Adapter  │ │ Adapter  │ │ Adapter  │     │
│  └──────────┘ └──────────┘ └──────────┘ └──────────┘     │
└──────────────────────────────────────────────────────────┘
```

### 3.2 模块划分

| 模块 | 职责 | 关键文件（建议） |
|------|------|-----------------|
| `cli` | 入口、参数解析、启动服务、打开浏览器 | `src/cli.ts` |
| `server` | HTTP 路由、静态资源服务 | `src/server/` |
| `scanner` | 扫描调度，调用各 Adapter 检测 Agent | `src/scanner.ts` |
| `provider` | Provider 接口 + LocalProvider 实现 | `src/provider/` |
| `adapters` | 各 Agent 的适配器（路径规则 + 解析） | `src/adapters/` |
| `models` | 统一数据模型（Agent、Session、Message） | `src/models.ts` |
| `ui` | React 前端 | `src/ui/` |
| `renderers` | 消息内容块渲染（text/thinking/toolCall/toolResult） | `src/ui/renderers/` |

---

## 4. 核心数据模型

### 4.1 统一模型（Agent 无关）

```typescript
/** 已识别的 Agent */
interface AgentInfo {
  id: string;              // "claude-code" | "codex" | "pi" | ...
  name: string;            // 展示名：如 "Claude Code"
  sessionRootPath: string; // 会话根目录绝对路径
  detected: boolean;       // 是否在本机检测到
  sessionCount?: number;   // 检测到的会话总数
}

/** 会话列表项 */
interface SessionSummary {
  id: string;              // 唯一标识: agentId:dirName:fileName
  agentId: string;
  agentName: string;
  dirName: string;         // 编码后的目录名
  workingDir: string;      // 逆向解码后的工作目录路径
  filePath: string;        // 会话文件绝对路径
  fileSize: number;        // 字节
  startTime: string;       // ISO 时间（会话开始）
  lastModified: string;    // ISO 时间（文件最后修改）
  messageCount: number;    // 消息行数：被展示的原始消息行数（user/assistant 行数，Claude Code 按 message.id 合并前；PI 为 message 行数）
  messageCountEstimated: boolean; // （评审修正 F2）true 时 messageCount 为按文件大小估算的近似值，非逐行统计结果
  displayName?: string;    // （评审修正 F4）PI session_info.name；存在时列表优先展示，summary 作为次要信息
  summary: string;         // 首条 user 消息截断摘要（100 字符；无 user 消息时为空字符串）
}

/** 会话详情中的单条消息（统一抽象） */
interface SessionMessage {
  id: string;              // 消息ID（用于合并 Claude Code 多块）
  role: "user" | "assistant" | "toolResult";
  timestamp: string;       // ISO 时间
  blocks: MessageBlock[];  // 内容块数组
}

/** 统一内容块 */
type MessageBlock =
  | { type: "text"; text: string }
  | { type: "thinking"; text: string; redacted?: boolean }
  | { type: "toolCall"; id: string; name: string; arguments: Record<string, any> }
  | { type: "toolResult"; toolCallId: string; toolName: string; content: string; isError: boolean }
  // （评审修正 F3）PI bashExecution 消息专用块：command/output/exitCode 原样承载，前端按块类型渲染
  | { type: "bashExecution"; command: string; output: string; exitCode?: number; isError: boolean };

/** 会话详情 */
interface SessionDetail {
  id: string;
  agentId: string;
  workingDir: string;
  startTime: string;
  totalMessages: number;
  messages: SessionMessage[]; // 分页返回
  hasMore: boolean;
  nextOffset: number;
}
```

### 4.2 Provider 接口

```typescript
interface SessionProvider {
  listAgents(): Promise<AgentInfo[]>;
  listSessions(agentId: string, opts?: { dirName?: string; offset?: number; limit?: number }): Promise<SessionSummary[]>;
  getSessionDetail(sessionId: string, opts?: { offset?: number; limit?: number }): Promise<SessionDetail>;
}
```

- **LocalProvider**：实现上述接口，内部委托给 AgentAdapter 完成具体解析。
- **RemoteProvider**（后续版本）：相同接口，数据来源为远端 HTTP API。

> 该接口设计使得 UI 层和 Service 层完全不感知数据来源是本机还是远端，后续联网版本只需新增 Provider 实现即可。

---

## 5. Agent Adapter 设计

### 5.1 Adapter 接口

```typescript
interface AgentAdapter {
  readonly id: string;
  readonly name: string;
  /** 返回该 Agent 的会话根目录路径（考虑环境变量等） */
  getSessionRoot(): string;
  /** 检测该 Agent 是否在本机存在且有会话 */
  detect(): Promise<AgentInfo | null>;
  /** 枚举所有会话的摘要（扫描阶段调用） */
  listSessions(): Promise<SessionSummary[]>;
  /** 获取单个会话的完整详情（分页） */
  getSessionDetail(filePath: string, offset: number, limit: number): Promise<SessionDetail>;
}
```

### 5.2 Adapter 注册机制

采用注册表模式，新增 Agent 只需实现 `AgentAdapter` 并注册：

```typescript
const adapterRegistry: AgentAdapter[] = [
  new ClaudeCodeAdapter(),
  new CodexAdapter(),
  new PiAdapter(),
  // new GeminiCliAdapter(), // 后续扩展
];
```

---

## 6. 各 Agent 解析策略

### 6.1 Claude Code

| 维度 | 说明 |
|------|------|
| 会话根目录 | `~/.claude/projects` |
| 目录结构 | `<编码目录名>/<session-id>.jsonl` |
| 目录名编码 | 工作目录路径中 `/` 和 `.` 替换为 `-` |
| 逆向解码 | 将 `-` 还原：需启发式处理（`-` 可能原本是 `/` 或 `.`，无法精确还原，方案见 6.1.1） |
| 文件格式 | 每行一个 JSON，`type` 字段区分行类型 |

**行类型过滤**（评审修正 F11 关联，白名单制）：
- **展示**：`type === "user"` 或 `type === "assistant"` 的行
- **忽略**：其余所有 `type` 值一律默认忽略。采用**白名单制**而非黑名单——实测样本中元数据行包括 `queue-operation`、`attachment`、`api-request`、`atis-latch`、`last-prompt`、`api-request-shape`、`api-request-blob`、`tools-used` 等，且会随 Claude Code 版本新增，黑名单无法穷举
- **例外忽略**：`type === "user"` 且 `isMeta === true` 或 `isSidechain === true` 的行（注入元信息 / subagent 内部消息），v1 不展示

**消息合并**（评审修正 F11）：**仅对 `type === "assistant"` 的行**按 `message.id` 分组合并——同一助手消息的内容块会拆成多行且 `message.id` 相同（实测：同一 id 最多拆为 4 行），将各行内的 `text`/`thinking`/`tool_use` 块按行序合并为一条消息。**`type === "user"` 的行一律按行独立处理，不参与 `message.id` 合并。**

**user 行与 tool_result**：`type === "user"` 行的 `message.content` 若为 `tool_result` 块数组，该行映射为 `role: "toolResult"` 的消息（`tool_use_id` → `toolCallId`）；纯文本 user 行映射为 `role: "user"`。顶层 `toolUseResult` 字段仅作辅助信息，不参与映射。

**消息顺序**：以文件行序为主序（实测：user/assistant 展示行均含 `timestamp`，行序即时间序）；`timestamp` 仅用于展示，不作为排序依据。

**content 格式**：
- `message.content` 可能是字符串（纯文本），或内容块数组：
  - `text`：文本
  - `thinking`：思考过程
  - `tool_use`：工具调用（含 `id`、`name`、`input`）
  - `tool_result`：工具结果（含 `tool_use_id`、`content`）
- 映射到统一模型：`tool_use` → `toolCall`，`tool_result` → `toolResult`

**每行带 `cwd`**：可从行内 `cwd` 字段获取工作目录作为辅助校验。

#### 6.1.1 目录名逆向解码策略

Claude Code 的编码将 `/` 和 `.` 都替换为 `-`，导致逆向解码存在歧义（如 `my-project` 可能来自 `/my/project` 或 `/my.project` 或 `/my-project`）。

**方案**：
1. **优先使用文件内 `cwd` 字段**：Claude Code 每行都带 `cwd`，**取第一条展示行（首个 user/assistant 行）的 `cwd`** 作为工作目录，无需逆向解码目录名。注意同一会话内 `cwd` 可能变化（实测样本同时出现 `/workspace` 与 `/workspace/agent-viewer`），取首条即会话开始时的工作目录。
2. **回退解码**：若文件无法读取或无 `cwd` 字段，则将 `-` 还原为 `/` 作为近似路径展示，并标注「路径为推测」。
3. 列表展示以 `cwd` 精确值为准，目录名仅作为分组键。

### 6.2 Codex CLI

| 维度 | 说明 |
|------|------|
| 会话根目录 | `$CODEX_HOME/sessions` 或 `~/.codex/sessions` |
| 目录结构 | `YYYY/MM/DD/rollout-*.jsonl`（按日期分目录） |
| 目录名编码 | 无编码（日期路径），工作目录需从文件内容提取 |
| 文件格式 | JSONL，具体行结构待实测确认 |
| 实测状态 | **未实测**，实现时需获取真实样本验证 |

**解析策略**：
- 扫描 `~/.codex/sessions/**/*.jsonl`
- 从文件内容中提取 `cwd`/工作目录字段（待实测确认字段名）
- 消息行判定与角色映射待实测后补充
- **风险标记**：Codex 格式为未验证假设，首个迭代需以真实样本校准

**时间提取**：会话时间可从日期路径 `YYYY/MM/DD` 结合文件修改时间推断，精确时间从文件内容提取。

### 6.3 PI (pi coding agent)

| 维度 | 说明 |
|------|------|
| 会话根目录 | `$PI_CODING_AGENT_SESSION_DIR` 或 `~/.pi/agent/sessions` |
| 目录结构 | `--<编码路径>--/<ISO时间戳>_<uuid>.jsonl` |
| 目录名编码 | `--<path>--`，其中 `<path>` = cwd 去除前导路径分隔符后，将 `/`、`\`、`:` 替换为 `-` |
| 逆向解码 | 见 6.3.1（已从官方文档确认，编码规则已解明） |
| 文件格式 | JSONL，`type` 字段区分行类型，树结构（`id`/`parentId`） |
| 实测状态 | **本机已实测 + 官方文档已确认** |

**目录名编码规则（已确认，解 Q8）**：

根据 pi coding agent 官方文档（`session-format.md`）：
> File Location: `~/.pi/agent/sessions/--<path>--/<timestamp>_<session-id>.jsonl`
> For `<path>`, Pi removes the leading path separator and replaces `/`, `\`, and `:` with `-`.

验证：`cwd = /workspace`
1. 去除前导 `/` → `workspace`
2. 替换 `/`、`\`、`:` 为 `-` → `workspace`（无变化）
3. 目录名 = `--` + `workspace` + `--` = `--workspace--` ✅ 与实测一致

#### 6.3.1 逆向解码算法

```
decodeDirName(dirName):
  // 去除首尾的 "--"
  inner = dirName[2..-2]  // 去掉开头的 "--" 和结尾的 "--"
  // 将 "-" 还原为 "/"
  path = "/" + inner.replace(/-/g, "/")
  return path
```

> 注意：与 Claude Code 类似，`-` 替换为 `/` 存在歧义（原始路径中的 `-` 也会被还原为 `/`）。
> **优先方案**：从 session 文件首行 `{"type":"session","cwd":"/workspace"}` 提取精确 cwd，目录名仅用于分组。
> **回退方案**：上述算法解码，标注「路径为推测」。

**行类型过滤**：

| 顶层 `type` | 处理 |
|-------------|------|
| `session` | 忽略（元信息，但提取 `cwd`/`id`/`version`） |
| `model_change` | 忽略 |
| `thinking_level_change` | 忽略 |
| `context_edit` | 忽略（**评审修正 F1**：上下文编辑，v1 不还原模型上下文修改） |
| `message` | **展示**（按 `message.role` 进一步过滤） |
| `compaction` | 忽略（v1 不展示压缩摘要） |
| `branch_summary` | 忽略（v1 不展示分支摘要） |
| `usage` | 忽略 |
| `custom` | 忽略 |
| `custom_message` | 忽略（v1） |
| `label` | 忽略 |
| `session_info` | 提取 `name` 作为会话显示名（如有），写入 `SessionSummary.displayName`（评审修正 F4） |
| 其他/未知值 | 默认忽略（白名单制，与 Claude Code 一致） |

> **已知限制（评审 F9/F10）**：`custom_message`（含 `display: true` 的扩展展示消息）与 `compaction` 的早期对话摘要在 v1 均不展示；查看含扩展消息或已压缩的会话时会缺失这部分上下文，后续版本考虑支持。

**message.role 过滤**：

| `message.role` | 处理 |
|----------------|------|
| `system` | 忽略（系统提示，展示时不显示） |
| `user` | 展示为 user 消息 |
| `assistant` | 展示为 assistant 消息 |
| `toolResult` | 展示为 toolResult 消息 |
| `bashExecution` | 展示为 user 消息（标注为 bash 执行），字段映射见下「bashExecution 映射」 |
| `custom` | v1 忽略 |
| `branchSummary` | 忽略 |
| `compactionSummary` | 忽略 |

**bashExecution 映射**（评审修正 F3）：

BashExecutionMessage 没有 `content` 内容块数组，结构与 user/assistant 消息完全不同，字段直接映射为统一模型（`SessionMessage.role = "user"`，单个 `bashExecution` 块承载全部字段）：

```
{ role: "bashExecution", command, output, exitCode, cancelled, truncated, fullOutputPath? }
  → SessionMessage {
      role: "user",
      blocks: [{
        type: "bashExecution",
        command:  command,                       // 原样保留，前端渲染时加 "$ " 前缀
        output:   output,                        // 标准输出 + 标准错误
        exitCode: exitCode,                      // 可能为 undefined
        isError:  exitCode !== undefined && exitCode !== 0
      }]
    }
```

- `cancelled`、`truncated`、`fullOutputPath`：v1 忽略（`fullOutputPath` 可作为后续增强：超长输出落盘时读取完整输出）。
- 前端按块 `type === "bashExecution"` 专门渲染（命令 + 输出 + 退出码），不与普通 user 文本混排。

**content 块映射**：

| PI 原始块 `type` | 统一模型块 |
|------------------|-----------|
| `text` | `{ type: "text", text }` |
| `thinking` | `{ type: "thinking", text, redacted }`——**读取 PI 的 `thinking` 字段写入统一模型的 `text`**（评审修正 F5：PI 的 `ThinkingContent` 字段为 `thinking`/`thinkingSignature`/`redacted`，没有 `text` 字段）。`redacted` 为可选；为 `true` 时 `thinking` 可能为空字符串，此时渲染「思考内容已隐藏」而非空面板 |
| `toolCall` | `{ type: "toolCall", id, name, arguments }` |
| `image` | v1 展示为 `{ type: "text", text: "[image]" }` |

**toolResult 消息**（评审修正 F12）：
- `message.toolCallId` → `toolResult.toolCallId`
- `message.toolName` → `toolResult.toolName`
- `message.content` 类型为 **`(TextContent | ImageContent)[]`**（原文误标为 `TextContent[]`）：`TextContent` 块的 `text` 顺序拼接为 `toolResult.content` 字符串；`ImageContent` 块按上方 `image` 规则展示为 `[image]` 占位
- `message.isError` → `toolResult.isError`

**树结构处理**：
- PI 会话是树结构（`id`/`parentId`），存在分支。
- **v1 方案**：按文件行顺序展示（线性遍历），不还原树结构。每行按出现顺序作为消息序列。
- **已知限制（评审修正 F14）**：对有分支的会话，线性遍历会把不同分支的消息按写入顺序**交错**展示，可能不构成任何一条连贯的对话流。v1 接受此限制；后续版本可考虑分支切换视图或标注 `parentId` 关系。

**时间字段**：
- 顶层 `timestamp`：ISO 8601 字符串（用于排序）
- `message.timestamp`：Unix 毫秒时间戳（消息内部时间）
- 排序使用顶层 `timestamp`

---

## 7. 交互流程与 UI 设计

### 7.1 界面布局（Web UI）

```
┌─────────────────────────────────────────────────────┐
│  AgentViewer                          [Agent▾] [目录▾] │
├──────────────┬──────────────────────────────────────┤
│  侧边栏       │  会话列表 / 会话详情                    │
│              │                                      │
│  ▸ Claude Code│  ┌──────────────────────────────┐   │
│    /project-a │  │ 会话列表表格                    │   │
│    /project-b │  │ Agent | 目录 | 时间 | 消息数 | 摘要│   │
│  ▸ PI         │  │ ...                          │   │
│    /workspace │  └──────────────────────────────┘   │
│  ▸ Codex      │                                      │
│               │  点击后 → 会话详情视图                   │
│  [刷新扫描]    │  ┌──────────────────────────────┐   │
│               │  │ User: ...                    │   │
│               │  │ Assistant: [thinking] ...     │   │
│               │  │   [toolCall: read]            │   │
│               │  │   [toolResult: ...]           │   │
│               │  │   text response...            │   │
│               │  └──────────────────────────────┘   │
└──────────────┴──────────────────────────────────────┘
```

### 7.2 页面与视图

| 视图 | 说明 |
|------|------|
| **会话列表页** | 默认视图。表格展示所有会话摘要，支持按 Agent 筛选、按目录筛选、搜索摘要关键词 |
| **会话详情页** | 点击列表项进入。按时间顺序展示完整对话，含工具调用展开/折叠 |
| **空状态** | 未检测到任何 Agent 时，展示说明与帮助文档链接 |

### 7.3 筛选与排序

- **Agent 筛选**：侧边栏 Agent 列表，点击切换/多选
- **目录筛选**：侧边栏目录树（按 Agent 分组），点击筛选；支持搜索框模糊匹配目录路径
- **排序**：默认按 `lastModified` 倒序；可切换为 `startTime` 倒序
- **搜索**：v1 支持摘要关键词搜索（非全文搜索，范围外）

### 7.4 会话详情渲染规则

| 内容块 | 渲染方式 |
|--------|---------|
| `text`（user） | 渲染为 Markdown（支持代码块高亮） |
| `text`（assistant） | 渲染为 Markdown（支持代码块高亮） |
| `thinking` | 折叠面板，默认收起，点击展开；`redacted` 时显示「思考内容已隐藏」 |
| `toolCall` | 卡片展示：工具名 + 参数（JSON 格式化），可折叠 |
| `toolResult` | 卡片展示：工具名 + 结果文本，`isError` 时标红；长结果默认折叠，点击展开 |

### 7.5 HTTP API 设计

| 方法 | 路径 | 说明 |
|------|------|------|
| GET | `/api/agents` | 返回已识别的 Agent 列表 |
| GET | `/api/sessions` | 会话列表，支持 `?agentId=`、`?dirName=`、`?q=`、`?offset=`、`?limit=` |
| GET | `/api/sessions/:id` | 会话详情，支持 `?offset=`、`?limit=` 分页加载消息 |
| GET | `/api/health` | 健康检查 |

- 所有响应为 JSON
- 响应体字段与 §4.1 数据模型一致：`/api/agents` 返回 `AgentInfo[]`，`/api/sessions` 返回 `SessionSummary[]`（含 `messageCountEstimated`、`displayName?`），`/api/sessions/:id` 返回 `SessionDetail`
- 错误响应统一为 `{ "error": string }`；未知会话 ID 或路径校验失败返回 404，参数非法返回 400
- 会话详情分页：每页 N 条消息（默认 50），前端滚动到底部时请求下一页
- 会话 ID 采用 URL-safe 编码（`agentId:dirName:fileName` 的 base64 或类似方案）

### 7.6 启动流程

```
npx agent-viewer
  → Node.js 进程启动
  → 绑定 127.0.0.1:<随机可用端口>
  → 自动打开默认浏览器 http://127.0.0.1:<port>
  → 前端加载 → 调用 /api/agents → 调用 /api/sessions
  → 展示会话列表
```

- 端口选择：优先尝试固定端口（如 7432），被占用则自动递增，或使用 0（系统分配）后读取实际端口
- 浏览器自动打开：使用 `open`（macOS）/ `xdg-open`（Linux）/ `start`（Windows）跨平台库
- **无图形环境降级（评审修正 F6）**：SSH / Docker / CI 等 headless 环境下打开浏览器会失败或无效。打开失败（或 `--no-browser` 参数传入）时，在终端打印访问地址并提示手动打开，如：`AgentViewer is running at http://127.0.0.1:<port>`。CLI 预留 `--no-browser` 参数

---

## 8. 性能设计

### 8.1 扫描阶段

| 策略 | 说明 |
|------|------|
| 范围限定 | 仅扫描已知 Agent 路径（`~/.claude/projects`、`~/.codex/sessions`、`~/.pi/agent/sessions`），不递归扫描整个 HOME |
| 并行扫描 | 多个 Agent 目录并行扫描（Promise.all） |
| 元信息优先 | `fs.stat` 获取大小与修改时间；**文件内容不做全量加载**（不构建完整对象、不整文件驻留内存），内容解析一律走下面的单次流式读取 |
| 单次流式扫描（评审修正 F2，选定方案） | 每个会话文件只做**一次**流式读取（`fs.createReadStream` 按行）：逐行仅解析顶层 `type` 字段（以及提取摘要所需的极少量字段），一边计数消息行、一边在遇到首条 user 消息时提取摘要（截断至 100 字符）；提取到摘要后不再解析行内容，仅计数直到文件读完，随即关闭句柄。不做第二次读取 |
| 消息计数语义 | `messageCount` = 被展示的原始消息行数（Claude Code 为 `type ∈ {user, assistant}` 的行数，即按 `message.id` 合并前；PI 为 `message` 行数）。它与详情页合并后的消息条数可以不同，此为明确定义而非缺陷 |
| 大文件估算 | 文件 ≤ 50MB（阈值常量可注入以便测试）时 `messageCount` 为精确值且 `messageCountEstimated = false`；> 50MB 时跳过流式计数，按「已扫描样本的平均行大小 × 文件大小」估算，并置 `messageCountEstimated = true`（数据模型见 §4.1）。摘要仍取自前 20 行 |
| 空文件 / 仅 header（评审修正 F8） | 空文件或仅含 header 行的会话**保留在列表中**：`messageCount = 0`、`summary = ""`、`workingDir` 回退为目录名解码值（标注推测）；详情接口返回 `messages: []`。不排除、不报错 |

### 8.2 详情加载

| 策略 | 说明 |
|------|------|
| 流式分页 | 按行偏移分页读取，每页 N 条消息（默认 50） |
| 随机访问 | JSONL 按行分隔，使用行号偏移定位；可在扫描阶段记录消息行索引 |
| 大文件处理 | 文件 > 1MB 时强制分页；前端虚拟滚动渲染长列表 |
| 损坏行容错（评审修正 F7） | 单行 `JSON.parse` 失败时**跳过该行**（可选 debug 日志），不抛异常、不中断整体读取。Agent 正在写入时文件最后一行可能是不完整 JSON（半行），按同一规则跳过；不因并发写入而崩溃 |
| 缓存 | 会话详情可做内存缓存（LRU），避免重复读取同一文件 |

### 8.3 性能预期

| 场景 | 预期耗时 | 前提 |
|------|---------|------|
| 扫描 + 列表加载 | < 3 秒 | 会话数 < 10000，单文件 < 10MB |
| 会话详情首页 | < 500ms | 单页 50 条消息 |
| 翻页加载 | < 300ms | 文件已在 OS 文件缓存 |

---

## 9. 安全与隐私设计

| 维度 | 措施 |
|------|------|
| 网络监听 | HTTP 服务**仅绑定 `127.0.0.1`**，不监听 `0.0.0.0`，拒绝外部连接 |
| 数据不出本地 | v1 不发起任何网络请求（不上传、不遥测、不更新检查） |
| 只读 | 所有文件操作使用 `fs.readFile`/`fs.createReadStream`，不使用写入/删除 API |
| 路径安全 | API 参数校验，会话文件路径必须在已知 Agent 根目录下，防止路径遍历攻击。**具体校验步骤（评审修正 F13）**：① 会话 ID（`agentId:dirName:fileName`）解析出的 `dirName`/`fileName` 段不得包含路径分隔符、`..` 段或 NUL 字符，含则直接拒绝；② 用 `path.resolve()` 分别规范化请求路径与 Agent 根目录；③ 校验 `resolvedPath === resolvedRoot || resolvedPath.startsWith(resolvedRoot + path.sep)`，不满足即拒绝（返回 404）。不做简单的字符串前缀检查 |
| 端口隔离 | 随机端口 + 127.0.0.1，降低端口冲突与外部探测风险 |
| 敏感内容 | 会话文件可能含密钥、密令等敏感信息，v1 仅本地展示，不做任何脱敏（因为是本人查看自己的会话）；后续联网版本需增加脱敏与授权机制 |

---

## 10. 技术栈选型

| 层 | 选型 | 理由 |
|----|------|------|
| 语言 | TypeScript | 类型安全，生态成熟 |
| 运行时 | Node.js | npx 分发依赖，跨平台 |
| 后端 | Node.js 原生 `http` 或 Express | 轻量，减少依赖；Express 便于路由扩展 |
| 前端 | React 18 + Vite | 组件化，生态丰富，构建快 |
| 前端样式 | Tailwind CSS | 快速开发，一致性强 |
| Markdown 渲染 | react-markdown + remark-gfm | 支持 GFM、代码高亮 |
| 代码高亮 | Shiki 或 highlight.js | 轻量级语法高亮 |
| 构建 | tsup（后端）+ Vite（前端） | 后端打包为单文件，前端打包为静态资源 |
| 浏览器打开 | `open` / `xdg-open` / `start` | 跨平台自动打开 |
| 分发 | npm 公开包 | npx 直接运行 |

### 10.1 打包策略

- 后端 TypeScript 编译为单文件（tsup bundle），内嵌前端静态资源（或独立 `public/` 目录）
- npm 包包含：编译后的 JS + 前端静态资源 + `bin` 入口
- `package.json` 的 `bin` 字段指向入口脚本
- 发布前 `prepublishOnly` 脚本执行构建

---

## 11. 启动与分发设计

### 11.1 npm 包结构

```
agent-viewer/
├── package.json          # bin: { "agent-viewer": "./dist/cli.js" }
├── dist/
│   ├── cli.js            # 入口（编译后）
│   ├── server/           # 后端模块
│   └── public/           # 前端静态资源
├── src/                  # 源码（不发布到 npm，或 devDependencies 中排除）
└── README.md
```

### 11.2 用户使用方式

```bash
# 直接运行（npx 自动下载最新版）
npx agent-viewer

# 或全局安装
npm install -g agent-viewer
agent-viewer
```

### 11.3 发布流程（待用户确认包名与账号后）

```bash
npm run build        # 构建后端 + 前端
npm publish          # 发布到 npm
```

> **待确认 [Q3]**：npm 包名（`agent-viewer` 未占用）、版本号、发布账号。

---

## 12. 扩展性设计（面向后续版本）

### 12.1 Provider 扩展

当前架构中 Service 层通过 `SessionProvider` 接口访问数据。后续联网版本新增 `RemoteProvider`：

```typescript
class RemoteProvider implements SessionProvider {
  constructor(private endpoint: string) {}
  
  async listAgents(): Promise<AgentInfo[]> {
    return fetch(`${this.endpoint}/api/agents`).then(r => r.json());
  }
  // ... 其他方法同理
}
```

- v1 仅注册 LocalProvider
- 后续版本通过配置切换 Provider，或同时聚合多个 Provider

### 12.2 Agent Adapter 扩展

新增 Agent（如 Gemini CLI、OpenCode）只需：
1. 实现 `AgentAdapter` 接口
2. 在注册表中添加
3. 无需修改其他模块

### 12.3 联网版本预留

| 预留点 | v1 做法 | 后续扩展 |
|--------|---------|---------|
| Provider 接口 | LocalProvider | + RemoteProvider |
| HTTP 服务 | 已有 HTTP API | 远端 API 复用相同路由设计 |
| 认证 | 无 | 增加分享令牌/查看请求授权 |
| 数据脱敏 | 无 | 联网分享前脱敏 |
| 配置系统 | 最小化（环境变量） | 增加配置文件/UI 设置 |

---

## 13. 风险与缓解

| 风险 | 级别 | 影响 | 缓解措施 |
|------|------|------|---------|
| Codex 会话格式未实测 | 中 | Adapter 可能解析失败 | 标记为实验性支持；首迭代获取真实样本校准；解析失败时跳过该 Agent 并提示 |
| Claude Code 目录名逆向解码歧义 | 低 | 目录路径展示不准确 | 优先使用文件内 `cwd` 字段；回退时标注「推测路径」 |
| PI 目录名逆向解码歧义 | 低 | 同上 | 同上；编码规则已从官方文档确认 |
| 会话文件过大（> 50MB） | 中 | 详情加载慢/内存占用高 | 强制分页 + 流式读取 + 前端虚拟滚动 |
| 会话数量极多（> 10000） | 低 | 扫描慢 | 并行扫描 + 元信息优先；可加分页加载列表 |
| Agent 版本变更导致格式变化 | 中 | 解析失败 | Adapter 内部做版本兼容判断；格式不匹配时降级为「原始文本」展示 |
| npm 包名被抢注 | 低 | 无法发布 | 尽早注册；备选名 `agents-viewer` |
| 跨平台路径差异（Windows `\` vs Unix `/`） | 中 | 路径解析错误 | 统一使用 `path.join`/`path.resolve`；测试覆盖多平台 |
| PI 树结构会话 | 低 | 分支信息丢失 | v1 线性展示；后续版本支持分支视图 |

---

## 14. 验收标准映射

| AC ID | 验收标准 | 设计支撑 | 验证方式 |
|-------|---------|---------|---------|
| AC-1.1 | 正确识别已安装的 Agent | §5 Adapter detect() → 检测根目录存在且含 .jsonl | 在装有 Claude Code + PI 的机器扫描 |
| AC-1.2 | 未安装的 Agent 不展示 | detect() 返回 null 则不加入列表 | 在无 Codex 的机器验证不出现 |
| AC-1.3 | 识别结果含 Agent 名称和路径 | AgentInfo 含 name + sessionRootPath | 检查 /api/agents 响应 |
| AC-2.1 | 会话列表按 Agent × 目录分组 | 侧边栏分组 + API 支持 agentId/dirName 筛选 | 检查列表分组 |
| AC-2.2 | 列表行含 Agent、目录、时间、消息数、摘要 | SessionSummary 模型 + 列表表格列 | 检查列表行内容 |
| AC-2.3 | 支持按 Agent / 目录筛选 | §7.3 筛选设计 | 操作筛选器验证 |
| AC-2.4 | 列表按时间倒序 | 默认 lastModified DESC | 检查列表顺序 |
| AC-3.1 | 详情按时间顺序排列消息 | 按文件行序/顶层 timestamp 排序 | 检查详情消息顺序 |
| AC-3.2 | 正确区分 user / assistant | message.role 过滤映射 | 检查消息角色标注 |
| AC-3.3 | 工具调用及结果正确展示 | §7.4 toolCall/toolResult 卡片渲染 | 检查工具调用展示 |
| AC-3.4 | 元数据行及 system 提示行不展示 | §6 各 Adapter 行类型过滤 | 检查无非对话内容 |
| AC-3.5 | 同一助手消息多内容块合并（Claude Code） | §6.1 按 message.id 分组合并 | 检查 Claude Code 会话详情 |
| AC-4.1 | `npx <包名>` 可启动 | §11 npm 包设计 + bin 入口 | 干净环境执行 npx |
| AC-4.2 | 启动后自动扫描展示 | §7.6 启动流程自动扫描 | 验证启动后列表自动加载 |

---

## 15. 假设与待确认项

### 15.1 假设

| # | 假设 | 依据 |
|---|------|------|
| A1 | 用户机器已安装 Node.js | npx 运行前提 |
| A2 | 界面形态为 Web UI（本地服务 + 浏览器） | requirement.md Q4 推荐方案 |
| A3 | 技术栈为 TypeScript + Node.js + React | requirement.md Q5 推荐方案 |
| A4 | npm 包名为 `agent-viewer` | requirement.md Q3 假设，待确认 |
| A5 | 单机会话数 < 10000 | requirement.md 假设4 |
| A6 | PI 目录名编码规则为 `--<path>--`（path 去前导分隔符，`/`/`\`/`:` → `-`） | 官方文档 session-format.md 确认 |
| A7 | Claude Code 解析规则基于本机真实样本复核（2026-12-11，482KB / 73 行）：行类型过滤为白名单制、assistant 行 `message.id` 重复（最多 1 id 拆 4 行）、user 行承载 `tool_result` 块、同一会话内 `cwd` 可能变化、展示行均含 `timestamp` | 本机实测样本复核（见修订记录） |
| A8 | Codex 格式遵循通用经验描述 | 任务线索（未实测） |
| A9 | v1 线性展示 PI 树结构会话（不还原分支） | 简化 v1 范围 |

### 15.2 待确认项（继承自 requirement.md）

| # | 问题 | 当前假设 | 本方案处理 |
|---|------|---------|-----------|
| Q1 | 是否纳入 Gemini CLI、OpenCode 等 | v1 仅 Claude Code、Codex、PI | §5.2 注册表预留扩展位 |
| Q2 | "Cloud"=Claude Code，"PI"=pi coding agent | 是 | 方案中使用此命名 |
| Q3 | npm 包名、版本、发布权限 | `agent-viewer`，需用户提供账号 | §11 设计待确认后执行 |
| Q4 | TUI 还是 Web UI | Web UI | 全方案以 Web UI 为基础 |
| Q5 | 技术栈 | TS + Node.js + React | §10 技术栈选型 |
| Q6 | 扫描范围可配置？默认忽略规则？ | 默认仅已知路径，可配置额外路径 | §8.1 范围限定；v1 先实现默认路径 |
| Q7 | 摘要提取策略 | 首条 user 消息前 100 字符 | §8.1 摘要提取 |
| Q8 | PI 目录名编码规则 | **已确认**：`--<path>--` | §6.3 详述 |

---

## 16. 实现优先级建议（供下游参考）

| 优先级 | 模块 | 说明 |
|--------|------|------|
| P0 | PiAdapter + LocalProvider | 本机有实测样本，可立即验证 |
| P0 | HTTP 服务 + 会话列表 API | 核心链路 |
| P0 | 前端会话列表页 + 筛选 | 核心交互 |
| P1 | 会话详情页 + 消息渲染 | 完整体验 |
| P1 | ClaudeCodeAdapter | 需真实样本验证 |
| P2 | CodexAdapter | 待实测，可降级处理 |
| P2 | npx 打包与发布 | 分发 |
| P3 | 性能优化（分页、缓存） | 大文件场景 |

---

## 17. 文档说明

- 本文档为产品方案设计，不涉及代码实现。
- 所有 Agent 会话格式描述基于 requirement.md 及本机实测 / 官方文档确认。
- PI 目录名编码规则（Q8）已从 pi coding agent 官方文档（`session-format.md`）确认，不再为待确认项。
- Codex CLI 格式仍为未验证假设，实现时需以真实样本校准。
- 本文档与 requirement.md 的验收标准保持一致，并补充了验收方式建议。
