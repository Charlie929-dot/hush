import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { VerifyResponse } from '../lib/types';
import { fmtClockSeconds, fmtFullDateCN, shortHash, signaturePreview } from '../lib/time';
import { useApp } from '../store/AppContext';
import { Icon } from './Icons';
import { Seal } from './Seal';

export function VerifyModal() {
  const { verifyOpen, closeVerify, refresh, state } = useApp();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<VerifyResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [failCount, setFailCount] = useState(0);

  const runVerify = useCallback(async () => {
    setBusy(true);
    setError(null);
    setFailCount(0);
    try {
      // small deliberate pause so the verification feels like real work
      const [res] = await Promise.all([
        api.verifyContract(),
        new Promise((resolve) => window.setTimeout(resolve, 420)),
      ]);
      setResult(res.verify);
      // keep the in-app state in sync with what is on disk
      window.setTimeout(() => void refresh(), 60);
    } catch (err) {
      setError(err instanceof Error ? err.message : '验签失败');
    } finally {
      setBusy(false);
    }
  }, [refresh]);

  useEffect(() => {
    if (!verifyOpen) return;
    setResult(null);
    void runVerify();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeVerify();
    };
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [verifyOpen, runVerify, closeVerify]);

  if (!verifyOpen) return null;

  const contract = state?.contract;
  const stored = contract?.storedPayload;
  const active = result?.activePayload || contract?.payload;
  const diffs: string[] = [];
  if (stored && active) {
    if (stored.dailyGoalMinutes !== active.dailyGoalMinutes)
      diffs.push(`每日专注目标：磁盘 ${stored.dailyGoalMinutes} 分钟 ≠ 生效 ${active.dailyGoalMinutes} 分钟`);
    if (stored.budgetMinutes !== active.budgetMinutes)
      diffs.push(`每日放行额度：磁盘 ${stored.budgetMinutes} 分钟 ≠ 生效 ${active.budgetMinutes} 分钟`);
    if (stored.passMinutes !== active.passMinutes)
      diffs.push(`每次放行时长：磁盘 ${stored.passMinutes} 分钟 ≠ 生效 ${active.passMinutes} 分钟`);
    if (stored.gracePasses !== active.gracePasses)
      diffs.push(`每日宽限次数：磁盘 ${stored.gracePasses} 次 ≠ 生效 ${active.gracePasses} 次`);
    if (stored.curfew.start !== active.curfew.start || stored.curfew.end !== active.curfew.end)
      diffs.push(
        `宵禁：磁盘 ${stored.curfew.start}–${stored.curfew.end} ≠ 生效 ${active.curfew.start}–${active.curfew.end}`
      );
    if (stored.rules.length !== active.rules.length)
      diffs.push(`规则条数：磁盘 ${stored.rules.length} 条 ≠ 生效 ${active.rules.length} 条`);
  }

  const verified = result?.verified;

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) closeVerify();
      }}
    >
      <div className="modal verify-modal" role="dialog" aria-modal="true" aria-label="契约验签">
        <div className="modal-head">
          <div className="verify-title">
            <Seal size={40} char="验" rotate={-5} />
            <div>
              <div className="overline">VERIFY · 本机验签</div>
              <h2>契约验签</h2>
            </div>
          </div>
          <button className="icon-btn" onClick={closeVerify} aria-label="关闭验签">
            <Icon name="close" size={18} />
          </button>
        </div>

        {busy && !result && (
          <div className="verify-checking">
            <div className="spinner" />
            <p>正在用公钥重新核对磁盘上的契约与签名…</p>
          </div>
        )}

        {error && (
          <div className="verify-banner bad">
            <Icon name="alert" size={20} />
            <div>
              <strong>无法完成验签</strong>
              <p>{error}</p>
            </div>
          </div>
        )}

        {result && (
          <>
            <div className={`verify-banner ${verified ? 'good' : 'bad'}`}>
              <span className={`verify-stamp ${verified ? 'good' : 'bad'} ${busy ? 'spin' : ''}`}>
                <Icon name={verified ? 'shield' : 'alert'} size={24} />
              </span>
              <div>
                <strong>{verified ? '签名有效 · Ed25519' : '签名无效 · 契约已被改动'}</strong>
                <p>
                  {verified
                    ? '磁盘上的契约内容与守约人签名完全一致，当前生效的规则就是这份契约。'
                    : result.error || '磁盘上的契约内容与签名不一致，当前仍按上一次有效签署的版本执行。'}
                </p>
              </div>
            </div>

            {!verified && diffs.length > 0 && (
              <div className="verify-diff">
                <div className="verify-diff-title">被改动的字段</div>
                <ul>
                  {diffs.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </div>
            )}

            <dl className="verify-grid">
              <div>
                <dt>算法</dt>
                <dd>{result.algorithm}</dd>
              </div>
              <div>
                <dt>签署时间</dt>
                <dd>
                  {fmtFullDateCN(result.signedAt)} {fmtClockSeconds(result.signedAt)}
                </dd>
              </div>
              <div>
                <dt>公钥指纹</dt>
                <dd className="mono">{result.fingerprintShort}…</dd>
              </div>
              <div>
                <dt>契约哈希</dt>
                <dd className="mono">{shortHash(result.hash, 16)}</dd>
              </div>
              <div className="wide">
                <dt>签名</dt>
                <dd className="mono wrap" title={result.signature}>
                  {result.signature}
                </dd>
              </div>
              <div className="wide">
                <dt>磁盘文件</dt>
                <dd>.data/contract.json（Ed25519 签名与契约内容保存在同一信封中）</dd>
              </div>
            </dl>

            <details className="verify-pubkey">
              <summary>查看公钥（SPKI PEM）</summary>
              <pre>{result.publicKeyPem}</pre>
            </details>

            <div className="verify-note">
              <Icon name="leaf" size={15} />
              <p>
                想亲眼看看篡改检测？打开 <code>.data/contract.json</code>，改掉任意一个数字（例如把{' '}
                <code>budgetMinutes</code> 改大），保存后点「重新验签」。Hush 会拒绝被改动的契约，并继续按上一次有效签署的版本执行。
              </p>
            </div>
          </>
        )}

        <div className="modal-foot">
          <span className="modal-foot-note">{result ? `核验于 ${fmtClockSeconds(result.checkedAt)}` : ' '}</span>
          <div className="modal-foot-actions">
            <button className="btn ghost" onClick={closeVerify}>
              关闭
            </button>
            <button
              className={`btn primary ${busy ? 'is-busy' : ''}`}
              onClick={() => {
                setFailCount((c) => c + 1);
                void runVerify();
              }}
              disabled={busy}
            >
              <Icon name="refresh" size={16} />
              {busy ? '验签中…' : failCount > 0 ? '重新验签' : '再次验签'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
