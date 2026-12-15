# AGENTS.md — Hush 静契协作与部署约定

本仓库是一个可独立部署的本地优先 Web 产品（Node.js ≥ 20 + Express + React 18 + TypeScript）。本文件给接手仓库的 Agent 使用。

## 用户一句话部署

当用户说「帮我部署这个 https://github.com/Charlie929-dot/hush」时，在目标机器上执行：

```bash
git clone https://github.com/Charlie929-dot/hush.git
cd hush
node scripts/hush.mjs deploy --json
```

（也可以 `npm run deploy`；首次安装依赖需要网络，其余完全离线。）

然后验证并汇报：

```bash
npm run doctor          # 退出码 0 表示 Node/依赖/构建/进程/健康/契约验签全部通过
npm run smoke           # 12 项非破坏冒烟检查，退出码 0 表示通过
```

把 `deploy --json` 回执里的 `url`（默认 `http://127.0.0.1:4317`）告诉用户即可直接使用。

### 部署注意

- 需要 Node.js ≥ 20 与 npm（首次 `npm install` 需要网络）。没有其他系统依赖。
- 默认只监听 `127.0.0.1:4317`，数据在仓库根目录 `.data/`；端口/数据目录可用 `--port`、`--data-dir` 或 `PORT`、`HUSH_DATA_DIR` 覆盖。
- 如果当前执行环境会在命令退出时回收后台子进程（某些沙箱 / IDE 托管终端），改用前台常驻：`npm start`（`dist/` 缺失时会自动构建），并放在一个保持打开的终端里。`npm run deploy` 在普通用户机器上是标准后台守护方式。
- 可用命令：`npm run deploy`（构建+重启）、`npm run status`、`npm run logs`、`npm run stop`、`npm run restart`、`npm run doctor`、`npm run reset -- --yes [--demo]`。
- 首次启动是干净的个人账本（不伪造历史）；想载入演示数据用于界面预览：`node scripts/hush.mjs reset --yes --demo`。
- 不要把 `.data/`、`.run/`、`dist/`、`node_modules/`、`screenshots/` 或任何日志提交进仓库；不要打印、复制或提交 `.data/keeper-key.json` 的私钥。
- 可选 MCP：`mcp/server.mjs` 是只读守约人工具集（`HUSH_URL` 指向本机服务）。它**不能**签署契约或签发通行证；这些必须由用户在网页中完成（契约页落印 + 静室 24 秒），不要在代码或文档里承诺 Agent 可以绕过。

## 修改仓库时的约定

- 技术栈：Node 20+、ESM、Express 4、React 18、TypeScript、自研构建（`scripts/build.mjs` = `tsc` 类型检查 + `tsc.transpileModule` + Rollup，无原生二进制依赖）。
- 验证顺序：`npm test`（24 项）→ `npm run typecheck` → `npm run build` → 启动实例后 `npm run smoke`；改动 UI 时再跑 `python scripts/verify_ui.py`（真实 Chrome，需要 Python + Playwright）。改动 UI 文案或布局后同步更新 `README.md` 与 `docs/screenshots/`（WebP）。
- 服务端引擎在 `server/store.mjs`（纯函数 + 文件持久化，可注入 `now` 与 `dataDir` 便于测试），HTTP 壳在 `server/index.mjs`（导出 `createHushApp` / `startServer` 供测试）。安全语义（规范化 JSON 签名、验签失败回退快照、通行证绑定契约哈希、宵禁→已有通行证→宽限→额度优先级）不得放宽。
- 状态变更 API 必须保持 `scripts/hush.mjs`、`src/lib/api.ts`、`mcp/server.mjs`、`bin/hush.mjs`、`scripts/smoke.mjs` 与 `README.md` API 表一致。
- 不要把产物提交进 Git（见 `.gitignore`）；不要引入 CDN、遥测、外部字体或运行时网络请求。
- 界面与用户文案以简体中文为主；保留晨/夜主题、桌面与移动端可用性、`prefers-reduced-motion` 降级；不要泄露绝对本机路径或个人信息。
- 版本记录写入 `CHANGELOG.md`，安全边界说明同步到 `SECURITY.md`。

## 快速索引

- `server/store.mjs`：契约 schema、Ed25519 签名/验签/快照回退、静室裁决、守约人对话、会话计时、任务/意图、种子/演示/重置。
- `server/index.mjs`：Express API、SSE、安全响应头、同源/JSON 守卫、静态资源、错误处理、优雅退出。
- `scripts/hush.mjs`：零依赖部署与控制脚本（不创建 stdio 管道，Windows 受限环境也可运行）。
- `src/`：React 单页应用（今日 / 契约 / 轨迹 / 守约人 / 专注模式 / 静室 / 验签弹层）。
- `scripts/verify_ui.py`：真实浏览器端到端验证（默认读取 `HUSH_URL`、`CHROME`、`HUSH_DATA_DIR`）。
