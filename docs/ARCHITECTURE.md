# Architecture

Hush 静契 is a single-process local web product. There is no database, message broker, bundler binary or runtime network dependency.

## Process model

```text
Browser (React 18 SPA, built by Rollup)
   │  same-origin fetch + SSE
   ▼
Express server (server/index.mjs, 127.0.0.1:4317)
   ├─ security headers + same-origin/JSON mutation guard
   ├─ /api/* JSON endpoints + /api/stream SSE
   ├─ static dist/ (index.html, app.js, css, fonts, theme.js)
   ▼
Store engine (server/store.mjs)
   ├─ canonical JSON + Ed25519 sign/verify (node:crypto)
   ├─ contract envelope + snapshot fallback
   ├─ policy engine: curfew → active pass → grace → budget
   ├─ session timing, calm gate urges, keeper chat
   └─ atomic JSON writes to .data/
```

- `scripts/hush.mjs` is a zero-dependency deploy/control layer. It runs `npm install` / build when needed, spawns `server/index.mjs` detached with the log redirected to `.run/hush.log`, waits for `/api/health` + `/api/state`, records `.run/server.json`, and exposes `status` / `stop` / `logs` / `doctor` / `reset`. It avoids stdio pipes on purpose (works in locked-down Windows sandboxes).
- `mcp/server.mjs` is an optional stdio JSON-RPC 2.0 MCP server that only talks to the local HTTP API. `bin/hush.mjs` is its CLI equivalent.

## Data model (`.data/`)

| File | Purpose |
| --- | --- |
| `keeper-key.json` | Ed25519 key pair (PKCS#8 private / SPKI public PEM) + fingerprint. Created once, mode `0600` on POSIX. Never served (only public PEM is exposed). |
| `contract.json` | Envelope `{ alg, keyId, signedAt, payload, signature, hash }`. Signed over canonical JSON of the normalized payload. |
| `contract.snapshot.json` | Last valid envelope; used to keep enforcing known-good rules if `contract.json` is tampered with. |
| `state.json` | `{ version, seededAt, demo, intention, tasks, sessions, activeSession, passes, urges, messages }`. Atomic writes via temp file + rename. If unreadable, the file is preserved as `state.json.corrupt.<ts>` and a clean state is created. |

### Contract payload schema

`title`, `owner`, `dailyGoalMinutes` (15–480), `budgetMinutes` (5–240), `passMinutes` (5–30), `gracePasses` (0–8), `curfew { enabled, start, end }` (`HH:MM`), `focusWindows[]` (≤ 6, `{ id, label, start, end }`), `rules[]` (≤ 24, `{ id, name, host, kind: site|app, policy: restrict|allow, color }`).

Validation happens in `normalizeContract`; invalid `HH:MM` values raise `ContractError` (HTTP 400).

### Policy engine

`evaluateAccess(now)` computes today's stats from the real ledger (local date keys) and returns a decision in strict order:

1. `curfew` — inside enabled curfew range → denied, no consumption.
2. `active_pass` — a valid, unexpired, contract-bound signed pass exists → denied (finish the current one first).
3. `grace` — `gracePasses <= 0` or `passesUsedToday >= gracePasses` → denied.
4. `budget` — `grantedMinutesToday + passMinutes > budgetMinutes` → denied.
5. otherwise allowed.

Accepting a Calm Gate grant (or a keeper chat grant) creates an Ed25519-signed pass bound to the current contract hash; one grant consumes one grace and `passMinutes` of the daily budget. Resisting consumes nothing. Early return ends the pass but does not refund budget.

### Calm Gate flow

`POST /api/urges/evaluate` records an urge and a pre-verdict. `POST /api/urges/:id/decision` with `{accept:false}` marks `resisted`; with `{accept:true}` re-evaluates (race-safe against concurrent passes) and either signs a pass (`accepted`) or records `denied`. The 24-second breathing timer itself runs client-side; the server trusts the request after the UI ritual (stated explicitly in the security model: this is a voluntary pact, not a tamper-proof OS lock).

### Sessions

`POST /api/sessions/start` and `/api/sessions/action` (`pause`, `resume`, `drift`, `complete`, `abandon`). Elapsed time is `now - startedAt - pausedTotal` clamped to `plannedMinutes`; reads auto-finalize a due session. Focus time shown on Today includes live elapsed time of an active session.

## Frontend

- `src/store/AppContext.tsx` loads `/api/state`, subscribes to `/api/stream` SSE, polls as a safety net, tracks theme/sound preferences, toasts, modal state, and drift detection when the page becomes hidden.
- Pages: `TodayPage` (focus dial, policy card, tasks, decision feed, day ribbon), `ContractPage` (certificate, visual draft editing with diff against the signed envelope, stamp-sign animation, reset), `InsightsPage` (7-day stack chart, trigger ranking, 24h heat strip, filterable verdicts, recent sessions), `KeeperPage` (chat + inline pass cards + keeper profile), `FocusPage` (full-screen timer, ambience, drift overlay, completion seal).
- Components: `CalmGate` (breathing → naming → verdict), `VerifyModal` (re-read disk contract and show evidence), `FocusDial`, `PolicyCard`, `TaskList`, `DayRibbon`, `ShellNav`, `TopBar`, `Toast`, `Controls`, `Icons`, `Seal`.
- Styling: CSS custom properties in `base.css` (paper/ink/cinnabar/sage, light + dark tokens, motion) and layout/page rules in `app.css`. Responsive: side nav on desktop, top bar + bottom nav ≤ 1024 px, single-column mobile at 390 px.

## Build

`scripts/build.mjs` runs `scripts/typecheck.mjs` (TypeScript compiler API), transpiles `src/**/*.ts(x)` via `ts.transpileModule`, bundles with Rollup (`@rollup/plugin-node-resolve`, `commonjs`, `replace`), writes `dist/assets/app.js`, copies CSS, `index.html`, and `public/` (fonts, favicon, theme.js). No esbuild/Vite native binaries are required.

## Testing

- `server/store.test.mjs` — engine tests with injected clock and temp data dirs.
- `server/http.test.mjs` — Express app started on an ephemeral port; covers headers, CSRF/JSON guard, CRUD, signing/tamper, Calm Gate, reset, 404.
- `scripts/mcp.test.mjs` — MCP + CLI integration against an ephemeral server (uses file-backed stdio to avoid named pipes in restricted environments).
- `scripts/smoke.mjs` — non-destructive checks against a deployed instance.
- `scripts/verify_ui.py` — Playwright + real Chrome E2E covering desktop, mobile and narrow layouts, including an on-disk tamper/restore round-trip.
