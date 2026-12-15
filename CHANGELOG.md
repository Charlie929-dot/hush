# Changelog

## 1.0.0 — 2026-12-15

First independent public release of **Hush 静契** as a standalone, deployable product.

### Highlights

- Local-first focus pact: normalized JSON + Ed25519 signed contract, per-read verification, tamper detection with last-valid snapshot fallback.
- Calm Gate ritual: 24-second 4-4-6 paced breathing → name the urge → rule-bound keeper verdict (curfew → active pass → grace → budget) → signed pass or kind refusal. Resisting consumes nothing.
- Ed25519-signed passes bound to the contract hash; re-signing invalidates old passes; early return ends a pass (budget is not refunded).
- Full web workspace: Today, Contract (visual draft editing, diff bar, stamp signing, verification panel), Insights (real ledger charts, trigger ranking, 24-hour heat strip, filterable verdicts), Keeper chat with inline signed pass cards, immersive Focus mode with drift detection and Web Audio ambience (rain / space / ember, no audio files).
- Clean first run (no fabricated history) with a welcome keeper note; optional demo history via `reset --yes --demo` or `HUSH_SEED_DEMO=1`.
- One-command deploy & service control: `npm run deploy` / `node scripts/hush.mjs deploy --json` (installs deps, builds, starts detached, health-checks, prints JSON receipt) plus `status`, `logs`, `stop`, `restart`, `doctor`, `reset`.
- Optional read-only keeper MCP server (`mcp/server.mjs`, stdio JSON-RPC 2.0) and matching CLI (`bin/hush.mjs`); signing contracts and issuing passes stay human-only in the web UI.
- Security hardening: same-origin + JSON mutation guard (CSRF protection for the local service), strict CSP with external `/theme.js` bootstrap, `nosniff`/`DENY`/`no-referrer` headers, 128 KB body limit, JSON error responses, graceful shutdown, corrupt-state backup instead of silent loss.
- Testing: 24 automated tests (17 store engine + 5 HTTP integration + 2 MCP/CLI), 12-check smoke script, real-Chrome E2E script (`scripts/verify_ui.py`) with desktop/mobile flows and 38 verified screenshots.
- Docs: standalone README with one-sentence agent deploy, `AGENTS.md` operator playbook, `deploy.manifest.json`, `SECURITY.md`, architecture notes, curated WebP screenshots, MIT license, GitHub Actions CI.
