import { useEffect, useRef, useState } from 'react';
import { DayRibbon } from '../components/DayRibbon';
import { FocusDial } from '../components/FocusDial';
import { Icon } from '../components/Icons';
import { PolicyCard } from '../components/PolicyCard';
import { TaskList } from '../components/TaskList';
import { fmtClock, fmtFullDateCN, greetingFor, shortHash } from '../lib/time';
import { reveal } from '../lib/reveal';
import { useApp } from '../store/AppContext';

function DecisionFeed() {
  const { state, navigate, now } = useApp();
  if (!state) return null;
  const urges = [...state.urges].sort((a, b) => b.at - a.at).slice(0, 5);
  const outcomeLabel: Record<string, string> = {
    accepted: '已放行',
    resisted: '主动放下',
    denied: '契约婉拒',
    pending: '待决定',
  };
  const sourceLabel: Record<string, string> = {
    home: '静室',
    calm: '静室',
    focus: '专注中',
    keeper: '对话',
  };

  return (
    <section className="card feed-card reveal" style={reveal(4)}>
      <div className="card-head">
        <div>
          <div className="overline">VERDICTS · 最近裁决</div>
          <h2 className="card-title">每一次动摇，都被温柔接住。</h2>
        </div>
        <button className="text-link" onClick={() => navigate('/insights')}>
          全部
          <Icon name="arrowRight" size={14} />
        </button>
      </div>

      <div className="feed-list">
        {urges.map((u) => (
          <div key={u.id} className={`feed-row outcome-${u.outcome}`}>
            <span className={`feed-dot outcome-${u.outcome}`} />
            <div className="feed-main">
              <div className="feed-title">{u.trigger}</div>
              <div className="feed-meta">
                {fmtClock(u.at)}
                {new Date(u.at).toDateString() !== new Date(now).toDateString() ? ' · 更早' : ''} · {sourceLabel[u.source] || '静室'}
                {u.note ? ` · ${u.note}` : ''}
              </div>
            </div>
            <span className={`feed-badge outcome-${u.outcome}`}>{outcomeLabel[u.outcome] || u.outcome}</span>
            {u.outcome === 'accepted' && u.passId && (
              <span className="feed-sig" title="已签发 Ed25519 签名通行证">
                <Icon name="key" size={12} />
                {shortHash(u.passId.replace('pass_', ''), 4)}
              </span>
            )}
          </div>
        ))}
        {urges.length === 0 && (
          <div className="feed-empty">还没有裁决记录。等你想歇一会儿的时候，静室会替你记下这一刻。</div>
        )}
      </div>
      {state.urges.length > 0 && (
        <div className="feed-foot">
          共 {state.urges.length} 次申请 · 守约人已签发 {state.passes.length} 张签名通行证
        </div>
      )}
    </section>
  );
}

export function TodayPage() {
  const { state, now, setIntention, toast } = useApp();
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!editing) setDraft(state?.intention || '');
  }, [state?.intention, editing]);

  useEffect(() => {
    if (editing) inputRef.current?.focus();
  }, [editing]);

  if (!state) return null;
  const g = greetingFor(now);
  const tasksDone = state.tasks.filter((t) => t.done).length;

  const commit = async () => {
    setEditing(false);
    const clean = draft.trim();
    if (clean === state.intention) return;
    try {
      await setIntention(clean);
      toast({ title: clean ? '今日一事已更新' : '已清空今日一事', tone: 'sage' });
    } catch (err) {
      toast({ title: '没有保存成功', text: err instanceof Error ? err.message : undefined, tone: 'seal' });
    }
  };

  return (
    <div className="page today-page">
      <header className="hello reveal" style={reveal(0)}>
        <div className="overline">
          TODAY · {fmtFullDateCN(now)}
        </div>
        <h1 className="hello-title">
          {g.hello}
          <span className="hello-en">{g.en}</span>
        </h1>
        <p className="hello-sub">{g.sub}</p>

        <div className="intention-row">
          <span className="intention-label">
            <Icon name="leaf" size={15} />
            今天最要紧的一件事
          </span>
          {editing ? (
            <input
              ref={inputRef}
              className="intention-input"
              value={draft}
              maxLength={80}
              onChange={(e) => setDraft(e.target.value)}
              onBlur={() => void commit()}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  void commit();
                } else if (e.key === 'Escape') {
                  setDraft(state.intention);
                  setEditing(false);
                }
              }}
              placeholder="写下一件最要紧的事…"
              aria-label="今天最要紧的一件事"
            />
          ) : (
            <button
              className="intention-text"
              onClick={() => {
                setDraft(state.intention);
                setEditing(true);
              }}
              title="点击修改"
            >
              {state.intention || '写下一件最要紧的事…'}
              <Icon name="pencil" size={14} />
            </button>
          )}
          <span className="intention-side">
            {tasksDone}/{state.tasks.length} 件小事已完成
          </span>
        </div>
      </header>

      <div className="today-grid">
        <FocusDial />
        <PolicyCard />
        <TaskList />
        <DecisionFeed />
      </div>

      <DayRibbon />
    </div>
  );
}
