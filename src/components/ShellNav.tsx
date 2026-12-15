import { useApp, type Route } from '../store/AppContext';
import { Icon, type IconName } from './Icons';
import { Seal } from './Seal';

const NAV: { to: Route; label: string; en: string; icon: IconName; index: string }[] = [
  { to: '/', label: '今日', en: 'Today', icon: 'today', index: '01' },
  { to: '/contract', label: '契约', en: 'Contract', icon: 'contract', index: '02' },
  { to: '/insights', label: '轨迹', en: 'Insights', icon: 'insights', index: '03' },
  { to: '/keeper', label: '守约人', en: 'Keeper', icon: 'keeper', index: '04' },
];

export function ShellNav() {
  const { route, navigate, theme, toggleTheme, state, openVerify, refresh } = useApp();
  const contract = state?.contract;
  const activePass = state?.activePass;
  const activeSession = state?.activeSession;

  let statusLabel = '连接中…';
  let statusTone = 'muted';
  if (state) {
    if (!state.contract.valid) {
      statusLabel = '契约验签异常';
      statusTone = 'alert';
    } else if (activePass) {
      statusLabel = '通行证生效中';
      statusTone = 'amber';
    } else if (activeSession) {
      statusLabel = activeSession.paused ? '专注已暂停' : '专注进行中';
      statusTone = 'seal';
    } else if (state.policyNow.curfewActive) {
      statusLabel = '宵禁中 · 不放行';
      statusTone = 'ink';
    } else if (state.policyNow.inWindow) {
      statusLabel = `专注时段 · ${state.policyNow.inWindow.label}`;
      statusTone = 'olive';
    } else {
      statusLabel = '契约生效中';
      statusTone = 'sage';
    }
  }

  return (
    <>
      <aside className="sidebar">
        <button className="brand" onClick={() => navigate('/')} aria-label="回到今日">
          <Seal size={38} rotate={-4} />
          <span className="brand-text">
            <span className="brand-name">Hush</span>
            <span className="brand-sub">静契 · FOCUS PACT</span>
          </span>
        </button>

        <nav className="side-nav" aria-label="主导航">
          {NAV.map((item) => (
            <button
              key={item.to}
              className={`nav-item ${route === item.to ? 'active' : ''}`}
              onClick={() => navigate(item.to)}
              aria-current={route === item.to ? 'page' : undefined}
            >
              <Icon name={item.icon} size={19} />
              <span className="nav-label">{item.label}</span>
              <span className="nav-en">{item.en}</span>
              <span className="nav-index">{item.index}</span>
            </button>
          ))}
        </nav>

        <div className="side-spacer" />

        <div className="side-card">
          <div className="side-status">
            <span className={`status-dot tone-${statusTone}`} />
            <span>{statusLabel}</span>
          </div>
          <div className="side-contract-title">{contract?.payload.title || '静契 · 与自己的约定'}</div>
          <div className="side-fp" title="Ed25519 公钥指纹">
            <Icon name="key" size={13} />
            <span>{contract?.fingerprintShort.slice(0, 19) || '—'}…</span>
          </div>
          <div className="side-card-actions">
            <button className="mini-link" onClick={openVerify}>
              <Icon name="shield" size={14} />
              验签
            </button>
            <button className="mini-link" onClick={() => void refresh()}>
              <Icon name="refresh" size={13} />
              同步
            </button>
          </div>
        </div>

        <div className="side-tools">
          <button
            className="theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === 'light' ? '切换到夜间主题' : '切换到日间主题'}
            title={theme === 'light' ? '夜间主题' : '日间主题'}
          >
            <span className={`theme-opt ${theme === 'light' ? 'on' : ''}`}>
              <Icon name="sun" size={15} />
              晨
            </span>
            <span className={`theme-opt ${theme === 'dark' ? 'on' : ''}`}>
              <Icon name="moon" size={15} />
              夜
            </span>
          </button>
        </div>
      </aside>

      <header className="mobile-top">
        <button className="brand" onClick={() => navigate('/')} aria-label="回到今日">
          <Seal size={32} rotate={-4} />
          <span className="brand-text">
            <span className="brand-name">Hush</span>
            <span className="brand-sub">静契</span>
          </span>
        </button>
        <div className="mobile-top-right">
          <span className={`mobile-status tone-${statusTone}`}>
            <span className={`status-dot tone-${statusTone}`} />
            {statusLabel}
          </span>
          <button className="icon-btn" onClick={toggleTheme} aria-label="切换主题">
            <Icon name={theme === 'light' ? 'moon' : 'sun'} size={18} />
          </button>
        </div>
      </header>

      <nav className="mobile-nav" aria-label="主导航">
        {NAV.map((item) => (
          <button
            key={item.to}
            className={`mobile-nav-item ${route === item.to ? 'active' : ''}`}
            onClick={() => navigate(item.to)}
            aria-current={route === item.to ? 'page' : undefined}
          >
            <Icon name={item.icon} size={21} />
            <span>{item.label}</span>
          </button>
        ))}
      </nav>
    </>
  );
}
