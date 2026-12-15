import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api';
import { fmtClock, fmtCountdownLong } from '../lib/time';
import type { Evaluation } from '../lib/types';
import { useApp } from '../store/AppContext';
import { Icon } from './Icons';
import { Seal } from './Seal';

type Step = 'breathe' | 'name' | 'verdict';
const TOTAL_BREATHE_MS = 24000; // two 4-2-6 breathing cycles
const CYCLE_MS = 12000;

const TRIGGERS = ['想看视频', '想刷一下', '卡住了想逃', '累了想歇', '想回复消息', '说不清'];

const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const easeInOut = (x: number) => (x < 0.5 ? 2 * x * x : 1 - Math.pow(-2 * x + 2, 2) / 2);

function deniedHeading(reason: string): string {
  if (reason === 'curfew') return '此刻，不在约定之内。';
  if (reason === 'budget') return '今天的额度，已经用完了。';
  if (reason === 'grace') return '今天的宽限，已经用完了。';
  if (reason === 'active_pass') return '先把手上那张用完。';
  return '此刻，先缓一缓。';
}

export function CalmGate() {
  const { calm, closeCalm, navigate, toast, refresh, state } = useApp();
  const [step, setStep] = useState<Step>('breathe');
  const [phase, setPhase] = useState<'吸气' | '屏息' | '呼气'>('吸气');
  const [remaining, setRemaining] = useState(TOTAL_BREATHE_MS / 1000);
  const [trigger, setTrigger] = useState('');
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [verdictLoading, setVerdictLoading] = useState(false);
  const [evaluation, setEvaluation] = useState<Evaluation | null>(null);
  const [urgeId, setUrgeId] = useState<string | null>(null);
  const [deciding, setDeciding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resolved, setResolved] = useState<'accepted' | 'resisted' | 'denied' | null>(null);

  const orbRef = useRef<HTMLDivElement | null>(null);
  const arcRef = useRef<SVGCircleElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const rafRef = useRef<number | null>(null);

  /* reset every time the overlay opens */
  useEffect(() => {
    if (!calm.open) return;
    setStep('breathe');
    setPhase('吸气');
    setRemaining(TOTAL_BREATHE_MS / 1000);
    setTrigger('');
    setNote('');
    setSubmitting(false);
    setVerdictLoading(false);
    setEvaluation(null);
    setUrgeId(null);
    setDeciding(false);
    setError(null);
    setResolved(null);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeCalm();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener('keydown', onKey);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [calm.open, closeCalm]);

  /* breathing animation loop */
  useEffect(() => {
    if (!calm.open || step !== 'breathe') return;
    const start = performance.now();
    let lastPhase = '';
    let lastSec = -1;
    const arcLength = 2 * Math.PI * 146;

    const frame = (t: number) => {
      const elapsed = t - start;
      if (elapsed >= TOTAL_BREATHE_MS) {
        setRemaining(0);
        setStep('name');
        return;
      }
      const cyclePos = elapsed % CYCLE_MS;
      let scale = 0.6;
      let nextPhase: '吸气' | '屏息' | '呼气' = '吸气';
      if (cyclePos < 4000) {
        nextPhase = '吸气';
        scale = 0.6 + 0.4 * easeOutCubic(cyclePos / 4000);
      } else if (cyclePos < 6000) {
        nextPhase = '屏息';
        scale = 1;
      } else {
        nextPhase = '呼气';
        scale = 1 - 0.4 * easeInOut((cyclePos - 6000) / 6000);
      }
      if (orbRef.current) orbRef.current.style.setProperty('--s', scale.toFixed(4));
      if (nextPhase !== lastPhase) {
        lastPhase = nextPhase;
        setPhase(nextPhase);
      }
      const sec = Math.ceil((TOTAL_BREATHE_MS - elapsed) / 1000);
      if (sec !== lastSec) {
        lastSec = sec;
        setRemaining(sec);
      }
      if (arcRef.current) {
        arcRef.current.style.strokeDashoffset = String(arcLength * (1 - elapsed / TOTAL_BREATHE_MS));
      }
      rafRef.current = requestAnimationFrame(frame);
    };
    rafRef.current = requestAnimationFrame(frame);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [calm.open, step]);

  useEffect(() => {
    if (step === 'name') {
      const timer = window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 320);
      return () => window.clearTimeout(timer);
    }
    return undefined;
  }, [step]);

  const submitUrge = useCallback(async () => {
    if (!trigger || submitting) return;
    setSubmitting(true);
    setError(null);
    setStep('verdict');
    setVerdictLoading(true);
    const startedAt = Date.now();
    try {
      const res = await api.evaluateUrge({
        trigger,
        note,
        source: calm.source === 'keeper' ? 'keeper' : calm.source,
        site: calm.site,
      });
      const wait = Math.max(0, 1250 - (Date.now() - startedAt));
      if (wait > 0) await new Promise((resolve) => window.setTimeout(resolve, wait));
      setEvaluation(res.evaluation);
      setUrgeId(res.urge.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : '守约人没有回应。');
    } finally {
      setVerdictLoading(false);
      setSubmitting(false);
    }
  }, [calm.site, calm.source, note, submitting, trigger]);

  const acceptPass = useCallback(async () => {
    if (!urgeId || deciding) return;
    setDeciding(true);
    try {
      const res = await api.decideUrge(urgeId, true);
      if (res.verdict === 'accepted') {
        if (calm.source === 'focus') await api.sessionAction('abandon');
        await refresh();
        const minutes = evaluation?.minutes ?? state?.contract.payload.passMinutes ?? 10;
        closeCalm();
        navigate('/');
        toast({
          title: `通行证已生效 · ${minutes} 分钟`,
          text: '到点它会自己收回。去看吧，然后回来。',
          tone: 'amber',
        });
      } else if (res.verdict === 'denied') {
        const ev = res.evaluation as Partial<Evaluation> | undefined;
        setEvaluation((prev) =>
          prev && ev
            ? {
                ...prev,
                allowed: false,
                reason: String(ev.reason || 'budget'),
                message: String(ev.message || '此刻无法签发通行证。'),
              }
            : prev
        );
        await refresh();
      } else {
        await refresh();
        closeCalm();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : '签发失败，请稍后再试。');
    } finally {
      setDeciding(false);
    }
  }, [calm.source, closeCalm, deciding, evaluation, navigate, refresh, state, toast, urgeId]);

  const resist = useCallback(async () => {
    if (deciding) return;
    if (urgeId) {
      setDeciding(true);
      try {
        await api.decideUrge(urgeId, false);
      } catch {
        /* still let them go back */
      } finally {
        setDeciding(false);
      }
      await refresh();
    }
    setResolved('resisted');
    closeCalm();
    toast({ title: '你放下了这次冲动', text: '已记入今天的轨迹。你比刚才更稳了一点。', tone: 'sage' });
  }, [closeCalm, deciding, refresh, toast, urgeId]);

  const stats = useMemo(() => {
    if (!evaluation) return null;
    const s = evaluation.stats;
    return {
      grantedAfter: s.grantedMinutes + (evaluation.allowed ? evaluation.minutes : 0),
      passesAfter: s.passesUsed + (evaluation.allowed ? 1 : 0),
    };
  }, [evaluation]);

  if (!calm.open) return null;

  const stepIndex = step === 'breathe' ? 0 : step === 'name' ? 1 : 2;
  const arcLength = 2 * Math.PI * 146;
  const minutes = evaluation?.minutes ?? state?.contract.payload.passMinutes ?? 10;

  return (
    <div className="calm" role="dialog" aria-modal="true" aria-label="静室">
      <div className="calm-glow" />
      <div className="calm-grain" />
      <div className="calm-shell">
        <header className="calm-top">
          <div className="calm-brand">
            <Seal size={28} rotate={-4} />
            <span className="calm-brand-name">静室</span>
            <span className="calm-brand-en">CALM GATE</span>
          </div>
          <div className="calm-steps" aria-label="静室步骤">
            {['息', '名', '裁'].map((label, i) => (
              <div key={label} className={`calm-step ${i === stepIndex ? 'on' : ''} ${i < stepIndex ? 'done' : ''}`}>
                <span className="calm-step-dot">{i < stepIndex ? <Icon name="check" size={11} strokeWidth={2.2} /> : label}</span>
                <span className="calm-step-label">{['呼吸', '看见', '裁决'][i]}</span>
              </div>
            ))}
          </div>
          <button className="calm-close" onClick={closeCalm} aria-label="离开静室">
            <Icon name="close" size={18} />
            <span>回去</span>
          </button>
        </header>

        <main className="calm-main">
          {step === 'breathe' && (
            <section className="calm-breathe" key="breathe">
              <div className="calm-orb-wrap">
                <svg className="calm-arc" viewBox="0 0 320 320" aria-hidden="true">
                  <circle cx="160" cy="160" r="146" className="calm-arc-track" />
                  <circle
                    ref={arcRef}
                    cx="160"
                    cy="160"
                    r="146"
                    className="calm-arc-progress"
                    strokeDasharray={arcLength}
                    strokeDashoffset={0}
                    transform="rotate(-90 160 160)"
                  />
                </svg>
                <div className="calm-orb" ref={orbRef}>
                  <div className="calm-ring r1" />
                  <div className="calm-ring r2" />
                  <div className="calm-ring r3" />
                  <div className="calm-core">
                    <span className="calm-phase">{phase}</span>
                  </div>
                </div>
              </div>
              <h2 className="calm-heading">把注意力，放回呼吸。</h2>
              <p className="calm-sub">跟着圆环慢慢来。吸气 4 秒，屏息 2 秒，呼气 6 秒。</p>
              <div className="calm-remaining">
                <span>还需</span>
                <strong>{remaining}</strong>
                <span>秒</span>
              </div>
            </section>
          )}

          {step === 'name' && (
            <section className="calm-name" key="name">
              <div className="overline light">第二步 · 看见</div>
              <h2 className="calm-heading big">是什么把你拉走？</h2>
              <p className="calm-sub">先别评判它，只是把它说清楚。说出来，它就没那么大了。</p>
              {calm.site && (
                <div className="calm-site-hint">
                  <Icon name="leaf" size={14} />
                  你刚才在守约人那里提到了「{calm.site}」
                </div>
              )}
              <div className="calm-chips" role="group" aria-label="选择此刻的冲动">
                {TRIGGERS.map((item) => (
                  <button
                    key={item}
                    className={`calm-chip ${trigger === item ? 'on' : ''}`}
                    onClick={() => setTrigger(item)}
                    aria-pressed={trigger === item}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <label className="calm-note-label" htmlFor="calm-note">
                留一句话给十分钟后的自己 <span>可选</span>
              </label>
              <textarea
                id="calm-note"
                ref={textareaRef}
                className="calm-note"
                value={note}
                maxLength={140}
                onChange={(e) => setNote(e.target.value)}
                placeholder="比如：其实只是有点累，不是真的想看。"
                rows={2}
              />
              {error && <div className="calm-error">{error}</div>}
              <div className="calm-actions">
                <button className="calm-btn primary" onClick={() => void submitUrge()} disabled={!trigger || submitting}>
                  交给守约人
                  <Icon name="arrowRight" size={17} />
                </button>
                <button className="calm-btn ghost" onClick={closeCalm}>
                  还是算了，回去专注
                </button>
              </div>
            </section>
          )}

          {step === 'verdict' && (
            <section className="calm-verdict" key="verdict">
              {verdictLoading && (
                <div className="calm-thinking">
                  <div className="calm-thinking-seal">
                    <Seal size={58} char="约" rotate={-6} />
                    <span className="calm-thinking-ring" />
                  </div>
                  <h2 className="calm-heading">守约人正在翻阅契约…</h2>
                  <p className="calm-sub">核对额度、宽限与此刻的时段。</p>
                  <div className="typing-dots">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
              )}

              {!verdictLoading && error && !evaluation && (
                <div className="calm-error-state">
                  <h2 className="calm-heading">守约人没有回应。</h2>
                  <p className="calm-sub">{error}</p>
                  <div className="calm-actions">
                    <button className="calm-btn primary" onClick={closeCalm}>
                      回去继续
                    </button>
                  </div>
                </div>
              )}

              {!verdictLoading && evaluation && (
                <div className={`verdict-card ${evaluation.allowed ? 'granted' : 'denied'}`}>
                  <div className="verdict-head">
                    <div className={`verdict-seal ${evaluation.allowed ? 'granted' : 'denied'}`}>
                      <span>{evaluation.allowed ? '准' : '缓'}</span>
                      <i />
                    </div>
                    <div className="verdict-intro">
                      <div className="overline light">守约人裁决 · {evaluation.allowed ? '准予放行' : '暂不放行'}</div>
                      <h2 className="calm-heading big">
                        {evaluation.allowed ? `给你 ${minutes} 分钟。` : deniedHeading(evaluation.reason)}
                      </h2>
                    </div>
                  </div>

                  {evaluation.allowed ? (
                    <>
                      <p className="verdict-message">
                        契约之内，宽限还有余量。去看看，然后回来——我们都知道十分钟之后该做什么。
                      </p>
                      <dl className="verdict-meta">
                        <div>
                          <dt>通行证</dt>
                          <dd>
                            {calm.site || '受限站点与应用'} · {minutes} 分钟
                          </dd>
                        </div>
                        <div>
                          <dt>有效期至</dt>
                          <dd>{fmtClock(Date.now() + minutes * 60000)}</dd>
                        </div>
                        <div>
                          <dt>今日放行</dt>
                          <dd>
                            {stats?.grantedAfter}/{evaluation.stats.budgetMinutes} 分钟
                          </dd>
                        </div>
                        <div>
                          <dt>今日宽限</dt>
                          <dd>
                            {stats?.passesAfter}/{evaluation.stats.gracePasses} 次
                          </dd>
                        </div>
                      </dl>
                      <div className="verdict-sign-note">
                        <Icon name="key" size={14} />
                        领受后由守约人用 Ed25519 私钥签名，可在顶部计时器随时提前归还。
                      </div>
                      <div className="calm-actions">
                        <button className="calm-btn primary" onClick={() => void acceptPass()} disabled={deciding}>
                          {deciding ? '正在落印…' : `领受通行证 · ${minutes} 分钟`}
                          {!deciding && <Icon name="arrowRight" size={17} />}
                        </button>
                        <button className="calm-btn ghost" onClick={() => void resist()} disabled={deciding}>
                          还是算了，回去专注
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <p className="verdict-message">
                        {evaluation.message}
                        {evaluation.reason === 'curfew' && evaluation.nextWindowEndAt && (
                          <>
                            {' '}
                            到 <strong>{fmtClock(evaluation.nextWindowEndAt)}</strong> 之后，通行证会重新签发。
                          </>
                        )}
                        {evaluation.reason === 'budget' && ' 今晚剩下的时间，不如留给一件真正想做完的小事。'}
                        {evaluation.reason === 'grace' && ' 契约就是这么写的，我不能绕过去；如果确实需要改动，可以在契约页重新约定并签署。'}
                      </p>
                      <dl className="verdict-meta">
                        <div>
                          <dt>今日放行</dt>
                          <dd>
                            {evaluation.stats.grantedMinutes}/{evaluation.stats.budgetMinutes} 分钟
                          </dd>
                        </div>
                        <div>
                          <dt>今日宽限</dt>
                          <dd>
                            {evaluation.stats.passesUsed}/{evaluation.stats.gracePasses} 次
                          </dd>
                        </div>
                        <div>
                          <dt>宵禁</dt>
                          <dd>
                            {evaluation.curfew.enabled ? `${evaluation.curfew.start}–${evaluation.curfew.end}` : '未开启'}
                          </dd>
                        </div>
                        <div>
                          <dt>下一次机会</dt>
                          <dd>
                            {evaluation.reason === 'curfew' && evaluation.nextWindowEndAt
                              ? `${fmtClock(evaluation.nextWindowEndAt)}（约 ${fmtCountdownLong(evaluation.nextWindowEndAt - Date.now())} 后）`
                              : evaluation.reason === 'active_pass' && evaluation.activePass
                                ? `${fmtClock(evaluation.activePass.expiresAt)}（约 ${fmtCountdownLong(Math.max(0, evaluation.activePass.expiresAt - Date.now()))} 后）`
                                : '明天额度重置后'}
                          </dd>
                        </div>
                      </dl>
                      <div className="verdict-sign-note">
                        <Icon name="shield" size={14} />
                        这次申请已记入轨迹，但没有消耗任何额度。
                      </div>
                      <div className="calm-actions">
                        <button className="calm-btn primary" onClick={closeCalm}>
                          {calm.source === 'focus' ? '回去继续专注' : '好，回去继续'}
                          <Icon name="arrowRight" size={17} />
                        </button>
                        <button
                          className="calm-btn ghost"
                          onClick={() => {
                            closeCalm();
                            navigate('/contract');
                          }}
                        >
                          查看契约
                        </button>
                      </div>
                    </>
                  )}
                  {error && <div className="calm-error">{error}</div>}
                </div>
              )}
            </section>
          )}
        </main>

        <footer className="calm-foot">
          <span>
            {step === 'breathe' && '随时可以离开。留在这里的每一秒，都在替你做决定。'}
            {step === 'name' && '静室不会评判你，只帮你看清那一刻。'}
            {step === 'verdict' && '只有守约人签名，通行证才会生效。聊天和冲动都不能代替签名。'}
          </span>
          <span className="calm-foot-brand">HUSH · 静契</span>
        </footer>
      </div>
    </div>
  );
}
