# Pitot Console

Pitot 的独立前端控制台，用于与官方前端并行部署：官方 UI 继续占用 `/`，本应用固定挂载在同源 `/console/`，共用 Pitot 后端 API、登录会话与 `/mcp` 入口。

当前仓库已从静态评审原型推进为可运行的 React 应用，实现了共享 Shell、六个核心页面与 Settings 管理页，并同时支持**真实数据模式（live）**和**未登录示例模式（preview）**。

## 技术栈

- React 19 + TypeScript 5.9 + Vite 8（Rolldown）
- TanStack Router（代码式路由，`basepath: "/console"`）
- TanStack Query（服务端状态与缓存）
- `@ag-ui/client`（Pitot Agent 的 AG-UI over SSE 会话）
- `@phosphor-icons/react`（图标）
- `i18next` + `react-i18next`（中文 / English）
- `react-markdown` + `remark-gfm`（Agent 消息渲染）
- Vitest + Testing Library（单元与组件测试）
- ESLint 9 + typescript-eslint + Prettier

## 目录结构

```text
pitot-console/
├─ src/
│  ├─ api/                 # Pitot REST / NDJSON / AG-UI 接口封装与类型
│  ├─ components/          # 图表、表格、弹层、状态与通用 UI
│  ├─ data/                # preview 模式示例数据
│  ├─ i18n/                # 中英文资源（resources.json + extra.ts）
│  ├─ lib/                 # Frame、Trace、告警表达式、格式化等纯逻辑
│  ├─ pages/               # 六个核心页面与 Settings 管理页
│  ├─ session/             # 登录态与全局时间范围
│  ├─ shell/               # Rail、TopBar、Command Palette、全局 Shell
│  ├─ styles/              # 设计 token 与页面样式
│  ├─ theme/               # 主题、强调色、密度
│  └─ router.tsx           # /console/ 路由树
├─ mockups/                # 首轮静态评审原型（保留，不参与构建）
├─ public/
├─ vite.config.ts
├─ vitest.config.ts
└─ README.md
```

## 本地开发

要求 Node.js >= 22、pnpm。

```bash
pnpm install
pnpm dev
# http://127.0.0.1:5173/console/
```

开发服务器会把以下同源路径代理到 Pitot，默认目标是 `http://127.0.0.1:7520`：

- `/api`
- `/mcp`
- `/oauth`
- `/.well-known`

指向其他 Pitot 实例时：

```bash
PITOT_DEV_TARGET=http://127.0.0.1:7520 pnpm dev
```

常用脚本：

```bash
pnpm typecheck     # TypeScript 检查（应用与 Node 配置）
pnpm lint          # ESLint
pnpm format:check  # Prettier 检查
pnpm test          # Vitest 单次运行
pnpm test:watch    # Vitest 监听
pnpm build         # typecheck + 生产构建到 dist/
pnpm preview       # 预览生产构建（默认 127.0.0.1:4173，同样代理 /api）
```

## 数据模式

应用启动时先读取 `/api/auth/status`，认证开启时再读取 `/api/auth/me`：

- **live**：已登录，或 Pitot 关闭了认证（`auth_enabled: false`）。所有页面请求真实 API，写操作按当前用户权限执行。
- **preview**：未登录（`/api/auth/me` 返回 401）。顶部展示预览提示条，页面使用 `src/data/demo.ts` 的示例数据，不会向后端写入。

所有 API 请求由 `src/api/client.ts` 统一发出，自动携带：

- `credentials: "same-origin"`
- `Pitot-Request: 1`（Pitot 的请求来源校验头）

`/api/queries/run` 支持普通 JSON 与 `Accept: application/x-ndjson` 流式结果。

### AI Agent 支持

Pitot 后端内置了可选 Agent 运行时，但**只有配置了模型 Provider 才会启用**：

- 配置 `PITOT_AI_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`（或 `_FILE`）
- 或 `PITOT_AI_PROVIDER=openai` + `OPENAI_API_KEY`（或 `_FILE`）
- 重启 Pitot 后，`/api/auth/status` 中的 `agent_available` 变为 `true`

相关后端入口：

- `/api/agent/runs`：AG-UI over SSE
- `/api/agent/threads`：会话列表、详情、重命名、删除
- `/mcp`：MCP（Streamable HTTP + OAuth）

前端对三种状态都有处理：

1. 未登录：可进入示例会话审查完整 Chat UI。
2. 已登录但 `agent_available: false`：显示未启用说明与配置方式。
3. 已登录且 Agent 可用：通过 `HttpAgent` 连接 `/api/agent/runs`，支持工具步骤、错误、停止、重试与会话历史。

## 页面与二级功能

1. **Dashboards** (`/console/dashboards`, `/console/dashboards/new`, `/console/dashboards/$dashboardId`)
   仪表盘列表、新建仪表盘（首面板查询预览）、详情页、时间范围与变量、自动刷新、周期对比、多面板渲染（时序、柱状、统计、文本、日志、服务拓扑等）、面板检查器（Chart / Data / Spec）、编辑布局（顺序、宽度、高度）、全屏、版本历史与恢复、重命名、导出 JSON、删除、复制副本。顶部与面板操作菜单覆盖复制链接、复制查询/面板 JSON、在 Explore 打开、在 AI Chat 中解释、复制/移除面板。
2. **Explore** (`/console/explore`)
   Query / Builder / SQL 三种模式、PitotQL 解析与格式化、运行面板、Schema 浏览器、异常维度对比、最近查询（点击即运行）、结果 Chart / Table / SQL / Problems 视图、CSV 导出、下钻到 Logs/Traces、保存到仪表盘。支持 URL 参数自动运行，便于 Dashboard / Logs / Traces 携带查询上下文跳转。
3. **Logs** (`/console/logs`)
   PitotQL 日志搜索、服务/级别/Trace/错误快速过滤、日志量分布、重复模式摘要（一键在 Explore 打开 `body_template` 聚合）、排序、展开行详情（属性、资源、Scope）、Trace 联动、保存搜索列表（应用/删除，最多 20 条）、CSV 导出。
4. **Traces** (`/console/traces`, `/console/traces/$traceId`)
   Trace ID / URL 入口、Waterfall / Flame / Critical Path 三种视图、Find 与 Keep 过滤（error / payments / slow）、折叠与隐藏计数、Span 详情、属性与事件、关联日志、打开 Logs / Explore；实时模式不展示无效的示例追踪入口。
5. **Alerts** (`/console/alerts`)
   告警摘要、规则表与历史表、规则新建/编辑/删除/启停、CEL 表达式与变量识别、百分比阈值误用提示、持续时间/冷却/重复间隔、邮件与 Webhook、试运行、Schema 提示与通知估算。
6. **Chat** (`/console/chat`, `/console/chat/$threadId`)
   真实 Agent 会话、工具步骤与证据展示、Markdown 消息、停止/重试、会话历史抽屉、逐条会话重命名/删除、复制会话链接、导出 Markdown、会话级重命名与删除；支持 `/chat?prompt=…` 预填问题。Agent 未启用时提供状态说明、示例会话与示例历史抽屉。

### Settings 与 Shell 二级功能

- **Settings** (`/console/settings`)：外观/主题/强调色/密度/语言、账户与角色、认证模式、AI Agent 状态、遥测接入端点、Authorization 头、Collector YAML 配置、接入令牌列表/创建（一次性展示完整令牌）/吊销确认、已连接 Agent 列表/断开确认，以及官方控制台入口。
- **Pinned Investigation**：在 Explore / Logs / Traces 的上下文条固定当前路径、查询参数与时间范围，Rail 侧栏可直接按固定时的状态重新打开；全局时间范围也会同步到 URL 的 `?range=`。
- **Command Palette**（`Ctrl/⌘ K`）：页面跳转、新建仪表盘/会话、当前链接复制、语言/主题切换，以及实时仪表盘、服务、Agent 会话和 32 位 Trace ID 直达。
- **页面级懒加载**：Dashboard、Explore、Logs、Traces、Alerts、Chat、Settings 均按路由动态加载，Chat 的 AG-UI/Markdown 依赖不会进入首屏。
- **多语言与主题**：语言在全应用同步并更新 `<html lang>`；主题支持 Light / Dark / System / High Contrast，强调色与密度持久化。

## 多语言与主题

- 语言：`zh` / `en`，切换后同步更新 `<html lang>`，持久化到 `localStorage`。
- 主题：Light / Dark / System / High Contrast。
- 强调色：teal / blue / violet / amber。
- 密度：comfortable / compact。
- 持久化键：`pitot.console.lang`、`pitot.console.theme`、`pitot.console.accent`、`pitot.console.density`。

## 同源 `/console/` 部署

构建产物固定以 `/console/` 为资源前缀，路由也以 `/console` 为 basepath：

```bash
pnpm build
# 输出到 dist/
```

核心原则：

- `/console/` 由静态文件服务器或 Nginx 直接提供，**绝不要把 `/console/*` 代理给 Pitot**；Pitot 的 SPA fallback 会返回官方 UI。
- `/api/`、`/mcp`、`/oauth/`、`/.well-known/` 仍代理到 Pitot。
- `/console/*` 的前端路由 fallback 到 `/console/index.html`。
- 官方 UI 继续保留在 `/`，无需修改 Pitot 自身路由。
- 必须同源部署，登录 Cookie 才能被 `/api/*` 请求携带。

当前独立部署域名和快速获取登录链接的方法见 [`docs/login-link.md`](docs/login-link.md)。

## 构建与拆包

Vite 8 使用 Rolldown，`vite.config.ts` 通过 `build.rolldownOptions.output.codeSplitting.groups` 将大依赖拆成长期缓存分组：

- `react`：`react` / `react-dom` / `scheduler`
- `tanstack`：TanStack Router 与 Query
- `i18n`：`i18next` / `react-i18next`
- `ag-ui`：`@ag-ui/*` 及其 `rxjs` / `zod` 依赖，仅在进入 Chat 时加载
- `markdown`：`react-markdown` / `remark-gfm` / micromark / mdast 依赖，仅在进入 Chat 时加载

页面路由本身使用 `React.lazy` + 路由 `loader` 预取。最近一次构建中：

- 最大单块 `ag-ui` 约 290 kB（gzip 65 kB）
- `react` 约 218 kB、主入口约 217 kB
- `markdown` 约 160 kB、`tanstack` 约 107 kB、`i18n` 约 57 kB
- 页面块最大为 `DashboardPage` 约 43 kB、`ChatPage` 约 33 kB

`pnpm preview` 与 `pnpm dev` 都把 `/api`、`/mcp`、`/oauth`、`/.well-known` 代理到 Pitot，便于验证生产构建与真实后端。

### Nginx 示例

把 `dist/` 内容放到站点根目录的 `console/` 子目录（例如 `/var/www/pitot/console/`），其余路径代理给 Pitot：

```nginx
server {
    listen 443 ssl http2;
    server_name pitot.example.com;

    root /var/www/pitot;

    location = /console {
        return 301 /console/;
    }

    location /console/ {
        try_files $uri $uri/ /console/index.html;
    }

    location /console/assets/ {
        try_files $uri =404;
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    location = /console/index.html {
        add_header Cache-Control "no-cache";
    }

    location /api/ {
        proxy_pass http://127.0.0.1:7520;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_buffering off;
    }

    location /mcp {
        proxy_pass http://127.0.0.1:7520;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_buffering off;
    }

    location /oauth/ {
        proxy_pass http://127.0.0.1:7520;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /.well-known/ {
        proxy_pass http://127.0.0.1:7520;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        proxy_pass http://127.0.0.1:7520;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
    }
}
```

说明：

- `proxy_buffering off` 用于 SSE / NDJSON 流式响应。
- 若使用 1Panel，可在现有 Pitot 反向代理站点中增加 `/console/` 的静态 location，或把 `dist/` 部署到静态子目录后由 OpenResty 托管；不要改 `/opt/1panel/` 的生成物。
- 生产环境建议补充安全响应头：`X-Content-Type-Options: nosniff`、`Referrer-Policy: strict-origin-when-cross-origin`、`X-Frame-Options: SAMEORIGIN`，以及符合实际资源策略的 CSP。

## 接口范围

前端消费的 Pitot API 主要位于：

- `/api/auth/status`、`/api/auth/me`、`/api/auth/logout`
- `/api/dashboards`、`/api/dashboards/:id`、版本与恢复、`PATCH` 面板操作
- `/api/queries/run`（含 NDJSON 流式）
- `/api/pitotql/parse`、`/api/pitotql/format`、`/api/pitotql/reference`、`/api/pitotql/complete`
- `/api/telemetry/schema`
- `/api/traces/:id`
- `/api/alerting/rules`、`/api/alerting/alerts`、`/api/alerting/summary`、`/api/alerting/email`、试运行
- `/api/settings/ingest`、`/api/settings/ingest/tokens`、令牌创建/吊销、`/api/auth/oauth/connections`
- `/api/agent/runs`、`/api/agent/threads*`

接口类型集中在 `src/api/types.ts`，与 Pitot 上游契约保持同步；上游 API 仍可能随版本演进，升级 Pitot 时需复核。

PitotQL 当前语法为 `source [where filters] | measures [by fields] [every bucket] [sort key] [limit n]`；`/api/pitotql/parse` 的 `source` 参数仅用于 Logs/Traces 过滤栏，Explore 整句查询不应传 `source`。前端默认查询与 Builder 格式化均按此契约生成。

## 验证状态

当前仓库内已验证：

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm build
```

其中测试覆盖 Frame 列主序转换、Trace 树/关键路径/火焰图（含父环终止）、告警 CEL 变量与百分比误用检测、格式化精度、i18n 键对称、柱状图小数刻度、接入配置生成、固定调查持久化、日志保存搜索以及 PitotQL Builder 语法。

无头浏览器回归结果：

- 开发模式（preview）：37 项检查通过，覆盖路由、Dashboard 菜单、Explore 跳转、Logs 保存搜索/重复模式跳转、Settings 语言切换、Command Palette、Chat 示例历史、Trace 三视图、390px 移动端无横向溢出；0 页面错误、0 控制台错误。
- 生产构建（`pnpm preview`）：11 项检查通过，确认 `ag-ui`/`markdown` 仅在 Chat 加载且所有资源返回 2xx/3xx。
- 真实管理员会话只读联调：45 项检查通过，覆盖 3 个真实仪表盘（首仪表盘 15 个面板：13 ok / 2 empty）、Explore Parse/Format/Query Run、Logs 实时过滤、Trace Detail、Alerts、Settings 接入/令牌/已连接 Agent、Chat Agent 未启用状态与 Command Palette；0 API 失败、0 页面错误。

未覆盖与限制：

- 当前实例 `agent_available: false`，未配置 AI Provider，因此真实 AG-UI SSE 运行、会话创建/重命名/删除无法端到端验证；后端未启用 Agent 时 `/api/agent/threads` 会回退到官方 SPA HTML，前端在 `agentAvailable=false` 时已阻止该请求。
- 真实联调只执行只读操作，未创建/吊销令牌、未创建/删除仪表盘、未修改告警规则，以免改动运行中的实例数据。
- 尚未在生产 HTTPS 域名与 Nginx 同源反代环境下验证 `/console/` 部署与登录 Cookie 行为。

## 静态原型

`mockups/` 保留了首轮评审用的纯静态 HTML/CSS/JS 原型（含六个页面和截图），用于对照设计方向；生产实现以 `src/` 为准。可在本地直接打开 `mockups/index.html` 或：

```bash
cd mockups
python3 -m http.server 18765 --bind 127.0.0.1
```
