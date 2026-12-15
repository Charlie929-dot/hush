import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, type IconName } from '../components/Icons';
import { Seal } from '../components/Seal';
import { fmtCountdown, fmtMinutes } from '../lib/time';
import { liveElapsedMs, liveRemainingMs } from '../lib/live';
import type { SoundKey } from '../lib/types';
import { useApp } from '../store/AppContext';

const SOUND_OPTIONS: { key: SoundKey; label: string; icon: IconName }[] = [
  { key: 'none', label: '静音', icon: 'mute' },
  { key: 'rain', label: '雨', icon: 'rain' },
  { key: 'space', label: '深空', icon: 'space' },
  { key: 'ember', label: '炉火', icon: 'ember' },
];
const DURATIONS = [15, 25, 45, 60];
const RADIUS = 246;
const CIRC = 2 * Math.PI * RADIUS;

export function FocusPage() {
  const {
    state,
    now,
    navigate,
    sessionAction,
    openCalm,
    startSession,
    sound,
    setSound,
    volume,
    setVolume,
    driftInfo,
    dismissDrift,
  } = useApp();

  const [doneId, setDoneId] = useState<string | null>(null);
  const [duration, setDuration] = useState(25);
  const [starting, setStarting] = useState(false);
  const prevActive = useRef<string | null>(null);
  const completing = useRef(false);

  const session = state?.activeSession || null;

  /* track transitions: running → finished */
  useEffect(() => {
    const cur = state?.activeSession?.id || null;
    if (prevActive.current && !cur) {
      setDoneId(prevActive.current);
    }
    if (cur && cur !== prevActive.current) {
      setDoneId(null);
      completing.current = false;
    }
    prevActive.current = cur;
  }, [state?.activeSession?.id]);

  const remaining = useMemo(() => {
    if (!state || !session) return 0;
    return liveRemainingMs(now, state.now, session);
  }, [now, session, state]);

  const elapsed = useMemo(() => {
    if (!state || !session) return 0;
    return liveElapsedMs(now, state.now, session);
  }, [now, session, state]);

  /* when the countdown reaches zero, finalize on the server */
  useEffect(() => {
    if (!session || session.paused) return;
    if (remaining <= 0 && !completing.current) {
      completing.current = true;
      void sessionAction('complete');
    }
  }, [remaining, session, sessionAction]);

  const completedSession = useMemo(() => {
    if (!state || !doneId) return null;
    return state.sessions.find((s) => s.id === doneId) || null;
  }, [doneId, state]);

  if (!state) return null;

  const handleStart = async (minutes: number) => {
    if (starting) return;
    setStarting(true);
    try {
      await startSession(minutes, state.intention || '专注', sound);
    } finally {
      setStarting(false);
    }
  };

  const progress = session ? Math.min(1, elapsed / session.plannedMs) : 0;
  const driftRecent = driftInfo && Date.now() - driftInfo.at < 9000;
  const todayFocus = state.today.focusMinutes;

  return (
    <div className={`focus-screen ${session ? 'running' : ''} ${session?.paused ? 'paused' : ''}`}>
      <div className="focus-bg" aria-hidden="true">
        <span className="focus-orb orb-a" />
        <span className="focus-orb orb-b" />
        <span className="focus-orb orb-c" />
      </div>
      <div className="focus-grain" aria-hidden="true" />

      <header className="focus-top">
        <button className="focus-brand" onClick={() => navigate('/')} aria-label="回到今日">
          <Seal size={30} char="静" rotate={-4} />
          <span>
            Hush <em>专注模式</em>
          </span>
        </button>
        <div className="focus-top-right">
          <div className="focus-sounds" role="group" aria-label="环境声">
            {SOUND_OPTIONS.map((s) => (
              <button
                key={s.key}
                className={`focus-sound-btn ${sound === s.key ? 'on' : ''}`}
                onClick={() => setSound(s.key)}
                aria-pressed={sound === s.key}
                title={s.label}
                aria-label={s.label}
              >
                <Icon name={s.icon} size={16} />
              </button>
            ))}
            {sound !== 'none' && (
              <input
                className="focus-volume"
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={volume}
                onChange={(e) => setVolume(Number(e.target.value))}
                aria-label="环境声音量"
              />
            )}
          </div>
          {session && (
            <button className="focus-leave" onClick={() => openCalm('focus')}>
              <Icon name="moon" size={15} />
              离开
            </button>
          )}
        </div>
      </header>

      <main className="focus-main">
        {session ? (
          <>
            <div className="focus-stage">
              <div className="focus-halo" />
              <svg className="focus-ring" viewBox="0 0 600 600" aria-hidden="true">
                <defs>
                  <linearGradient id="focusGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#F5E9D2" />
                    <stop offset="55%" stopColor="#E7B36A" />
                    <stop offset="100%" stopColor="#E0673F" />
                  </linearGradient>
                </defs>
                <circle cx="300" cy="300" r={RADIUS} className="focus-ring-track" />
                <circle
                  cx="300"
                  cy="300"
                  r={RADIUS}
                  className="focus-ring-progress"
                  stroke="url(#focusGrad)"
                  strokeDasharray={CIRC}
                  strokeDashoffset={CIRC * (1 - progress)}
                  transform="rotate(-90 300 300)"
                />
              </svg>
              <div className="focus-center">
                <div className="focus-overline">{session.paused ? 'PAUSED · 暂停' : 'IN FOCUS · 专注中'}</div>
                <div className="focus-time">{fmtCountdown(remaining)}</div>
                <div className="focus-goal">{session.goal}</div>
                <div className="focus-sub">
                  {session.paused
                    ? '时间为你停住，准备好再继续。'
                    : `第 ${Math.max(1, Math.floor(elapsed / 60000) + 1)} 分钟 · 共 ${session.plannedMinutes} 分钟`}
                </div>
              </div>
            </div>

            <div className="focus-controls-row">
              <button
                className="focus-btn primary"
                onClick={() => void sessionAction(session.paused ? 'resume' : 'pause')}
              >
                <Icon name={session.paused ? 'play' : 'pause'} size={17} />
                {session.paused ? '继续专注' : '暂停'}
              </button>
              <button className="focus-btn ghost" onClick={() => openCalm('focus')}>
                <Icon name="moon" size={16} />
                离开 · 去静室
              </button>
            </div>
            <div className="focus-foot-hint">
              <span>
                {session.drifts > 0 ? `已记录 ${session.drifts} 次分心` : '离开本页会被记为一次分心'}
              </span>
              <span className="hint-sep">·</span>
              <span>想喘口气时，先坐 24 秒。</span>
            </div>
          </>
        ) : completedSession ? (
          <div className="focus-done">
            <div className="focus-done-seal">
              <Seal size={96} char="成" rotate={-7} />
              <span className="stamp-ring" />
            </div>
            <div className="overline light">SESSION SEALED · 已落印</div>
            <h1 className="focus-done-title">一轮专注，已落印。</h1>
            <p className="focus-done-goal">「{completedSession.goal || '专注'}」</p>
            <div className="focus-done-stats">
              <div>
                <strong>{Math.round(completedSession.focusedSeconds / 60)}</strong>
                <span>本轮分钟</span>
              </div>
              <div>
                <strong>
                  {todayFocus}
                  <small> / {state.today.goalMinutes}</small>
                </strong>
                <span>今日累计（分钟）</span>
              </div>
              <div>
                <strong>{completedSession.drifts}</strong>
                <span>分心次数</span>
              </div>
            </div>
            <div className="focus-done-actions">
              <button
                className="focus-btn primary"
                onClick={() => void handleStart(completedSession.plannedMinutes)}
                disabled={starting}
              >
                <Icon name="play" size={16} />
                再来一轮 {completedSession.plannedMinutes} 分钟
              </button>
              <button className="focus-btn ghost" onClick={() => navigate('/')}>
                回到今日
              </button>
            </div>
            <p className="focus-done-note">
              {completedSession.status === 'completed'
                ? '把手机翻过去，喝口水。你刚才完成了一件很难的事。'
                : '提前收尾也算数。休息一下，再回来。'}
            </p>
          </div>
        ) : (
          <div className="focus-setup">
            <div className="focus-setup-seal">
              <Seal size={58} char="静" rotate={-5} />
            </div>
            <div className="overline light">READY · 准备开始</div>
            <h1 className="focus-done-title">把这段时间，留给一件事。</h1>
            <p className="focus-done-goal">「{state.intention || '专注'}」</p>
            <div className="focus-setup-durations">
              {DURATIONS.map((m) => (
                <button
                  key={m}
                  className={`focus-dur ${duration === m ? 'on' : ''}`}
                  onClick={() => setDuration(m)}
                  aria-pressed={duration === m}
                >
                  {m}
                  <span>分钟</span>
                </button>
              ))}
            </div>
            <div className="focus-controls-row">
              <button className="focus-btn primary" onClick={() => void handleStart(duration)} disabled={starting}>
                <Icon name="play" size={16} />
                {starting ? '正在准备…' : `开始专注 · ${duration} 分钟`}
              </button>
              <button className="focus-btn ghost" onClick={() => navigate('/')}>
                回到今日
              </button>
            </div>
            <p className="focus-done-note">
              今日已专注 {fmtMinutes(todayFocus)} / 目标 {state.today.goalMinutes} 分钟
            </p>
          </div>
        )}
      </main>

      {driftRecent && session && (
        <div className="drift-overlay" role="dialog" aria-modal="true" aria-label="欢迎回来">
          <div className="drift-card">
            <div className="drift-seal">
              <Seal size={44} char="归" rotate={-4} />
            </div>
            <div className="overline light">WELCOME BACK</div>
            <h2>欢迎回来。</h2>
            <p>
              你刚刚离开了 <strong>{driftInfo?.seconds}</strong> 秒。回来就好，不必自责。
            </p>
            <button className="focus-btn primary sm" onClick={dismissDrift}>
              继续专注
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
