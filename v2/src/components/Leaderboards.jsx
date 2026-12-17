import React, { useEffect, useState } from 'react';
import { Avatar, Empty, ErrorNote, fmt, Spinner } from './ui.jsx';

const TABS = [
  { id: 'weekly', label: '📅 Weekly' },
  { id: 'monthly', label: '🗓️ Monthly' },
  { id: 'league', label: '🏠 Hostel League' },
];

const REWARDS = [
  { place: '🥇 1st', prize: 'Champion spotlight + 500 coins' },
  { place: '🥈 2nd', prize: '300 coins' },
  { place: '🥉 3rd', prize: '200 coins' },
  { place: 'Top 10', prize: '100 coins each' },
  { place: 'Winning hostel', prize: 'League trophy + bragging rights all week' },
];

function PlayerRows({ rows, user }) {
  if (!rows?.length) return <Empty title="No scores yet">Be the first name on this board — play a battle, daily or practice run.</Empty>;
  return (
    <ol className="standings">
      {rows.map((r, i) => (
        <li key={`${r.name}-${i}`} className={`standing-row${r.name === user?.name ? ' me' : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 55}ms` }}>
          <span className={`rank-chip r${i < 3 ? i + 1 : 'x'}`}>{i + 1}</span>
          <Avatar name={r.name} size={38} />
          <span className="board-name"><b>{r.name}{r.name === user?.name ? ' (you)' : ''}</b><small>{r.team || ''}</small></span>
          <span className="lb-nums">
            <b>⭐ {fmt(r.xp)}</b>
            <small>🪙 {fmt(r.coins)}</small>
          </span>
        </li>
      ))}
    </ol>
  );
}

function LeagueRows({ rows, user }) {
  if (!rows?.length) return <Empty title="League table is empty">Hostels appear here as their players earn XP.</Empty>;
  const max = Math.max(...rows.map((r) => r.xp || 0), 1);
  return (
    <ol className="standings">
      {rows.map((r, i) => (
        <li key={`${r.team}-${i}`} className={`standing-row league-row${r.team === user?.team ? ' me' : ''}`} style={{ animationDelay: `${Math.min(i, 14) * 55}ms` }}>
          <span className={`rank-chip r${i < 3 ? i + 1 : 'x'}`}>{i + 1}</span>
          <span className="board-name">
            <b>{r.team}{r.team === user?.team ? ' (your hostel)' : ''}</b>
            <small>
              {r.members != null ? `${r.members} players` : ''}
              {Array.isArray(r.top5) && r.top5.length
                ? `${r.members != null ? ' · ' : ''}Top: ${r.top5.map((t) => (typeof t === 'string' ? t : t?.name)).filter(Boolean).join(', ')}`
                : ''}
            </small>
            <span className="league-bar" aria-hidden="true">
              <span style={{ width: `${Math.round(((r.xp || 0) / max) * 100)}%` }} />
            </span>
          </span>
          <span className="lb-nums"><b>⭐ {fmt(r.xp)}</b><small>team XP</small></span>
        </li>
      ))}
    </ol>
  );
}

export default function Leaderboards({ store, user }) {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('weekly');
  const [error, setError] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.resolve(store.getLeaderboards?.())
      .then((d) => { if (alive) setData(d || {}); })
      .catch((err) => { if (alive) { setError(err); setData({}); } });
    return () => { alive = false; };
  }, [store]);

  return (
    <main className="page narrow-wide">
      <header className="page-head">
        <div>
          <p className="eyebrow">STANDINGS</p>
          <h1>Leaderboards</h1>
          <p className="muted">XP from battles, dailies and practice all count. Coins are your winnings.</p>
        </div>
      </header>
      <ErrorNote error={error} />

      <div className="tabs tabs-lg" role="tablist" aria-label="Leaderboard period">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id}
            className={tab === t.id ? 'active' : ''} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      {!data && <Spinner label="Counting XP…" />}
      {data && (
        <section className="card standings-card">
          {tab === 'league'
            ? <LeagueRows rows={data.league} user={user} />
            : <PlayerRows rows={data[tab]} user={user} />}
        </section>
      )}

      <section className="card rewards">
        <h3>🎁 Weekly reward tiers</h3>
        <ul>
          {REWARDS.map((r) => (
            <li key={r.place}><b>{r.place}</b><span>{r.prize}</span></li>
          ))}
        </ul>
      </section>
    </main>
  );
}
