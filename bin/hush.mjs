#!/usr/bin/env node
/**
 * Hush 静契 — small CLI for the running local service (zero deps).
 * Env: HUSH_URL (default http://127.0.0.1:4317)
 *
 *   node bin/hush.mjs status [--json]
 *   node bin/hush.mjs verify
 *   node bin/hush.mjs contract
 *   node bin/hush.mjs audit [--limit N]
 *   node bin/hush.mjs task list | add <text> | done <id> | undone <id> | rm <id>
 *   node bin/hush.mjs intention <text>
 */
const BASE = (process.env.HUSH_URL || 'http://127.0.0.1:4317').replace(/\/+$/, '');

async function api(pathname, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${BASE}${pathname}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error(`无法连接 Hush（${BASE}）。请确认服务已启动：npm run status / npm run deploy`);
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* ignore */
  }
  if (!res.ok) throw new Error(data?.error || `请求失败（HTTP ${res.status}）`);
  return data;
}

function usage() {
  console.log(`Hush 静契 CLI（连接 ${BASE}）

  node bin/hush.mjs status [--json]
  node bin/hush.mjs verify
  node bin/hush.mjs contract [--json]
  node bin/hush.mjs audit [--limit N]
  node bin/hush.mjs task list | add <text> | done <id> | undone <id> | rm <id>
  node bin/hush.mjs intention <text>`);
}

function fmt(ts) {
  try {
    return new Date(ts).toLocaleString('zh-CN', { hour12: false });
  } catch {
    return String(ts);
  }
}

async function main() {
  const argv = process.argv.slice(2);
  const cmd = argv[0] || 'help';
  const json = argv.includes('--json');
  const flags = (arr) => arr.filter((a) => !a.startsWith('--'));
  const rest = flags(argv.slice(1));

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') return usage();

  if (cmd === 'status') {
    const state = await api('/api/state');
    const c = state.contract;
    const summary = {
      contract: {
        valid: c.valid,
        error: c.error,
        algorithm: c.algorithm,
        fingerprint: c.fingerprint,
        hash: c.hash,
        signedAt: c.signedAt,
        payload: c.payload,
      },
      today: state.today,
      policyNow: state.policyNow,
      activeSession: state.activeSession,
      activePass: state.activePass,
      streak: state.streak,
      intention: state.intention,
      tasks: state.tasks,
    };
    if (json) {
      console.log(JSON.stringify(summary, null, 2));
      return;
    }
    const p = state.policyNow;
    console.log(`Hush 静契 · 契约 ${c.valid ? '签名有效' : '验签异常'}`);
    console.log(`  契约：${c.payload.title}（${c.payload.owner}）· 哈希 ${c.hash.slice(0, 12)}… · 指纹 ${c.fingerprint.slice(0, 16)}…`);
    console.log(`  今日：专注 ${state.today.focusMinutes}/${state.today.goalMinutes} 分钟 · 放行额度 ${state.today.grantedMinutes}/${state.today.budgetMinutes} 分钟 · 宽限剩余 ${state.today.graceLeft}/${state.today.gracePasses}`);
    console.log(`  此刻：${p.curfewActive ? '宵禁中' : p.inWindow ? `专注时段「${p.inWindow.label}」` : '自由时间'} · 静室判定：${p.evaluation.allowed ? '可准予' : '暂不放行'}（${p.evaluation.message}）`);
    if (p.activePass) console.log(`  生效通行证：${p.activePass.site || '通用'} · ${p.activePass.minutes} 分钟 · 剩余 ${Math.ceil(p.activePass.remainingMs / 60000)} 分钟`);
    if (state.activeSession) console.log(`  进行中的专注：${state.activeSession.goal} · 剩余 ${Math.ceil(state.activeSession.remainingMs / 60000)} 分钟`);
    console.log(`  今日一事：${state.intention || '（未设置）'}`);
    console.log(`  今日事：${state.tasks.length} 件（${state.tasks.filter((t) => t.done).length} 件已完成）`);
    return;
  }

  if (cmd === 'verify') {
    const res = await api('/api/contract/verify', { method: 'POST', body: {} });
    const v = res.verify;
    if (json) {
      console.log(JSON.stringify(v, null, 2));
    } else {
      console.log(`${v.verified ? '✓ 契约签名有效' : '✗ 契约验签失败'} · ${v.algorithm} · 指纹 ${v.fingerprintShort}…`);
      console.log(`  哈希：${v.hash}`);
      console.log(`  签署：${fmt(v.signedAt)}`);
      if (v.error) console.log(`  异常：${v.error}`);
    }
    if (!v.verified) process.exitCode = 2;
    return;
  }

  if (cmd === 'contract') {
    const state = await api('/api/state');
    const c = state.contract;
    if (json) {
      console.log(JSON.stringify({ valid: c.valid, payload: c.payload, signature: c.signature, hash: c.hash, signedAt: c.signedAt, fingerprint: c.fingerprint, signatureCheck: true }, null, 2));
      return;
    }
    console.log(JSON.stringify(c.payload, null, 2));
    console.log(`\n哈希：${c.hash}\n签名：${c.signature}\n指纹：${c.fingerprint}`);
    return;
  }

  if (cmd === 'audit') {
    const limitIdx = argv.indexOf('--limit');
    const limit = limitIdx >= 0 ? Number(argv[limitIdx + 1]) || 10 : 10;
    const state = await api('/api/state');
    const recent = (list, key) => [...list].sort((a, b) => (b[key] || 0) - (a[key] || 0)).slice(0, limit);
    const report = {
      urges: recent(state.urges, 'at'),
      passes: recent(state.passes, 'createdAt'),
      sessions: recent(state.sessions, 'startedAt'),
      messages: state.messages.slice(-limit),
    };
    if (json) {
      console.log(JSON.stringify(report, null, 2));
      return;
    }
    console.log(`最近裁决（${report.urges.length}）`);
    for (const u of report.urges) console.log(`  ${fmt(u.at)} · ${u.trigger} · ${u.outcome}${u.note ? ` · ${u.note}` : ''}`);
    console.log(`\n最近通行证（${report.passes.length}）`);
    for (const p of report.passes) console.log(`  ${fmt(p.createdAt)} · ${p.minutes} 分钟 · ${p.site || '通用'} · ${p.status}`);
    console.log(`\n最近专注（${report.sessions.length}）`);
    for (const s of report.sessions) console.log(`  ${fmt(s.startedAt)} · ${s.goal} · ${Math.round((s.focusedSeconds || 0) / 60)} 分钟 · ${s.status}`);
    return;
  }

  if (cmd === 'task') {
    const sub = rest[0];
    if (sub === 'list') {
      const state = await api('/api/state');
      if (json) return void console.log(JSON.stringify(state.tasks, null, 2));
      for (const t of state.tasks) console.log(`  [${t.done ? 'x' : ' '}] ${t.id}  ${t.text}`);
      if (!state.tasks.length) console.log('  （今天还没有任务）');
      return;
    }
    if (sub === 'add') {
      const text = rest.slice(1).join(' ').trim();
      if (!text) throw new Error('用法：hush task add <内容>');
      const res = await api('/api/tasks', { method: 'POST', body: { text } });
      console.log(json ? JSON.stringify(res.task, null, 2) : `已添加：${res.task.text}（${res.task.id}）`);
      return;
    }
    if (sub === 'done' || sub === 'undone') {
      const id = rest[1];
      if (!id) throw new Error(`用法：hush task ${sub} <id>`);
      const res = await api(`/api/tasks/${encodeURIComponent(id)}`, { method: 'PATCH', body: { done: sub === 'done' } });
      console.log(json ? JSON.stringify(res.task, null, 2) : `${res.task.done ? '已完成' : '已恢复'}：${res.task.text}`);
      return;
    }
    if (sub === 'rm' || sub === 'remove') {
      const id = rest[1];
      if (!id) throw new Error('用法：hush task rm <id>');
      await api(`/api/tasks/${encodeURIComponent(id)}`, { method: 'DELETE' });
      console.log('已删除。');
      return;
    }
    throw new Error('未知 task 子命令，可用：list / add / done / undone / rm');
  }

  if (cmd === 'intention') {
    const text = rest.join(' ').trim();
    const res = await api('/api/intention', { method: 'POST', body: { text } });
    console.log(json ? JSON.stringify({ intention: res.intention }, null, 2) : `今日一事已更新：${res.intention || '（已清空）'}`);
    return;
  }

  usage();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(`✗ ${err.message || err}`);
  process.exit(1);
});
