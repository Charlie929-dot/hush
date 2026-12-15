import { useMemo } from 'react';
import { useApp } from '../store/AppContext';
import { dateKeyOf, fmtClock, hhmmToMinutes, startOfLocalDay } from '../lib/time';
import { reveal } from '../lib/reveal';

type Segment = {
  kind: 'curfew' | 'window' | 'session' | 'early' | 'active' | 'pass';
  start: number;
  end: number;
  label: string;
};

const DAY_MS = 86400000;

export function DayRibbon() {
  const { state, now } = useApp();
  const ribbon = useMemo(() => {
    if (!state) return null;
    const dayStart = startOfLocalDay(now, 0);
    const dayEnd = dayStart + DAY_MS;
    const key = dateKeyOf(now);
    const segments: Segment[] = [];
    const pushRange = (kind: Segment['kind'], startMin: number, endMin: number, label: string) => {
      if (startMin === endMin) return;
      if (startMin < endMin) {
        segments.push({ kind, start: dayStart + startMin * 60000, end: dayStart + endMin * 60000, label });
      } else {
        segments.push({ kind, start: dayStart + startMin * 60000, end: dayEnd, label });
        segments.push({ kind, start: dayStart, end: dayStart + endMin * 60000, label });
      }
    };

    const c = state.contract.payload;
    if (c.curfew.enabled) {
      pushRange('curfew', hhmmToMinutes(c.curfew.start), hhmmToMinutes(c.curfew.end), `宵禁 ${c.curfew.start}–${c.curfew.end}`);
    }
    for (const w of c.focusWindows) {
      pushRange('window', hhmmToMinutes(w.start), hhmmToMinutes(w.end), `${w.label} ${w.start}–${w.end}`);
    }

    for (const p of state.passes) {
      if (dateKeyOf(p.createdAt) !== key) continue;
      const end = Math.min(p.endedAt || p.expiresAt, p.expiresAt, dayEnd);
      const start = Math.max(p.createdAt, dayStart);
      if (end > start) {
        segments.push({ kind: 'pass', start, end, label: `通行证 ${fmtClock(p.createdAt)}–${fmtClock(end)} · ${p.site || '通用'}` });
      }
    }

    for (const s of state.sessions) {
      if (dateKeyOf(s.startedAt) !== key) continue;
      const start = Math.max(s.startedAt, dayStart);
      const end = Math.min(s.endedAt, dayEnd, now);
      if (end > start) {
        segments.push({
          kind: s.status === 'ended_early' ? 'early' : 'session',
          start,
          end,
          label: `${s.goal} · ${Math.round(s.focusedSeconds / 60)} 分钟${s.status === 'ended_early' ? '（提前收尾）' : ''}`,
        });
      }
    }

    if (state.activeSession) {
      const start = Math.max(state.activeSession.startedAt, dayStart);
      const end = Math.min(now, dayEnd);
      if (end > start) {
        segments.push({
          kind: 'active',
          start,
          end,
          label: `正在专注 · ${state.activeSession.goal}`,
        });
      }
    }

    const nowPct = ((now - dayStart) / DAY_MS) * 100;
    const focusCount = state.sessions.filter((s) => dateKeyOf(s.startedAt) === key).length;
    const passMinutes = state.today.grantedMinutes;
    return { dayStart, dayEnd, segments, nowPct, focusCount, passMinutes };
  }, [now, state]);

  if (!state || !ribbon) return null;

  const clamp = (v: number) => Math.max(0, Math.min(100, v));
  const alignClass = ribbon.nowPct < 9 ? 'align-left' : ribbon.nowPct > 91 ? 'align-right' : '';
  const hours = [0, 6, 12, 18, 24];

  return (
    <section className="card ribbon-card reveal" style={reveal(5)}>
      <div className="card-head">
        <div>
          <div className="overline">DAY RIBBON · 今日轨迹</div>
          <h2 className="card-title">今天，是这样流过的。</h2>
        </div>
        <div className="ribbon-summary">
          <span>
            已记录 <strong>{ribbon.focusCount}</strong> 轮专注
          </span>
          <span className="dot-sep" />
          <span>
            放行 <strong>{ribbon.passMinutes}</strong> 分钟
          </span>
        </div>
      </div>

      <div className="ribbon">
        <div className="ribbon-track">
          <div className="ribbon-clip">
            {hours.map((h) => (
              <span key={h} className="ribbon-grid" style={{ left: `${(h / 24) * 100}%` }} />
            ))}
            {ribbon.segments.map((seg, i) => {
              const left = clamp(((seg.start - ribbon.dayStart) / DAY_MS) * 100);
              const width = Math.max(0.35, clamp(((seg.end - ribbon.dayStart) / DAY_MS) * 100) - left);
              return (
                <span
                  key={`${seg.kind}-${i}`}
                  className={`ribbon-seg seg-${seg.kind}`}
                  style={{ left: `${left}%`, width: `${width}%` }}
                  title={seg.label}
                />
              );
            })}
          </div>
          <span className={`ribbon-now ${alignClass}`} style={{ left: `${clamp(ribbon.nowPct)}%` }}>
            <span className="ribbon-now-label">{fmtClock(now)}</span>
          </span>
        </div>
        <div className="ribbon-hours">
          {hours.map((h) => (
            <span key={h} style={{ left: `${(h / 24) * 100}%` }}>
              {String(h).padStart(2, '0')}:00
            </span>
          ))}
        </div>
      </div>

      <div className="ribbon-legend">
        <span>
          <i className="swatch curfew" />
          宵禁
        </span>
        <span>
          <i className="swatch window" />
          专注时段
        </span>
        <span>
          <i className="swatch session" />
          已完成专注
        </span>
        <span>
          <i className="swatch active" />
          进行中
        </span>
        <span>
          <i className="swatch pass" />
          放行
        </span>
        <span className="ribbon-legend-note">悬停色块查看详情</span>
      </div>
    </section>
  );
}
