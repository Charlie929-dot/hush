import { useState, type FormEvent } from 'react';
import { useApp } from '../store/AppContext';
import { reveal } from '../lib/reveal';
import { Icon } from './Icons';

export function TaskList() {
  const { state, addTask, toggleTask, removeTask, toast } = useApp();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  if (!state) return null;
  const tasks = state.tasks;
  const doneCount = tasks.filter((t) => t.done).length;
  const pct = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      await addTask(clean);
      setText('');
    } catch (err) {
      toast({ title: '没有添加成功', text: err instanceof Error ? err.message : undefined, tone: 'seal' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="card tasks-card reveal" style={reveal(3)}>
      <div className="card-head">
        <div>
          <div className="overline">TODAY'S LIST · 今日事</div>
          <h2 className="card-title">
            只列三件小事<span className="title-count">{doneCount}/{tasks.length}</span>
          </h2>
        </div>
        <div className="task-progress" aria-hidden="true">
          <div style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="task-list">
        {tasks.map((task) => (
          <div key={task.id} className={`task-row ${task.done ? 'done' : ''}`}>
            <button
              className="task-check"
              role="checkbox"
              aria-checked={task.done}
              aria-label={task.done ? `标记未完成：${task.text}` : `标记完成：${task.text}`}
              onClick={() => {
                void toggleTask(task.id, !task.done).catch((err) =>
                  toast({ title: '没有更新成功', text: err instanceof Error ? err.message : undefined, tone: 'seal' })
                );
              }}
            >
              <Icon name="check" size={13} strokeWidth={2.4} />
            </button>
            <span className="task-text">{task.text}</span>
            <button
              className="task-remove"
              aria-label={`删除：${task.text}`}
              onClick={() => {
                void removeTask(task.id).catch((err) =>
                  toast({ title: '没有删除成功', text: err instanceof Error ? err.message : undefined, tone: 'seal' })
                );
              }}
            >
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
        {tasks.length === 0 && <div className="task-empty">今天还没有安排。写一件小事，就现在。</div>}
      </div>

      <form className="task-add" onSubmit={submit}>
        <Icon name="plus" size={16} />
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="添加一件小事，按回车保存…"
          maxLength={80}
          aria-label="添加任务"
        />
        <button type="submit" className="mini-link" disabled={!text.trim() || busy}>
          添加
        </button>
      </form>
    </section>
  );
}
