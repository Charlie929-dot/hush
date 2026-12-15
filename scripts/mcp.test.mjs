import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createStore } from '../server/store.mjs';
import { createHushApp } from '../server/index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * Spawn a child and communicate via temp files instead of pipes: Node's
 * child_process stdio pipes are named pipes on Windows and can be blocked in
 * sandboxed environments. MCP stdio is newline-delimited JSON, so feeding a
 * whole batch through a file and reading stdout afterwards is equivalent.
 */
async function runWithFiles(cmd, args, inputText, env) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-spawn-'));
  const inFile = path.join(dir, 'in.txt');
  const outFile = path.join(dir, 'out.txt');
  const errFile = path.join(dir, 'err.txt');
  fs.writeFileSync(inFile, inputText, 'utf8');
  const inFd = fs.openSync(inFile, 'r');
  const outFd = fs.openSync(outFile, 'w');
  const errFd = fs.openSync(errFile, 'w');
  const child = spawn(cmd, args, {
    cwd: ROOT,
    env: { ...process.env, ...env },
    stdio: [inFd, outFd, errFd],
    windowsHide: true,
  });
  fs.closeSync(inFd);
  fs.closeSync(outFd);
  fs.closeSync(errFd);
  const result = await new Promise((resolve) => {
    let settled = false;
    const done = (status, error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ status, error });
    };
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      done(null, new Error('child process timed out after 30s'));
    }, 30000);
    child.on('error', (error) => done(null, error));
    child.on('exit', (code) => done(code, undefined));
  });
  const out = fs.readFileSync(outFile, 'utf8');
  const err = fs.readFileSync(errFile, 'utf8');
  fs.rmSync(dir, { recursive: true, force: true });
  return { status: result.status, error: result.error, out, err };
}

test('MCP server lists tools and serves status/contract/verify against the local API', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-mcp-'));
  const nowTs = new Date(2026, 11, 14, 21, 0, 0).getTime();
  const store = createStore({ dataDir, now: () => nowTs });
  const app = createHushApp({ store });
  const server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const { port } = server.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const requests = [
      { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'test', version: '1.0' } } },
      { jsonrpc: '2.0', method: 'notifications/initialized' },
      { jsonrpc: '2.0', id: 2, method: 'tools/list', params: {} },
      { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'hush_status', arguments: {} } },
      { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'hush_get_contract', arguments: {} } },
      { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'hush_verify_contract', arguments: {} } },
      { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'hush_add_task', arguments: { text: '通过 MCP 添加的小事' } } },
      { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name: 'hush_recent_activity', arguments: { limit: 5 } } },
    ];
    const input = `${requests.map((r) => JSON.stringify(r)).join('\n')}\n`;
    const run = await runWithFiles(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], input, { HUSH_URL: base });
    assert.equal(run.error, undefined, `spawn error: ${run.error}`);
    assert.equal(run.status, 0, `stderr: ${run.err}`);
    const responses = run.out
      .split(/\r?\n/)
      .filter((line) => line.trim())
      .map((line) => JSON.parse(line));
    assert.equal(responses.length, 7, 'one response per request with id');
    const byId = new Map(responses.map((r) => [r.id, r]));

    assert.equal(byId.get(1).result.serverInfo.name, 'hush-keeper');
    assert.ok(byId.get(1).result.capabilities.tools);
    const tools = byId.get(2).result.tools.map((t) => t.name);
    assert.deepEqual(tools, [
      'hush_status',
      'hush_get_contract',
      'hush_verify_contract',
      'hush_recent_activity',
      'hush_add_task',
      'hush_set_intention',
    ]);
    assert.equal(byId.get(3).result.isError, false);
    const status = JSON.parse(byId.get(3).result.content[0].text);
    assert.equal(status.contract.valid, true);
    assert.equal(status.contract.algorithm, 'Ed25519');
    assert.equal(status.today.remainingBudget, 30);

    const contract = JSON.parse(byId.get(4).result.content[0].text);
    assert.equal(contract.payload.budgetMinutes, 30);
    assert.ok(contract.signature.length > 40);

    const verify = JSON.parse(byId.get(5).result.content[0].text);
    assert.equal(verify.verified, true);

    assert.equal(byId.get(6).result.isError, false);
    const taskRes = JSON.parse(byId.get(6).result.content[0].text);
    assert.equal(taskRes.task.text, '通过 MCP 添加的小事');

    const recent = JSON.parse(byId.get(7).result.content[0].text);
    assert.ok(Array.isArray(recent.urges));
    assert.ok(Array.isArray(recent.messages));

    // CLI smoke against the same server using temp files (no pipes).
    const cli = await runWithFiles(process.execPath, [path.join(ROOT, 'bin', 'hush.mjs'), 'status', '--json'], '', { HUSH_URL: base });
    assert.equal(cli.status, 0, `cli stderr: ${cli.err}`);
    const cliOut = JSON.parse(cli.out);
    assert.equal(cliOut.contract.valid, true);
    assert.equal(cliOut.tasks.length, 1);
  } finally {
    app.locals.closeStreams?.();
    await new Promise((resolve) => server.close(resolve));
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});

test('MCP server reports a friendly tool error when the service is unreachable', async () => {
  const requests = [
    { jsonrpc: '2.0', id: 1, method: 'initialize', params: {} },
    { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'hush_status', arguments: {} } },
  ];
  const input = `${requests.map((r) => JSON.stringify(r)).join('\n')}\n`;
  const run = await runWithFiles(process.execPath, [path.join(ROOT, 'mcp', 'server.mjs')], input, { HUSH_URL: 'http://127.0.0.1:1' });
  assert.equal(run.status, 0, `stderr: ${run.err}`);
  const responses = run.out
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => JSON.parse(line));
  const call = responses.find((r) => r.id === 2);
  assert.equal(call.result.isError, true);
  assert.match(call.result.content[0].text, /无法连接 Hush 服务/);
});
