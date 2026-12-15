#!/usr/bin/env node
/**
 * Hush 静契 — optional read-only MCP server (stdio JSON-RPC 2.0, zero deps).
 *
 * The Personal Agent can inspect the signed contract, today's state and the
 * audit trail, and add tasks / set the day's intention. It deliberately cannot
 * sign contracts or grant passes: those require the human to use the web UI
 * (contract signing + 24s Calm Gate ritual).
 *
 * Env: HUSH_URL (default http://127.0.0.1:4317)
 */
import readline from 'node:readline';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HUSH_URL = (process.env.HUSH_URL || 'http://127.0.0.1:4317').replace(/\/+$/, '');
const VERSION = '1.0.0';

async function api(pathname, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(`${HUSH_URL}${pathname}`, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(8000),
    });
  } catch (err) {
    throw new Error(`无法连接 Hush 服务（${HUSH_URL}）。请确认已在项目根目录运行 npm run deploy。${err?.message ? ` ${err.message}` : ''}`);
  }
  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-json */
  }
  if (!res.ok) throw new Error(data?.error || `Hush 请求失败（HTTP ${res.status}）`);
  return data;
}

function summarize(state) {
  const c = state.contract;
  const p = state.policyNow;
  return {
    now: state.now,
    contract: {
      valid: c.valid,
      error: c.error,
      algorithm: c.algorithm,
      keyId: c.keyId,
      fingerprint: c.fingerprint,
      hash: c.hash,
      signedAt: c.signedAt,
      title: c.payload.title,
      owner: c.payload.owner,
      dailyGoalMinutes: c.payload.dailyGoalMinutes,
      budgetMinutes: c.payload.budgetMinutes,
      passMinutes: c.payload.passMinutes,
      gracePasses: c.payload.gracePasses,
      curfew: c.payload.curfew,
    },
    today: state.today,
    policyNow: {
      curfewActive: p.curfewActive,
      inWindow: p.inWindow,
      nextBoundary: p.nextBoundary,
      evaluation: p.evaluation,
      activePass: p.activePass
        ? {
            id: p.activePass.id,
            site: p.activePass.site,
            minutes: p.activePass.minutes,
            expiresAt: p.activePass.expiresAt,
            remainingMs: p.activePass.remainingMs,
            status: p.activePass.status,
          }
        : null,
    },
    activeSession: state.activeSession
      ? {
          id: state.activeSession.id,
          goal: state.activeSession.goal,
          plannedMinutes: state.activeSession.plannedMinutes,
          remainingMs: state.activeSession.remainingMs,
          paused: state.activeSession.paused,
          drifts: state.activeSession.drifts,
        }
      : null,
    streak: state.streak,
    intention: state.intention,
    tasks: state.tasks,
  };
}

const TOOLS = [
  {
    name: 'hush_status',
    description: '读取 Hush 静契当前状态：契约验签态、今日专注与额度、宵禁/静室判定、生效通行证、进行中的专注、今日任务与意图。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'hush_get_contract',
    description: '读取完整的已签署契约（载荷、Ed25519 签名、哈希、公钥指纹、公钥 PEM、规则清单）。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'hush_verify_contract',
    description: '重新从磁盘读取契约并做 Ed25519 验签，返回是否有效、差异与防篡改快照状态。',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: 'hush_recent_activity',
    description: '读取最近的裁决（静室与守约人对话）、通行证、专注记录与对话摘要。',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 50, description: '每类返回的最大条数，默认 10' },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'hush_add_task',
    description: '向「今日事」添加一件小事。',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', minLength: 1, maxLength: 80, description: '任务内容' } },
      required: ['text'],
      additionalProperties: false,
    },
  },
  {
    name: 'hush_set_intention',
    description: '设置「今天最要紧的一件事」。',
    inputSchema: {
      type: 'object',
      properties: { text: { type: 'string', maxLength: 80, description: '今日一事；留空可清空' } },
      required: ['text'],
      additionalProperties: false,
    },
  },
];

function okResult(payload) {
  return {
    content: [{ type: 'text', text: typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2) }],
    isError: false,
  };
}

function errorResult(message) {
  return { content: [{ type: 'text', text: String(message) }], isError: true };
}

async function callTool(name, args = {}) {
  switch (name) {
    case 'hush_status': {
      const state = await api('/api/state');
      return summarize(state);
    }
    case 'hush_get_contract': {
      const state = await api('/api/state');
      const c = state.contract;
      return {
        valid: c.valid,
        error: c.error,
        storedPayload: c.storedPayload,
        algorithm: c.algorithm,
        keyId: c.keyId,
        fingerprint: c.fingerprint,
        hash: c.hash,
        signedAt: c.signedAt,
        signature: c.signature,
        publicKeyPem: c.publicKeyPem,
        payload: c.payload,
      };
    }
    case 'hush_verify_contract': {
      const res = await api('/api/contract/verify', { method: 'POST', body: {} });
      return res.verify;
    }
    case 'hush_recent_activity': {
      const limit = Math.max(1, Math.min(50, Number(args.limit) || 10));
      const state = await api('/api/state');
      const byRecent = (list, key) => [...list].sort((a, b) => (b[key] || 0) - (a[key] || 0)).slice(0, limit);
      return {
        urges: byRecent(state.urges, 'at'),
        passes: byRecent(state.passes, 'createdAt').map((p) => ({
          id: p.id,
          site: p.site,
          minutes: p.minutes,
          createdAt: p.createdAt,
          expiresAt: p.expiresAt,
          status: p.status,
          endedReason: p.endedReason,
          signatureValid: p.signatureValid,
          contractHash: p.contractHash,
        })),
        sessions: byRecent(state.sessions, 'startedAt'),
        messages: state.messages.slice(-limit),
      };
    }
    case 'hush_add_task': {
      const text = String(args.text || '').trim();
      if (!text) throw new Error('text 不能为空。');
      const res = await api('/api/tasks', { method: 'POST', body: { text } });
      return { task: res.task, tasks: res.state?.tasks || [] };
    }
    case 'hush_set_intention': {
      const res = await api('/api/intention', { method: 'POST', body: { text: String(args.text || '') } });
      return { intention: res.intention };
    }
    default:
      throw new Error(`未知工具：${name}`);
  }
}

/* ------------------------------------------------------------------ */
/*  JSON-RPC 2.0 stdio loop                                            */
/* ------------------------------------------------------------------ */

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function handleMessage(msg) {
  if (!msg || typeof msg !== 'object' || msg.jsonrpc !== '2.0') {
    send({ jsonrpc: '2.0', id: msg?.id ?? null, error: { code: -32600, message: 'Invalid Request' } });
    return;
  }
  const { id, method, params } = msg;
  const isNotification = id === undefined || id === null;

  if (method === 'initialize') {
    const result = {
      protocolVersion: params?.protocolVersion || '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'hush-keeper', version: VERSION },
      instructions:
        'Hush 静契守约人（只读安全边界）。可以查询状态、契约、验签与轨迹，也可以添加今日任务/意图；签署契约与签发通行证必须由本人在网页中完成（契约页落印 + 静室 24 秒）。',
    };
    if (!isNotification) send({ jsonrpc: '2.0', id, result });
    return;
  }
  if (method === 'notifications/initialized' || method === 'notifications/cancelled') return;
  if (method === 'ping') {
    if (!isNotification) send({ jsonrpc: '2.0', id, result: {} });
    return;
  }
  if (method === 'tools/list') {
    if (!isNotification) send({ jsonrpc: '2.0', id, result: { tools: TOOLS } });
    return;
  }
  if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments && typeof params.arguments === 'object' ? params.arguments : {};
    try {
      const payload = await callTool(name, args);
      if (!isNotification) send({ jsonrpc: '2.0', id, result: okResult(payload) });
    } catch (err) {
      if (!isNotification) send({ jsonrpc: '2.0', id, result: errorResult(err?.message || String(err)) });
    }
    return;
  }
  if (method === 'resources/list') {
    if (!isNotification) send({ jsonrpc: '2.0', id, result: { resources: [] } });
    return;
  }
  if (method === 'prompts/list') {
    if (!isNotification) send({ jsonrpc: '2.0', id, result: { prompts: [] } });
    return;
  }
  if (!isNotification) {
    send({ jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${method}` } });
  }
}

const isDirectRun = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isDirectRun) {
  const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
  let queue = Promise.resolve();
  rl.on('line', (line) => {
    const text = line.trim();
    if (!text) return;
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
      return;
    }
    queue = queue.then(() => handleMessage(parsed)).catch((err) => {
      process.stderr.write(`hush-mcp error: ${err?.stack || err}\n`);
    });
  });
  rl.on('close', () => {
    // Let the queued responses flush and the event loop drain naturally.
    void queue.then(() => {
      process.exitCode = 0;
    });
  });
}

export { TOOLS, callTool, summarize };
