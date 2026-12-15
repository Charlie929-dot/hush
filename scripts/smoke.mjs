#!/usr/bin/env node
/**
 * Non-destructive deployment smoke test against a running Hush instance.
 * Usage: npm run smoke [-- --url http://127.0.0.1:4317] [--json]
 */
const args = process.argv.slice(2);
const urlIdx = args.indexOf('--url');
const BASE = (
  (urlIdx >= 0 ? args[urlIdx + 1] : null) ||
  process.env.HUSH_URL ||
  'http://127.0.0.1:4317'
).replace(/\/+$/, '');
const JSON_OUT = args.includes('--json');

const checks = [];
function check(name, ok, detail = '') {
  checks.push({ name, ok: Boolean(ok), detail });
  if (!JSON_OUT) console.log(`  ${ok ? '✓' : '✗'} ${name.padEnd(28)} ${detail}`);
}

async function req(pathname, { method = 'GET', body, headers = {}, raw = false } = {}) {
  const res = await fetch(BASE + pathname, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { res, data, text, raw };
}

async function main() {
  if (!JSON_OUT) console.log(`\n  Hush smoke · ${BASE}`);

  let health;
  try {
    health = await req('/api/health');
  } catch (err) {
    check('health reachable', false, err?.message || '连接失败');
    finish();
    return;
  }
  check('health reachable', health.res.ok && health.data?.service === 'hush' && health.data?.ok === true, `version ${health.data?.version}`);

  const state = await req('/api/state');
  const c = state.data?.contract;
  check(
    'contract signature valid',
    state.res.ok && c?.valid === true && c?.algorithm === 'Ed25519' && typeof c?.signature === 'string' && c.signature.length > 40,
    c ? `${c.hash?.slice(0, 12)}… · ${String(c.fingerprint || '').slice(0, 16)}…` : 'no contract'
  );
  check(
    'keeps private key local',
    Boolean(c?.publicKeyPem?.includes('BEGIN PUBLIC KEY')) && !JSON.stringify(state.data || {}).includes('PRIVATE KEY'),
    'state exposes public key only'
  );

  const verify = await req('/api/contract/verify', { method: 'POST', body: {} });
  check('disk contract verify', verify.res.ok && verify.data?.verify?.verified === true, verify.data?.verify?.error || 'verified');

  const index = await req('/');
  check(
    'frontend index served',
    index.res.ok && index.text.includes('Hush') && index.text.includes('/assets/app.js'),
    `HTTP ${index.res.status} · ${index.text.length} bytes`
  );
  const csp = index.res.headers.get('content-security-policy') || '';
  check(
    'security headers present',
    csp.includes("default-src 'self'") &&
      csp.includes("frame-ancestors 'none'") &&
      index.res.headers.get('x-content-type-options') === 'nosniff' &&
      index.res.headers.get('x-frame-options') === 'DENY',
    "CSP + nosniff + DENY"
  );
  const js = await req('/assets/app.js');
  check('frontend bundle served', js.res.ok && js.text.length > 100000, `${(js.text.length / 1024).toFixed(1)} KB`);
  const theme = await req('/theme.js');
  check('theme bootstrap served', theme.res.ok && theme.text.includes('hush-theme'), `HTTP ${theme.res.status}`);

  // Cross-origin protection: must be rejected and must not mutate state.
  const hashBefore = c?.hash;
  const evil = await req('/api/reset', {
    method: 'POST',
    body: {},
    headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
  });
  check('cross-origin write blocked', evil.res.status === 403, `HTTP ${evil.res.status}`);
  const afterEvil = await req('/api/state');
  check('blocked write left data intact', afterEvil.data?.contract?.hash === hashBefore, 'contract hash unchanged');

  // Temporary task round-trip (cleaned up afterwards).
  const created = await req('/api/tasks', { method: 'POST', body: { text: 'hush smoke test' } });
  const taskId = created.data?.task?.id;
  const patched = taskId ? await req(`/api/tasks/${encodeURIComponent(taskId)}`, { method: 'PATCH', body: { done: true } }) : null;
  const removed = taskId ? await req(`/api/tasks/${encodeURIComponent(taskId)}`, { method: 'DELETE' }) : null;
  check(
    'task write round-trip',
    created.res.ok && patched?.data?.task?.done === true && removed?.res.ok === true,
    taskId ? `task ${taskId}` : 'create failed'
  );

  const bad = await fetch(BASE + '/api/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{bad',
  }).catch(() => null);
  check('malformed JSON rejected', Boolean(bad && bad.status === 400), `HTTP ${bad?.status ?? 'n/a'}`);

  finish(health.data, c);
}

function finish(health, contract) {
  const failed = checks.filter((x) => !x.ok);
  const ok = failed.length === 0;
  if (JSON_OUT) {
    console.log(
      JSON.stringify(
        {
          ok,
          url: BASE,
          version: health?.version || null,
          contract: contract ? { valid: contract.valid, algorithm: contract.algorithm, hash: contract.hash, fingerprint: contract.fingerprint } : null,
          checks,
        },
        null,
        2
      )
    );
  } else {
    console.log(`\n  ${ok ? 'RESULT: OK' : 'RESULT: FAILED'} · ${checks.length - failed.length}/${checks.length} checks passed\n`);
  }
  process.exit(ok ? 0 : 1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
