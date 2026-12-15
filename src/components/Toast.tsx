import { useApp } from '../store/AppContext';
import { Icon, type IconName } from './Icons';

const toneIcon: Record<string, IconName> = { ink: 'sparkle', seal: 'sparkle', sage: 'leaf', amber: 'clock' };

export function Toasts() {
  const { toasts, dismissToast } = useApp();
  if (toasts.length === 0) return null;
  return (
    <div className="toast-stack" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast tone-${t.tone}`}>
          <span className="toast-icon">
            <Icon name={toneIcon[t.tone] || 'sparkle'} size={16} />
          </span>
          <div className="toast-body">
            <strong>{t.title}</strong>
            {t.text && <p>{t.text}</p>}
          </div>
          <button className="toast-close" onClick={() => dismissToast(t.id)} aria-label="关闭提示">
            <Icon name="close" size={14} />
          </button>
        </div>
      ))}
    </div>
  );
}
