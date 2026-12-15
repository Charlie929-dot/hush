import { useApp } from '../store/AppContext';
import { fmtClock, fmtCountdown, fmtCountdownLong } from '../lib/time';
import { livePassRemaining } from '../lib/live';
import { reveal } from '../lib/reveal';
import { Icon, type IconName } from './Icons';

export function PolicyCard() {
  const { state, now, navigate, endPass, toast, openVerify } = useApp();
  if (!state) return null;
  const { policyNow, today, contract } = state;
  const pass = state.activePass;
  const passRemaining = livePassRemaining(now, pass);
  const boundary = policyNow.nextBoundary;
  const boundaryMs = boundary ? Math.max(0, boundary.at - now) : 0;

  let icon: IconName = 'sun';
  let tone = 'sage';
  let title = '自由时间';
  let desc = '不在宵禁或专注时段内，按自己的节奏来。';
  if (policyNow.curfewActive) {
    icon = 'moon';
    tone = 'ink';
    title = '宵禁中';
    desc = `${contract.payload.curfew.start}–${contract.payload.curfew.end} · 此刻不放行`;
  } else if (policyNow.inWindow) {
    icon = 'leaf';
    tone = 'olive';
    title = `专注时段 · ${policyNow.inWindow.label}`;
    desc = `${policyNow.inWindow.start}–${policyNow.inWindow.end} · 把手机放远一点`;
  }

  const restricted = contract.payload.rules.filter((r) => r.policy === 'restrict');
  const budgetPct = Math.min(100, Math.round((today.grantedMinutes / Math.max(1, today.budgetMinutes)) * 100));

  return (
    <section className="card policy-card reveal" style={reveal(2)}>
      <div className="card-head">
        <div>
          <div className="overline">NOW · 此刻的约定</div>
          <h2 className="card-title">此刻，规则是这样。</h2>
        </div>
        <button className="text-link" onClick={() => navigate('/contract')}>
          查看契约
          <Icon name="arrowRight" size={14} />
        </button>
      </div>

      {!contract.valid && (
        <div className="alert-strip">
          <Icon name="alert" size={16} />
          <span>磁盘上的契约被改动过，仍按上一次有效签署执行。</span>
          <button onClick={openVerify}>验签</button>
        </div>
      )}

      {pass && passRemaining > 0 && (
        <div className="pass-live">
          <div className="pass-live-top">
            <span className="pass-live-label">
              <Icon name="unlock" size={14} />
              通行证生效中
            </span>
            <span className="pass-live-site">{pass.site || '受限站点与应用'}</span>
          </div>
          <div className="pass-live-time">{fmtCountdown(passRemaining)}</div>
          <div className="pass-live-foot">
            <span>
              至 {fmtClock(pass.expiresAt)} · 守约人已签名
            </span>
            <button
              className="pass-live-end"
              onClick={() => {
                void endPass(pass.id).then(() => toast({ title: '通行证已提前归还', tone: 'sage' }));
              }}
            >
              提前归还
            </button>
          </div>
        </div>
      )}

      <div className="policy-status">
        <span className={`status-icon tone-${tone}`}>
          <Icon name={icon} size={22} />
        </span>
        <div className="policy-status-text">
          <strong>{title}</strong>
          <span>{desc}</span>
        </div>
      </div>

      {boundary && (
        <div className="policy-next">
          <span className="policy-next-label">{boundary.label}</span>
          <span className="policy-next-time">
            <strong>{fmtCountdownLong(boundaryMs)}</strong> 后
          </span>
        </div>
      )}

      <div className="policy-meters">
        <div className="meter">
          <div className="meter-head">
            <span>今日放行额度</span>
            <span>
              <strong>{today.grantedMinutes}</strong> / {today.budgetMinutes} 分钟
            </span>
          </div>
          <div className="meter-track">
            <div className="meter-fill amber" style={{ width: `${budgetPct}%` }} />
          </div>
        </div>
        <div className="meter">
          <div className="meter-head">
            <span>今日宽限</span>
            <span>
              {today.passesUsed} / {today.gracePasses} 次
            </span>
          </div>
          <div className="grace-dots" aria-label={`宽限已用 ${today.passesUsed} 次，共 ${today.gracePasses} 次`}>
            {Array.from({ length: Math.max(1, today.gracePasses) }).map((_, i) => {
              if (today.gracePasses === 0) return <span key={i} className="grace-dot empty" />;
              return <span key={i} className={`grace-dot ${i < today.passesUsed ? 'used' : 'left'}`} />;
            })}
            {today.gracePasses === 0 && <em>契约未设置宽限</em>}
          </div>
        </div>
      </div>

      <div className="policy-mini">
        <div>
          <span>剩余额度</span>
          <strong>
            {today.remainingBudget}
            <small>分钟</small>
          </strong>
        </div>
        <div>
          <span>剩余宽限</span>
          <strong>
            {today.graceLeft}
            <small>次</small>
          </strong>
        </div>
        <div>
          <span>今日专注</span>
          <strong>
            {today.focusMinutes}
            <small>/ {today.goalMinutes} 分钟</small>
          </strong>
        </div>
      </div>

      <div className="policy-rules">
        <div className="policy-rules-label">需要通行证的入口</div>
        <div className="rule-chips">
          {restricted.map((r) => (
            <span key={r.id} className="rule-chip" title={`${r.host} · ${r.kind === 'app' ? '应用' : '网站'}`}>
              <i style={{ background: r.color }} />
              {r.name}
            </span>
          ))}
          {restricted.length === 0 && <span className="muted-text">契约里没有受限入口。</span>}
        </div>
      </div>
    </section>
  );
}
