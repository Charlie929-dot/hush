import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../components/Icons';
import { Seal } from '../components/Seal';
import {
  fmtClock,
  fmtCountdown,
  fmtDateCN,
  shortHash,
  signaturePreview,
} from '../lib/time';
import { reveal } from '../lib/reveal';
import type { Message, Pass } from '../lib/types';
import { useApp } from '../store/AppContext';

const QUICK_PROMPTS = ['今天的状态怎么样？', '我想看 10 分钟 B 站', '我有点想放弃', '去静室坐一会儿'];

function PassCard({ pass }: { pass: Pass }) {
  const { now, endPass, toast } = useApp();
  const remaining = pass.endedAt ? 0 : Math.max(0, pass.expiresAt - now);
  const active = pass.status === 'active' && remaining > 0;
  let statusText = '已过期';
  if (active) statusText = '生效中';
  else if (pass.status === 'invalidated') statusText = '已随契约更新失效';
  else if (pass.status === 'ended') statusText = '已提前归还';
  else if (pass.status === 'expired') statusText = '已到期';

  return (
    <div className={`pass-card ${active ? 'active' : 'inactive'}`}>
      <div className="pass-card-head">
        <span className="pass-card-kicker">
          <Icon name="unlock" size={14} />
          签名通行证
        </span>
        <span className={`pass-card-status ${active ? 'on' : ''}`}>
          <span className="pass-card-dot" />
          {statusText}
        </span>
      </div>
      <div className="pass-card-body">
        <div>
          <div className="pass-card-site">{pass.site || '受限站点与应用'}</div>
          <div className="pass-card-meta">
            {pass.minutes} 分钟 · 签发于 {fmtClock(pass.createdAt)} · 至 {fmtClock(pass.expiresAt)}
          </div>
        </div>
        {active ? (
          <div className="pass-card-time">{fmtCountdown(remaining)}</div>
        ) : (
          <div className="pass-card-time off">—</div>
        )}
      </div>
      <div className="pass-card-foot">
        <span className="mono" title={pass.signature}>
          Ed25519 · {signaturePreview(pass.signature)}
        </span>
        {active && (
          <button
            className="mini-link"
            onClick={() => {
              void endPass(pass.id).then(() => toast({ title: '通行证已提前归还', tone: 'sage' }));
            }}
          >
            提前归还
          </button>
        )}
      </div>
    </div>
  );
}

function MessageBubble({ msg, pass }: { msg: Message; pass?: Pass }) {
  const { openCalm, navigate } = useApp();
  if (msg.role === 'user') {
    return (
      <div className="msg msg-user">
        <div className="msg-bubble">{msg.text}</div>
        <div className="msg-time">{fmtClock(msg.at)}</div>
      </div>
    );
  }
  return (
    <div className="msg msg-keeper">
      <div className="msg-avatar">
        <Seal size={30} char="守" rotate={-4} />
      </div>
      <div className="msg-content">
        <div className="msg-bubble">
          {msg.text.split('\n').map((line, i) => (
            <p key={i}>{line || '\u00a0'}</p>
          ))}
        </div>
        {pass && <PassCard pass={pass} />}
        {msg.action === 'calm' && (
          <button className="msg-action" onClick={() => openCalm('keeper')}>
            <Icon name="moon" size={15} />
            去静室坐 24 秒
            <Icon name="arrowRight" size={14} />
          </button>
        )}
        <div className="msg-time">
          {fmtClock(msg.at)} · 守约人
          {msg.action === 'none' && (
            <button className="msg-link" onClick={() => navigate('/contract')}>
              查看契约
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function KeeperPage() {
  const { state, keeperChat, openCalm, navigate, now, toast } = useApp();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [optimistic, setOptimistic] = useState<string | null>(null);
  const [typing, setTyping] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const typingTimer = useRef<number | null>(null);

  const messages = state?.messages || [];
  const history = typing && messages.length > 0 && messages[messages.length - 1].role === 'keeper' ? messages.slice(0, -1) : messages;

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [history.length, optimistic, typing]);

  useEffect(() => {
    return () => {
      if (typingTimer.current !== null) window.clearTimeout(typingTimer.current);
    };
  }, []);

  if (!state) return null;

  const send = async (raw?: string) => {
    const clean = (raw ?? text).trim();
    if (!clean || sending || typing) return;
    setText('');
    setError(null);
    setSending(true);
    setOptimistic(clean);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    try {
      await keeperChat(clean);
      setOptimistic(null);
      setSending(false);
      setTyping(true);
      typingTimer.current = window.setTimeout(() => setTyping(false), 720);
    } catch (err) {
      setOptimistic(null);
      setSending(false);
      setError(err instanceof Error ? err.message : '守约人没有回应，请稍后再试。');
      setText(clean);
    }
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send();
    }
  };

  const autoGrow = (el: HTMLTextAreaElement) => {
    el.style.height = 'auto';
    el.style.height = `${Math.min(132, el.scrollHeight)}px`;
  };

  const contract = state.contract.payload;
  const today = state.today;

  return (
    <div className="page keeper-page">
      <header className="page-head reveal" style={reveal(0)}>
        <div className="page-head-copy">
          <div className="overline">KEEPER · 守约人</div>
          <h1 className="page-title">
            把想说的话，
            <br />
            <em>留给守约人。</em>
          </h1>
          <p className="page-sub">它只按已签署的契约办事：会通融，但不会被临时的一句话说服。每次放行都会落下一枚 Ed25519 签名。</p>
        </div>
      </header>

      <div className="keeper-grid">
        <section className="card chat-card reveal" style={reveal(1)}>
          <div className="chat-head">
            <div className="chat-who">
              <div className="chat-avatar-wrap">
                <Seal size={38} char="守" rotate={-4} />
                <span className="chat-online" />
              </div>
              <div>
                <strong>守约人</strong>
                <span>在线 · 本机持钥裁决</span>
              </div>
            </div>
            <button className="btn soft sm" onClick={() => openCalm('keeper')}>
              <Icon name="moon" size={15} />
              进入静室
            </button>
          </div>

          <div className="chat-scroll" ref={scrollRef}>
            <div className="chat-daymark">
              <span>{fmtDateCN(now)}</span>
            </div>
            <div className="chat-intro">
              <Icon name="shield" size={14} />
              守约人依据已签署的契约作出裁决。它不能替你修改契约，也不会绕过额度与宵禁。
            </div>
            {history.map((m) => {
              const pass = m.passId ? state.passes.find((p) => p.id === m.passId) : undefined;
              return <MessageBubble key={m.id} msg={m} pass={pass} />;
            })}
            {optimistic !== null && (
              <div className="msg msg-user">
                <div className="msg-bubble">{optimistic}</div>
                <div className="msg-time">发送中…</div>
              </div>
            )}
            {(typing || sending) && (
              <div className="msg msg-keeper">
                <div className="msg-avatar">
                  <Seal size={30} char="守" rotate={-4} />
                </div>
                <div className="msg-content">
                  <div className="msg-bubble typing-bubble">
                    <div className="typing-dots">
                      <i />
                      <i />
                      <i />
                    </div>
                    <span>守约人正在翻阅契约…</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="inline-warning chat-error">
              <Icon name="alert" size={14} />
              {error}
            </div>
          )}

          <div className="chat-quick">
            {QUICK_PROMPTS.map((q) => (
              <button key={q} className="quick-chip" onClick={() => void send(q)} disabled={sending || typing}>
                {q}
              </button>
            ))}
          </div>

          <div className="chat-input-row">
            <textarea
              ref={textareaRef}
              className="chat-input"
              value={text}
              rows={1}
              placeholder="和守约人说说你的打算…"
              onChange={(e) => {
                setText(e.target.value);
                autoGrow(e.target);
              }}
              onKeyDown={onKeyDown}
              aria-label="给守约人发消息"
            />
            <button
              className="chat-send"
              onClick={() => void send()}
              disabled={!text.trim() || sending || typing}
              aria-label="发送"
            >
              <Icon name="arrowUp" size={19} />
            </button>
          </div>
          <div className="chat-hint">Enter 发送 · Shift + Enter 换行 · 聊天本身不能解锁，只有签名裁决可以</div>
        </section>

        <aside className="keeper-side">
          <section className="card keeper-profile reveal" style={reveal(2)}>
            <div className="keeper-id">
              <div className="keeper-seal-big">
                <Seal size={66} char="守" rotate={-5} />
              </div>
              <div>
                <div className="overline">HUSH KEEPER</div>
                <h2 className="keeper-name">守约人</h2>
                <div className="keeper-role">本机持钥 · Ed25519</div>
              </div>
            </div>
            <div className="keeper-fp">
              <Icon name="key" size={14} />
              <span className="mono">{state.contract.fingerprintShort}…</span>
              {state.contract.valid ? (
                <span className="fp-ok">已验签</span>
              ) : (
                <span className="fp-bad">验签异常</span>
              )}
            </div>
            <div className="keeper-divider" />
            <div className="overline">TODAY'S PACT · 今日约定</div>
            <dl className="keeper-facts">
              <div>
                <dt>专注目标</dt>
                <dd>
                  {today.focusMinutes} / {today.goalMinutes} 分钟
                </dd>
              </div>
              <div>
                <dt>放行额度</dt>
                <dd>
                  {today.grantedMinutes} / {today.budgetMinutes} 分钟
                </dd>
              </div>
              <div>
                <dt>宽限次数</dt>
                <dd>
                  {today.passesUsed} / {today.gracePasses} 次
                </dd>
              </div>
              <div>
                <dt>宵禁</dt>
                <dd>{contract.curfew.enabled ? `${contract.curfew.start}–${contract.curfew.end}` : '未开启'}</dd>
              </div>
              <div>
                <dt>每次放行</dt>
                <dd>{contract.passMinutes} 分钟</dd>
              </div>
              <div>
                <dt>契约哈希</dt>
                <dd className="mono">{state.contract.hashShort}</dd>
              </div>
            </dl>
            <div className="keeper-capabilities">
              <div>
                <Icon name="check" size={14} />
                阅读已签署的契约
              </div>
              <div>
                <Icon name="check" size={14} />
                签发带签名的通行证
              </div>
              <div>
                <Icon name="check" size={14} />
                把每次裁决写进轨迹
              </div>
              <div className="cannot">
                <Icon name="close" size={14} />
                不能绕过额度、宽限与宵禁
              </div>
            </div>
            <div className="keeper-actions">
              <button className="btn primary sm" onClick={() => openCalm('keeper')}>
                <Icon name="moon" size={15} />
                去静室
              </button>
              <button className="btn ghost sm" onClick={() => navigate('/contract')}>
                查看契约
              </button>
            </div>
          </section>

          <section className="card keeper-tip reveal" style={reveal(3)}>
            <div className="overline">TRY THIS · 可以这样说</div>
            <ul>
              <li>「我想看 10 分钟 B 站」——它会核对额度并签一张通行证。</li>
              <li>「今天还剩多少额度？」——它会念出真实的数字。</li>
              <li>「我有点想放弃」——它会先陪你去静室坐一会儿。</li>
            </ul>
            <div className="keeper-tip-foot">
              <Icon name="key" size={13} />
              每条裁决的签名都可在通行证底部看到
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
