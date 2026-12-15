# Security & Privacy

Hush 静契 is a local-first, single-user focus pact. This document states what the product does and does not protect, so the guarantees are not overstated.

## Data & secrets

- All runtime data lives in `.data/` (override with `HUSH_DATA_DIR`):
  - `keeper-key.json` — Ed25519 key pair generated on first start. The private key never leaves the local machine and is never committed (`.gitignore` excludes `.data/`).
  - `contract.json` / `contract.snapshot.json` — the signed contract envelope and the last valid snapshot.
  - `state.json` — tasks, intention, focus sessions, verdicts, passes and keeper chat messages.
- `.run/` holds the deploy script's PID/log files. `dist/`, `node_modules/` and `screenshots/` are also ignored.
- The `/api/state` response exposes only the public key (`publicKeyPem`, fingerprint), never the private key.
- No telemetry, analytics, CDN, remote fonts or outbound network requests at runtime. Fonts are bundled (OFL). Chinese typography uses locally installed Noto Serif/Sans SC with system fallbacks.
- On first creation, the key file is requested with mode `0600` on POSIX systems.

## Trust model & boundaries

- **Voluntary local tool, not tamper-proof parental control.** Anyone who controls the OS account or the repository directory can stop the server, edit `.data/`, replace `keeper-key.json`, or call the local API. Hush is designed for a person keeping a pact with themselves, not for preventing a determined local administrator.
- **Local-only network binding.** The server binds `127.0.0.1` by default. Setting `HOST=0.0.0.0` exposes the API and UI to the network **without authentication**; don't do it on untrusted networks.
- **Signed contract integrity.** The contract payload is normalized, signed as canonical JSON with Ed25519, and re-verified on every read. If `contract.json` is edited, truncation/tampering is detected and the last valid snapshot continues to be enforced. The verification panel reports the invalid state and the fields stored on disk.
- **Pass binding.** Signed passes contain `type`, `id`, `createdAt`, `expiresAt`, `minutes`, `contractHash`, `site` and `reason`. Re-signing the contract invalidates old passes. The signature is checked before a pass is treated as active.
- **Keeper chat is rule-bound.** Chat messages cannot modify the contract. Pass requests through chat or the Calm Gate go through the same policy engine: `curfew → active pass → grace count → budget`. There is no "chat unlocks without rules" path.
- **MCP boundary.** `mcp/server.mjs` exposes read-only status/contract/verify/activity tools plus task/intention helpers. It deliberately has no tool to sign contracts or issue passes; those require the web UI (contract stamp + 24-second Calm Gate ritual).
- **No OS-level enforcement.** Hush does not hook browser navigation, intercept app launches, or block system processes. The rule list is a contract record and conversation aid; actual focus-mode timing and drift detection happen in the web page. System-level enforcement would need a separate execution agent.
- **Example data.** First run is clean; demo history is opt-in (`reset --yes --demo` / `HUSH_SEED_DEMO=1`). Demo passes are real Ed25519-signed records but marked by the state's demo flag.

## Web security hardening

- State-changing `/api/*` requests are rejected when `Origin` does not match the request `Host`, or when `Sec-Fetch-Site` indicates a cross-site request. This prevents a malicious webpage from using form posts / CSRF against the local service.
- Requests with a body must use `Content-Type: application/json`; malformed JSON receives a JSON 400 (no stack traces or HTML error pages).
- Security headers: `Content-Security-Policy` (`default-src 'self'`, `script-src 'self'`, `frame-ancestors 'none'`, …), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy`.
- The only inline script from the original prototype (theme bootstrap) was moved to `/theme.js` so `script-src 'self'` needs no `unsafe-inline`. Inline style attributes remain allowed for React style props.
- Request bodies are limited to 128 KB. Errors do not leak the absolute data directory path (`/api/health` returns only its basename).
- No wildcard CORS headers are emitted.

## Reporting

Please open a private security advisory through GitHub (`Security → Report a vulnerability`) rather than a public issue for anything that could affect users' local data or keys. Include the affected version, reproduction steps, and impact.
