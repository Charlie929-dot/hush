# Hush 静契

> **把专注，交给提前做好的决定。**
>
> Hush 静契是一个**本地优先、可直接部署使用**的专注契约产品：规则写在由本机 Ed25519 守约人密钥签署的契约里；想破例时，先去「静室（Calm Gate）」呼吸 24 秒、说清冲动，再由守约人依据已签署的契约与今日真实用量给出裁决。准予时签发一张绑定契约哈希的限时签名通行证；被婉拒时不消耗任何额度；主动放下会留下记录。**聊天不能修改契约，也不能绕过静室与规则。**

![今日 · 晨](docs/screenshots/today-light.webp)

## 一句话部署

把这句话直接发给你的 Personal Agent（Claude Code / Codex / Cursor / Antigravity / DeepSeek Harness / OpenClaw 等）：

> 帮我部署这个 https://github.com/Charlie929-dot/hush

Agent 只需要执行三步（**首次安装依赖需要网络，运行与交互完全离线**）：

```bash
git clone https://github.com/Charlie929-dot/hush.git
cd hush
npm run deploy
```

`npm run deploy` 会自动完成：检查 Node 版本 → 首次安装依赖（`npm install --include=dev --ignore-scripts`）→ 类型检查与前端构建（Rollup）→ 后台启动服务 → 健康检查 → 首次生成守约人密钥与默认已签署契约 → 打印访问地址与结构化回执。

- 默认地址：**http://127.0.0.1:4317**（只监听本机回环地址）
- 数据目录：项目根目录下的 `.data/`（运行态自动生成，已被 `.gitignore` 忽略）
- 需要 **Node.js ≥ 20** 与 npm；不需要 Python、数据库、Docker 或任何全局依赖

### Agent / 自动化友好命令

```bash
node scripts/hush.mjs deploy --json          # 部署/更新并启动，输出纯 JSON 回执
npm run status                               # 查看运行状态
npm run doctor                               # 逐项体检（Node/依赖/构建/进程/健康/契约验签）
npm run smoke                                # 对运行中的实例做 12 项非破坏冒烟校验
npm run logs                                 # 查看后台日志尾部（默认 80 行）
npm run stop                                 # 停止后台服务
npm run restart                              # 重新构建并重启（等价于 npm run deploy）
node scripts/hush.mjs reset --yes            # 清空本地记录并恢复默认契约（保留密钥）
node scripts/hush.mjs reset --yes --demo     # 清空并载入演示数据（适合看界面与截图）
```

`deploy --json` 回执示例（字段稳定，便于 Agent 解析）：

```json
{
  "ok": true,
  "deployed": true,
  "product": "Hush 静契",
  "version": "1.0.0",
  "url": "http://127.0.0.1:4317",
  "healthUrl": "http://127.0.0.1:4317/api/health",
  "pid": 12345,
  "host": "127.0.0.1",
  "port": 4317,
  "dataDir": "/absolute/path/to/hush/.data",
  "logFile": "/path/to/hush/.run/hush.log",
  "contract": {
    "valid": true,
    "algorithm": "Ed25519",
    "hash": "…",
    "fingerprint": "…"
  }
}
```

可选项：`--port 4320`、`--host 127.0.0.1`、`--data-dir /path/to/data`、`--no-build`、`--skip-install`；也可用环境变量 `PORT`、`HOST`、`HUSH_DATA_DIR`。

> 如果部署环境会在命令结束时回收子进程（例如某些沙箱或 IDE 托管终端），请改用前台常驻：`npm start`（或 `node server/index.mjs`），放在一个保持打开的终端/进程中运行。`npm start` 在 `dist/` 缺失时会自动构建一次。

### 手动方式（开发 / 查看日志）

```bash
npm install --ignore-scripts
npm run build
npm start                 # 前台运行，默认 http://127.0.0.1:4317
# 或一条龙：npm run preview
```

也可以在浏览器直接打开 `http://127.0.0.1:4317`；首次启动会自动生成：

- `.data/keeper-key.json`：Ed25519 守约人密钥对（私钥永不入库）
- `.data/contract.json` 与 `.data/contract.snapshot.json`：默认已签署契约与有效快照
- `.data/state.json`：个人的任务、专注、裁决、通行证与对话记录（首次启动是干净的，不伪造历史）

---

## 界面

**桌面（晨 / 夜）**

| 今日 | 契约 |
| --- | --- |
| ![今日](docs/screenshots/today-light.webp) | ![契约](docs/screenshots/contract-light.webp) |

| 轨迹 | 守约人签发签名通行证 |
| --- | --- |
| ![轨迹](docs/screenshots/insights-light.webp) | ![守约人](docs/screenshots/keeper-pass.webp) |

**静室 Calm Gate（24 秒呼吸 → 看见冲动 → 守约人裁决）**

| 呼吸 | 准予放行 | 婉拒（宽限用完） |
| --- | --- | --- |
| ![静室呼吸](docs/screenshots/calm-breathe.webp) | ![准予](docs/screenshots/calm-granted.webp) | ![婉拒](docs/screenshots/calm-denied.webp) |

**专注模式 / 可验证的契约**

| 专注倒计时 | 切出后欢迎回来 | 草稿编辑 → 落印签署 |
| --- | --- | --- |
| ![专注](docs/screenshots/focus-running.webp) | ![分心记录](docs/screenshots/focus-drift.webp) | ![契约草稿](docs/screenshots/contract-draft.webp) |

| 篡改检测 | 夜间首页 |
| --- | --- |
| ![篡改检测](docs/screenshots/verify-tampered.webp) | ![夜间](docs/screenshots/today-dark.webp) |

**移动端（390 × 844）**

| 今日 | 静室 | 专注 |
| --- | --- | --- |
| ![移动今日](docs/screenshots/mobile-home.webp) | ![移动静室](docs/screenshots/mobile-calm.webp) | ![移动专注](docs/screenshots/mobile-focus.webp) |

> 界面截图使用「演示数据」（`reset --demo`）拍摄；真实首次启动是干净的个人账本。

---

## 产品定位与设计取舍

Hush 静契的签名契约与守约人语义受 AgentLock 项目启发，但作为独立产品重新设计并只保留**可运行、可验证、可日常使用**的核心闭环：

| 维度 | 原版 AgentLock | Hush 静契 |
| --- | --- | --- |
| 形态 | Windows 托盘 + WebView2 + 浏览器扩展 + Python/.NET 混合 | 一个可在 Windows / macOS / Linux 直接运行的本地 Web 产品：Node.js + Express + React 18 + TypeScript |
| 视觉 | 山谷猫头鹰、白色卡片 | 东方契约手账：暖纸底、朱砂印章、衬线标题 + 拉丁斜体、晨 / 夜双主题、桌面侧栏 + 移动端底部导航 |
| 契约编辑 | 助手经 MCP 改配置，用户等待同步 | 契约页可视化草稿编辑（额度步进、时段、入口清单、策略）、实时 diff、悬浮变更栏、确认弹窗与落印动画 |
| 破例流程 | 聊天 / 应急申请，60 秒无响应自动放行 | **静室 Calm Gate**：24 秒 4-4-6 呼吸 → 选触发词与留言 → 守约人按契约裁决 → 领受签名通行证 / 被婉拒 / 主动放下 |
| 洞察 | 统计预览与守护快照 | 由真实事件账本驱动的轨迹页：近 7 天堆叠柱状图、冲动排行、24 小时脆弱时刻、可筛选裁决记录、自动洞察 |
| 专注 | 浏览器本机计时器 | 沉浸式全屏专注：呼吸光环、暂停/继续、切出即记录分心并欢迎回来、完成落印；时长由服务端按真实时间累计 |
| 环境声 | 合成环境音 | 零音频文件的 Web Audio 实时合成：雨 / 深空 / 炉火，可切换与调音量 |
| 边界 | 系统级进程拦截、扩展、远程通道 | 明确不做系统级强制拦截；聚焦契约、裁决仪式、可验证性与一键部署，安全边界透明诚实 |

原版中未在 Hush 实现的系统级能力（Windows 前台进程监控与全屏遮罩、浏览器扩展导航拦截、远程中继/MCP 管理密钥）**没有冒充已实现**。Hush 的契约、签名与裁决 API 结构清晰，后续如需接入系统执行端可直接复用。

### 最引以为豪的特色：静室 Calm Gate + 可验证的签名裁决

1. **入口**：今日页「静室 · 想歇一会儿」、专注模式「离开」、守约人页「进入静室 / 去静室坐 24 秒」，或在守约人对话里提出放行。
2. **息 · 24 秒呼吸**：真实计时的 4-4-6 节奏（吸气 4 秒 / 屏息 2 秒 / 呼气 6 秒 × 2 轮），圆环随呼吸缩放、进度弧与剩余秒数同步；可随时离开。
3. **名 · 看见冲动**：必须从 6 个真实触发词中选一个（想看视频 / 想刷一下 / 卡住了想逃 / 累了想歇 / 想回复消息 / 说不清），可以留一句话给十分钟后的自己。
4. **裁 · 守约人裁决**：服务端读取此刻真实时间 + 已签署契约 + 今日真实用量，按固定优先级裁决：
   `宵禁 → 已有生效通行证 → 宽限次数 → 放行额度`。
   - **准予**：展示额度与宽限变化；点击「领受通行证」才真正用 Ed25519 私钥签名生成通行证（绑定当前契约哈希），顶部出现倒计时胶囊，可随时「归还」；点「还是算了，回去专注」记为主动放下，不消耗额度。
   - **婉拒**：说明原因（宵禁 / 已有通行证 / 宽限用完 / 额度不足）与下一次机会，不消耗额度，并真实写入轨迹。
   - 来自专注模式的请求若被准予，会按真实专注时长收尾这一轮并签发通行证；被婉拒或放下则留在专注模式继续。
5. **沉淀**：每次裁决写入本机账本，在今日页「最近裁决」与轨迹页「裁决记录 / 冲动画像 / 脆弱时刻」中立即可见；守约人对话中的申请走同一套规则并签发真通行证。

**契约语义（明确、可测试）**：每次领受通行证消耗 1 次宽限与 `passMinutes` 分钟当日额度，**提前归还不返还额度**；新契约落印会立即使旧契约下的通行证失效；一天结束后额度与宽限自然重置（不累计）。

### 可验证的契约引擎

- 首次启动生成 Ed25519 密钥对，保存在 `.data/keeper-key.json`（不入库）；公钥指纹为 SPKI DER 的 SHA-256。
- 契约规范化为固定 schema 后按**规范化 JSON** 签名；`contract.json` 保存内容、签名、哈希与签署时间；每次读取都会重新验签。
- 任何对 `contract.json` 的手工改动（例如把 `budgetMinutes` 改成 999）都会被验签面板当场识别，界面与侧栏转为「契约验签异常」，并**继续按上一次有效签署的快照执行**；可打开验签面板查看差异字段、签名与公钥 PEM。
- 通行证签名绑定 `type / id / createdAt / expiresAt / minutes / contractHash / site / reason`；契约重新签署后旧通行证自动失效（invalidated）。
- 守约人聊天不是万能钥匙：它同样受宵禁、宽限与额度约束（可测：连续申请会依次因「已有生效通行证 / 宽限用完 / 额度不足 / 宵禁」被拒）。
- 本机密钥形态适合个人自用；若需更强的防本机账户篡改边界，可把签名动作移到另一台设备或远程守约人，API 与数据结构无需改变。

---

## 功能地图

- **今日**：时段问候、可编辑「今天最要紧的一件事」、专注环（15/25/45/60 分钟、环境声、开始/回到专注/暂停/离开）、此刻的约定（状态、下一时段边界、额度条、宽限圆点、受限入口）、今日事、最近裁决、0–24 时今日轨迹带。
- **契约**：已签署证书（印章、签名时间、哈希、指纹、验签入口、篡改异常态）、额度与宽限、节奏与宵禁、专注时段清单、需通行证/始终允许入口清单（可增删改）、草稿 diff 与悬浮变更栏、确认签署 → 落印动画、验签面板、重置本地数据。
- **轨迹**：4 个真实指标卡（近 7 天专注、连续天数、动摇被放下比例、签名通行证数）、近 7 天专注/放行堆叠柱状图、冲动类型排行、24 小时热条与峰值、自动洞察句、可筛选裁决记录（全部 / 签名放行 / 主动放下 / 契约婉拒）、最近专注记录。
- **守约人**：规则驱动的本地对话（状态查询、契约摘要、放行申请并匹配站点签发通行证、情绪支持建议静室、宵禁/额度说明）、消息内嵌签名通行证卡（倒计时、站点、签名摘要、提前归还）、快捷提问、守约人档案与能力边界。
- **专注模式**（`/focus`）：全屏沉浸、倒计时环、暂停/继续、环境声切换、离开入口；页面不可见自动记为分心，切回弹出「欢迎回来」；完成或提前收尾按真实秒数入账。
- **全局**：晨 / 夜主题（记忆偏好）、SSE 多标签实时同步、Toast、键盘 Enter 发送 / Shift+Enter 换行、Esc 关闭弹层、`prefers-reduced-motion` 降级、响应式（桌面侧栏 / ≤1024px 顶部栏 + 底部导航 / 390px 移动宽度完整可用）。

---

## 守约人 MCP（可选，只读安全边界）

仓库自带一个零依赖的 stdio JSON-RPC 2.0 MCP Server（`mcp/server.mjs`）与等价 CLI（`bin/hush.mjs`），方便 Personal Agent 在部署后查询状态。把下面配置加入支持 MCP 的客户端（把路径替换为你的实际部署目录）：

```json
{
  "mcpServers": {
    "hush-keeper": {
      "command": "node",
      "args": ["/absolute/path/to/hush/mcp/server.mjs"],
      "env": { "HUSH_URL": "http://127.0.0.1:4317" }
    }
  }
}
```

| 工具 | 作用 |
| --- | --- |
| `hush_status` | 契约验签态、今日专注与额度、此刻判定、生效通行证、进行中的专注、任务与意图 |
| `hush_get_contract` | 完整已签署契约（载荷、签名、哈希、指纹、公钥 PEM、规则清单） |
| `hush_verify_contract` | 重新读取磁盘契约验签，返回是否有效与防篡改状态 |
| `hush_recent_activity` | 最近裁决、通行证、专注记录与对话摘要（可传 `limit` 1–50） |
| `hush_add_task` | 向「今日事」添加一件小事 |
| `hush_set_intention` | 设置/清空「今天最要紧的一件事」 |

**安全边界**：MCP 不能修改契约，也不能签发通行证——签署契约与领受通行证必须由本人在网页中完成（契约页落印 + 静室 24 秒）。这样 Personal Agent 可以帮你查看状态、记录任务，却无法替你绕过你自己定下的约定。

等价 CLI（同样只调用本机 API）：

```bash
node bin/hush.mjs status [--json]
node bin/hush.mjs verify
node bin/hush.mjs contract [--json]
node bin/hush.mjs audit [--limit 30]
node bin/hush.mjs task list | add <text> | done <id> | undone <id> | rm <id>
node bin/hush.mjs intention <text>
```

---

## 验证与测试

在仓库根目录执行：

```bash
npm test            # 24 项自动化测试（17 引擎 + 5 HTTP + 2 MCP）
npm run typecheck   # TypeScript 类型检查
npm run build       # 生产构建（typecheck + Rollup → dist/）
npm run smoke       # 对运行中的实例做 12 项非破坏冒烟检查
python scripts/verify_ui.py   # 可选：真实 Chrome/Chromium 端到端验证与截图（需要 Python + Playwright）
```

- `server/store.test.mjs`（17 项）：默认契约签名、首次启动干净状态、篡改检测与快照回退、重签与旧通行证失效、连续静室放行耗尽额度/宽限、宵禁拒绝、主动放下不扣额度、守约人对话签发真通行证与宵禁拒绝、契约问答、会话暂停/继续/分心/自动完成、规范化 JSON、任务与意图、重置与演示数据、损坏状态文件备份、契约 schema 归一化。
- `server/http.test.mjs`（5 项）：健康检查与安全响应头、跨站与非 JSON 请求拦截、任务 CRUD、契约签署/验签/磁盘篡改回退、静室 HTTP 全链路与干净/演示重置、API 404。
- `scripts/mcp.test.mjs`（2 项）：MCP 协议初始化、工具清单、状态/契约/验签/任务/轨迹调用、CLI 状态调用、服务不可达时的友好错误。
- `scripts/smoke.mjs`（12 项）：健康、契约签名、私钥不外泄、磁盘验签、静态页面/包/主题脚本、安全头、跨站写入拦截、任务写入回环、坏 JSON 拒绝。
- `scripts/verify_ui.py`：在真实 Chrome 中走通桌面与移动端全部主流程（静室准予与婉拒、守约人签名通行证、契约编辑 → 签署 → 验签 → 磁盘篡改检测 → 恢复、专注暂停/分心/完成、移动端与窄屏布局），实时校验控制台零 error/warning、零失败请求、无横向溢出、关键元素在视口内；生成的截图保存在 `screenshots/`（已忽略，不随仓库分发），脚本最后会把实例重置为干净状态。

**1.0.0 发布与部署验证记录**（Windows 11、Node v24.13.0、npm 11.19.1、真实 Chrome 158）：

- 自动化测试：24 / 24 通过（17 + 5 + 2）
- 构建：typecheck ✓，bundle 约 341 KB JS + 129 KB CSS
- 真实浏览器端到端：38 张验证截图，`issues: 0`，`console/log entries: 0`，`RESULT: OK`
- 部署：从 GitHub 全新克隆 → `npm run deploy` → 健康检查、`npm run doctor`、`npm run smoke`（12/12）全部通过

---

## 项目结构

```text
.
├─ README.md / AGENTS.md / SECURITY.md / CHANGELOG.md / LICENSE
├─ deploy.manifest.json          # 机器可读的部署与验证清单（给 Agent 用）
├─ package.json / package-lock.json / tsconfig.json / index.html
├─ server/
│  ├─ index.mjs                  # Express API + SSE + 静态资源 + 安全头/同源守卫（默认 :4317）
│  ├─ store.mjs                  # 契约 schema、Ed25519 签名/验签/回退、额度/宽限/宵禁裁决、静室、守约人对话、持久化
│  ├─ store.test.mjs             # 17 项引擎测试
│  └─ http.test.mjs              # 5 项 HTTP 集成测试
├─ src/
│  ├─ App.tsx / main.tsx
│  ├─ store/AppContext.tsx       # 状态、SSE、主题、环境声、Toast、弹层、分心检测
│  ├─ components/                # FocusDial, PolicyCard, TaskList, DayRibbon, CalmGate, VerifyModal, ShellNav, TopBar, Toast, Controls, Icons, Seal
│  ├─ pages/                     # TodayPage, ContractPage, InsightsPage, KeeperPage, FocusPage
│  ├─ lib/                       # types, api, time, live, audio, reveal
│  └─ styles/                    # base.css（令牌/原子/动效）+ app.css（布局/页面/遮罩/响应式）
├─ scripts/
│  ├─ build.mjs / typecheck.mjs / ensure-dist.mjs
│  ├─ hush.mjs                   # 一键部署与服务控制（deploy/status/stop/logs/doctor/reset，零第三方依赖）
│  ├─ smoke.mjs                  # 部署冒烟检查
│  ├─ mcp.test.mjs               # MCP + CLI 集成测试
│  └─ verify_ui.py               # 真实 Chrome 端到端验证与截图脚本
├─ mcp/server.mjs                # 只读 MCP Server（stdio JSON-RPC 2.0）
├─ bin/hush.mjs                  # 与本机 API 等价的 CLI
├─ public/                       # favicon、theme.js、Fraunces / Manrope woff2 + OFL 许可
├─ docs/screenshots/             # README 展示图（WebP）
└─ .data/ .run/ dist/ node_modules/ screenshots/   # 运行态/构建产物，全部已被 .gitignore 忽略
```

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `4317` | 监听端口（`deploy --port` 优先） |
| `HOST` | `127.0.0.1` | 监听地址；默认仅本机。改成 `0.0.0.0` 会暴露到局域网且没有登录鉴权，不建议 |
| `HUSH_DATA_DIR` | `<repo>/.data` | 运行态数据目录 |
| `HUSH_URL` | `http://127.0.0.1:4317` | `smoke.mjs` / `bin/hush.mjs` / `mcp/server.mjs` / `verify_ui.py` 连接的服务地址 |
| `HUSH_SEED_DEMO` | 未设置 | 设为 `1` 时，**首次**启动会载入演示数据（已有数据不受影响） |

### HTTP API 摘要（全部仅本机）

| 方法 | 路径 | 作用 |
| --- | --- | --- |
| GET | `/api/health` | 健康检查（服务名、版本、数据目录名、时间） |
| GET | `/api/state` | 当前完整状态（契约验签态、今日统计、策略、会话、通行证、裁决、消息、任务等） |
| GET | `/api/stream` | SSE，任意变更后通知客户端刷新 |
| POST | `/api/contract` | 规范化并签署新契约（旧通行证失效） |
| POST | `/api/contract/verify` | 重新读取磁盘契约并验签，返回详细证据与差异 |
| POST | `/api/urges/evaluate` | 静室裁决预检并记录（准予/婉拒 + 原因 + 数据） |
| POST | `/api/urges/:id/decision` | 接受（签发签名通行证）或主动放下（不扣额度） |
| POST | `/api/sessions/start` / `/api/sessions/action` | 开始、暂停/继续、分心、完成、提前收尾（真实时间累计） |
| POST | `/api/passes/:id/end` | 提前归还通行证 |
| POST | `/api/keeper/chat` | 守约人对话（基于契约与真实用量，可能签发通行证） |
| POST/PATCH/DELETE | `/api/tasks`、`/api/intention` | 今日事与今日一事 |
| POST | `/api/reset` | 恢复默认契约与数据；`{"demo": true}` 载入演示数据 |

---

## 安全、隐私与边界

- **本地优先**：服务默认只监听 `127.0.0.1`；没有遥测、没有 CDN、运行时零外部网络请求；字体随仓库分发（OFL 许可），中文使用系统思源宋体/黑体并回退宋体/微软雅黑。
- **私钥不入库**：守约人私钥只保存在本机 `.data/keeper-key.json`；`.gitignore` 忽略 `.data/`、`.run/`、`dist/`、`node_modules/`、`screenshots/` 与日志；公开 API 只返回公钥 PEM。
- **浏览器侧防护**：所有状态变更接口拒绝跨站 `Origin`/`Sec-Fetch-Site` 请求，并要求请求体为 `application/json`（防止恶意网页通过表单/CSRF 改动本机数据）；页面启用 CSP、`X-Frame-Options: DENY`、`nosniff`、`Referrer-Policy: no-referrer` 等安全响应头；主题启动脚本外置，无需内联脚本权限。
- **诚实的能力边界**：Hush 是本地自愿使用的专注契约与仪式工具，**不是防本机管理员的强制管控软件**——本机管理员仍可停止服务或修改 `.data/`，守约人私钥默认也在本机；它不会拦截系统进程或浏览器导航（需要这类能力可自行接入系统执行端）。它的价值在于把「要不要破例」从一秒钟的冲动，变成一个**有成本、可追溯、由已签署规则而非情绪决定的 24 秒过程**。
- **数据归属**：重置本地数据（`npm run reset -- --yes` 或界面「契约 → 重置本地数据」）会清空记录并恢复默认契约，守约人密钥保留；删除 `.data/` 后重启会连密钥一起重新生成（旧的签名通行证/契约签名随之失效）。

更多安全说明见 [SECURITY.md](SECURITY.md)，Agent 协作约定见 [AGENTS.md](AGENTS.md)。

## License

[MIT](LICENSE)
