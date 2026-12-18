import React, { useCallback, useEffect, useState } from 'react';
import { countdownText, Empty, ErrorNote, Spinner, useNow, whenText } from './ui.jsx';

const STATUS = {
  lobby: { label: 'Lobby open', cls: 'st-lobby' },
  live: { label: 'LIVE', cls: 'st-live' },
  break: { label: 'On break', cls: 'st-break' },
  finished: { label: 'Finished', cls: 'st-done' },
  cancelled: { label: 'Cancelled', cls: 'st-done' },
};

export default function Lobby({ store, user, go }) {
  const [contests, setContests] = useState(null);
  const [error, setError] = useState(null);
  const [joining, setJoining] = useState(null);
  const now = useNow(1000);

  const load = useCallback(async () => {
    try {
      const list = await store.listContests();
      setContests(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err);
      setContests([]);
    }
  }, [store]);

  useEffect(() => { load(); }, [load]);

  async function join(c) {
    setJoining(c.id);
    setError(null);
    try {
      await store.joinContest?.(c.id);
      go('live', { contestId: c.id });
    } catch (err) {
      setError(err);
    } finally {
      setJoining(null);
    }
  }

  const sorted = [...(contests || [])]
    .filter((c) => c.status !== 'cancelled')
    .sort((a, b) => {
    const rank = (c) => (c.status === 'live' ? 0 : c.status === 'finished' ? 2 : 1);
    return rank(a) - rank(b) || (a.startsAt || 0) - (b.startsAt || 0);
  });

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <p className="eyebrow">LIVE BATTLES</p>
          <h1>Contest lobby</h1>
          <p className="muted">Round 1 open to all → top 16 → top 8 final. 90 seconds a question. 200 base + up to 800 speed bonus = 1,000 max. Every correct answer scores. Leaderboard pops up as soon as everyone has answered.</p>
        </div>
        <button className="btn btn-ghost" onClick={load}>↻ Refresh</button>
      </header>

      <ErrorNote error={error} />
      {contests === null && <Spinner label="Finding battles…" />}
      {contests !== null && sorted.length === 0 && (
        <Empty title="No battles scheduled yet">
          {user?.isAdmin
            ? 'You are admin — create the first contest (or a demo battle vs bots) from the Admin panel.'
            : 'Check back soon, or sharpen up in Practice and the Daily Challenge meanwhile.'}
        </Empty>
      )}

      <div className="contest-list">
        {sorted.map((c, i) => {
          const st = STATUS[c.status] || STATUS.lobby;
          const startsIn = (c.startsAt || 0) - now;
          return (
            <article key={c.id} className="contest-card card" style={{ animationDelay: `${i * 70}ms` }}>
              <div className="contest-main">
                <div className="contest-title-row">
                  <h2>{c.title || 'Weekly Integration Battle'}</h2>
                  <span className={`status-chip ${st.cls}`}>
                    {c.status === 'live' && <span className="live-dot" aria-hidden="true" />}
                    {st.label}
                  </span>
                  {c.demo && <span className="status-chip st-demo">vs bots</span>}
                </div>
                <p className="muted">
                  {whenText(c.startsAt)}
                  {c.players != null && <> · 👥 {c.players} player{c.players === 1 ? '' : 's'} in</>}
                  {c.status !== 'live' && c.status !== 'finished' && startsIn > 0 && (
                    <> · starts in <b className="accent">{countdownText(startsIn)}</b></>
                  )}
                </p>
                <div className="round-chips" aria-hidden="true">
                  <span>R1 · 10Q · all in</span><span>→</span>
                  <span>R2 · 10Q · top 16</span><span>→</span>
                  <span>Final · 5Q · top 8</span>
                </div>
              </div>
              <button
                className={`btn ${c.status === 'finished' ? 'btn-ghost' : 'btn-primary'}`}
                disabled={joining === c.id}
                onClick={() => join(c)}
              >
                {joining === c.id ? 'Joining…'
                  : c.status === 'live' ? '⚔️ Join live'
                  : c.status === 'finished' ? 'View podium'
                  : 'Enter lobby'}
              </button>
            </article>
          );
        })}
      </div>

      <div className="quick-row">
        <button className="quick-card card" onClick={() => go('daily')}><span>📅</span><b>Daily Challenge</b><small>Today&apos;s 10 questions</small></button>
        <button className="quick-card card" onClick={() => go('practice')}><span>🎯</span><b>Practice</b><small>Endless solo integrals</small></button>
        <button className="quick-card card" onClick={() => go('leaderboards')}><span>🏆</span><b>Hostel League</b><small>Who rules the campus?</small></button>
      </div>
    </main>
  );
}
