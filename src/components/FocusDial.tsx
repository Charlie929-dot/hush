import { useMemo, useState } from 'react';
import { useApp } from '../store/AppContext';
import type { SoundKey } from '../lib/types';
import { fmtCountdown, fmtMinutes } from '../lib/time';
import { liveElapsedMs, liveRemainingMs, liveTodayFocusSeconds } from '../lib/live';
import { Icon, type IconName } from './Icons';
import { reveal } from '../lib/reveal';

const DURATIONS = [15, 25, 45, 60];
const SOUNDS: { key: SoundKey; label: string; icon: IconName }[] = [
  { key: 'none', label: '静音', icon: 'mute' },
  { key: 'rain', label: '雨', icon: 'rain' },
  { key: 'space', label: '深空', icon: 'space' },
  { key: 'ember', label: '炉火', icon: 'ember' },
];

const RADIUS = 124;
const CIRC = 2 * Math.PI * RADIUS;

export function FocusDial() {
  const { state, now, startSession, sessionAction, openCalm, navigate, sound, setSound, volume, setVolume } = useApp();
  const [duration, setDuration] = useState(25);
  const [starting, setStarting] = useState(false);

  const session = state?.activeSession || null;
  const today = state?.today;
  const goal = today?.goalMinutes || 90;

  const live = useMemo(() => {
    if (!state) return { remaining: 0, elapsed: 0, focusSeconds: 0, focusMinutes: 0, progress: 0 };
    const focusSeconds = liveTodayFocusSeconds(state, now);
    if (session) {
      const elapsed = liveElapsedMs(now, state.now, session);
      return {
        remaining: liveRemainingMs(now, state.now, session),
        elapsed,
        focusSeconds,
        focusMinutes: Math.round(focusSeconds / 60),
        progress: Math.min(1, elapsed / session.plannedMs),
      };
    }
    return {
      remaining: 0,
      elapsed: 0,
      focusSeconds,
      focusMinutes: Math.round(focusSeconds / 60),
      progress: Math.min(1, focusSeconds / Math.max(1, goal * 60)),
    };
  }, [goal, now, session, state]);

  const heldCount = (state?.urges || []).filter((u) => u.outcome === 'resisted' || u.outcome === 'denied').length;
  const sessionsToday = today?.sessionsToday || 0;

  const ticks = useMemo(() => {
    const list: { x1: number; y1: number; x2: number; y2: number; major: boolean }[] = [];
    for (let i = 0; i < 60; i += 1) {
      const angle = (i / 60) * Math.PI * 2 - Math.PI / 2;
      const major = i % 5 === 0;
      const r1 = major ? 143 : 146;
      const r2 = 151;
      list.push({
        x1: 160 + Math.cos(angle) * r1,
        y1: 160 + Math.sin(angle) * r1,
        x2: 160 + Math.cos(angle) * r2,
        y2: 160 + Math.sin(angle) * r2,
        major,
      });
    }
    return list;
  }, []);

  const handleStart = async () => {
    if (starting) return;
    setStarting(true);
    try {
      await startSession(duration, state?.intention || '专注', sound);
    } finally {
      setStarting(false);
    }
  };

  if (!state || !today) return null;

  return (
    <section className="card focus-card reveal" style={reveal(1)}>
      <div className="card-head">
        <div>
          <div className="overline">FOCUS · 专注</div>
          <h2 className="card-title">给自己一段不被打断的时间。</h2>
        </div>
        <span className={`chip ${session ? (session.paused ? 'chip-amber' : 'chip-seal') : 'chip-sage'}`}>
          <span className={`chip-dot ${session && !session.paused ? 'pulse' : ''}`} />
          {session ? (session.paused ? '已暂停' : '专注中') : today.focusMinutes >= goal ? '今日已达标' : '待开始'}
        </span>
      </div>

      <div className="focus-body">
        <div className="dial-wrap">
          <svg className="dial" viewBox="0 0 320 320" aria-hidden="true">
            <defs>
              <linearGradient id="dialGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="var(--seal)" />
                <stop offset="100%" stopColor="var(--amber)" />
              </linearGradient>
            </defs>
            {ticks.map((t, i) => (
              <line
                key={i}
                x1={t.x1}
                y1={t.y1}
                x2={t.x2}
                y2={t.y2}
                className={`dial-tick ${t.major ? 'major' : ''}`}
              />
            ))}
            <circle cx="160" cy="160" r={RADIUS} className="dial-track" />
            <circle
              cx="160"
              cy="160"
              r={RADIUS}
              className="dial-progress"
              stroke="url(#dialGrad)"
              strokeDasharray={CIRC}
              strokeDashoffset={CIRC * (1 - live.progress)}
              transform="rotate(-90 160 160)"
            />
          </svg>
          <div className="dial-center">
            {session ? (
              <>
                <div className="dial-count" aria-live="off">
                  {fmtCountdown(live.remaining)}
                </div>
                <div className="dial-caption">{session.paused ? '已暂停 · 时间为你停住' : '保持专注'}</div>
                <div className="dial-sub">
                  共 {session.plannedMinutes} 分钟 · 已专注 {Math.round(live.elapsed / 60000)} 分钟
                </div>
              </>
            ) : (
              <>
                <div className="dial-count">
                  {live.focusMinutes}
                  <span className="dial-unit">分钟</span>
                </div>
                <div className="dial-caption">今日专注 · 目标 {goal} 分钟</div>
                <div className="dial-sub">
                  {live.focusMinutes >= goal
                    ? '今天的目标已经完成，很棒。'
                    : `还差 ${Math.max(0, goal - live.focusMinutes)} 分钟，慢慢来。`}
                </div>
              </>
            )}
          </div>
        </div>

        <div className="focus-controls">
          {session ? (
            <>
              <div className="focus-current">
                <div className="overline">正在进行</div>
                <div className="focus-current-goal">{session.goal}</div>
                <div className="focus-current-meta">
                  <span>
                    <Icon name="clock" size={14} /> 还剩 {fmtMinutes(Math.ceil(live.remaining / 60000))}
                  </span>
                  {session.drifts > 0 && (
                    <span className="focus-drift">
                      <Icon name="alert" size={14} /> 分心 {session.drifts} 次
                    </span>
                  )}
                </div>
              </div>
              <div className="focus-actions">
                <button className="btn primary" onClick={() => navigate('/focus')}>
                  <Icon name="play" size={16} />
                  回到专注
                </button>
                <button
                  className="btn soft"
                  onClick={() => void sessionAction(session.paused ? 'resume' : 'pause')}
                >
                  <Icon name={session.paused ? 'play' : 'pause'} size={15} />
                  {session.paused ? '继续' : '暂停'}
                </button>
                <button className="btn ghost" onClick={() => openCalm('focus')}>
                  <Icon name="moon" size={15} />
                  离开
                </button>
              </div>
              <p className="focus-hint">
                想提前离开？先去静室坐 24 秒，和守约人谈一谈。离开本页会被记为一次分心。
              </p>
            </>
          ) : (
            <>
              <div className="control-block">
                <div className="control-label">这一轮，专注多久？</div>
                <div className="segmented duration-seg" role="group" aria-label="专注时长">
                  {DURATIONS.map((m) => (
                    <button
                      key={m}
                      className={`seg ${duration === m ? 'on' : ''}`}
                      onClick={() => setDuration(m)}
                      aria-pressed={duration === m}
                    >
                      {m}
                      <span>分钟</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="control-block">
                <div className="control-label">环境声</div>
                <div className="sound-row" role="group" aria-label="环境声">
                  {SOUNDS.map((s) => (
                    <button
                      key={s.key}
                      className={`sound-btn ${sound === s.key ? 'on' : ''}`}
                      onClick={() => setSound(s.key)}
                      aria-pressed={sound === s.key}
                      title={s.label}
                    >
                      <span className="sound-icon">
                        <Icon name={s.icon} size={17} />
                      </span>
                      <span>{s.label}</span>
                    </button>
                  ))}
                  {sound !== 'none' && (
                    <input
                      className="volume-inline"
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
              </div>

              <div className="focus-actions">
                <button className="btn primary lg" onClick={() => void handleStart()} disabled={starting}>
                  <Icon name="play" size={17} />
                  {starting ? '正在准备…' : `开始专注 · ${duration} 分钟`}
                </button>
                <button className="btn ghost" onClick={() => openCalm('home')}>
                  <Icon name="moon" size={15} />
                  静室 · 想歇一会儿
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="focus-stats">
        <div className="focus-stat">
          <Icon name="leaf" size={16} />
          <div>
            <strong>{state.streak} 天</strong>
            <span>连续专注</span>
          </div>
        </div>
        <div className="focus-stat">
          <Icon name="check" size={16} />
          <div>
            <strong>{sessionsToday} 轮</strong>
            <span>今日完成</span>
          </div>
        </div>
        <div className="focus-stat">
          <Icon name="shield" size={16} />
          <div>
            <strong>{heldCount} 次</strong>
            <span>守住的冲动</span>
          </div>
        </div>
      </div>
    </section>
  );
}
