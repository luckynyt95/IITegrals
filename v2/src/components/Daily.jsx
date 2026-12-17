import React, { useEffect, useRef, useState } from 'react';
import Tex from './Tex.jsx';
import { Avatar, Empty, ErrorNote, fmt, Spinner } from './ui.jsx';

const LETTERS = ['A', 'B', 'C', 'D'];

export default function Daily({ store, user, go }) {
  const [daily, setDaily] = useState(null);
  const [error, setError] = useState(null);
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState([]);
  const [result, setResult] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const startedAt = useRef(Date.now());
  const [elapsed, setElapsed] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.resolve(store.getDaily?.())
      .then((d) => { if (alive) setDaily(d || { questions: [] }); })
      .catch((err) => { if (alive) { setError(err); setDaily({ questions: [] }); } });
    return () => { alive = false; };
  }, [store]);

  const questions = daily?.questions || [];
  const playing = daily && !daily.done && !result && questions.length > 0;
  const q = questions[idx];

  useEffect(() => {
    startedAt.current = Date.now();
    setElapsed(0);
  }, [idx, playing]);

  useEffect(() => {
    if (!playing) return undefined;
    const t = setInterval(() => setElapsed(Date.now() - startedAt.current), 100);
    return () => clearInterval(t);
  }, [playing, idx]);

  async function pick(option) {
    if (!q || submitting) return;
    const entry = { id: q.id, pick: option, timeMs: Date.now() - startedAt.current };
    const next = [...answers, entry];
    setAnswers(next);
    if (idx + 1 < questions.length) {
      setIdx(idx + 1);
      return;
    }
    setSubmitting(true);
    try {
      const res = await store.submitDaily(next);
      setResult(res || {});
      const fresh = await Promise.resolve(store.getDaily?.()).catch(() => null);
      if (fresh) setDaily(fresh);
    } catch (err) {
      setError(err);
    } finally {
      setSubmitting(false);
    }
  }

  if (!daily) return <main className="page"><Spinner label="Loading today's challenge…" /></main>;

  const board = daily.leaderboard || [];
  const done = daily.done || result;

  return (
    <main className="page narrow-wide">
      <header className="page-head">
        <div>
          <p className="eyebrow">DAILY CHALLENGE{daily.date ? ` · ${daily.date}` : ''}</p>
          <h1>Today&apos;s 10 integrals</h1>
          <p className="muted">Same set for everyone. 200 base + up to 800 speed bonus = 1,000 max — full bonus within 10s. Wrong = 0.</p>
        </div>
      </header>
      <ErrorNote error={error} />

      {questions.length === 0 && !done && (
        <Empty title="No daily set today">Come back tomorrow, or warm up in Practice.</Empty>
      )}

      {playing && q && (
        <section className="question-card card daily-card">
          <div className="daily-progress" aria-hidden="true">
            {questions.map((_, i) => (
              <span key={i} className={i < idx ? 'done' : i === idx ? 'current' : ''} />
            ))}
          </div>
          <div className="question-top">
            <div>
              <p className="eyebrow">{q.family || 'Integral'} · {idx + 1} / {questions.length}</p>
              <h2>Evaluate</h2>
            </div>
            <div className={`daily-timer${elapsed > 30000 ? ' slow' : ''}`}>
              {(elapsed / 1000).toFixed(1)}s
              <small>{elapsed <= 10000 ? 'full speed bonus zone ⚡' : '200 base + speed bonus'}</small>
            </div>
          </div>
          <div className="question-tex"><Tex latex={q.latex} plain={q.plain} /></div>
          <div className="options">
            {(q.options || []).map((opt, i) => (
              <button key={`${i}-${String(opt)}`} className="option" style={{ animationDelay: `${i * 70}ms` }}
                disabled={submitting} onClick={() => pick(opt)}>
                <span className="option-letter">{LETTERS[i] || i + 1}</span>
                <span className="option-value">{String(opt)}</span>
              </button>
            ))}
          </div>
          {submitting && <p className="question-hint">Scoring your run…</p>}
        </section>
      )}

      {done && (
        <section className="card daily-done">
          <div className="daily-done-icon" aria-hidden="true">🎉</div>
          <h2>Done for today{user?.name ? `, ${String(user.name).split(' ')[0]}` : ''}!</h2>
          <div className="daily-score-row">
            <div><b>{fmt(result?.score ?? daily.myScore ?? 0)}</b><small>points</small></div>
            {(result?.correct ?? daily.myCorrect) != null && (
              <div><b>{result?.correct ?? daily.myCorrect}/{questions.length || 10}</b><small>correct</small></div>
            )}
            {daily.myRank != null && <div><b>#{daily.myRank}</b><small>today</small></div>}
          </div>
          <p className="muted">New set drops tomorrow. Your XP already counts toward your hostel.</p>
          <div className="hero-ctas">
            <button className="btn btn-primary" onClick={() => go('lobby')}>Join a live battle</button>
            <button className="btn btn-ghost" onClick={() => go('practice')}>Keep practising</button>
          </div>
        </section>
      )}

      {board.length > 0 && (
        <section className="card standings-card">
          <h3>🏆 Today&apos;s leaderboard</h3>
          <ol className="standings">
            {board.map((row, i) => (
              <li key={`${row.name}-${i}`} className={`standing-row${row.name === user?.name ? ' me' : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 55}ms` }}>
                <span className={`rank-chip r${i < 3 ? i + 1 : 'x'}`}>{i + 1}</span>
                <Avatar name={row.name} size={34} />
                <span className="board-name"><b>{row.name}</b><small>{row.team || ''}</small></span>
                {row.timeMs != null && <span className="muted small">{(row.timeMs / 1000).toFixed(0)}s total</span>}
                <b className="board-score">{fmt(row.score)}</b>
              </li>
            ))}
          </ol>
        </section>
      )}
    </main>
  );
}
