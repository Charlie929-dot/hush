#!/usr/bin/env node
/**
 * Hush 静契 — deploy & service control (zero dependencies).
 *
 *   node scripts/hush.mjs deploy [--port 4317] [--host 127.0.0.1] [--data-dir PATH]
 *                                [--no-build] [--json]
 *   node scripts/hush.mjs status [--json]
 *   node scripts/hush.mjs stop [--json]
 *   node scripts/hush.mjs logs [--lines 80]
 *   node scripts/hush.mjs doctor [--json]
 *   node scripts/hush.mjs reset [--demo] --yes
 *
 * Works on Windows, macOS and Linux with Node.js >= 20.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const ROOT = path.resolve(path.dirname(__filename), '..');
const RUN_DIR = path.join(ROOT, '.run');
const META_FILE = path.join(RUN_DIR, 'server.json');
const LOG_FILE = path.join(RUN_DIR, 'hush.log');
const PID_FILE = path.join(RUN_DIR, 'hush.pid');
const MIN_NODE_MAJOR = 20;

function readPkg() {
  try {
    return JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  } catch {
    return { version: '0.0.0', name: 'hush' };
  }
}
const PKG = readPkg();

/* ------------------------------------------------------------------ */
/*  CLI parsing                                                        */
/* ------------------------------------------------------------------ */

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--') continue;
    if (!arg.startsWith('--')) {
      opts._.push(arg);
      continue;
    }
    const key = arg.slice(2);
    if (['json', 'demo', 'yes', 'y', 'no-build', 'skip-install', 'quiet', 'help', 'force'].includes(key)) {
      opts[key] = true;
      continue;
    }
    const next = argv[i + 1];
    if (next === undefined || next.startsWith('--')) {
      opts[key] = true;
    } else {
      opts[key] = next;
      i += 1;
    }
  }
  if (opts.h) opts.help = true;
  return opts;
}

function fail(message, code = 1) {
  console.error(`  ✗ ${message}`);
  process.exit(code);
}

function say(text, opts = {}) {
  if (opts.json) return;
  console.log(text);
}

/* ------------------------------------------------------------------ */
/*  Small utilities                                                    */
/* ------------------------------------------------------------------ */

function ensureRunDir() {
  fs.mkdirSync(RUN_DIR, { recursive: true });
}

function readMeta() {
  try {
    return JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
  } catch {
    return null;
  }
}

function writeMeta(meta) {
  ensureRunDir();
  fs.writeFileSync(META_FILE, JSON.stringify(meta, null, 2));
  if (meta && meta.pid) fs.writeFileSync(PID_FILE, String(meta.pid));
}

function clearMeta() {
  for (const file of [META_FILE, PID_FILE]) {
    try {
      fs.unlinkSync(file);
    } catch {
      /* not present */
    }
  }
}

function isAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (err) {
    return err && err.code === 'EPERM';
  }
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function probeHost(host) {
  return host === '0.0.0.0' || host === '::' || host === '::0' ? '127.0.0.1' : host;
}

function hostForUrl(host) {
  const h = probeHost(host);
  return h.includes(':') ? `[${h}]` : h;
}

function baseUrl(host, port) {
  return `http://${hostForUrl(host)}:${port}`;
}

async function fetchJson(url, { method = 'GET', body, timeout = 5000 } = {}) {
  try {
    const res = await fetch(url, {
      method,
      headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeout),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { ok: res.ok, status: res.status, data };
  } catch (err) {
    return { ok: false, status: 0, error: err?.name === 'TimeoutError' ? '请求超时' : err?.message || '连接失败', data: null };
  }
}

async function healthCheck(host, port) {
  return fetchJson(`${baseUrl(host, port)}/api/health`, { timeout: 2000 });
}

function readLogTail(lines = 60) {
  try {
    const text = fs.readFileSync(LOG_FILE, 'utf8');
    const all = text.split(/\r?\n/);
    return all.slice(-lines).join('\n').trim();
  } catch {
    return '';
  }
}

/* ------------------------------------------------------------------ */
/*  npm / build helpers                                                */
/* ------------------------------------------------------------------ */

function npmInvocation() {
  if (process.env.npm_execpath && fs.existsSync(process.env.npm_execpath)) {
    return { cmd: process.execPath, prefix: [process.env.npm_execpath], shell: false };
  }
  // Prefer running npm's CLI with the current Node binary: no shell, no .cmd shims.
  const nodeDir = path.dirname(process.execPath);
  const candidates = [
    path.join(nodeDir, 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    path.join(nodeDir, '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return { cmd: process.execPath, prefix: [candidate], shell: false };
  }
  return {
    cmd: process.platform === 'win32' ? 'npm.cmd' : 'npm',
    prefix: [],
    shell: process.platform === 'win32',
  };
}

/**
 * Run a child process without creating any stdio pipes. On Windows, Node's
 * child_process pipes are named pipes and may be blocked in locked-down or
 * sandboxed environments; temp files work everywhere and also let us capture
 * output for --json cleanly.
 */
function runCaptured(cmd, args, { shell = false, env = process.env } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hush-run-'));
  const outFile = path.join(dir, 'out.log');
  const errFile = path.join(dir, 'err.log');
  const outFd = fs.openSync(outFile, 'w');
  const errFd = fs.openSync(errFile, 'w');
  let result;
  try {
    result = spawnSync(cmd, args, {
      cwd: ROOT,
      shell,
      env,
      stdio: ['ignore', outFd, errFd],
      windowsHide: true,
      timeout: 10 * 60 * 1000,
    });
  } finally {
    fs.closeSync(outFd);
    fs.closeSync(errFd);
  }
  let output = '';
  try {
    output = `${fs.readFileSync(outFile, 'utf8')}${fs.readFileSync(errFile, 'utf8')}`;
  } catch {
    /* ignore */
  }
  try {
    fs.rmSync(dir, { recursive: true, force: true });
  } catch {
    /* ignore */
  }
  return { status: result?.status, error: result?.error, output };
}

function runNpm(args, { quiet = false } = {}) {
  const inv = npmInvocation();
  const env = { ...process.env, NODE_ENV: 'development' };
  if (quiet) {
    const res = runCaptured(inv.cmd, [...inv.prefix, ...args], { shell: inv.shell, env });
    if (res.error) return { ok: false, error: res.error.message, output: res.output };
    if (res.status !== 0) {
      return { ok: false, error: res.output.trim().split(/\r?\n/).slice(-8).join('\n') || `退出码 ${res.status}`, output: res.output };
    }
    return { ok: true, output: res.output };
  }
  const res = spawnSync(inv.cmd, [...inv.prefix, ...args], {
    cwd: ROOT,
    shell: inv.shell,
    stdio: 'inherit',
    env,
    windowsHide: true,
  });
  if (res.error) return { ok: false, error: res.error.message, output: '' };
  if (res.status !== 0) return { ok: false, error: `npm 退出码 ${res.status}`, output: '' };
  return { ok: true, output: '' };
}

function depsReady() {
  return ['express', 'react', 'react-dom', 'typescript', 'rollup'].every((name) =>
    fs.existsSync(path.join(ROOT, 'node_modules', name, 'package.json'))
  );
}

function distReady() {
  return fs.existsSync(path.join(ROOT, 'dist', 'index.html')) && fs.existsSync(path.join(ROOT, 'dist', 'assets', 'app.js'));
}

function ensureDeps({ json = false, skipInstall = false } = {}) {
  if (depsReady()) return { installed: false };
  if (skipInstall) fail('缺少依赖（node_modules），请先运行 npm install。');
  say('  · 正在安装依赖（npm install，首次需要网络）…', { json });
  const res = runNpm(['install', '--include=dev', '--ignore-scripts', '--no-audit', '--no-fund'], { quiet: json });
  if (!res.ok) fail(`依赖安装失败：\n${res.error}\n请检查网络或 npm registry 后重试。`);
  if (!depsReady()) fail('依赖安装后仍缺少必要的包，请检查 npm install 的输出。');
  return { installed: true };
}

function ensureBuild({ json = false, skipBuild = false } = {}) {
  if (skipBuild) {
    if (!distReady()) fail('dist/ 尚未构建，不能跳过构建。请去掉 --no-build 或先运行 npm run build。');
    return { built: false };
  }
  if (!depsReady()) fail('构建需要开发依赖，请先运行 npm install。');
  say('  · 正在构建前端（类型检查 + Rollup）…', { json });
  const buildArgs = [path.join(ROOT, 'scripts', 'build.mjs')];
  if (json) {
    const res = runCaptured(process.execPath, buildArgs);
    if (res.error) fail(`构建失败：${res.error.message}`);
    if (res.status !== 0) {
      const tail = res.output.trim().split(/\r?\n/).slice(-12).join('\n');
      fail(`构建失败：\n${tail}`);
    }
  } else {
    const res = spawnSync(process.execPath, buildArgs, { cwd: ROOT, stdio: 'inherit', windowsHide: true });
    if (res.error) fail(`构建失败：${res.error.message}`);
    if (res.status !== 0) fail(`构建失败（退出码 ${res.status}）。`);
  }
  if (!distReady()) fail('构建完成但 dist/ 中缺少产物。');
  return { built: true };
}

/* ------------------------------------------------------------------ */
/*  Server lifecycle                                                   */
/* ------------------------------------------------------------------ */

function resolveTarget(opts, meta) {
  const envPort = process.env.PORT ? Number(process.env.PORT) : null;
  if (opts.port === true) fail('--port 需要一个端口号，例如 --port 4317');
  const explicitPort = opts.port !== undefined ? Number(opts.port) : envPort;
  const port = Number.isFinite(explicitPort) && explicitPort > 0 ? Math.floor(explicitPort) : meta?.port || 4317;
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail(`无效端口：${opts.port ?? process.env.PORT}`);
  const host = String(opts.host || process.env.HOST || meta?.host || '127.0.0.1');
  const rawDataDir = opts['data-dir'] || process.env.HUSH_DATA_DIR || meta?.dataDir || path.join(ROOT, '.data');
  const dataDir = path.resolve(process.cwd(), String(rawDataDir));
  return { port, host, dataDir };
}

async function stopServer({ json = false, silent = false } = {}) {
  const meta = readMeta();
  const pidFile = (() => {
    try {
      return Number(fs.readFileSync(PID_FILE, 'utf8').trim());
    } catch {
      return null;
    }
  })();
  const pid = meta?.pid || pidFile;
  if (!pid) {
    clearMeta();
    if (!silent) say('  Hush 当前没有在后台运行。', { json });
    return { ok: true, stopped: false, wasRunning: false };
  }
  if (!isAlive(pid)) {
    clearMeta();
    if (!silent) say(`  Hush 进程（PID ${pid}）已不在运行，已清理状态文件。`, { json });
    return { ok: true, stopped: false, wasRunning: false };
  }
  try {
    process.kill(pid, 'SIGTERM');
  } catch {
    try {
      process.kill(pid);
    } catch {
      /* already gone */
    }
  }
  const deadline = Date.now() + 5000;
  while (Date.now() < deadline && isAlive(pid)) await sleep(120);
  if (isAlive(pid)) {
    try {
      process.kill(pid, 'SIGKILL');
    } catch {
      /* ignore */
    }
    await sleep(400);
  }
  clearMeta();
  if (!silent) say(`  ✓ 已停止 Hush（PID ${pid}）。`, { json });
  return { ok: true, stopped: true, wasRunning: true, pid };
}

async function startServer({ port, host, dataDir, logFile = LOG_FILE }) {
  ensureRunDir();
  const fd = fs.openSync(logFile, 'a');
  const startedAt = Date.now();
  fs.writeSync(fd, `\n--- Hush deploy ${new Date(startedAt).toISOString()} · ${host}:${port} · data=${dataDir} ---\n`);
  const child = spawn(process.execPath, [path.join(ROOT, 'server', 'index.mjs')], {
    cwd: ROOT,
    detached: true,
    windowsHide: true,
    stdio: ['ignore', fd, fd],
    env: {
      ...process.env,
      PORT: String(port),
      HOST: host,
      HUSH_DATA_DIR: dataDir,
      HUSH_DEPLOYED: '1',
    },
  });
  fs.closeSync(fd);
  child.unref();

  const probe = probeHost(host);
  const deadline = Date.now() + 25000;
  let lastError = '';
  while (Date.now() < deadline) {
    if (!isAlive(child.pid)) {
      // It may have exited immediately; read the log to explain why.
      lastError = readLogTail(8) || '进程提前退出';
      break;
    }
    const health = await healthCheck(probe, port);
    if (health.ok && health.data?.service === 'hush') {
      const stateRes = await fetchJson(`${baseUrl(probe, port)}/api/state`, { timeout: 5000 });
      if (stateRes.ok && stateRes.data?.contract) {
        const meta = {
          pid: child.pid,
          port,
          host,
          probeHost: probe,
          dataDir,
          logFile,
          startedAt,
          version: PKG.version,
        };
        writeMeta(meta);
        return {
          ok: true,
          meta,
          health: health.data,
          contract: {
            valid: Boolean(stateRes.data.contract.valid),
            algorithm: stateRes.data.contract.algorithm,
            hash: stateRes.data.contract.hash,
            fingerprint: stateRes.data.contract.fingerprint,
          },
        };
      }
    }
    lastError = health.error || `HTTP ${health.status}`;
    await sleep(250);
  }
  return { ok: false, pid: child.pid, error: lastError || '服务在 25 秒内没有就绪', log: readLogTail(20) };
}

function deployResultJson({ version, url, healthUrl, meta, contract }) {
  return {
    ok: true,
    deployed: true,
    product: 'Hush 静契',
    version,
    url,
    healthUrl,
    pid: meta.pid,
    host: meta.host,
    port: meta.port,
    dataDir: meta.dataDir,
    logFile: meta.logFile,
    startedAt: meta.startedAt,
    contract,
  };
}

/* ------------------------------------------------------------------ */
/*  Commands                                                           */
/* ------------------------------------------------------------------ */

async function cmdDeploy(opts) {
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  if (nodeMajor < MIN_NODE_MAJOR) {
    fail(`需要 Node.js ≥ ${MIN_NODE_MAJOR}，当前为 ${process.versions.node}。`);
  }
  const meta = readMeta();
  const target = resolveTarget(opts, meta);
  say(`  Hush 静契 v${PKG.version} · 部署到 ${target.host}:${target.port}`, { json: opts.json });
  ensureDeps({ json: opts.json, skipInstall: opts['skip-install'] });
  ensureBuild({ json: opts.json, skipBuild: opts['no-build'] });

  // If the recorded instance is alive, stop it first so the fresh build is served.
  if (meta?.pid && isAlive(meta.pid)) {
    say(`  · 检测到正在运行的旧实例（PID ${meta.pid}），先停止…`, { json: opts.json });
    await stopServer({ json: opts.json, silent: true });
    for (let i = 0; i < 12; i += 1) {
      const probe = await healthCheck(probeHost(target.host), target.port);
      if (!probe.ok) break;
      await sleep(150);
    }
  }

  // Refuse to hijack a port already owned by something else.
  const existing = await healthCheck(probeHost(target.host), target.port);
  if (existing.ok && existing.data?.service !== 'hush') {
    fail(`端口 ${target.port} 已被其他服务占用，请用 --port 指定其他端口。`);
  }
  if (existing.ok && existing.data?.service === 'hush') {
    // A Hush instance started outside this control script (e.g. npm start) or a lingering one.
    fail(`端口 ${target.port} 上已有一个 Hush 实例在运行。请先停止它（或使用 --port 指定其他端口）。`);
  }

  say('  · 正在后台启动服务…', { json: opts.json });
  const started = await startServer(target);
  if (!started.ok) {
    fail(`启动失败：${started.error}\n${started.log ? `日志：\n${started.log}` : ''}`);
  }
  const metaOut = started.meta;
  const url = baseUrl(metaOut.host, metaOut.port);
  const healthUrl = `${url}/api/health`;
  if (opts.json) {
    console.log(JSON.stringify(deployResultJson({ version: PKG.version, url, healthUrl, meta: metaOut, contract: started.contract }), null, 2));
  } else {
    console.log('');
    console.log(`  ✓ Hush 静契 v${PKG.version} 已部署并运行`);
    console.log(`    URL       ${url}`);
    console.log(`    健康检查  ${healthUrl}`);
    console.log(`    PID       ${metaOut.pid}`);
    console.log(`    数据目录  ${metaOut.dataDir}`);
    console.log(`    日志      ${metaOut.logFile}`);
    console.log(`    契约      Ed25519 · ${started.contract.valid ? '签名有效' : '验签异常'} · 指纹 ${started.contract.fingerprint.slice(0, 16)}…`);
    console.log('');
    console.log('    打开页面即可使用：今日 / 契约 / 轨迹 / 守约人 / 静室 / 专注');
    console.log('    常用命令：npm run status · npm run logs · npm run stop · npm run restart');
    console.log('');
  }
}

async function cmdStatus(opts) {
  const meta = readMeta();
  const pidAlive = Boolean(meta?.pid && isAlive(meta.pid));
  if (!meta) {
    const out = { ok: true, running: false };
    if (opts.json) console.log(JSON.stringify(out, null, 2));
    else console.log('  Hush 当前没有在后台运行（npm run deploy 可启动）。');
    process.exitCode = 1;
    return;
  }
  const probe = meta.probeHost || probeHost(meta.host);
  const health = await healthCheck(probe, meta.port);
  const running = pidAlive && health.ok && health.data?.service === 'hush';
  let contract = null;
  if (running) {
    const stateRes = await fetchJson(`${baseUrl(probe, meta.port)}/api/state`);
    if (stateRes.ok && stateRes.data?.contract) {
      contract = {
        valid: Boolean(stateRes.data.contract.valid),
        algorithm: stateRes.data.contract.algorithm,
        hash: stateRes.data.contract.hash,
        fingerprint: stateRes.data.contract.fingerprint,
      };
    }
  }
  const url = baseUrl(meta.host, meta.port);
  const out = {
    ok: true,
    running,
    pid: meta.pid,
    pidAlive,
    url,
    healthUrl: `${url}/api/health`,
    version: health.data?.version || meta.version,
    dataDir: meta.dataDir,
    logFile: meta.logFile,
    startedAt: meta.startedAt,
    contract,
  };
  if (opts.json) {
    console.log(JSON.stringify(out, null, 2));
  } else if (running) {
    console.log(`  ✓ Hush 正在运行`);
    console.log(`    URL       ${url}`);
    console.log(`    PID       ${meta.pid}`);
    console.log(`    版本      v${out.version}`);
    console.log(`    数据目录  ${meta.dataDir}`);
    console.log(`    契约      Ed25519 · ${contract?.valid ? '签名有效' : '验签异常'}`);
  } else {
    console.log(`  ! Hush 进程状态异常（PID ${meta.pid} ${pidAlive ? '存活但健康检查失败' : '已退出'}）`);
    console.log(`    请查看日志：npm run logs`);
    const tail = readLogTail(8);
    if (tail) console.log(`\n${tail}`);
  }
  process.exitCode = running ? 0 : 1;
}

async function cmdStop(opts) {
  const res = await stopServer({ json: opts.json });
  if (opts.json) console.log(JSON.stringify(res, null, 2));
}

async function cmdLogs(opts) {
  const lines = opts.lines === true ? 80 : Number(opts.lines || 80);
  if (!fs.existsSync(LOG_FILE)) {
    console.log('  还没有日志（服务尚未通过 npm run deploy 启动过）。');
    return;
  }
  const tail = readLogTail(Number.isFinite(lines) && lines > 0 ? lines : 80);
  console.log(tail || '  （日志为空）');
}

async function cmdReset(opts) {
  if (!opts.yes && !opts.y) {
    console.log('  重置会清空本机的任务、专注、裁决与对话，并恢复默认契约（守约人密钥保留）。');
    console.log('  确认请运行：npm run reset -- --yes   （或加 --demo 载入演示数据）');
    process.exitCode = 1;
    return;
  }
  const meta = readMeta();
  if (!meta) fail('Hush 没有在后台运行，无法通过 API 重置。请先 npm run deploy。');
  const probe = meta.probeHost || probeHost(meta.host);
  const res = await fetchJson(`${baseUrl(probe, meta.port)}/api/reset`, {
    method: 'POST',
    body: { demo: Boolean(opts.demo) },
    timeout: 8000,
  });
  if (!res.ok) fail(`重置失败：${res.data?.error || res.error || `HTTP ${res.status}`}`);
  const contract = res.data?.state?.contract;
  const out = {
    ok: true,
    reset: true,
    demo: Boolean(opts.demo),
    contract: contract
      ? { valid: contract.valid, hash: contract.hash, fingerprint: contract.fingerprint }
      : null,
  };
  if (opts.json) console.log(JSON.stringify(out, null, 2));
  else console.log(`  ✓ 已${opts.demo ? '载入演示数据并' : ''}重置本地数据（默认契约已重新落印）。`);
}

async function cmdDoctor(opts) {
  const checks = [];
  const add = (name, ok, detail) => checks.push({ name, ok: Boolean(ok), detail });
  const nodeMajor = Number(process.versions.node.split('.')[0]);
  add('node', nodeMajor >= MIN_NODE_MAJOR, `Node ${process.versions.node}（需要 ≥ ${MIN_NODE_MAJOR}）`);
  add('dependencies', depsReady(), depsReady() ? 'node_modules 就绪' : '缺少依赖，运行 npm install');
  add('build', distReady(), distReady() ? 'dist/ 已构建' : '尚未构建，运行 npm run build');
  const meta = readMeta();
  const pidAlive = Boolean(meta?.pid && isAlive(meta.pid));
  add('process', pidAlive, meta?.pid ? `PID ${meta.pid}${pidAlive ? ' 存活' : ' 已退出'}` : '没有后台实例');
  let healthOk = false;
  let contractOk = false;
  let url = null;
  if (meta) {
    const probe = meta.probeHost || probeHost(meta.host);
    const health = await healthCheck(probe, meta.port);
    healthOk = Boolean(health.ok && health.data?.service === 'hush');
    url = baseUrl(meta.host, meta.port);
    add('health', healthOk, healthOk ? `${url}/api/health` : health.error || `HTTP ${health.status}`);
    if (healthOk) {
      const stateRes = await fetchJson(`${baseUrl(probe, meta.port)}/api/state`);
      const valid = Boolean(stateRes.ok && stateRes.data?.contract?.valid);
      contractOk = valid;
      add('contract', valid, valid ? `Ed25519 签名有效 · ${stateRes.data.contract.fingerprint.slice(0, 16)}…` : '契约验签失败');
      add('dataDir', Boolean(meta.dataDir && fs.existsSync(meta.dataDir)), meta.dataDir || '未知');
    } else {
      add('contract', false, '服务未响应，无法验签');
    }
  } else {
    add('health', false, '没有后台实例（npm run deploy 启动）');
    add('contract', false, '没有后台实例');
  }
  const ok = checks.filter((c) => c.name !== 'process' && c.name !== 'health').every((c) => c.ok) && healthOk && contractOk;
  const out = { ok, version: PKG.version, url, checks };
  if (opts.json) console.log(JSON.stringify(out, null, 2));
  else {
    console.log(`  Hush doctor · v${PKG.version}`);
    for (const c of checks) console.log(`  ${c.ok ? '✓' : '✗'} ${c.name.padEnd(13)} ${c.detail}`);
  }
  process.exitCode = ok ? 0 : 1;
}

function usage() {
  console.log(`Hush 静契 v${PKG.version}

用法：
  node scripts/hush.mjs deploy [--port 4317] [--host 127.0.0.1] [--data-dir PATH] [--no-build] [--json]
  node scripts/hush.mjs status [--json]
  node scripts/hush.mjs stop [--json]
  node scripts/hush.mjs logs [--lines 80]
  node scripts/hush.mjs doctor [--json]
  node scripts/hush.mjs reset [--demo] --yes

npm 脚本：
  npm run deploy   npm run status   npm run logs   npm run stop   npm run restart   npm run reset
  npm run build    npm test         npm run smoke  npm run typecheck`);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const cmd = opts._[0] || 'help';
  if (opts.help || cmd === 'help') {
    usage();
    return;
  }
  if (cmd === 'version' || cmd === '--version') {
    console.log(PKG.version);
    return;
  }
  switch (cmd) {
    case 'deploy':
    case 'up':
    case 'restart':
      await cmdDeploy(opts);
      break;
    case 'status':
      await cmdStatus(opts);
      break;
    case 'stop':
      await cmdStop(opts);
      break;
    case 'logs':
      await cmdLogs(opts);
      break;
    case 'reset':
      await cmdReset(opts);
      break;
    case 'doctor':
      await cmdDoctor(opts);
      break;
    default:
      usage();
      process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
