import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, defaultContractPayload } from './store.mjs';
import { createHushApp } from './index.mjs';

async function withServer(fn, { now, seedDemo = false } = {}) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-http-'));
  const store = createStore({ dataDir, now: now ? () => now.t : undefined, seedDemo });
  const app = createHushApp({ store });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    await fn({ base, store, dataDir, app });
  } finally {
    app.locals.closeStreams?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

async function jsonReq(base, pathname, { method = 'GET', body, headers = {} } = {}) {
  const res = await fetch(base + pathname, {
    method,
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  return { res, data, text };
}

test('health, state and security headers', async () => {
  const now = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  await withServer(async ({ base }) => {
    const health = await jsonReq(base, '/api/health');
    assert.equal(health.res.status, 200);
    assert.equal(health.data.ok, true);
    assert.equal(health.data.service, 'hush');
    assert.match(health.data.version, /^\d+\.\d+\.\d+/);
    assert.equal(health.res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(health.res.headers.get('x-frame-options'), 'DENY');
    assert.match(health.res.headers.get('content-security-policy'), /default-src 'self'/);
    assert.match(health.res.headers.get('content-security-policy'), /frame-ancestors 'none'/);

    const state = await jsonReq(base, '/api/state');
    assert.equal(state.res.status, 200);
    assert.equal(state.data.contract.valid, true);
    assert.equal(state.data.contract.algorithm, 'Ed25519');
    assert.equal(state.data.contract.payload.budgetMinutes, 30);
    assert.equal(state.data.sessions.length, 0);
    assert.equal(state.data.messages.length, 1);
  }, { now });
});

test('mutations reject cross-origin requests and non-JSON bodies', async () => {
  const now = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  await withServer(async ({ base, store }) => {
    const before = store.getState().contract.hash;
    // A foreign page trying to reset the local service.
    const evil = await jsonReq(base, '/api/reset', {
      method: 'POST',
      body: {},
      headers: { Origin: 'https://evil.example', 'Sec-Fetch-Site': 'cross-site' },
    });
    assert.equal(evil.res.status, 403);
    assert.match(evil.data.error, /拒绝/);
    assert.equal(store.getState().contract.hash, before);

    // Foreign form-style POST (no JSON content type) is rejected even without Origin.
    const form = await fetch(base + '/api/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'demo=true',
    });
    assert.equal(form.status, 415);
    assert.equal(store.getState().contract.hash, before);

    // Same-origin browser request is allowed.
    const sameOrigin = await jsonReq(base, '/api/intention', {
      method: 'POST',
      body: { text: '写一封信' },
      headers: { Origin: base, 'Sec-Fetch-Site': 'same-origin' },
    });
    assert.equal(sameOrigin.res.status, 200);
    assert.equal(sameOrigin.data.intention, '写一封信');

    // Non-browser agent request (no Origin) is allowed.
    const agent = await jsonReq(base, '/api/tasks', { method: 'POST', body: { text: '整理桌面' } });
    assert.equal(agent.res.status, 200);
    assert.equal(agent.data.task.text, '整理桌面');

    // Malformed JSON gets a JSON error, not an HTML stack page.
    const bad = await fetch(base + '/api/tasks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{oops',
    });
    assert.equal(bad.status, 400);
    assert.match(bad.headers.get('content-type'), /application\/json/);
    const badBody = await bad.json();
    assert.match(badBody.error, /JSON/);
  }, { now });
});

test('task CRUD, contract signing, verify and tamper fallback over HTTP', async () => {
  const now = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  await withServer(async ({ base, dataDir }) => {
    const created = await jsonReq(base, '/api/tasks', { method: 'POST', body: { text: '读二十页书' } });
    assert.equal(created.res.status, 200);
    const id = created.data.task.id;
    const patched = await jsonReq(base, `/api/tasks/${id}`, { method: 'PATCH', body: { done: true } });
    assert.equal(patched.data.task.done, true);
    const removed = await jsonReq(base, `/api/tasks/${id}`, { method: 'DELETE' });
    assert.equal(removed.data.state.tasks.length, 0);

    const custom = { ...defaultContractPayload(), title: '新契约', budgetMinutes: 45 };
    const signed = await jsonReq(base, '/api/contract', { method: 'POST', body: { payload: custom } });
    assert.equal(signed.res.status, 200);
    assert.equal(signed.data.contract.valid, true);
    assert.equal(signed.data.contract.payload.budgetMinutes, 45);
    assert.equal(signed.data.contract.payload.title, '新契约');

    const verified = await jsonReq(base, '/api/contract/verify', { method: 'POST', body: {} });
    assert.equal(verified.data.verify.verified, true);

    // Tamper with the file on disk.
    const contractFile = path.join(dataDir, 'contract.json');
    const original = fs.readFileSync(contractFile, 'utf8');
    const env = JSON.parse(original);
    env.payload.budgetMinutes = 999;
    fs.writeFileSync(contractFile, JSON.stringify(env, null, 2));

    const tampered = await jsonReq(base, '/api/contract/verify', { method: 'POST', body: {} });
    assert.equal(tampered.data.verify.verified, false);
    assert.equal(tampered.data.state.contract.valid, false);
    assert.equal(tampered.data.state.contract.payload.budgetMinutes, 45);
    assert.equal(tampered.data.state.contract.storedPayload.budgetMinutes, 999);

    // Restore the file: valid again.
    fs.writeFileSync(contractFile, original);
    const restored = await jsonReq(base, '/api/contract/verify', { method: 'POST', body: {} });
    assert.equal(restored.data.verify.verified, true);
  }, { now });
});

test('calm gate HTTP flow issues a signed pass and reset supports clean/demo modes', async () => {
  const now = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  await withServer(async ({ base }) => {
    const evaluated = await jsonReq(base, '/api/urges/evaluate', {
      method: 'POST',
      body: { trigger: '想刷一下', note: '只休息一下', source: 'home' },
    });
    assert.equal(evaluated.res.status, 200);
    assert.equal(evaluated.data.evaluation.allowed, true);
    const urgeId = evaluated.data.urge.id;

    const decided = await jsonReq(base, `/api/urges/${urgeId}/decision`, {
      method: 'POST',
      body: { accept: true },
    });
    assert.equal(decided.data.verdict, 'accepted');
    assert.ok(decided.data.pass.signature);
    assert.equal(decided.data.pass.status, 'active');
    assert.equal(decided.data.state.activePass.id, decided.data.pass.id);

    const ended = await jsonReq(base, `/api/passes/${decided.data.pass.id}/end`, {
      method: 'POST',
      body: {},
    });
    assert.equal(ended.data.state.activePass, null);
    const pass = ended.data.state.passes.find((p) => p.id === decided.data.pass.id);
    assert.equal(pass.status, 'ended');

    const demo = await jsonReq(base, '/api/reset', { method: 'POST', body: { demo: true } });
    assert.equal(demo.res.status, 200);
    assert.ok(demo.data.state.sessions.length >= 10);
    const clean = await jsonReq(base, '/api/reset', { method: 'POST', body: {} });
    assert.equal(clean.data.state.sessions.length, 0);
    assert.equal(clean.data.state.urges.length, 0);
  }, { now });
});

test('unknown API routes return JSON 404', async () => {
  await withServer(async ({ base }) => {
    const res = await jsonReq(base, '/api/does-not-exist');
    assert.equal(res.res.status, 404);
    assert.equal(res.data.error, '接口不存在');
  });
});
