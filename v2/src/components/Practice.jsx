import React, { useCallback, useEffect, useRef, useState } from 'react';
import Tex from './Tex.jsx';
import { QUESTIONS } from '../questions/bank.js';
import { Empty, ErrorNote, StreakFlame } from './ui.jsx';

const LETTERS = ['A', 'B', 'C', 'D'];
const same = (a, b) => a != null && b != null && String(a) === String(b);

function localQuestion(excludeIds) {
  const pool = (QUESTIONS || []).filter((q) => q && !excludeIds.includes(q.id));
  const list = pool.length ? pool : QUESTIONS || [];
  return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

export default function Practice({ store, go }) {
  const [q, setQ] = useState(null);
  const [picked, setPicked] = useState(null);
  const [error, setError] = useState(null);
  const [stats, setStats] = useState({ done: 0, right: 0, streak: 0, best: 0 });
  const seenRef = useRef([]);
  const startedAt = useRef(Date.now());
  const [tookMs, setTookMs] = useState(null);

  const next = useCallback(async () => {
    setPicked(null);
    setTookMs(null);
    setError(null);
    let question = null;
    try {
      question = await store.getPracticeQuestion?.([...seenRef.current]);
    } catch {
      question = null; // fall through to local bank
    }
    if (!question) question = localQuestion(seenRef.current);
    if (question) {
      seenRef.current = [...seenRef.current.slice(-40), question.id];
      startedAt.current = Date.now();
    }
    setQ(question || null);
  }, [store]);

  useEffect(() => { next(); }, [next]);

  function pick(option) {
    if (picked != null || !q) return;
    setPicked(option);
    setTookMs(Date.now() - startedAt.current);
    const right = same(option, q.answer);
    setStats((s) => {
      const streak = right ? s.streak + 1 : 0;
      return { done: s.done + 1, right: s.right + (right ? 1 : 0), streak, best: Math.max(s.best, streak) };
    });
  }

  const revealed = picked != null;
  const wasRight = revealed && same(picked, q?.answer);

  return (
    <main className="page narrow-wide">
      <header className="page-head">
        <div>
          <p className="eyebrow">PRACTICE · ENDLESS SOLO</p>
          <h1>Sharpen the finger</h1>
          <p className="muted">Instant feedback and the trick behind every integral. No timer pressure — build the pattern sense.</p>
        </div>
        <div className="practice-stats">
          <span><b>{stats.right}/{stats.done}</b><small>correct</small></span>
          <span><b>{stats.best}</b><small>best streak</small></span>
          <StreakFlame streak={stats.streak} />
        </div>
      </header>

      <ErrorNote error={error} />
      {!q && (
        <Empty title="Question bank is empty">No practice questions available right now.</Empty>
      )}

      {q && (
        <section className="question-card card" key={q.id}>
          <div className="question-top">
            <div>
              <p className="eyebrow">
                {q.family || 'Integral'}{q.difficulty ? ` · ${q.difficulty}` : ''}{q.form ? ` · ${q.form}` : ''}
              </p>
              <h2>Evaluate</h2>
            </div>
            {revealed && (
              <div className={`verdict ${wasRight ? 'right' : 'wrong'}`}>
                {wasRight ? `✓ Correct${tookMs != null ? ` in ${(tookMs / 1000).toFixed(1)}s` : ''}` : '✗ Not quite'}
              </div>
            )}
          </div>

          <div className="question-tex"><Tex latex={q.latex} plain={q.plain} /></div>

          <div className="options">
            {(q.options || []).map((opt, i) => {
              const isPick = same(picked, opt);
              const isAnswer = revealed && same(q.answer, opt);
              return (
                <button
                  key={`${i}-${String(opt)}`}
                  className={`option${isPick ? ' picked' : ''}${isAnswer ? ' correct' : ''}${revealed && isPick && !isAnswer ? ' wrong' : ''}`}
                  style={{ animationDelay: `${i * 70}ms` }}
                  disabled={revealed}
                  onClick={() => pick(opt)}
                >
                  <span className="option-letter">{LETTERS[i] || i + 1}</span>
                  <span className="option-value">{String(opt)}</span>
                  {isAnswer && <span className="option-mark">✓</span>}
                  {revealed && isPick && !isAnswer && <span className="option-mark">✗</span>}
                </button>
              );
            })}
          </div>

          {revealed && (
            <div className="reveal-box">
              <p className="reveal-answer">Answer: <b>{String(q.answer ?? '—')}</b></p>
              {q.trick && <div className="trick"><span aria-hidden="true">💡</span><p><b>The trick:</b> {q.trick}</p></div>}
              <div className="hero-ctas left">
                <button className="btn btn-primary btn-lg" onClick={next}>Next integral →</button>
                <button className="btn btn-ghost" onClick={() => go('lobby')}>Feeling ready? Battle</button>
              </div>
            </div>
          )}
          {!revealed && (
            <p className="question-hint">
              In a live battle: 200 base + up to 800 speed bonus = 1,000 max. Full bonus ≤10s. Wrong = 0.
              <button className="link-btn" onClick={next}>Skip →</button>
            </p>
          )}
        </section>
      )}
    </main>
  );
}
