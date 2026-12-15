import { useApp } from '../store/AppContext';
import { fmtClockSeconds, fmtCountdown, fmtDateCN } from '../lib/time';
import { Icon } from './Icons';

export function TopBar() {
  const { now, state, endPass, toast, openVerify } = useApp();
  const pass = state?.activePass;
  const remaining = pass ? pass.expiresAt - now : 0;

  return (
    <div className="topbar">
      <div className="topbar-left">
        <span className="topbar-date">{fmtDateCN(now)}</span>
        <span className="topbar-rule" />
        <span className="topbar-clock" title="本机时间">
          {fmtClockSeconds(now)}
        </span>
      </div>
      <div className="topbar-right">
        {pass && remaining > 0 && (
          <div className="pass-chip" title={`通行证 · ${pass.site || '通用'} · 至 ${new Date(pass.expiresAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`}>
            <span className="pass-chip-pulse" />
            <span className="pass-chip-label">通行证</span>
            <span className="pass-chip-time">{fmtCountdown(remaining)}</span>
            <button
              className="pass-chip-end"
              onClick={() => {
                void endPass(pass.id).then(() => toast({ title: '通行证已提前归还', tone: 'sage' }));
              }}
            >
              归还
            </button>
          </div>
        )}
        <button className="ghost-mini" onClick={openVerify}>
          <Icon name="shield" size={14} />
          <span>验签</span>
        </button>
      </div>
    </div>
  );
}
