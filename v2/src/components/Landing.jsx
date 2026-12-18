import React, { useEffect, useState } from 'react';
import Tex from './Tex.jsx';
import { countdownText, useNow, whenText } from './ui.jsx';

const MODES = [
  {
    id: 'lobby', icon: '⚔️', tone: 'violet', title: 'Live Battle',
    tag: 'The main event',
    body: 'Weekly knockout arena. Round 1: everyone in, 10 questions. Top 16 advance, top 8 reach the 5-question final. 90 seconds each.',
    cta: 'Enter the arena',
  },
  {
    id: 'daily', icon: '📅', tone: 'cyan', title: 'Daily Challenge',
    tag: '10 questions · every day',
    body: 'A fresh set of 10 integrals daily. Beat the clock, climb the day board, keep your hostel on top.',
    cta: 'Play today',
  },
  {
    id: 'practice', icon: '🎯', tone: 'pink', title: 'Practice',
    tag: 'Endless · solo',
    body: 'Unlimited integrals with instant feedback and the trick behind every one. Build speed before battle night.',
    cta: 'Start practising',
  },
  {
    id: 'leaderboards', icon: '🏆', tone: 'amber', title: 'Hostel League',
    tag: 'Weekly · monthly · teams',
    body: 'Every XP you earn lifts your hostel. Weekly and monthly boards, plus the team league table.',
    cta: 'See standings',
  },
];

const FLOATERS = ['∫', 'dx', 'π', 'eˣ', '∞', '√x', 'sin', 'ln', '∫∫', 'θ'];

export default function Landing({ store, user, go }) {
  const [contests, setContests] = useState([]);
  const now = useNow(1000);

  useEffect(() => {
    let alive = true;
    Promise.resolve(store?.listContests?.())
      .then((list) => { if (alive && Array.isArray(list)) setContests(list); })
      .catch(() => {});
    return () => { alive = false; };
  }, [store]);

  const next = [...contests]
    .filter((c) => c && c.status !== 'finished' && c.status !== 'cancelled')
    .sort((a, b) => (a.startsAt || 0) - (b.startsAt || 0))[0];

  const needAuth = (view) => (user ? go(view) : go('auth', { next: view }));

  return (
    <main className="page landing">
      <section className="hero">
        <div className="hero-floaters" aria-hidden="true">
          {FLOATERS.map((f, i) => (
            <span key={f + i} className={`floater f${i % 5}`} style={{ left: `${(i * 97) % 96}%`, animationDelay: `${i * 0.9}s` }}>{f}</span>
          ))}
        </div>
        <p className="eyebrow">IIT BOMBAY · LIVE INTEGRATION ARENA</p>
        <h1>
          One integral.<br />
          <span className="grad-text">90 seconds. No mercy.</span>
        </h1>
        <p className="hero-sub">
          Battle your batchmates live, question by question. Every correct answer
          scores — faster earns more. Streaks catch fire, and only the sharpest survive to the podium.
        </p>
        <div className="hero-tex" aria-hidden="true">
          <Tex latex={'\\int_0^{\\pi/2} \\ln(\\sin x)\\,dx = ?'} plain="∫₀^(π/2) ln(sin x) dx = ?" />
        </div>
        <div className="hero-ctas">
          <button className="btn btn-primary btn-lg" onClick={() => needAuth('lobby')}>
            ⚔️ Join a live battle
          </button>
          <button className="btn btn-ghost btn-lg" onClick={() => needAuth('practice')}>
            Warm up in practice
          </button>
        </div>

        {next ? (
          <button className="next-contest card" onClick={() => needAuth('lobby')}>
            <span className="live-dot" aria-hidden="true" />
            <span className="next-meta">
              <small>{next.status === 'live' ? 'LIVE NOW' : 'NEXT BATTLE'}</small>
              <b>{next.title || 'Weekly Integration Battle'}</b>
              <span>{whenText(next.startsAt)}{next.players != null ? ` · ${next.players} in` : ''}</span>
            </span>
            <span className="next-count">
              {next.status === 'live' ? 'JOIN →' : countdownText((next.startsAt || 0) - now)}
            </span>
          </button>
        ) : (
          <div className="next-contest card muted-card">
            <span className="next-meta">
              <small>NEXT BATTLE</small>
              <b>No battle scheduled yet</b>
              <span>Daily challenge and practice are open right now.</span>
            </span>
          </div>
        )}
      </section>

      <section className="mode-grid" aria-label="Game modes">
        {MODES.map((m, i) => (
          <article key={m.id} className={`mode-card tone-${m.tone}`} style={{ animationDelay: `${i * 90}ms` }}>
            <div className="mode-icon" aria-hidden="true">{m.icon}</div>
            <p className="mode-tag">{m.tag}</p>
            <h2>{m.title}</h2>
            <p>{m.body}</p>
            <button className="btn btn-card" onClick={() => needAuth(m.id)}>{m.cta} →</button>
          </article>
        ))}
      </section>

      <section className="scoring card">
        <h2>How scoring works</h2>
        <div className="scoring-grid">
          <div><b className="score-big">200</b><span>base points for every correct answer</span></div>
          <div><b className="score-big">+800</b><span>speed bonus on top — full bonus within 10 seconds, 1,000 max per question</span></div>
          <div><b className="score-big">🔥</b><span>streak flame for correct answers in a row — pride and tie-breaks, no extra points</span></div>
          <div><b className="score-big">0</b><span>for a wrong answer. No negative marking — take the shot.</span></div>
        </div>
        <p className="scoring-note">
          <b>Every correct answer scores</b> — nobody is knocked out by someone else
          answering first. Faster answers simply earn more points.
          Leaderboard pops up as soon as everyone has answered — no waiting out the clock. We highlight the three fastest correct answers,
          ranks jump live, and you always see exactly how far you are from the
          player above you. Earn <b>XP</b> and <b>coins</b> for your hostel in every mode.
        </p>
      </section>

      <section className="how card">
        <h2>Battle night, step by step</h2>
        <ol className="steps">
          <li><b>Round 1 — Open arena.</b> Everyone plays 10 questions. Top 16 survive.</li>
          <li><b>Round 2 — Semifinal.</b> 16 players, 10 tougher integrals. Top 8 survive.</li>
          <li><b>Round 3 — The Final.</b> 8 players, 5 brutal questions, one champion on the podium.</li>
        </ol>
        <p className="scoring-note">Eliminated? You keep spectating live — questions, standings and fastest correct answers included.</p>
      </section>
    </main>
  );
}
