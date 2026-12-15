import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createStore, canonical, defaultContractPayload, normalizeContract } from './store.mjs';

function tempStore(nowRef) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-test-'));
  const store = createStore({ dataDir, now: () => nowRef.t });
  return { store, dataDir };
}

test('default contract is signed and verifies on disk', () => {
  const nowRef = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  const { store, dataDir } = tempStore(nowRef);
  const state = store.getState();
  assert.equal(state.contract.valid, true);
  assert.equal(state.contract.algorithm, 'Ed25519');
  assert.ok(state.contract.signature.length > 40);
  assert.equal(state.contract.payload.dailyGoalMinutes, 90);
  assert.ok(fs.existsSync(path.join(dataDir, 'contract.json')));
  assert.ok(fs.existsSync(path.join(dataDir, 'keeper-key.json')));
  const verified = store.verifyContractOnDisk();
  assert.equal(verified.verified, true);
});

test('tampering with contract.json is detected and the snapshot stays active', () => {
  const nowRef = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  const { store, dataDir } = tempStore(nowRef);
  const contractFile = path.join(dataDir, 'contract.json');
  const env = JSON.parse(fs.readFileSync(contractFile, 'utf8'));
  env.payload.budgetMinutes = 999;
  fs.writeFileSync(contractFile, JSON.stringify(env, null, 2));

  const state = store.getState();
  assert.equal(state.contract.valid, false);
  assert.match(state.contract.error, /签名/);
  // Active rules must still be the last signed snapshot
  assert.equal(state.contract.payload.budgetMinutes, 30);
  assert.equal(state.contract.storedPayload.budgetMinutes, 999);
  assert.equal(store.verifyContractOnDisk().verified, false);
});

test('signing a new contract replaces the active rules and invalidates live passes', () => {
  const nowRef = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  // Accept an urge to create a live pass
  const { urge, evaluation } = store.evaluateUrge({ trigger: '想刷一下', source: 'calm' });
  assert.equal(evaluation.allowed, true);
  const decision = store.decideUrge(urge.id, true);
  assert.equal(decision.verdict, 'accepted');
  assert.ok(decision.pass);
  assert.equal(decision.pass.status, 'active');
  assert.ok(store.passSignatureValid(decision.pass));

  const next = normalizeContract({ ...decision.state.contract.payload, budgetMinutes: 45 });
  const state = store.signContract(next);
  assert.equal(state.contract.payload.budgetMinutes, 45);
  assert.equal(state.contract.valid, true);
  assert.equal(state.activePass, null);
  // Pass is bound to old contract bytes → invalidated
  const old = state.passes.find((p) => p.id === decision.pass.id);
  assert.equal(old.status, 'invalidated');
});

test('consecutive calm-gate grants exhaust budget and grace', () => {
  const nowRef = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const st0 = store.getState();
  assert.equal(st0.today.remainingBudget, 30);
  let remaining = st0.today.remainingBudget;
  let passes = [];

  while (remaining >= 10) {
    const ev = store.evaluateUrge({ trigger: '想刷一下', source: 'calm' });
    if (ev.evaluation.allowed) {
      const d = store.decideUrge(ev.urge.id, true);
      assert.equal(d.verdict, 'accepted');
      passes.push(d.pass);
      store.endPass(d.pass.id);
      remaining -= 10;
    } else {
      break;
    }
  }
  const after = store.getState();
  assert.equal(after.today.grantedMinutes, st0.today.grantedMinutes + passes.length * 10);
  const denied = store.evaluateUrge({ trigger: '想刷一下', source: 'calm' });
  assert.equal(denied.evaluation.allowed, false);
  assert.ok(['budget', 'grace'].includes(denied.evaluation.reason));
});

test('curfew denies every pass request', () => {
  const nowRef = { t: new Date(2026, 11, 14, 2, 0, 0).getTime() }; // 02:00 inside 00:30–06:30
  const { store } = tempStore(nowRef);
  const ev = store.evaluateUrge({ trigger: '想刷一下', source: 'calm' });
  assert.equal(ev.evaluation.allowed, false);
  assert.equal(ev.evaluation.reason, 'curfew');
  const decision = store.decideUrge(ev.urge.id, true);
  assert.equal(decision.verdict, 'denied');
  assert.equal(decision.pass, null);
});

test('resisting an allowed urge consumes nothing', () => {
  const nowRef = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const before = store.getState().today;
  const ev = store.evaluateUrge({ trigger: '卡住了想逃', note: '先缓一缓', source: 'focus' });
  assert.equal(ev.evaluation.allowed, true);
  const d = store.decideUrge(ev.urge.id, false);
  assert.equal(d.verdict, 'resisted');
  assert.equal(d.pass, null);
  const after = store.getState();
  assert.equal(after.today.grantedMinutes, before.grantedMinutes);
  assert.equal(after.passes.length, store.getState().passes.length);
  const urge = after.urges.find((u) => u.id === ev.urge.id);
  assert.equal(urge.outcome, 'resisted');
});

test('keeper chat grants a real signed pass and respects curfew', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const res = store.keeperChat('我想看 10 分钟 B 站');
  assert.equal(res.keeperMessage.role, 'keeper');
  assert.ok(res.keeperMessage.passId, 'keeper should attach a signed pass');
  const pass = res.state.passes.find((p) => p.id === res.keeperMessage.passId);
  assert.equal(pass.status, 'active');
  assert.equal(pass.minutes, 10);
  assert.ok(store.passSignatureValid(pass));

  // While active, another request is refused.
  const again = store.keeperChat('再给我 10 分钟');
  assert.match(again.keeperMessage.text, /没用完|用完/);
  assert.equal(again.keeperMessage.passId, undefined);

  // Curfew refusal
  nowRef.t = new Date(2026, 11, 15, 2, 0, 0).getTime();
  const curfew = store.keeperChat('我想看一会儿抖音');
  assert.equal(curfew.keeperMessage.passId, undefined);
  assert.match(curfew.keeperMessage.text, /宵禁/);
});

test('keeper answers contract questions from live state', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const res = store.keeperChat('今天的约定是什么？');
  assert.match(res.keeperMessage.text, /目标是 90 分钟/);
  assert.match(res.keeperMessage.text, /放行额度/);
  assert.equal(res.keeperMessage.passId, undefined);
});

test('session lifecycle accumulates real focused seconds and auto-completes', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  store.reset();
  const started = store.startSession({ minutes: 10, goal: '写作', sound: 'rain' });
  assert.ok(started.activeSession);
  assert.equal(started.activeSession.remainingMs, 10 * 60000);

  nowRef.t += 2 * 60000;
  store.sessionAction('pause');
  nowRef.t += 5 * 60000; // paused time does not count
  store.sessionAction('resume');
  nowRef.t += 3 * 60000;
  let st = store.getState();
  assert.equal(st.activeSession.remainingMs, 5 * 60000);

  store.sessionAction('drift', { seconds: 12 });
  st = store.getState();
  assert.equal(st.activeSession.drifts, 1);

  nowRef.t += 2 * 60000; // 7 focused minutes elapsed, 3 remaining
  st = store.getState();
  assert.ok(st.activeSession);
  assert.equal(Math.round(st.activeSession.elapsedMs / 60000), 7);
  assert.equal(st.activeSession.remainingMs, 3 * 60000);

  store.sessionAction('abandon');
  st = store.getState();
  assert.equal(st.activeSession, null);
  const last = st.sessions[st.sessions.length - 1];
  assert.equal(last.status, 'ended_early');
  assert.equal(last.focusedSeconds, 7 * 60);
  assert.equal(last.drifts, 1);
});

test('session auto-completes once the timer is due', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  store.startSession({ minutes: 5, goal: '测试', sound: 'none' });
  nowRef.t += 6 * 60000;
  const st = store.getState();
  assert.equal(st.activeSession, null);
  const last = st.sessions[st.sessions.length - 1];
  assert.equal(last.status, 'completed');
  assert.equal(last.focusedSeconds, 5 * 60);
});

test('canonical JSON is stable regardless of key order', () => {
  assert.equal(canonical({ b: 1, a: [2, { d: 4, c: 3 }] }), canonical({ a: [2, { c: 3, d: 4 }], b: 1 }));
});

test('tasks, intention and reset work', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const task = store.addTask('写一页字');
  store.updateTask(task.id, { done: true });
  assert.equal(store.getState().tasks.find((t) => t.id === task.id).done, true);
  store.removeTask(task.id);
  assert.equal(store.getState().tasks.find((t) => t.id === task.id), undefined);
  store.setIntention('把今天过好');
  assert.equal(store.getState().intention, '把今天过好');
  store.reset();
  assert.equal(store.getState().intention, '');
  assert.equal(store.getState().tasks.length, 0);
  assert.equal(store.getState().sessions.length, 0);
  assert.equal(store.getState().contract.payload.budgetMinutes, 30);
});

test('first run starts clean with a signed contract and one welcome message', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store, dataDir } = tempStore(nowRef);
  const state = store.getState();
  assert.equal(state.contract.valid, true);
  assert.equal(state.contract.payload.owner, '旅人');
  assert.equal(state.sessions.length, 0);
  assert.equal(state.passes.length, 0);
  assert.equal(state.urges.length, 0);
  assert.equal(state.tasks.length, 0);
  assert.equal(state.intention, '');
  assert.equal(state.messages.length, 1);
  assert.equal(state.messages[0].role, 'keeper');
  assert.match(state.messages[0].text, /静契已落印/);
  const persisted = JSON.parse(fs.readFileSync(path.join(dataDir, 'state.json'), 'utf8'));
  assert.equal(persisted.demo, false);
  assert.equal(persisted.sessions.length, 0);
});

test('demo reset seeds rich sample history without any active pass', () => {
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const state = store.reset({ demo: true });
  assert.ok(state.sessions.length >= 10, 'demo should include sample focus sessions');
  assert.ok(state.urges.length >= 5, 'demo should include sample verdicts');
  assert.ok(state.passes.length >= 1, 'demo should include sample signed passes');
  assert.ok(state.messages.length >= 2);
  assert.equal(state.activePass, null);
  assert.ok(state.passes.every((p) => p.signatureValid));
  const clean = store.reset();
  assert.equal(clean.sessions.length, 0);
  assert.equal(clean.urges.length, 0);
  assert.equal(clean.tasks.length, 0);
});

test('an unreadable state file is preserved and replaced with a clean state', () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-corrupt-'));
  const nowRef = { t: new Date(2026, 11, 14, 15, 0, 0).getTime() };
  fs.writeFileSync(path.join(dataDir, 'state.json'), '{broken json');
  const store = createStore({ dataDir, now: () => nowRef.t });
  const state = store.getState();
  assert.equal(state.sessions.length, 0);
  const backups = fs.readdirSync(dataDir).filter((f) => f.startsWith('state.json.corrupt.'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(dataDir, backups[0]), 'utf8'), '{broken json');
});

test('reset restores the default signed contract after customisation', () => {
  const nowRef = { t: new Date(2026, 11, 14, 21, 0, 0).getTime() };
  const { store } = tempStore(nowRef);
  const custom = normalizeContract({ ...store.getState().contract.payload, budgetMinutes: 80, gracePasses: 1 });
  store.signContract(custom);
  assert.equal(store.getState().contract.payload.budgetMinutes, 80);
  const after = store.reset();
  assert.equal(after.contract.payload.budgetMinutes, 30);
  assert.equal(after.contract.payload.gracePasses, 3);
  assert.equal(after.contract.valid, true);
});

test('default contract normalization keeps schema stable', () => {
  const payload = normalizeContract(defaultContractPayload());
  assert.equal(payload.rules.length, 7);
  assert.equal(payload.focusWindows.length, 3);
  assert.equal(payload.curfew.start, '00:30');
});
