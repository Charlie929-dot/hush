import { useMemo, useState } from 'react';
import { Icon } from '../components/Icons';
import { dateKeyOf, fmtClock, fmtMinutes, fmtMonthDay, startOfLocalDay, weekdayShort } from '../lib/time';
import { cssVars, reveal } from '../lib/reveal';
import { useApp } from '../store/AppContext';

type Filter = 'all' | 'accepted' | 'resisted' | 'denied';

const OUTCOME_LABEL: Record<string, string> = {
  accepted: '签名放行',
  resisted: '主动放下',
  denied: '契约婉拒',
  pending: '待决定',
};
const SOURCE_LABEL: Record<string, string> = {
  home: '静室',
  calm: '静室',
  focus: '专注中',
  keeper: '守约人对话',
};

function pct(part: number, total: number): number {
  if (!total) return 0;
  return Math.round((part / total) * 100);
}

export function InsightsPage() {
  const { state, now } = useApp();
  const [filter, setFilter] = useState<Filter>('all');

  const data = useMemo(() => {
    if (!state) return null;
    const sessions = state.sessions;
    const urges = state.urges;
    const passes = state.passes;

    const days = Array.from({ length: 7 }, (_, i) => {
      const offset = i - 6;
      const dayTs = startOfLocalDay(now, offset);
      const key = dateKeyOf(dayTs);
      const focusSeconds = sessions
        .filter((s) => dateKeyOf(s.startedAt) === key)
        .reduce((sum, s) => sum + s.focusedSeconds, 0);
      const passMinutes = passes.filter((p) => dateKeyOf(p.createdAt) === key).reduce((sum, p) => sum + p.minutes, 0);
      const urgeCount = urges.filter((u) => dateKeyOf(u.at) === key).length;
      return {
        key,
        ts: dayTs,
        offset,
        isToday: offset === 0,
        weekday: offset === 0 ? '今天' : weekdayShort(dayTs),
        monthDay: fmtMonthDay(dayTs),
        focusMinutes: Math.round(focusSeconds / 60),
        passMinutes,
        urgeCount,
      };
    });
    const maxTotal = Math.max(30, ...days.map((d) => d.focusMinutes + d.passMinutes));
    const weekFocus = days.reduce((sum, d) => sum + d.focusMinutes, 0);
    const weekPass = days.reduce((sum, d) => sum + d.passMinutes, 0);
    const goalDays = days.filter((d) => d.focusMinutes >= state.contract.payload.dailyGoalMinutes).length;

    const completed = sessions.filter((s) => s.status === 'completed');
    const avgSession = completed.length
      ? Math.round(completed.reduce((sum, s) => sum + s.focusedSeconds, 0) / completed.length / 60)
      : 0;

    const accepted = urges.filter((u) => u.outcome === 'accepted').length;
    const resisted = urges.filter((u) => u.outcome === 'resisted').length;
    const denied = urges.filter((u) => u.outcome === 'denied').length;
    const total = accepted + resisted + denied;
    const held = resisted + denied;

    const triggerMap = new Map<string, number>();
    for (const u of urges) triggerMap.set(u.trigger, (triggerMap.get(u.trigger) || 0) + 1);
    const triggers = [...triggerMap.entries()]
      .map(([label, count]) => ({ label, count, pct: pct(count, urges.length || 1) }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    const hourCounts = Array.from({ length: 24 }, () => 0);
    for (const u of urges) hourCounts[new Date(u.at).getHours()] += 1;
    const maxHour = Math.max(1, ...hourCounts);
    const peakHour = hourCounts.indexOf(Math.max(...hourCounts));

    return {
      days,
      maxTotal,
      weekFocus,
      weekPass,
      goalDays,
      avgSession,
      completedCount: completed.length,
      accepted,
      resisted,
      denied,
      total,
      held,
      holdRate: pct(held, total),
      triggers,
      hourCounts,
      maxHour,
      peakHour,
      topTrigger: triggers[0]?.label || '—',
    };
  }, [now, state]);

  if (!state || !data) return null;

  const filtered = [...state.urges]
    .filter((u) => (filter === 'all' ? true : u.outcome === filter))
    .sort((a, b) => b.at - a.at)
    .slice(0, 24);

  const recentSessions = [...state.sessions].sort((a, b) => b.startedAt - a.startedAt).slice(0, 6);

  return (
    <div className="page insights-page">
      <header className="page-head reveal" style={reveal(0)}>
        <div className="page-head-copy">
          <div className="overline">INSIGHTS · 轨迹</div>
          <h1 className="page-title">
            看见自己，
            <br />
            <em>如何度过这一周。</em>
          </h1>
          <p className="page-sub">这里没有评判，只有如实发生的专注、动摇与放下。数据全部来自本机真实的计时与裁决记录。</p>
        </div>
      </header>

      <div className="stat-grid">
        <div className="stat-card reveal" style={reveal(1)}>
          <div className="stat-top">
            <span className="overline">7-DAY FOCUS</span>
            <span className="stat-icon">
              <Icon name="leaf" size={17} />
            </span>
          </div>
          <div className="stat-value">
            {data.weekFocus}
            <span className="stat-unit">分钟</span>
          </div>
          <div className="stat-label">近 7 天专注</div>
          <div className="stat-sub">
            日均 {Math.round(data.weekFocus / 7)} 分钟 · {data.goalDays}/7 天达成目标
          </div>
        </div>
        <div className="stat-card reveal" style={reveal(2)}>
          <div className="stat-top">
            <span className="overline">STREAK</span>
            <span className="stat-icon seal">
              <Icon name="heartbeat" size={17} />
            </span>
          </div>
          <div className="stat-value">
            {state.streak}
            <span className="stat-unit">天</span>
          </div>
          <div className="stat-label">连续专注</div>
          <div className="stat-sub">共完成 {data.completedCount} 轮专注，平均 {data.avgSession} 分钟</div>
        </div>
        <div className="stat-card reveal" style={reveal(3)}>
          <div className="stat-top">
            <span className="overline">CALM GATE</span>
            <span className="stat-icon amber">
              <Icon name="shield" size={17} />
            </span>
          </div>
          <div className="stat-value">
            {data.holdRate}
            <span className="stat-unit">%</span>
          </div>
          <div className="stat-label">动摇被放下</div>
          <div className="stat-sub">
            {data.total} 次申请中，主动放下 {data.resisted} 次 · 婉拒 {data.denied} 次
          </div>
        </div>
        <div className="stat-card reveal" style={reveal(4)}>
          <div className="stat-top">
            <span className="overline">PASSES</span>
            <span className="stat-icon olive">
              <Icon name="unlock" size={17} />
            </span>
          </div>
          <div className="stat-value">
            {data.accepted}
            <span className="stat-unit">张</span>
          </div>
          <div className="stat-label">签名通行证</div>
          <div className="stat-sub">共放行 {data.weekPass} 分钟，每一张都带 Ed25519 签名</div>
        </div>
      </div>

      <div className="insights-grid">
        <div className="insights-col">
          <section className="card chart-card reveal" style={reveal(2)}>
            <div className="card-head">
              <div>
                <div className="overline">THIS WEEK · 这一周</div>
                <h2 className="card-title">专注与放行</h2>
              </div>
              <div className="chart-legend">
                <span>
                  <i className="swatch session" /> 专注（分钟）
                </span>
                <span>
                  <i className="swatch pass" /> 放行（分钟）
                </span>
              </div>
            </div>
            <div className="week-chart-wrap">
              <div className="week-axis">
                <span>{data.maxTotal}</span>
                <span>{Math.round(data.maxTotal / 2)}</span>
                <span>0</span>
              </div>
              <div className="week-chart">
                <div className="week-gridlines">
                  <span />
                  <span />
                  <span />
                </div>
                {data.days.map((d) => {
                  const total = d.focusMinutes + d.passMinutes;
                  return (
                    <div
                      key={d.key}
                      className={`week-col ${d.isToday ? 'today' : ''}`}
                      title={`${d.monthDay} · 专注 ${d.focusMinutes} 分钟 · 放行 ${d.passMinutes} 分钟 · 申请 ${d.urgeCount} 次`}
                    >
                      <div className="week-value">{total > 0 ? total : ''}</div>
                      <div className="week-bar-wrap">
                        {total > 0 ? (
                          <div className="week-stack" style={{ height: `${(total / data.maxTotal) * 100}%` }}>
                            {d.passMinutes > 0 && (
                              <div className="week-seg pass" style={{ height: `${(d.passMinutes / total) * 100}%` }} />
                            )}
                            <div className="week-seg focus" style={{ height: `${(d.focusMinutes / total) * 100}%` }} />
                          </div>
                        ) : (
                          <div className="week-stack empty" />
                        )}
                      </div>
                      <div className="week-day">{d.weekday}</div>
                      <div className="week-date">{d.monthDay}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>

          <section className="card log-card reveal" style={reveal(3)}>
            <div className="card-head">
              <div>
                <div className="overline">LEDGER · 裁决记录</div>
                <h2 className="card-title">每一次动摇，都有迹可循。</h2>
              </div>
            </div>
            <div className="filter-row" role="group" aria-label="筛选裁决记录">
              {(
                [
                  ['all', `全部 ${data.total}`],
                  ['accepted', `签名放行 ${data.accepted}`],
                  ['resisted', `主动放下 ${data.resisted}`],
                  ['denied', `契约婉拒 ${data.denied}`],
                ] as [Filter, string][]
              ).map(([key, label]) => (
                <button key={key} className={`filter-chip ${filter === key ? 'on' : ''}`} onClick={() => setFilter(key)}>
                  {label}
                </button>
              ))}
            </div>
            <div className="ledger">
              {filtered.map((u) => (
                <div key={u.id} className="ledger-row">
                  <div className="ledger-time">
                    <strong>{fmtClock(u.at)}</strong>
                    <span>{fmtMonthDay(u.at)}</span>
                  </div>
                  <span className={`feed-dot outcome-${u.outcome}`} />
                  <div className="ledger-main">
                    <div className="ledger-title">
                      {u.trigger}
                      {u.site ? <span className="ledger-site">· {u.site}</span> : null}
                    </div>
                    <div className="ledger-meta">
                      {SOURCE_LABEL[u.source] || '静室'}
                      {u.note ? ` · ${u.note}` : ''}
                      {u.passId ? ` · 通行证 ${u.passId.replace('pass_', '').slice(0, 6)}` : ''}
                    </div>
                  </div>
                  <span className={`feed-badge outcome-${u.outcome}`}>{OUTCOME_LABEL[u.outcome] || u.outcome}</span>
                </div>
              ))}
              {filtered.length === 0 && <div className="empty-note">这类的记录还没有。去静室坐一次，它就会出现在这里。</div>}
            </div>
          </section>
        </div>

        <div className="insights-col">
          <section className="card urge-card reveal" style={reveal(3)}>
            <div className="card-head">
              <div>
                <div className="overline">PORTRAIT · 冲动画像</div>
                <h2 className="card-title">你在什么时刻动摇？</h2>
              </div>
            </div>
            <div className="urge-bar" aria-hidden="true">
              {data.accepted > 0 && <span className="seg accepted" style={{ width: `${pct(data.accepted, data.total)}%` }} />}
              {data.resisted > 0 && <span className="seg resisted" style={{ width: `${pct(data.resisted, data.total)}%` }} />}
              {data.denied > 0 && <span className="seg denied" style={{ width: `${pct(data.denied, data.total)}%` }} />}
              {data.total === 0 && <span className="seg empty" style={{ width: '100%' }} />}
            </div>
            <div className="urge-split-legend">
              <span>
                <i className="swatch accepted" /> 放行 {data.accepted}
              </span>
              <span>
                <i className="swatch resisted" /> 主动放下 {data.resisted}
              </span>
              <span>
                <i className="swatch denied" /> 婉拒 {data.denied}
              </span>
            </div>
            <div className="insight-callout">
              <Icon name="sparkle" size={16} />
              <p>
                <strong>{data.holdRate}%</strong> 的动摇，在静室之后被放下了。
                {data.total > 0 && (
                  <>
                    {' '}
                    「{data.topTrigger}」是最常出现的念头，而 <strong>{data.peakHour}:00</strong> 前后是你最容易动摇的时刻。
                  </>
                )}
              </p>
            </div>
            <div className="trigger-list">
              {data.triggers.map((t) => (
                <div key={t.label} className="trigger-row">
                  <span className="trigger-label">{t.label}</span>
                  <div className="trigger-track">
                    <div style={{ width: `${Math.max(4, t.pct)}%` }} />
                  </div>
                  <span className="trigger-count">{t.count} 次</span>
                </div>
              ))}
              {data.triggers.length === 0 && <div className="empty-note">还没有足够的数据，先去过一次静室吧。</div>}
            </div>
          </section>

          <section className="card hour-card reveal" style={reveal(4)}>
            <div className="card-head">
              <div>
                <div className="overline">RHYTHM · 时刻</div>
                <h2 className="card-title">一天里的脆弱时刻</h2>
              </div>
              <span className="chip chip-outline">峰值 {data.peakHour}:00</span>
            </div>
            <div className="hour-strip" role="img" aria-label={`一天 24 小时中，${data.peakHour} 点前后最容易动摇`}>
              {data.hourCounts.map((count, h) => {
                const intensity = count === 0 ? 0 : 0.22 + 0.78 * (count / data.maxHour);
                return (
                  <span
                    key={h}
                    className={`hour-cell ${h === data.peakHour && count > 0 ? 'peak' : ''}`}
                    style={cssVars({ '--intensity': intensity })}
                    title={`${String(h).padStart(2, '0')}:00 · ${count} 次申请`}
                  />
                );
              })}
            </div>
            <div className="hour-labels">
              {[0, 6, 12, 18, 23].map((h) => (
                <span key={h} style={{ left: `${(h / 23) * 100}%` }}>
                  {String(h).padStart(2, '0')}:00
                </span>
              ))}
            </div>
            <p className="hour-note">
              颜色越深，代表这个小时里你在静室门口停留的次数越多。看见它，就能提前为它做安排。
            </p>
          </section>

          <section className="card sessions-card reveal" style={reveal(5)}>
            <div className="card-head">
              <div>
                <div className="overline">RECENT · 最近专注</div>
                <h2 className="card-title">一轮一轮，落成脚印。</h2>
              </div>
            </div>
            <div className="session-list">
              {recentSessions.map((s) => (
                <div key={s.id} className="session-row">
                  <div className="session-when">
                    <strong>{fmtMonthDay(s.startedAt)}</strong>
                    <span>{fmtClock(s.startedAt)}</span>
                  </div>
                  <div className="session-main">
                    <div className="session-goal">{s.goal || '专注'}</div>
                    <div className="session-meta">
                      {Math.round(s.focusedSeconds / 60)} 分钟
                      {s.status === 'ended_early' ? ' · 提前收尾' : ''}
                      {s.drifts > 0 ? ` · 分心 ${s.drifts} 次` : ''}
                    </div>
                  </div>
                  <span className={`session-status ${s.status}`}>
                    {s.status === 'completed' ? '完成' : '收尾'}
                  </span>
                </div>
              ))}
              {recentSessions.length === 0 && <div className="empty-note">还没有专注记录。从 15 分钟开始，让今天留下第一个脚印。</div>}
            </div>
            <div className="sessions-foot">
              <Icon name="clock" size={14} />
              累计专注 {fmtMinutes(Math.round(state.stats.totalFocusSeconds / 60))} · 共 {state.stats.totalSessions} 轮
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
