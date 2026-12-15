import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_DATA_DIR = process.env.HUSH_DATA_DIR || path.join(__dirname, '..', '.data');

/* ------------------------------------------------------------------ */
/*  Time & small helpers                                               */
/* ------------------------------------------------------------------ */

export const pad2 = (n) => String(n).padStart(2, '0');

export function dateKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function minutesOfDay(ts) {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes();
}

export function hhmmToMinutes(value) {
  const [h, m] = String(value || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

export function isValidHHMM(value) {
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
}

export function inTimeRange(minute, start, end) {
  const a = hhmmToMinutes(start);
  const b = hhmmToMinutes(end);
  if (a === b) return false;
  return a < b ? minute >= a && minute < b : minute >= a || minute < b;
}

/** Timestamp at which a currently-active range ends. */
export function rangeEndAfter(nowTs, end) {
  const d = new Date(nowTs);
  const [eh, em] = String(end).split(':').map(Number);
  const endD = new Date(d.getFullYear(), d.getMonth(), d.getDate(), eh, em, 0, 0);
  if (endD.getTime() <= nowTs) endD.setDate(endD.getDate() + 1);
  return endD.getTime();
}

/** Next timestamp at which a range starts (today, tomorrow if already passed). */
export function rangeStartAfter(nowTs, start) {
  const d = new Date(nowTs);
  const [sh, sm] = String(start).split(':').map(Number);
  const startD = new Date(d.getFullYear(), d.getMonth(), d.getDate(), sh, sm, 0, 0);
  if (startD.getTime() <= nowTs) startD.setDate(startD.getDate() + 1);
  return startD.getTime();
}

export function startOfLocalDay(ts, offsetDays = 0) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + offsetDays, 0, 0, 0, 0).getTime();
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function uid(prefix = 'id') {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

/* ------------------------------------------------------------------ */
/*  Canonical JSON + Ed25519 signing                                   */
/* ------------------------------------------------------------------ */

export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function formatFingerprint(hex) {
  const groups = hex.toUpperCase().match(/.{1,4}/g) || [];
  return groups.slice(0, 8).join(' ');
}

/* ------------------------------------------------------------------ */
/*  Contract schema                                                    */
/* ------------------------------------------------------------------ */

export class ContractError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ContractError';
    this.code = 'INVALID_CONTRACT';
  }
}

export function defaultContractPayload() {
  return {
    title: '静契 · 与自己的约定',
    owner: '旅人',
    dailyGoalMinutes: 90,
    budgetMinutes: 30,
    passMinutes: 10,
    gracePasses: 3,
    curfew: { enabled: true, start: '00:30', end: '06:30' },
    focusWindows: [
      { id: 'w_morning', label: '上午深潜', start: '09:00', end: '12:00' },
      { id: 'w_afternoon', label: '午后专注', start: '14:00', end: '18:00' },
      { id: 'w_evening', label: '夜间收束', start: '20:30', end: '22:30' },
    ],
    rules: [
      { id: 'bilibili', name: '哔哩哔哩', host: 'bilibili.com', kind: 'site', policy: 'restrict', color: '#E0678A' },
      { id: 'douyin', name: '抖音', host: 'douyin.com', kind: 'site', policy: 'restrict', color: '#35312F' },
      { id: 'weibo', name: '微博', host: 'weibo.com', kind: 'site', policy: 'restrict', color: '#E0723A' },
      { id: 'xiaohongshu', name: '小红书', host: 'xiaohongshu.com', kind: 'site', policy: 'restrict', color: '#D8493F' },
      { id: 'steam', name: 'Steam', host: 'steam.exe', kind: 'app', policy: 'restrict', color: '#2C4A78' },
      { id: 'wechat', name: '微信', host: 'wechat.exe', kind: 'app', policy: 'allow', color: '#3F9D5C' },
      { id: 'music', name: '音乐', host: 'music.exe', kind: 'app', policy: 'allow', color: '#BE8F3C' },
    ],
  };
}

function clampInt(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
}

function cleanText(value, fallback, maxLen) {
  const s = String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim();
  return (s || fallback).slice(0, maxLen);
}

function slug(value, fallback) {
  const s = String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  return s || fallback;
}

export function normalizeContract(input, base) {
  const b = base && typeof base === 'object' ? base : defaultContractPayload();
  const src = input && typeof input === 'object' ? input : {};
  const payload = {
    title: cleanText(src.title, b.title, 40),
    owner: cleanText(src.owner, b.owner, 20),
    dailyGoalMinutes: clampInt(src.dailyGoalMinutes, 15, 480, b.dailyGoalMinutes),
    budgetMinutes: clampInt(src.budgetMinutes, 5, 240, b.budgetMinutes),
    passMinutes: clampInt(src.passMinutes, 5, 30, b.passMinutes),
    gracePasses: clampInt(src.gracePasses, 0, 8, b.gracePasses),
    curfew: { enabled: true, start: '00:30', end: '06:30' },
    focusWindows: [],
    rules: [],
  };

  const curfewSrc = src.curfew && typeof src.curfew === 'object' ? src.curfew : b.curfew;
  const curfewStart = String(curfewSrc.start ?? b.curfew.start);
  const curfewEnd = String(curfewSrc.end ?? b.curfew.end);
  if (!isValidHHMM(curfewStart) || !isValidHHMM(curfewEnd)) {
    throw new ContractError('宵禁时间格式无效，请使用 HH:MM。');
  }
  payload.curfew = { enabled: Boolean(curfewSrc.enabled), start: curfewStart, end: curfewEnd };

  const windowsSrc = Array.isArray(src.focusWindows) ? src.focusWindows : b.focusWindows;
  const usedWindowIds = new Set();
  payload.focusWindows = windowsSrc.slice(0, 6).map((w, i) => {
    const item = w && typeof w === 'object' ? w : {};
    const start = String(item.start ?? '09:00');
    const end = String(item.end ?? '10:00');
    if (!isValidHHMM(start) || !isValidHHMM(end)) {
      throw new ContractError('专注时段格式无效，请使用 HH:MM。');
    }
    let id = slug(item.id, `window-${i + 1}`);
    while (usedWindowIds.has(id)) id = `${id}-${i + 1}`;
    usedWindowIds.add(id);
    return {
      id,
      label: cleanText(item.label, '专注时段', 12),
      start,
      end,
    };
  });

  const rulesSrc = Array.isArray(src.rules) ? src.rules : b.rules;
  const usedRuleIds = new Set();
  payload.rules = rulesSrc.slice(0, 24).map((r, i) => {
    const item = r && typeof r === 'object' ? r : {};
    const name = cleanText(item.name, '未命名', 16);
    const host = cleanText(item.host, '', 80).toLowerCase();
    if (!host) throw new ContractError('每一条规则都需要一个域名或程序名。');
    const kind = item.kind === 'app' ? 'app' : 'site';
    const policy = item.policy === 'allow' ? 'allow' : 'restrict';
    let id = slug(item.id || name, `rule-${i + 1}`);
    while (usedRuleIds.has(id)) id = `${id}-${i + 1}`;
    usedRuleIds.add(id);
    const color = /^#[0-9a-fA-F]{6}$/.test(String(item.color || '')) ? String(item.color) : '#8C8475';
    return { id, name, host, kind, policy, color };
  });

  return payload;
}

/* ------------------------------------------------------------------ */
/*  Store factory                                                      */
/* ------------------------------------------------------------------ */

export function createStore(options = {}) {
  const dataDir = options.dataDir || DEFAULT_DATA_DIR;
  const clock = options.now || (() => Date.now());
  const seedDemo = options.seedDemo ?? process.env.HUSH_SEED_DEMO === '1';
  fs.mkdirSync(dataDir, { recursive: true });

  const keyFile = path.join(dataDir, 'keeper-key.json');
  const contractFile = path.join(dataDir, 'contract.json');
  const snapshotFile = path.join(dataDir, 'contract.snapshot.json');
  const stateFile = path.join(dataDir, 'state.json');

  const listeners = new Set();
  const notify = () => {
    for (const fn of listeners) {
      try {
        fn();
      } catch {
        /* listener errors must never break a mutation */
      }
    }
  };

  /* ---------- keys ---------- */
  let keyRecord;
  if (fs.existsSync(keyFile)) {
    keyRecord = JSON.parse(fs.readFileSync(keyFile, 'utf8'));
  } else {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
    const privateKeyPem = privateKey.export({ type: 'pkcs8', format: 'pem' });
    const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' });
    const spki = publicKey.export({ type: 'spki', format: 'der' });
    keyRecord = {
      algorithm: 'Ed25519',
      privateKeyPem,
      publicKeyPem,
      fingerprint: sha256Hex(spki),
      createdAt: clock(),
    };
    fs.writeFileSync(keyFile, JSON.stringify(keyRecord, null, 2), { mode: 0o600 });
  }
  const privateKeyObj = crypto.createPrivateKey(keyRecord.privateKeyPem);
  const publicKeyObj = crypto.createPublicKey(keyRecord.publicKeyPem);
  const keyId = `ed25519:${keyRecord.fingerprint.slice(0, 16)}`;

  const signText = (text) => crypto.sign(null, Buffer.from(text), privateKeyObj).toString('base64');
  const verifyText = (text, signature) => {
    try {
      return crypto.verify(null, Buffer.from(text), publicKeyObj, Buffer.from(signature, 'base64'));
    } catch {
      return false;
    }
  };

  /* ---------- files ---------- */
  function writeJsonAtomic(file, value) {
    const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
    fs.renameSync(tmp, file);
  }

  function makeContractEnvelope(payload) {
    const normalized = normalizeContract(payload);
    const signedAt = clock();
    const signature = signText(canonical(normalized));
    return {
      alg: 'Ed25519',
      keyId,
      signedAt,
      payload: normalized,
      signature,
      hash: sha256Hex(canonical(normalized)),
    };
  }

  const envelopeValid = (env) =>
    Boolean(env && env.payload && typeof env.signature === 'string' && verifyText(canonical(env.payload), env.signature));

  let activeEnvelope = null;
  let integrity = { valid: true, error: null, storedPayload: null };

  function readContractFile() {
    if (!fs.existsSync(contractFile)) return { missing: true, ok: false, env: null };
    try {
      const env = JSON.parse(fs.readFileSync(contractFile, 'utf8'));
      return { missing: false, ok: envelopeValid(env), env };
    } catch (err) {
      return { missing: false, ok: false, env: null, error: err.message };
    }
  }

  function readSnapshot() {
    if (!fs.existsSync(snapshotFile)) return null;
    try {
      const env = JSON.parse(fs.readFileSync(snapshotFile, 'utf8'));
      return envelopeValid(env) ? env : null;
    } catch {
      return null;
    }
  }

  function persistEnvelope(env) {
    writeJsonAtomic(contractFile, env);
    writeJsonAtomic(snapshotFile, env);
    activeEnvelope = env;
    integrity = { valid: true, error: null, storedPayload: null };
  }

  function refreshContract() {
    const disk = readContractFile();
    if (disk.ok) {
      if (!activeEnvelope || canonical(activeEnvelope.payload) !== canonical(disk.env.payload)) {
        activeEnvelope = disk.env;
        persistEnvelope(disk.env);
      } else {
        activeEnvelope = disk.env;
      }
      integrity = { valid: true, error: null, storedPayload: null };
    } else if (disk.missing) {
      const env = makeContractEnvelope(defaultContractPayload());
      persistEnvelope(env);
    } else {
      // Tampered or unreadable: keep enforcing the last valid snapshot.
      const snap = activeEnvelope || readSnapshot();
      if (snap && envelopeValid(snap)) activeEnvelope = snap;
      else {
        activeEnvelope = makeContractEnvelope(defaultContractPayload());
        writeJsonAtomic(snapshotFile, activeEnvelope);
      }
      integrity = {
        valid: false,
        error: disk.env
          ? '契约签名校验失败：磁盘上的契约内容与签名不一致，可能被改动。当前仍按上一次有效签署的契约执行。'
          : '契约文件无法解析，当前仍按上一次有效签署的契约执行。',
        storedPayload: disk.env ? disk.env.payload : null,
      };
    }
    return activeEnvelope;
  }

  // Initial contract load / creation
  if (!fs.existsSync(contractFile)) {
    persistEnvelope(makeContractEnvelope(defaultContractPayload()));
  } else {
    refreshContract();
  }

  const contractHash = () => activeEnvelope.hash || sha256Hex(canonical(activeEnvelope.payload));

  /* ---------- pass signing ---------- */
  function makePassRecord(input) {
    const contract = activeEnvelope.payload;
    const id = input.id || uid('pass');
    const createdAt = input.createdAt ?? clock();
    const minutes = input.minutes ?? contract.passMinutes;
    const base = {
      type: 'hush-pass',
      id,
      createdAt,
      expiresAt: createdAt + minutes * 60000,
      minutes,
      contractHash: input.contractHash || contractHash(),
    };
    const siteName = typeof input.site === 'string' ? input.site : input.site?.name || input.siteName || '';
    const signature = signText(canonical({ ...base, site: siteName, reason: input.reason || '' }));
    return {
      ...base,
      site: siteName,
      reason: input.reason || '',
      source: input.source || 'calm',
      signature,
      endedAt: null,
      endedReason: null,
    };
  }

  function passSignatureValid(pass) {
    if (!pass || typeof pass.signature !== 'string') return false;
    const base = {
      type: 'hush-pass',
      id: pass.id,
      createdAt: pass.createdAt,
      expiresAt: pass.expiresAt,
      minutes: pass.minutes,
      contractHash: pass.contractHash,
      site: pass.site || '',
      reason: pass.reason || '',
    };
    return verifyText(canonical(base), pass.signature);
  }

  function publicPass(pass, nowTs) {
    if (!pass) return null;
    const expired = pass.expiresAt <= nowTs;
    const bound = pass.contractHash === contractHash();
    const signatureValid = passSignatureValid(pass);
    const status = pass.endedAt
      ? pass.endedReason === 'invalidated'
        ? 'invalidated'
        : pass.endedReason === 'expired'
          ? 'expired'
          : 'ended'
      : !bound
        ? 'invalidated'
        : expired
          ? 'expired'
          : 'active';
    return {
      ...pass,
      status,
      signatureValid,
      remainingMs: status === 'active' ? pass.expiresAt - nowTs : 0,
    };
  }

  function activePassRecord(state, nowTs) {
    const list = [...state.passes].sort((a, b) => b.createdAt - a.createdAt);
    for (const p of list) {
      if (p.endedAt) continue;
      if (p.expiresAt <= nowTs) continue;
      if (p.contractHash !== contractHash()) continue;
      if (!passSignatureValid(p)) continue;
      return p;
    }
    return null;
  }

  /* ---------- seeding ---------- */
  function seedState(nowTs, { demo = false } = {}) {
    const contract = activeEnvelope.payload;
    if (!demo) {
      // Real first run: a clean personal ledger with a single welcome note.
      // No fabricated sessions, passes, urges or tasks.
      return {
        version: 1,
        seededAt: nowTs,
        demo: false,
        intention: '',
        tasks: [],
        sessions: [],
        activeSession: null,
        passes: [],
        urges: [],
        messages: [
          {
            id: uid('msg'),
            role: 'keeper',
            text: `静契已落印：专注目标 ${contract.dailyGoalMinutes} 分钟，每日放行额度 ${contract.budgetMinutes} 分钟，每次 ${contract.passMinutes} 分钟，宽限 ${contract.gracePasses} 次。想歇一会儿的时候，去静室坐 24 秒，我们再一起决定。`,
            at: nowTs,
          },
        ],
      };
    }

    const rand = mulberry32(0x51a7c0de);
    const dayBase = (offset) => startOfLocalDay(nowTs, offset);
    const sessions = [];
    const passes = [];
    const urges = [];

    const plan = [
      { offset: -6, sessions: [[9, 10, 25, '读完《深度工作》第一章', 'rain'], [14, 20, 25, '整理课程笔记', 'space'], [20, 40, 20, '复盘今天', 'rain']] },
      { offset: -5, sessions: [[8, 50, 25, '写周报初稿', 'rain'], [10, 30, 45, '梳理项目结构', 'space'], [15, 10, 25, '阅读文献', 'rain'], [21, 0, 15, '收尾与整理', 'ember']] },
      { offset: -4, sessions: [[10, 0, 25, '复习错题', 'rain'], [16, 0, 15, '整理灵感', 'space']] },
      { offset: -3, sessions: [[9, 0, 45, '完成方案大纲', 'rain'], [14, 30, 25, '打磨细节', 'space'], [19, 50, 25, '写代码', 'ember']] },
      { offset: -2, sessions: [[9, 20, 25, '整理待办', 'rain'], [11, 0, 25, '专注写作', 'rain'], [15, 0, 45, '设计稿走查', 'space'], [20, 30, 15, '读书', 'ember']] },
      { offset: -1, sessions: [[9, 30, 25, '写完报告', 'rain'], [14, 40, 30, '专注编码', 'space'], [20, 20, 20, '复盘与计划', 'rain']] },
    ];

    for (const day of plan) {
      for (const [hour, minute, planned, goal, sound] of day.sessions) {
        const startedAt = dayBase(day.offset) + (hour * 60 + minute) * 60000;
        sessions.push({
          id: uid('sess'),
          startedAt,
          endedAt: startedAt + planned * 60000,
          plannedMinutes: planned,
          focusedSeconds: planned * 60,
          status: 'completed',
          goal,
          sound,
          drifts: Math.floor(rand() * 2.2),
          seed: true,
        });
      }
    }

    const pastUrges = [
      { offset: -5, hour: 21, minute: 5, trigger: '想刷一下', source: 'calm', outcome: 'resisted', note: '其实也没那么想看。' },
      { offset: -5, hour: 22, minute: 40, trigger: '累了想歇', source: 'calm', outcome: 'accepted', site: '哔哩哔哩', note: '看了两集番剧。' },
      { offset: -3, hour: 21, minute: 20, trigger: '想看视频', source: 'keeper', outcome: 'resisted', note: '' },
      { offset: -3, hour: 15, minute: 35, trigger: '卡住了想逃', source: 'calm', outcome: 'resisted', note: '回到任务后反而顺了。' },
      { offset: -2, hour: 20, minute: 55, trigger: '想回复消息', source: 'calm', outcome: 'resisted', note: '' },
      { offset: -2, hour: 23, minute: 10, trigger: '想看视频', source: 'keeper', outcome: 'accepted', site: '哔哩哔哩', note: '留给了自己十分钟。' },
      { offset: -1, hour: 21, minute: 45, trigger: '想刷一下', source: 'calm', outcome: 'resisted', note: '' },
    ];

    for (const item of pastUrges) {
      const at = dayBase(item.offset) + (item.hour * 60 + item.minute) * 60000;
      const urge = {
        id: uid('urge'),
        at,
        trigger: item.trigger,
        note: item.note,
        source: item.source,
        verdict: 'granted',
        reason: 'ok',
        outcome: item.outcome,
        resolvedAt: at + 30000,
        passId: null,
        minutes: contract.passMinutes,
        seed: true,
      };
      if (item.outcome === 'accepted') {
        const pass = makePassRecord({
          createdAt: at + 40000,
          minutes: contract.passMinutes,
          reason: item.trigger,
          source: item.source,
          site: item.site,
        });
        pass.endedAt = pass.expiresAt;
        pass.endedReason = 'expired';
        passes.push(pass);
        urge.passId = pass.id;
        urge.resolvedAt = pass.createdAt;
      }
      urges.push(urge);
    }

    // Today's live-ish sample: a finished session, a used pass, a resisted urge.
    const todayStart = startOfLocalDay(nowTs, 0);
    const intent = '完成 Hush 的体验走查与细节打磨';
    const taskList = [
      { id: uid('task'), text: '整理今天的三件事，排好顺序', done: true, createdAt: nowTs - 3 * 3600000 },
      { id: uid('task'), text: '留出一段不被打断的时间做事', done: false, createdAt: nowTs - 3 * 3600000 + 60000 },
      { id: uid('task'), text: '出门走一走，让眼睛离开屏幕', done: false, createdAt: nowTs - 3 * 3600000 + 120000 },
    ];

    let sStart = Math.max(todayStart + 30 * 60000, nowTs - 100 * 60000);
    if (sStart + 20 * 60000 <= nowTs - 60000) {
      sessions.push({
        id: uid('sess'),
        startedAt: sStart,
        endedAt: sStart + 20 * 60000,
        plannedMinutes: 20,
        focusedSeconds: 20 * 60,
        status: 'completed',
        goal: '梳理竞品差异与核心卖点',
        sound: 'rain',
        drifts: 1,
        seed: true,
      });
    }

    let pAt = Math.max(todayStart + 10 * 60000, nowTs - 55 * 60000);
    if (pAt + 10 * 60000 <= nowTs - 30000) {
      const pass = makePassRecord({
        createdAt: pAt,
        minutes: contract.passMinutes,
        reason: '想歇一会儿',
        source: 'calm',
        site: '哔哩哔哩',
      });
      pass.endedAt = pass.expiresAt;
      pass.endedReason = 'expired';
      passes.push(pass);
      urges.push({
        id: uid('urge'),
        at: pAt - 30000,
        trigger: '想歇一会儿',
        note: '只看一集。',
        source: 'calm',
        verdict: 'granted',
        reason: 'ok',
        outcome: 'accepted',
        resolvedAt: pAt,
        passId: pass.id,
        minutes: pass.minutes,
        seed: true,
      });
    }

    let rAt = Math.max(todayStart + 5 * 60000, nowTs - 80 * 60000);
    if (rAt < nowTs - 20000) {
      urges.push({
        id: uid('urge'),
        at: rAt,
        trigger: '想刷一下',
        note: '',
        source: 'calm',
        verdict: 'granted',
        reason: 'ok',
        outcome: 'resisted',
        resolvedAt: rAt + 12000,
        passId: null,
        minutes: contract.passMinutes,
        seed: true,
      });
    }

    sessions.sort((a, b) => a.startedAt - b.startedAt);
    urges.sort((a, b) => a.at - b.at);
    passes.sort((a, b) => a.createdAt - b.createdAt);

    const messages = [
      {
        id: uid('msg'),
        role: 'user',
        text: '今天也拜托你了。',
        at: nowTs - 22 * 60000,
      },
      {
        id: uid('msg'),
        role: 'keeper',
        text: `交给我吧。契约已经签好：专注目标 ${contract.dailyGoalMinutes} 分钟，放行额度 ${contract.budgetMinutes} 分钟，每次 ${contract.passMinutes} 分钟，宽限 ${contract.gracePasses} 次。想要喘口气的时候，去静室坐一会儿，我们再一起决定。`,
        at: nowTs - 21 * 60000,
      },
    ];

    return {
      version: 1,
      seededAt: nowTs,
      demo: true,
      intention: intent,
      tasks: taskList,
      sessions,
      activeSession: null,
      passes,
      urges,
      messages,
    };
  }

  function loadState() {
    if (!fs.existsSync(stateFile)) {
      const seeded = seedState(clock(), { demo: seedDemo });
      writeJsonAtomic(stateFile, seeded);
      return seeded;
    }
    try {
      const parsed = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      return {
        version: 1,
        seededAt: parsed.seededAt || clock(),
        demo: Boolean(parsed.demo),
        intention: parsed.intention || '',
        tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
        sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
        activeSession: parsed.activeSession || null,
        passes: Array.isArray(parsed.passes) ? parsed.passes : [],
        urges: Array.isArray(parsed.urges) ? parsed.urges : [],
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
      };
    } catch {
      // Keep the unreadable file for manual recovery instead of silently losing it.
      try {
        fs.renameSync(stateFile, `${stateFile}.corrupt.${Date.now()}`);
      } catch {
        /* best effort */
      }
      const seeded = seedState(clock(), { demo: seedDemo });
      writeJsonAtomic(stateFile, seeded);
      return seeded;
    }
  }

  let state = loadState();
  const save = () => writeJsonAtomic(stateFile, state);

  /* ---------- policy ---------- */
  function computeDayStats(nowTs, contract) {
    const key = dateKey(nowTs);
    const daySessions = state.sessions.filter((s) => dateKey(s.startedAt) === key);
    const focusSeconds = daySessions.reduce((sum, s) => sum + (s.focusedSeconds || 0), 0);
    const passesToday = state.passes.filter((p) => dateKey(p.createdAt) === key);
    const grantedMinutes = passesToday.reduce((sum, p) => sum + (p.minutes || 0), 0);
    return {
      dateKey: key,
      focusSeconds,
      focusMinutes: Math.round(focusSeconds / 60),
      goalMinutes: contract.dailyGoalMinutes,
      budgetMinutes: contract.budgetMinutes,
      grantedMinutes,
      remainingBudget: Math.max(0, contract.budgetMinutes - grantedMinutes),
      passesUsed: passesToday.length,
      passMinutes: contract.passMinutes,
      gracePasses: contract.gracePasses,
      graceLeft: Math.max(0, contract.gracePasses - passesToday.length),
      sessionsToday: daySessions.length,
    };
  }

  function evaluateAccess(nowTs) {
    const contract = activeEnvelope.payload;
    const stats = computeDayStats(nowTs, contract);
    const minute = minutesOfDay(nowTs);
    const curfewActive = contract.curfew.enabled && inTimeRange(minute, contract.curfew.start, contract.curfew.end);
    const activePass = activePassRecord(state, nowTs);
    const base = {
      allowed: false,
      reason: 'ok',
      minute,
      stats,
      curfewActive,
      curfew: contract.curfew,
      passMinutes: contract.passMinutes,
      nextWindowEndAt: curfewActive ? rangeEndAfter(nowTs, contract.curfew.end) : null,
    };
    if (curfewActive) {
      return { ...base, reason: 'curfew', message: `现在是宵禁时段（${contract.curfew.start}–${contract.curfew.end}），不放行。` };
    }
    if (activePass) {
      return { ...base, reason: 'active_pass', activePass: publicPass(activePass, nowTs), message: '已经有一张通行证生效中，先用完它。' };
    }
    if (contract.gracePasses <= 0 || stats.graceLeft <= 0) {
      return { ...base, reason: 'grace', message: `今天的 ${contract.gracePasses} 次宽限已经用完了。` };
    }
    if (stats.grantedMinutes + contract.passMinutes > contract.budgetMinutes) {
      return {
        ...base,
        reason: 'budget',
        message:
          stats.remainingBudget > 0
            ? `今天只剩 ${stats.remainingBudget} 分钟放行额度，不够一张 ${contract.passMinutes} 分钟的通行证。`
            : '今天的放行额度已经用完了。',
      };
    }
    return {
      ...base,
      allowed: true,
      reason: 'ok',
      minutes: contract.passMinutes,
      message: `准予放行 ${contract.passMinutes} 分钟。`,
    };
  }

  function currentWindow(contract, nowTs) {
    const m = minutesOfDay(nowTs);
    return contract.focusWindows.find((w) => inTimeRange(m, w.start, w.end)) || null;
  }

  function nextBoundary(contract, nowTs) {
    const m = minutesOfDay(nowTs);
    const candidates = [];
    if (contract.curfew.enabled) {
      if (inTimeRange(m, contract.curfew.start, contract.curfew.end)) {
        candidates.push({ type: 'curfew_end', label: '宵禁结束', at: rangeEndAfter(nowTs, contract.curfew.end) });
      } else {
        candidates.push({ type: 'curfew_start', label: '宵禁开始', at: rangeStartAfter(nowTs, contract.curfew.start) });
      }
    }
    for (const w of contract.focusWindows) {
      if (inTimeRange(m, w.start, w.end)) {
        candidates.push({ type: 'window_end', label: `${w.label}结束`, at: rangeEndAfter(nowTs, w.end), window: w });
      } else {
        candidates.push({ type: 'window_start', label: `${w.label}开始`, at: rangeStartAfter(nowTs, w.start), window: w });
      }
    }
    candidates.sort((a, b) => a.at - b.at);
    return candidates[0] || null;
  }

  /* ---------- streak ---------- */
  function computeStreak(nowTs) {
    const days = new Set(state.sessions.filter((s) => (s.focusedSeconds || 0) > 0).map((s) => dateKey(s.startedAt)));
    let offset = days.has(dateKey(nowTs)) ? 0 : -1;
    let count = 0;
    while (days.has(dateKey(startOfLocalDay(nowTs, offset)))) {
      count += 1;
      offset -= 1;
    }
    return count;
  }

  /* ---------- session helpers ---------- */
  function sessionElapsedMs(session, nowTs) {
    if (!session) return 0;
    const pausedNow = session.pausedAt ? nowTs - session.pausedAt : 0;
    return Math.max(0, nowTs - session.startedAt - (session.pausedTotalMs || 0) - pausedNow);
  }

  function finalizeSession(nowTs, status) {
    const session = state.activeSession;
    if (!session) return null;
    const plannedMs = session.plannedMinutes * 60000;
    const elapsed = Math.min(plannedMs, sessionElapsedMs(session, nowTs));
    const record = {
      id: session.id,
      startedAt: session.startedAt,
      endedAt: nowTs,
      plannedMinutes: session.plannedMinutes,
      focusedSeconds: Math.round(elapsed / 1000),
      status,
      goal: session.goal,
      sound: session.sound,
      drifts: session.drifts || 0,
      driftLog: session.driftLog || [],
      seed: false,
    };
    state.sessions.push(record);
    state.sessions.sort((a, b) => a.startedAt - b.startedAt);
    state.activeSession = null;
    return record;
  }

  function autoFinalize(nowTs) {
    const session = state.activeSession;
    if (!session) return false;
    if (session.pausedAt) return false;
    const elapsed = sessionElapsedMs(session, nowTs);
    if (elapsed >= session.plannedMinutes * 60000) {
      finalizeSession(nowTs, 'completed');
      save();
      return true;
    }
    return false;
  }

  function publicActiveSession(nowTs) {
    const s = state.activeSession;
    if (!s) return null;
    const plannedMs = s.plannedMinutes * 60000;
    const elapsedMs = Math.min(plannedMs, sessionElapsedMs(s, nowTs));
    const paused = Boolean(s.pausedAt);
    return {
      id: s.id,
      startedAt: s.startedAt,
      plannedMinutes: s.plannedMinutes,
      plannedMs,
      elapsedMs,
      remainingMs: Math.max(0, plannedMs - elapsedMs),
      paused,
      pausedAt: s.pausedAt || null,
      goal: s.goal,
      sound: s.sound,
      drifts: s.drifts || 0,
      driftLog: s.driftLog || [],
    };
  }

  /* ---------- public state ---------- */
  function publicState() {
    const nowTs = clock();
    refreshContract();
    if (autoFinalize(nowTs)) notify();
    const contract = activeEnvelope.payload;
    const stats = computeDayStats(nowTs, contract);
    const evaluation = evaluateAccess(nowTs);
    const activePass = activePassRecord(state, nowTs);
    const win = currentWindow(contract, nowTs);
    const boundary = nextBoundary(contract, nowTs);
    const nowMinute = minutesOfDay(nowTs);
    return {
      now: nowTs,
      contract: {
        valid: integrity.valid,
        error: integrity.error,
        storedPayload: integrity.storedPayload,
        payload: contract,
        signedAt: activeEnvelope.signedAt,
        signature: activeEnvelope.signature,
        hash: contractHash(),
        hashShort: contractHash().slice(0, 12),
        keyId,
        fingerprint: keyRecord.fingerprint,
        fingerprintShort: formatFingerprint(keyRecord.fingerprint),
        publicKeyPem: keyRecord.publicKeyPem,
        algorithm: 'Ed25519',
      },
      today: { ...stats, focusSeconds: stats.focusSeconds + (state.activeSession && !state.activeSession.pausedAt ? Math.round(sessionElapsedMs(state.activeSession, nowTs) / 1000) : 0) },
      policyNow: {
        curfewActive: Boolean(evaluation.curfewActive),
        inWindow: win,
        nextBoundary: boundary,
        evaluation: {
          allowed: evaluation.allowed,
          reason: evaluation.reason,
          message: evaluation.message,
          minutes: evaluation.minutes || contract.passMinutes,
        },
        activePass: publicPass(activePass, nowTs),
      },
      activeSession: publicActiveSession(nowTs),
      activePass: publicPass(activePass, nowTs),
      sessions: state.sessions,
      passes: state.passes.map((p) => publicPass(p, nowTs)),
      urges: state.urges,
      messages: state.messages,
      tasks: state.tasks,
      intention: state.intention,
      streak: computeStreak(nowTs),
      stats: {
        totalSessions: state.sessions.length,
        totalFocusSeconds: state.sessions.reduce((a, s) => a + (s.focusedSeconds || 0), 0),
      },
    };
  }

  /* ---------- mutations ---------- */
  function signContract(input) {
    const nowTs = clock();
    const candidate = normalizeContract(input, activeEnvelope.payload);
    const env = makeContractEnvelope(candidate);
    // A re-signed contract invalidates any live pass (bound to previous bytes).
    for (const p of state.passes) {
      if (!p.endedAt && p.expiresAt > nowTs) {
        p.endedAt = nowTs;
        p.endedReason = 'invalidated';
      }
    }
    persistEnvelope(env);
    save();
    notify();
    return publicState();
  }

  function verifyContractOnDisk() {
    refreshContract();
    const disk = readContractFile();
    const payload = disk.ok ? disk.env.payload : activeEnvelope.payload;
    return {
      verified: Boolean(disk.ok) && integrity.valid,
      checkedAt: clock(),
      error: integrity.error,
      storedOnDisk: !disk.missing,
      hash: sha256Hex(canonical(payload)),
      signature: disk.ok ? disk.env.signature : activeEnvelope.signature,
      signedAt: disk.ok ? disk.env.signedAt : activeEnvelope.signedAt,
      fingerprint: keyRecord.fingerprint,
      fingerprintShort: formatFingerprint(keyRecord.fingerprint),
      publicKeyPem: keyRecord.publicKeyPem,
      algorithm: 'Ed25519',
      activePayload: activeEnvelope.payload,
    };
  }

  function addTask(text) {
    const clean = cleanText(text, '', 80);
    if (!clean) throw new Error('任务内容不能为空。');
    const task = { id: uid('task'), text: clean, done: false, createdAt: clock() };
    state.tasks.push(task);
    save();
    notify();
    return task;
  }

  function updateTask(id, patch) {
    const task = state.tasks.find((t) => t.id === id);
    if (!task) throw new Error('找不到这条任务。');
    if (typeof patch.done === 'boolean') task.done = patch.done;
    if (typeof patch.text === 'string') {
      const clean = cleanText(patch.text, '', 80);
      if (!clean) throw new Error('任务内容不能为空。');
      task.text = clean;
    }
    save();
    notify();
    return task;
  }

  function removeTask(id) {
    state.tasks = state.tasks.filter((t) => t.id !== id);
    save();
    notify();
  }

  function setIntention(text) {
    state.intention = cleanText(text, '', 80);
    save();
    notify();
    return state.intention;
  }

  function startSession({ minutes, goal, sound }) {
    const nowTs = clock();
    autoFinalize(nowTs);
    if (state.activeSession) {
      const err = new Error('已经有一轮专注正在进行。');
      err.status = 409;
      throw err;
    }
    const plannedMinutes = clampInt(minutes, 5, 120, 25);
    const allowedSounds = ['none', 'rain', 'space', 'ember'];
    const session = {
      id: uid('sess'),
      startedAt: nowTs,
      plannedMinutes,
      pausedAt: null,
      pausedTotalMs: 0,
      goal: cleanText(goal, state.intention || '专注', 80),
      sound: allowedSounds.includes(sound) ? sound : 'rain',
      drifts: 0,
      driftLog: [],
    };
    state.activeSession = session;
    save();
    notify();
    return publicState();
  }

  function sessionAction(action, payload = {}) {
    const nowTs = clock();
    autoFinalize(nowTs);
    if (!state.activeSession) {
      const err = new Error('当前没有进行中的专注。');
      err.status = 409;
      throw err;
    }
    const session = state.activeSession;
    if (action === 'pause') {
      if (!session.pausedAt) session.pausedAt = nowTs;
    } else if (action === 'resume') {
      if (session.pausedAt) {
        session.pausedTotalMs = (session.pausedTotalMs || 0) + (nowTs - session.pausedAt);
        session.pausedAt = null;
      }
    } else if (action === 'drift') {
      const seconds = Math.max(1, Math.min(3600, Math.round(Number(payload.seconds) || 0)));
      session.drifts = (session.drifts || 0) + 1;
      session.driftLog = session.driftLog || [];
      session.driftLog.push({ at: nowTs, seconds });
    } else if (action === 'complete') {
      finalizeSession(nowTs, 'completed');
    } else if (action === 'abandon') {
      finalizeSession(nowTs, 'ended_early');
    } else {
      const err = new Error('不支持的操作。');
      err.status = 400;
      throw err;
    }
    save();
    notify();
    return publicState();
  }

  function grantPass({ reason, source, site, nowTs }) {
    const ts = nowTs ?? clock();
    const contract = activeEnvelope.payload;
    const pass = makePassRecord({
      createdAt: ts,
      minutes: contract.passMinutes,
      reason: reason || '静室放行',
      source: source || 'calm',
      site: site || '',
    });
    state.passes.push(pass);
    state.passes.sort((a, b) => a.createdAt - b.createdAt);
    return pass;
  }

  function evaluateUrge({ trigger, note, source, site }) {
    const nowTs = clock();
    autoFinalize(nowTs);
    const evaluation = evaluateAccess(nowTs);
    const urge = {
      id: uid('urge'),
      at: nowTs,
      trigger: cleanText(trigger, '说不清', 20),
      note: cleanText(note, '', 140),
      source: ['calm', 'focus', 'home', 'keeper'].includes(source) ? source : 'calm',
      site: cleanText(site, '', 30),
      verdict: evaluation.allowed ? 'granted' : 'denied',
      reason: evaluation.reason,
      outcome: evaluation.allowed ? 'pending' : 'denied',
      resolvedAt: evaluation.allowed ? null : nowTs,
      passId: null,
      minutes: evaluation.passMinutes,
    };
    state.urges.push(urge);
    save();
    notify();
    return {
      urge,
      evaluation: {
        allowed: evaluation.allowed,
        reason: evaluation.reason,
        message: evaluation.message,
        minutes: evaluation.passMinutes,
        curfewActive: evaluation.curfewActive,
        curfew: evaluation.curfew,
        nextWindowEndAt: evaluation.nextWindowEndAt,
        stats: evaluation.stats,
        activePass: evaluation.activePass || null,
      },
    };
  }

  function decideUrge(id, accept) {
    const nowTs = clock();
    autoFinalize(nowTs);
    const urge = state.urges.find((u) => u.id === id);
    if (!urge) {
      const err = new Error('找不到这条静室记录。');
      err.status = 404;
      throw err;
    }
    if (urge.outcome !== 'pending') {
      return { verdict: urge.outcome, urge, pass: urge.passId ? publicPass(state.passes.find((p) => p.id === urge.passId), nowTs) : null, state: publicState() };
    }
    if (!accept) {
      urge.outcome = 'resisted';
      urge.resolvedAt = nowTs;
      save();
      notify();
      return { verdict: 'resisted', urge, pass: null, state: publicState() };
    }
    const evaluation = evaluateAccess(nowTs);
    if (!evaluation.allowed) {
      urge.verdict = 'denied';
      urge.reason = evaluation.reason;
      urge.outcome = 'denied';
      urge.resolvedAt = nowTs;
      save();
      notify();
      return { verdict: 'denied', urge, pass: null, evaluation: { allowed: false, reason: evaluation.reason, message: evaluation.message }, state: publicState() };
    }
    const pass = grantPass({ reason: urge.trigger, source: urge.source, site: urge.site, nowTs });
    urge.outcome = 'accepted';
    urge.verdict = 'granted';
    urge.reason = 'ok';
    urge.resolvedAt = nowTs;
    urge.passId = pass.id;
    save();
    notify();
    return { verdict: 'accepted', urge, pass: publicPass(pass, nowTs), state: publicState() };
  }

  function endPass(id) {
    const nowTs = clock();
    const pass = state.passes.find((p) => p.id === id);
    if (!pass) {
      const err = new Error('找不到这张通行证。');
      err.status = 404;
      throw err;
    }
    if (!pass.endedAt) {
      pass.endedAt = nowTs;
      pass.endedReason = 'ended_early';
    }
    save();
    notify();
    return publicState();
  }

  /* ---------- keeper chat ---------- */
  function pushMessage(role, text, extra = {}) {
    const msg = { id: uid('msg'), role, text, at: clock(), ...extra };
    state.messages.push(msg);
    if (state.messages.length > 120) state.messages = state.messages.slice(-120);
    return msg;
  }

  function matchSite(text, contract) {
    const lower = text.toLowerCase();
    const compact = lower.replace(/\s+/g, '');
    const aliases = {
      bilibili: ['b站', 'bilibili', '哔哩', '番剧'],
      douyin: ['抖音', 'douyin', 'tiktok'],
      weibo: ['微博', 'weibo'],
      xiaohongshu: ['小红书', 'xiaohongshu', '红书'],
      steam: ['steam', '游戏'],
      music: ['音乐', 'music', '听歌'],
      wechat: ['微信', 'wechat'],
    };
    for (const rule of contract.rules) {
      const names = [rule.name.toLowerCase(), rule.host.replace(/\.(com|cn|net|exe)$/i, '').toLowerCase(), rule.id];
      if (names.some((n) => n && compact.includes(n))) return rule;
      if (aliases[rule.id] && aliases[rule.id].some((a) => compact.includes(a))) return rule;
    }
    return null;
  }

  function summarizeContract() {
    const c = activeEnvelope.payload;
    const st = computeDayStats(clock(), c);
    const curfew = c.curfew.enabled ? `${c.curfew.start}–${c.curfew.end}` : '未开启';
    const restricted = c.rules.filter((r) => r.policy === 'restrict').map((r) => r.name).join('、') || '无';
    return [
      `今天的目标是 ${st.goalMinutes} 分钟，已经专注 ${st.focusMinutes} 分钟。`,
      `放行额度用了 ${st.grantedMinutes}/${st.budgetMinutes} 分钟，宽限用了 ${st.passesUsed}/${st.gracePasses} 次，每次可签 ${c.passMinutes} 分钟。`,
      `宵禁：${curfew}。受限清单：${restricted}。`,
      `所有规则都在已签署的契约里，我只按它办事。`,
    ].join('\n');
  }

  function keeperChat(text) {
    const nowTs = clock();
    autoFinalize(nowTs);
    const raw = cleanText(text, '', 300);
    if (!raw) throw new Error('消息不能为空。');
    const userMsg = pushMessage('user', raw);
    const contract = activeEnvelope.payload;
    const lower = raw.toLowerCase();
    const reply = (body, extra = {}) => {
      const keeperMsg = pushMessage('keeper', body, extra);
      save();
      notify();
      return { userMessage: userMsg, keeperMessage: keeperMsg, state: publicState() };
    };

    const has = (...words) => words.some((w) => lower.includes(w));
    const site = matchSite(raw, contract);
    const unlockWords = ['放行', '解锁', '通行证', '歇', '休息', '喘口气', '放松', '摸鱼', '视频', '刷', '玩', '看', 'break', 'unlock', 'pass', '再给', '再来', '申请'];
    const questionWords = ['约定', '契约', '规则', '额度', '宵禁', '还剩', '宽限', '状态', '统计', '今天怎么样', '今天如何', '目标'];
    const calmWords = ['静室', '冷静', '冲动', '放弃', '好难', '不想', '撑不住', '难受', '焦虑', '烦'];
    const wantsUnlock = Boolean(site && site.policy === 'restrict') || has(...unlockWords);

    if (site && site.policy === 'allow' && !has(...questionWords) && !has(...calmWords)) {
      return reply(`「${site.name}」在你的契约里是始终允许的，不用申请通行证。放心用。`);
    }

    if (has('静室', '去静室', '坐一会', '冷静一下') || has(...calmWords)) {
      if (has('放弃', '好难', '不想', '撑不住', '难受', '焦虑', '烦')) {
        return reply(
          `听起来现在不太好受。先别急着给自己下结论，我们只做一件很小的事：去静室坐 24 秒，只呼吸，不做决定。\n如果还是想停下来，也没关系，等你回来我们再谈。`,
          { action: 'calm' }
        );
      }
      return reply('好，去静室坐一会儿。跟着圆环呼吸，等心跳慢下来，我们再决定要不要放行。', { action: 'calm' });
    }

    if (has(...questionWords) && !wantsUnlock) {
      return reply(summarizeContract());
    }

    if (wantsUnlock) {
      if (site && site.policy === 'allow') {
        return reply(`「${site.name}」是始终允许的，不需要走静室，也不用消耗额度。`);
      }
      const evaluation = evaluateAccess(nowTs);
      const label = site ? site.name : '分心站点与应用';
      const requested = raw.match(/(\d+)\s*分钟/);
      const requestedMinutes = requested ? Number(requested[1]) : null;
      const urge = {
        id: uid('urge'),
        at: nowTs,
        trigger: site ? `想在守约人处看${site.name}` : '在守约人处申请放行',
        note: raw,
        source: 'keeper',
        site: site ? site.name : '',
        verdict: evaluation.allowed ? 'granted' : 'denied',
        reason: evaluation.reason,
        outcome: evaluation.allowed ? 'accepted' : 'denied',
        resolvedAt: nowTs,
        passId: null,
        minutes: evaluation.passMinutes,
      };
      if (!evaluation.allowed) {
        state.urges.push(urge);
        if (evaluation.reason === 'curfew') {
          const end = new Date(evaluation.nextWindowEndAt);
          const hh = `${pad2(end.getHours())}:${pad2(end.getMinutes())}`;
          return reply(
            `现在 ${contract.curfew.start}–${contract.curfew.end} 是宵禁时段，${end.getHours() < 12 ? '天亮以后' : `到 ${hh} 以后`}再来找我。\n我不给你签，是为了保护明天早上的你。`,
            { action: 'none' }
          );
        }
        if (evaluation.reason === 'active_pass') {
          return reply('你手上还有一张通行证没用完。先用完它，回来我们再谈下一张。');
        }
        if (evaluation.reason === 'budget') {
          return reply(
            `今天的放行额度只剩 ${evaluation.stats.remainingBudget} 分钟，不够签一张 ${evaluation.passMinutes} 分钟的通行证。\n要不我们换个方式：去静室坐一会儿，或者只挑一件小事做完，再回来告诉我。`
          );
        }
        return reply('今天的宽限次数已经用完了。契约就是这么写的，我不能绕过去。\n如果今晚确实需要例外，可以到「契约」里重新约定并签署——但那是改约定，不是躲约定。');
      }
      const pass = grantPass({ reason: urge.trigger, source: 'keeper', site: label, nowTs });
      urge.passId = pass.id;
      state.urges.push(urge);
      const reqNote =
        requestedMinutes && requestedMinutes !== evaluation.passMinutes
          ? `契约里每次放行固定是 ${evaluation.passMinutes} 分钟，我按 ${evaluation.passMinutes} 分钟给你签。`
          : '';
      const curfewNote = contract.curfew.enabled ? `\n到点前回来；${contract.curfew.start} 以后是宵禁。` : '';
      return reply(
        `好，我给你签一张 ${evaluation.passMinutes} 分钟的通行证，用于${label}。${reqNote}\n今天还剩 ${evaluation.stats.remainingBudget - evaluation.passMinutes} 分钟额度、${evaluation.stats.graceLeft - 1} 次宽限。去看吧，到点回来。${curfewNote}`,
        { passId: pass.id }
      );
    }

    if (has('你好', '您好', '嗨', '在吗', 'hi', 'hello', '晚上好', '早上好', '下午好')) {
      return reply('我在。契约已经生效，我替你看住那些容易分心的入口。想歇一会儿，或者只是想聊聊今天的进展，都可以告诉我。');
    }

    return reply(
      '我听着呢。你可以问我「今天的约定是什么」，或者直接说「我想看 10 分钟 B 站」。如果想停下来歇一会儿，去静室坐 24 秒，我们再决定。'
    );
  }

  /* ---------- reset ---------- */
  function reset(options = {}) {
    persistEnvelope(makeContractEnvelope(defaultContractPayload()));
    state = seedState(clock(), { demo: Boolean(options.demo) });
    save();
    notify();
    return publicState();
  }

  return {
    dataDir,
    getState: publicState,
    signContract,
    verifyContractOnDisk,
    addTask,
    updateTask,
    removeTask,
    setIntention,
    startSession,
    sessionAction,
    evaluateUrge,
    decideUrge,
    endPass,
    keeperChat,
    reset,
    passSignatureValid,
    onChange(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    // exposed for tests / tooling
    get _state() {
      return state;
    },
    get _key() {
      return keyRecord;
    },
  };
}
