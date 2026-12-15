import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Stepper, Toggle } from '../components/Controls';
import { Icon } from '../components/Icons';
import { Seal } from '../components/Seal';
import { fmtClock, fmtDateCN, shortHash } from '../lib/time';
import { reveal } from '../lib/reveal';
import type { ContractPayload, FocusWindow, Rule } from '../lib/types';
import { useApp } from '../store/AppContext';

const RULE_COLORS = ['#C8482B', '#5E6B4F', '#C08A3E', '#3F6C8A', '#8A5A7A', '#4C7A6B', '#B25B3C', '#6C648C'];
const PASS_OPTIONS = [5, 10, 15, 20, 30];

function hoursToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function cleanHost(raw: string): string {
  let host = raw.trim().toLowerCase();
  host = host.replace(/^https?:\/\//, '').replace(/^www\./, '');
  host = host.split('/')[0].split('?')[0].split('#')[0];
  return host.slice(0, 80);
}

function buildDiff(before: ContractPayload, after: ContractPayload): string[] {
  const out: string[] = [];
  if (before.title !== after.title) out.push(`契约名称：${before.title} → ${after.title}`);
  if (before.dailyGoalMinutes !== after.dailyGoalMinutes)
    out.push(`每日专注目标：${before.dailyGoalMinutes} → ${after.dailyGoalMinutes} 分钟`);
  if (before.budgetMinutes !== after.budgetMinutes)
    out.push(`每日放行额度：${before.budgetMinutes} → ${after.budgetMinutes} 分钟`);
  if (before.passMinutes !== after.passMinutes)
    out.push(`每次放行时长：${before.passMinutes} → ${after.passMinutes} 分钟`);
  if (before.gracePasses !== after.gracePasses)
    out.push(`每日宽限次数：${before.gracePasses} → ${after.gracePasses} 次`);
  if (before.curfew.enabled !== after.curfew.enabled) {
    out.push(`宵禁：${before.curfew.enabled ? '开启' : '关闭'} → ${after.curfew.enabled ? '开启' : '关闭'}`);
  }
  if (before.curfew.start !== after.curfew.start || before.curfew.end !== after.curfew.end) {
    out.push(
      `宵禁时段：${before.curfew.start}–${before.curfew.end} → ${after.curfew.start}–${after.curfew.end}`
    );
  }
  const wBefore = new Map(before.focusWindows.map((w) => [w.id, w]));
  const wAfter = new Map(after.focusWindows.map((w) => [w.id, w]));
  for (const [id, w] of wAfter) {
    const old = wBefore.get(id);
    if (!old) out.push(`新增专注时段：${w.label} ${w.start}–${w.end}`);
    else if (old.label !== w.label || old.start !== w.start || old.end !== w.end) {
      out.push(`专注时段：${old.label} ${old.start}–${old.end} → ${w.label} ${w.start}–${w.end}`);
    }
  }
  for (const [id, w] of wBefore) {
    if (!wAfter.has(id)) out.push(`移除专注时段：${w.label} ${w.start}–${w.end}`);
  }
  const rBefore = new Map(before.rules.map((r) => [r.id, r]));
  const rAfter = new Map(after.rules.map((r) => [r.id, r]));
  for (const [id, r] of rAfter) {
    const old = rBefore.get(id);
    if (!old) out.push(`新增入口：「${r.name}」（${r.policy === 'restrict' ? '需通行证' : '始终允许'}）`);
    else {
      if (old.policy !== r.policy) {
        out.push(`「${r.name}」：${old.policy === 'restrict' ? '需通行证' : '始终允许'} → ${r.policy === 'restrict' ? '需通行证' : '始终允许'}`);
      }
      if (old.name !== r.name || old.host !== r.host || old.kind !== r.kind) {
        out.push(`「${old.name}」改为「${r.name}」· ${r.kind === 'app' ? '应用' : '网站'} ${r.host}`);
      }
    }
  }
  for (const [id, r] of rBefore) {
    if (!rAfter.has(id)) out.push(`移除入口：「${r.name}」`);
  }
  return out;
}

export function ContractPage() {
  const { state, signContract, openVerify, resetData, toast } = useApp();
  const saved = state?.contract.payload;
  const contractHash = state?.contract.hash;

  const [draft, setDraft] = useState<ContractPayload | null>(null);
  const [newName, setNewName] = useState('');
  const [newHost, setNewHost] = useState('');
  const [newKind, setNewKind] = useState<'site' | 'app'>('site');
  const [ruleError, setRuleError] = useState('');
  const [signStage, setSignStage] = useState<'closed' | 'confirm' | 'stamping' | 'done'>('closed');
  const [signError, setSignError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const closeTimer = useRef<number | null>(null);

  useEffect(() => {
    if (state?.contract.payload) setDraft(state.contract.payload);
    // only reset the draft when the signed contract itself changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractHash]);

  useEffect(() => {
    return () => {
      if (closeTimer.current !== null) window.clearTimeout(closeTimer.current);
    };
  }, []);

  const diff = useMemo(() => {
    if (!draft || !saved) return [];
    return buildDiff(saved, draft);
  }, [draft, saved]);
  const dirty = diff.length > 0;

  useEffect(() => {
    if (!dirty) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  if (!state || !saved || !draft) return null;

  const contract = state.contract;
  const patch = (p: Partial<ContractPayload>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const patchRule = (id: string, p: Partial<Rule>) =>
    setDraft((d) => (d ? { ...d, rules: d.rules.map((r) => (r.id === id ? { ...r, ...p } : r)) } : d));
  const removeRule = (id: string) => setDraft((d) => (d ? { ...d, rules: d.rules.filter((r) => r.id !== id) } : d));
  const patchWindow = (id: string, p: Partial<FocusWindow>) =>
    setDraft((d) =>
      d ? { ...d, focusWindows: d.focusWindows.map((w) => (w.id === id ? { ...w, ...p } : w)) } : d
    );
  const removeWindow = (id: string) =>
    setDraft((d) => (d ? { ...d, focusWindows: d.focusWindows.filter((w) => w.id !== id) } : d));
  const addWindow = () =>
    setDraft((d) => {
      if (!d || d.focusWindows.length >= 6) return d;
      return {
        ...d,
        focusWindows: [
          ...d.focusWindows,
          { id: `w_${Date.now().toString(36)}`, label: '新的时段', start: '21:00', end: '22:00' },
        ],
      };
    });

  const addRule = (e: FormEvent) => {
    e.preventDefault();
    const name = newName.trim();
    const host = cleanHost(newHost);
    if (!name) return setRuleError('给这个入口起个名字。');
    if (!host) return setRuleError('填写域名或程序名，例如 bilibili.com 或 steam.exe。');
    if (draft.rules.length >= 24) return setRuleError('一份契约最多 24 个入口。');
    if (draft.rules.some((r) => r.host === host && r.kind === newKind)) return setRuleError('这个入口已经在清单里了。');
    setRuleError('');
    const color = RULE_COLORS[draft.rules.length % RULE_COLORS.length];
    setDraft({
      ...draft,
      rules: [...draft.rules, { id: `rule-${Date.now().toString(36)}`, name: name.slice(0, 16), host, kind: newKind, policy: 'restrict', color }],
    });
    setNewName('');
    setNewHost('');
  };

  const windowWarnings = draft.focusWindows.filter((w) => w.start === w.end).map((w) => `「${w.label}」的起止时间相同，不会生效。`);
  const canSubmit = dirty && !windowWarnings.length;

  const openSign = () => {
    if (!canSubmit) return;
    setSignError('');
    setSignStage('confirm');
  };

  const doSign = async () => {
    if (signStage !== 'confirm') return;
    setSignError('');
    setSignStage('stamping');
    const started = Date.now();
    try {
      await signContract(draft);
      const wait = Math.max(0, 900 - (Date.now() - started));
      if (wait > 0) await new Promise((r) => window.setTimeout(r, wait));
      setSignStage('done');
      toast({ title: '契约已签署并生效', text: '新的规则已写入本地，守约人已落印。', tone: 'seal' });
      closeTimer.current = window.setTimeout(() => setSignStage('closed'), 2100);
    } catch (err) {
      setSignError(err instanceof Error ? err.message : '签署失败');
      setSignStage('confirm');
    }
  };

  const doReset = async () => {
    if (resetting) return;
    setResetting(true);
    try {
      await resetData();
      setResetOpen(false);
      toast({ title: '本地数据已重置', text: '已恢复默认契约与干净的账本。', tone: 'sage' });
    } catch (err) {
      toast({ title: '重置失败', text: err instanceof Error ? err.message : undefined, tone: 'seal' });
    } finally {
      setResetting(false);
    }
  };

  const invalidWindows = draft.focusWindows.filter((w) => hoursToMinutes(w.start) === hoursToMinutes(w.end)).map((w) => w.id);
  const passOptions = PASS_OPTIONS.includes(draft.passMinutes)
    ? PASS_OPTIONS
    : [...PASS_OPTIONS, draft.passMinutes].sort((a, b) => a - b);

  return (
    <div className="page contract-page">
      <header className="page-head reveal" style={reveal(0)}>
        <div className="page-head-copy">
          <div className="overline">CONTRACT · 契约</div>
          <h1 className="page-title">
            一纸约定，
            <br />
            <em>交由守约人保管。</em>
          </h1>
          <p className="page-sub">
            规则写在已签署的契约里。你和守约人谈好的每一件事，都先在这里落印，再开始生效——聊天不能改它，冲动也不能。
          </p>
        </div>

        <div className={`certificate ${contract.valid ? '' : 'invalid'}`}>
          <div className="cert-seal-wrap">
            <Seal size={76} char="契" rotate={-7} />
            <span className="cert-seal-caption">{contract.valid ? '已落印' : '待核验'}</span>
          </div>
          <div className="cert-body">
            <div className="overline">{contract.valid ? 'SIGNED · 已签署' : 'INVALID · 验签异常'}</div>
            <div className="cert-title">{contract.payload.title}</div>
            <div className="cert-meta">
              <span>
                {fmtDateCN(contract.signedAt)} {fmtClock(contract.signedAt)}
              </span>
              <span className="mono">#{contract.hashShort}</span>
              <span>{contract.algorithm}</span>
            </div>
            <div className="cert-fp">
              <Icon name="key" size={13} />
              <span className="mono">{contract.fingerprintShort}…</span>
            </div>
            {!contract.valid && (
              <div className="cert-warning">
                <Icon name="alert" size={14} />
                签名校验失败，当前按上次有效版本执行。
              </div>
            )}
            <button className="btn soft sm" onClick={openVerify}>
              <Icon name="shield" size={15} />
              重新验签
            </button>
          </div>
        </div>
      </header>

      <div className="contract-grid">
        <section className="card settings-card reveal" style={reveal(1)}>
          <div className="card-head">
            <div>
              <div className="overline">QUOTA · 额度</div>
              <h2 className="card-title">额度与宽限</h2>
            </div>
          </div>
          <div className="setting-rows">
            <div className="setting-row">
              <div className="setting-copy">
                <strong>每日专注目标</strong>
                <span>用来衡量今天是否过得踏实，不是硬性 KPI。</span>
              </div>
              <Stepper
                label="每日专注目标"
                value={draft.dailyGoalMinutes}
                min={15}
                max={480}
                step={15}
                unit="分钟"
                onChange={(v) => patch({ dailyGoalMinutes: v })}
              />
            </div>
            <div className="setting-row">
              <div className="setting-copy">
                <strong>每日放行额度</strong>
                <span>一天里可以签发的通行证总时长，用完就真的没有了。</span>
              </div>
              <Stepper
                label="每日放行额度"
                value={draft.budgetMinutes}
                min={5}
                max={120}
                step={5}
                unit="分钟"
                onChange={(v) => patch({ budgetMinutes: v })}
              />
            </div>
            <div className="setting-row">
              <div className="setting-copy">
                <strong>每次放行时长</strong>
                <span>一张通行证可以用多久。</span>
              </div>
              <div className="chip-select" role="group" aria-label="每次放行时长">
                {passOptions.map((m) => (
                  <button
                    key={m}
                    className={`seg ${draft.passMinutes === m ? 'on' : ''}`}
                    onClick={() => patch({ passMinutes: m })}
                    aria-pressed={draft.passMinutes === m}
                  >
                    {m} 分钟
                  </button>
                ))}
              </div>
            </div>
            <div className="setting-row">
              <div className="setting-copy">
                <strong>每日宽限次数</strong>
                <span>一天最多可以走几次静室流程获得通行证。</span>
              </div>
              <Stepper
                label="每日宽限次数"
                value={draft.gracePasses}
                min={0}
                max={8}
                step={1}
                unit="次"
                onChange={(v) => patch({ gracePasses: v })}
              />
            </div>
          </div>
          <div className="settings-note">
            <Icon name="leaf" size={15} />
            今天已放行 {state.today.grantedMinutes}/{state.today.budgetMinutes} 分钟，已用宽限 {state.today.passesUsed}/
            {state.today.gracePasses || draft.gracePasses} 次。额度按天重置，未用完不会累积。
          </div>
        </section>

        <section className="card settings-card reveal" style={reveal(2)}>
          <div className="card-head">
            <div>
              <div className="overline">RHYTHM · 时段</div>
              <h2 className="card-title">节奏与宵禁</h2>
            </div>
          </div>

          <div className="curfew-box">
            <div className="curfew-head">
              <div className="setting-copy">
                <strong>
                  <Icon name="moon" size={15} /> 宵禁
                </strong>
                <span>宵禁时段内，静室与守约人都不签发通行证。</span>
              </div>
              <Toggle label="开启宵禁" checked={draft.curfew.enabled} onChange={(v) => patch({ curfew: { ...draft.curfew, enabled: v } })} />
            </div>
            <div className={`time-range ${draft.curfew.enabled ? '' : 'is-off'}`}>
              <label>
                <span>开始</span>
                <input
                  type="time"
                  value={draft.curfew.start}
                  onChange={(e) => e.target.value && patch({ curfew: { ...draft.curfew, start: e.target.value } })}
                  disabled={!draft.curfew.enabled}
                  aria-label="宵禁开始时间"
                />
              </label>
              <span className="range-dash" />
              <label>
                <span>结束</span>
                <input
                  type="time"
                  value={draft.curfew.end}
                  onChange={(e) => e.target.value && patch({ curfew: { ...draft.curfew, end: e.target.value } })}
                  disabled={!draft.curfew.enabled}
                  aria-label="宵禁结束时间"
                />
              </label>
            </div>
          </div>

          <div className="windows-head">
            <div className="setting-copy">
              <strong>专注时段</strong>
              <span>只是提醒与节奏标记，不会拦截通行证裁决。</span>
            </div>
            <button className="btn soft sm" onClick={addWindow} disabled={draft.focusWindows.length >= 6}>
              <Icon name="plus" size={14} />
              添加时段
            </button>
          </div>
          <div className="window-list">
            {draft.focusWindows.map((w) => (
              <div key={w.id} className={`window-row ${invalidWindows.includes(w.id) ? 'bad' : ''}`}>
                <input
                  className="window-label-input"
                  value={w.label}
                  maxLength={12}
                  onChange={(e) => patchWindow(w.id, { label: e.target.value })}
                  aria-label="时段名称"
                />
                <div className="window-times">
                  <input
                    type="time"
                    value={w.start}
                    onChange={(e) => e.target.value && patchWindow(w.id, { start: e.target.value })}
                    aria-label="时段开始时间"
                  />
                  <span className="range-dash" />
                  <input
                    type="time"
                    value={w.end}
                    onChange={(e) => e.target.value && patchWindow(w.id, { end: e.target.value })}
                    aria-label="时段结束时间"
                  />
                </div>
                <button className="icon-btn subtle" onClick={() => removeWindow(w.id)} aria-label={`移除时段 ${w.label}`}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
            {draft.focusWindows.length === 0 && <div className="empty-note">还没有专注时段。加一个，给一天定个节奏。</div>}
          </div>
          {windowWarnings.map((w) => (
            <div key={w} className="inline-warning">
              <Icon name="alert" size={14} />
              {w}
            </div>
          ))}
        </section>

        <section className="card rules-card reveal" style={reveal(3)}>
          <div className="card-head">
            <div>
              <div className="overline">ENTRIES · 清单</div>
              <h2 className="card-title">哪些入口，需要先来静室。</h2>
            </div>
            <span className="chip chip-outline">{draft.rules.length} 个入口</span>
          </div>
          <p className="card-lead">
            标为「需通行证」的站点与应用，只能靠静室或守约人签发的签名通行证进入；「始终允许」不受限制。
          </p>

          <div className="rule-list">
            {draft.rules.map((r) => (
              <div key={r.id} className={`rule-row ${r.policy === 'allow' ? 'is-allow' : ''}`}>
                <span className="rule-color" style={{ background: r.color }} />
                <div className="rule-copy">
                  <strong>{r.name}</strong>
                  <span className="mono">{r.host}</span>
                </div>
                <span className="rule-kind">{r.kind === 'app' ? '应用' : '网站'}</span>
                <div className="rule-policy" role="group" aria-label={`${r.name} 的规则`}>
                  <button
                    className={r.policy === 'restrict' ? 'on' : ''}
                    onClick={() => patchRule(r.id, { policy: 'restrict' })}
                    aria-pressed={r.policy === 'restrict'}
                  >
                    需通行证
                  </button>
                  <button
                    className={r.policy === 'allow' ? 'on' : ''}
                    onClick={() => patchRule(r.id, { policy: 'allow' })}
                    aria-pressed={r.policy === 'allow'}
                  >
                    始终允许
                  </button>
                </div>
                <button className="icon-btn subtle" onClick={() => removeRule(r.id)} aria-label={`移除 ${r.name}`}>
                  <Icon name="trash" size={15} />
                </button>
              </div>
            ))}
            {draft.rules.length === 0 && <div className="empty-note">清单是空的。没有受限入口，也就不需要通行证。</div>}
          </div>

          <form className="rule-add" onSubmit={addRule}>
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="名称，如：哔哩哔哩"
              maxLength={16}
              aria-label="入口名称"
            />
            <input
              value={newHost}
              onChange={(e) => setNewHost(e.target.value)}
              placeholder="域名或程序名，如 bilibili.com"
              maxLength={80}
              aria-label="域名或程序名"
            />
            <select value={newKind} onChange={(e) => setNewKind(e.target.value as 'site' | 'app')} aria-label="入口类型">
              <option value="site">网站</option>
              <option value="app">应用</option>
            </select>
            <button type="submit" className="btn soft sm">
              <Icon name="plus" size={14} />
              添加
            </button>
          </form>
          {ruleError && (
            <div className="inline-warning">
              <Icon name="alert" size={14} />
              {ruleError}
            </div>
          )}
        </section>

        <section className="card local-card reveal" style={reveal(4)}>
          <div className="card-head">
            <div>
              <div className="overline">PROOF · 凭据</div>
              <h2 className="card-title">可验证，也可亲手验证。</h2>
            </div>
          </div>
          <p className="card-lead">
            契约内容与 Ed25519 签名保存在本机 <code>.data/contract.json</code>。任何对文件的改动都会让签名失效，Hush
            会拒绝被改动的版本，继续按上一次有效签署的契约执行——可验证、可追溯，也可以由你亲手验证。
          </p>
          <dl className="proof-list">
            <div>
              <dt>签名算法</dt>
              <dd>{contract.algorithm}</dd>
            </div>
            <div>
              <dt>公钥指纹</dt>
              <dd className="mono">{contract.fingerprintShort}…</dd>
            </div>
            <div>
              <dt>内容哈希</dt>
              <dd className="mono">{shortHash(contract.hash, 20)}</dd>
            </div>
            <div>
              <dt>数据位置</dt>
              <dd>仅本机 · .data/</dd>
            </div>
          </dl>
          <div className="local-actions">
            <button className="btn soft sm" onClick={openVerify}>
              <Icon name="shield" size={15} />
              打开验签面板
            </button>
            <button className="btn ghost sm danger" onClick={() => setResetOpen(true)}>
              <Icon name="refresh" size={14} />
              重置本地数据
            </button>
          </div>
        </section>
      </div>

      {dirty && (
        <div className="draft-bar" role="region" aria-label="未签署的变更">
          <div className="draft-bar-main">
            <span className="draft-badge">
              <Icon name="pencil" size={14} />
              {diff.length} 项未签署变更
            </span>
            <div className="draft-chips">
              {diff.slice(0, 4).map((d) => (
                <span key={d} className="draft-chip" title={d}>
                  {d}
                </span>
              ))}
              {diff.length > 4 && <span className="draft-chip more">+{diff.length - 4}</span>}
            </div>
          </div>
          <div className="draft-actions">
            <button
              className="btn ghost sm"
              onClick={() => {
                setDraft(saved);
                setRuleError('');
              }}
            >
              放弃
            </button>
            <button className="btn primary sm" onClick={openSign} disabled={!canSubmit} title={!canSubmit ? '先修正时段' : undefined}>
              <Icon name="key" size={15} />
              请求守约人签署
            </button>
          </div>
        </div>
      )}

      {signStage !== 'closed' && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && signStage === 'confirm') setSignStage('closed');
          }}
        >
          <div className="modal sign-modal" role="dialog" aria-modal="true" aria-label="请求守约人签署">
            {signStage === 'confirm' && (
              <>
                <div className="modal-head">
                  <div className="verify-title">
                    <Seal size={40} char="契" rotate={-5} />
                    <div>
                      <div className="overline">SIGN · 请求签署</div>
                      <h2>请求守约人签署</h2>
                    </div>
                  </div>
                  <button className="icon-btn" onClick={() => setSignStage('closed')} aria-label="关闭">
                    <Icon name="close" size={18} />
                  </button>
                </div>
                <p className="sign-lead">这次修改会替换当前契约，并由守约人重新落印。签署后立即生效，当前生效中的通行证会失效。</p>
                <div className="sign-diff">
                  {diff.map((d) => (
                    <div key={d} className="sign-diff-row">
                      <Icon name="chevronRight" size={13} />
                      <span>{d}</span>
                    </div>
                  ))}
                </div>
                <dl className="sign-preview">
                  <div>
                    <dt>契约</dt>
                    <dd>{draft.title}</dd>
                  </div>
                  <div>
                    <dt>额度</dt>
                    <dd>
                      目标 {draft.dailyGoalMinutes} 分钟 · 放行 {draft.budgetMinutes} 分钟 · 每次 {draft.passMinutes} 分钟 · 宽限{' '}
                      {draft.gracePasses} 次
                    </dd>
                  </div>
                  <div>
                    <dt>宵禁</dt>
                    <dd>{draft.curfew.enabled ? `${draft.curfew.start}–${draft.curfew.end}` : '未开启'}</dd>
                  </div>
                  <div>
                    <dt>清单</dt>
                    <dd>
                      需通行证 {draft.rules.filter((r) => r.policy === 'restrict').length} 项 · 始终允许{' '}
                      {draft.rules.filter((r) => r.policy === 'allow').length} 项
                    </dd>
                  </div>
                </dl>
                {signError && (
                  <div className="inline-warning">
                    <Icon name="alert" size={14} />
                    {signError}
                  </div>
                )}
                <div className="modal-foot">
                  <span className="modal-foot-note">Ed25519 · 本机密钥</span>
                  <div className="modal-foot-actions">
                    <button className="btn ghost" onClick={() => setSignStage('closed')}>
                      再想想
                    </button>
                    <button className="btn primary" onClick={() => void doSign()}>
                      <Icon name="key" size={15} />
                      盖章签署
                    </button>
                  </div>
                </div>
              </>
            )}

            {signStage === 'stamping' && (
              <div className="stamp-stage">
                <div className="stamp-anim">
                  <Seal size={96} char="契" rotate={-8} />
                  <span className="stamp-ripple" />
                </div>
                <h2>守约人正在落印…</h2>
                <p>用本机 Ed25519 私钥签署契约内容。</p>
              </div>
            )}

            {signStage === 'done' && (
              <div className="stamp-stage done">
                <div className="stamp-anim stamped">
                  <Seal size={104} char="契" rotate={-8} />
                  <span className="stamp-ring" />
                </div>
                <div className="overline">SEALED · 已落印</div>
                <h2>契约已生效。</h2>
                <p>新的规则已经写进契约，签名保存在本机。</p>
                <button className="btn primary sm" onClick={() => setSignStage('closed')}>
                  完成
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {resetOpen && (
        <div
          className="modal-backdrop"
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !resetting) setResetOpen(false);
          }}
        >
          <div className="modal confirm-modal" role="dialog" aria-modal="true" aria-label="重置本地数据">
            <div className="modal-head">
              <div className="verify-title">
                <Seal size={38} char="重置" rotate={-4} />
                <div>
                  <div className="overline">RESET · 本地数据</div>
                  <h2>重置本地数据？</h2>
                </div>
              </div>
              <button className="icon-btn" onClick={() => setResetOpen(false)} aria-label="关闭" disabled={resetting}>
                <Icon name="close" size={18} />
              </button>
            </div>
            <p className="sign-lead">
              这会清空今天最要紧的事、任务、专注记录、裁决与对话，并恢复默认契约。守约人密钥保留，所有内容都只存在本机。
            </p>
            <div className="modal-foot">
              <span className="modal-foot-note">不可撤销</span>
              <div className="modal-foot-actions">
                <button className="btn ghost" onClick={() => setResetOpen(false)} disabled={resetting}>
                  保留现状
                </button>
                <button className="btn primary" onClick={() => void doReset()} disabled={resetting}>
                  {resetting ? '正在重置…' : '确认重置'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
