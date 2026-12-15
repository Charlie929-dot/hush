import { CalmGate } from './components/CalmGate';
import { Icon } from './components/Icons';
import { Seal } from './components/Seal';
import { ShellNav } from './components/ShellNav';
import { Toasts } from './components/Toast';
import { TopBar } from './components/TopBar';
import { VerifyModal } from './components/VerifyModal';
import { ContractPage } from './pages/ContractPage';
import { FocusPage } from './pages/FocusPage';
import { InsightsPage } from './pages/InsightsPage';
import { KeeperPage } from './pages/KeeperPage';
import { TodayPage } from './pages/TodayPage';
import { useApp } from './store/AppContext';

export function App() {
  const { state, loading, loadError, route, refresh, openVerify } = useApp();

  if (route === '/focus') {
    return (
      <>
        <FocusPage />
        <CalmGate />
        <Toasts />
      </>
    );
  }

  return (
    <div className="app-shell">
      <div className="bg-wash" aria-hidden="true">
        <span className="wash wash-a" />
        <span className="wash wash-b" />
        <span className="wash wash-c" />
        <span className="watermark">静</span>
      </div>
      <div className="grain" aria-hidden="true" />

      <ShellNav />

      <main className="main">
        <TopBar />

        {loading && !state && (
          <div className="loading-screen">
            <div className="loading-seal">
              <Seal size={56} char="静" rotate={-5} />
              <span className="loading-ring" />
            </div>
            <p>正在打开静契…</p>
          </div>
        )}

        {!loading && loadError && !state && (
          <div className="error-screen">
            <span className="error-icon">
              <Icon name="alert" size={26} />
            </span>
            <h2>没能连上本地的守约人服务</h2>
            <p>{loadError}</p>
            <p className="error-hint">
              请确认 Hush 服务正在运行（在项目根目录运行 <code>npm start</code> 或 <code>npm run deploy</code>），然后重试。
            </p>
            <button className="btn primary" onClick={() => void refresh()}>
              <Icon name="refresh" size={16} />
              重新连接
            </button>
          </div>
        )}

        {state && (
          <div key={route} className="route-wrap">
            {route === '/' && <TodayPage />}
            {route === '/contract' && <ContractPage />}
            {route === '/insights' && <InsightsPage />}
            {route === '/keeper' && <KeeperPage />}
          </div>
        )}

        <footer className="site-foot">
          <span>Hush 静契 · v1.0</span>
          <span className="foot-dot" />
          <span>规则由本机 Ed25519 密钥签署</span>
          <span className="foot-dot" />
          <span>所有数据仅保存在本机</span>
          <span className="foot-dot" />
          <button className="foot-link" onClick={openVerify}>
            验签
          </button>
        </footer>
      </main>

      <CalmGate />
      <VerifyModal />
      <Toasts />
    </div>
  );
}
