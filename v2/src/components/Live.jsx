import React, { useEffect, useMemo, useRef, useState } from 'react';
import Tex from './Tex.jsx';
import {
  Avatar, CountUp, countdownText, ErrorNote, fmt, Spinner, StatPill, StreakFlame, TimerRing, useNow,
} from './ui.jsx';

const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const ROUND_NAME = { 1: 'Round 1 · Open Arena', 2: 'Round 2 · Semifinal', 3: 'The Final' };
const ROUND_QS = { 1: 10, 2: 10, 3: 5 };

const same = (a, b) => a != null && b != null && String(a) === String(b);
const byRank = (players) =>
  [...(players || [])].sort((a, b) => (a.rank ?? 999) - (b.rank ?? 999) || (b.score || 0) - (a.score || 0));

function nudgeFor(me, players) {
  if (!me || !players?.length) return null;
  if (!me.alive && me.rank) return `You finished #${me.rank} — spectate and study the leaders.`;
  if (me.rank === 1) {
    const second = players.find((p) => p.rank === 2);
    return second
      ? `👑 You lead by ${fmt((me.score || 0) - (second.score || 0))} points. Defend the crown!`
      : '👑 You are Rank #1. Defend the crown!';
  }
  const above = players.find((p) => p.rank === (me.rank || 0) - 1);
  if (above) {
    const gap = Math.max(0, (above.score || 0) - (me.score || 0));
    if (gap === 0) return `Dead level with Rank #${above.rank} — one fast answer jumps you ahead!`;
    return `⚡ ${fmt(gap)} points away from Rank #${above.rank}!`;
  }
  return null;
}

function MiniBoard({ players, myUid, limit = 8 }) {
  const ranked = byRank(players);
  const meIdx = ranked.findIndex((p) => p.uid === myUid);
  let rows = ranked.slice(0, limit);
  if (meIdx >= limit) rows = [...ranked.slice(0, limit - 2), null, ranked[meIdx]];
  return (
    <div className="mini-board card">
      <h3>Live standings</h3>
      <ol>
        {rows.map((p, i) =>
          p === null ? (
            <li key={`gap-${i}`} className="board-gap" aria-hidden="true">···</li>
          ) : (
            <li key={p.uid || i} className={`board-row${p.uid === myUid ? ' me' : ''}${p.alive === false ? ' out' : ''}`}>
              <span className={`rank-chip r${p.rank <= 3 ? p.rank : 'x'}`}>{p.rank ?? i + 1}</span>
              <Avatar name={p.name} size={30} />
              <span className="board-name">
                <b>{p.name || 'Player'}{p.uid === myUid ? ' (you)' : ''}</b>
                <small>{p.team || ''}{p.answered ? ' · answered ✓' : ''}</small>
              </span>
              {(p.streak || 0) >= 2 && <span className="mini-flame" title={`${p.streak} streak`}>🔥{p.streak}</span>}
              <b className="board-score">{fmt(p.score)}</b>
            </li>
          ),
        )}
        {ranked.length === 0 && <li className="muted">Players will appear here.</li>}
      </ol>
    </div>
  );
}

function Standings({ players, myUid, prevRanks, showGain }) {
  const ranked = byRank(players);
  return (
    <ol className="standings">
      {ranked.map((p, i) => {
        const prev = prevRanks?.get(p.uid);
        const delta = prev != null && p.rank != null ? prev - p.rank : 0;
        return (
          <li
            key={p.uid || i}
            className={`standing-row${p.uid === myUid ? ' me' : ''}${p.alive === false ? ' out' : ''}`}
            style={{ animationDelay: `${Math.min(i, 14) * 55}ms` }}
          >
            <span className={`rank-chip r${p.rank <= 3 ? p.rank : 'x'}`}>{p.rank ?? i + 1}</span>
            <Avatar name={p.name} size={34} />
            <span className="board-name">
              <b>{p.name || 'Player'}{p.uid === myUid ? ' (you)' : ''}</b>
              <small>
                {p.team || ''}
                {p.alive === false ? ' · eliminated' : ''}
                {(p.streak || 0) >= 2 ? ` · 🔥×${p.streak}` : ''}
              </small>
            </span>
            {delta !== 0 && (
              <span className={`rank-delta ${delta > 0 ? 'up' : 'down'}`} title={`Moved ${Math.abs(delta)} place${Math.abs(delta) > 1 ? 's' : ''}`}>
                {delta > 0 ? `▲ ${delta}` : `▼ ${Math.abs(delta)}`}
              </span>
            )}
            {showGain && p.lastGain != null && (
              <span className={`gain ${p.lastGain > 0 ? 'pos' : 'zero'}`}>
                {p.lastGain > 0 ? `+${fmt(p.lastGain)}` : '+0'}
              </span>
            )}
            <b className="board-score">{fmt(p.score)}</b>
          </li>
        );
      })}
    </ol>
  );
}

function FastestPopup({ fastest }) {
  const top = (fastest || []).slice(0, 3);
  if (!top.length) return null;
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <div className="fastest card" role="status" aria-label="Fastest correct answers this question">
      <h3>⚡ Fastest correct answers</h3>
      <p className="muted fastest-note">Everyone correct scored points — these three were quickest.</p>
      <div className="fastest-row">
        {top.map((f, i) => (
          <div key={`${f.name}-${i}`} className={`fastest-item place-${i + 1}`} style={{ animationDelay: `${150 + i * 220}ms` }}>
            <span className="medal" aria-hidden="true">{medals[i]}</span>
            <Avatar name={f.name} size={44} />
            <b>{f.name}</b>
            <small>{f.timeMs != null ? `${(f.timeMs / 1000).toFixed(1)}s` : ''}{f.gain != null ? ` · +${fmt(f.gain)}` : ''}</small>
          </div>
        ))}
      </div>
    </div>
  );
}

function LeaderboardPopup({ reveal, players, myUid, prevRanks, questionIndex, phaseEndsAt, now, onClose }) {
  const ranked = byRank(players);
  const top = (reveal?.fastest || []).slice(0, 3);
  const medals = ['🥇', '🥈', '🥉'];
  return (
    <div className="lb-overlay" role="dialog" aria-modal="true" aria-label={`Leaderboard after question ${questionIndex + 1}`}>
      <div className="lb-popup card">
        <button className="lb-close" onClick={onClose} aria-label="Close leaderboard">✕</button>
        <p className="eyebrow center">EVERYONE HAS ANSWERED</p>
        <h2 className="lb-title">🏆 Leaderboard</h2>
        <p className="lb-sub">
          After Q{questionIndex + 1} · Answer: <b>{String(reveal?.answer ?? '—')}</b>
          {phaseEndsAt > now && <span> · next question in {countdownText(phaseEndsAt - now)}</span>}
        </p>
        {top.length > 0 && (
          <div className="lb-fastest">
            <span className="lb-fastest-label">⚡ Fastest correct</span>
            {top.map((f, i) => (
              <span key={`${f.name}-${i}`} className="lb-fastest-item" style={{ animationDelay: `${200 + i * 180}ms` }}>
                {medals[i]} {f.name} <small>{f.timeMs != null ? `${(f.timeMs / 1000).toFixed(1)}s` : ''}</small>
              </span>
            ))}
          </div>
        )}
        <ol className="standings lb-standings">
          {ranked.map((pl, i) => {
            const prev = pl.prevRank ?? prevRanks?.get(pl.uid);
            const delta = prev != null && pl.rank != null ? prev - pl.rank : 0;
            return (
              <li key={pl.uid || i}
                className={`standing-row lb-row${pl.uid === myUid ? ' me' : ''}${pl.alive === false ? ' out' : ''}`}
                style={{ animationDelay: `${120 + Math.min(i, 16) * 70}ms` }}>
                <span className={`rank-chip r${pl.rank <= 3 ? pl.rank : 'x'}`}>{pl.rank ?? i + 1}</span>
                <Avatar name={pl.name} size={34} />
                <span className="board-name">
                  <b>{pl.name || 'Player'}{pl.uid === myUid ? ' (you)' : ''}</b>
                  <small>{pl.team || ''}{pl.alive === false ? ' · eliminated' : ''}{(pl.streak || 0) >= 2 ? ` · 🔥×${pl.streak}` : ''}</small>
                </span>
                {delta !== 0 && (
                  <span className={`rank-delta ${delta > 0 ? 'up' : 'down'}`}>
                    {delta > 0 ? `▲ ${delta}` : `▼ ${Math.abs(delta)}`}
                  </span>
                )}
                {pl.lastGain != null && (
                  <span className={`gain ${pl.lastGain > 0 ? 'pos' : 'zero'}`}>
                    {pl.lastGain > 0 ? `+${fmt(pl.lastGain)}` : '+0'}
                  </span>
                )}
                <b className="board-score">{fmt(pl.score)}</b>
              </li>
            );
          })}
        </ol>
        {reveal?.trick && (
          <div className="trick lb-trick"><span aria-hidden="true">💡</span><p><b>The trick:</b> {reveal.trick}</p></div>
        )}
        <button className="btn btn-ghost btn-sm lb-dismiss" onClick={onClose}>Close — standings stay below</button>
      </div>
    </div>
  );
}

function Podium({ podium, players, myUid, go }) {
  const top = (podium?.length ? podium : byRank(players).slice(0, 3)).slice(0, 3);
  const order = [top[1], top[0], top[2]].filter(Boolean); // 2nd, 1st, 3rd visual order
  const placeOf = (p) => top.indexOf(p) + 1;
  const heights = { 1: 150, 2: 104, 3: 76 };
  const crowns = { 1: '👑', 2: '🥈', 3: '🥉' };
  return (
    <section className="podium-wrap">
      <p className="eyebrow center">BATTLE COMPLETE</p>
      <h2 className="podium-title">🏆 The Podium</h2>
      <div className="confetti" aria-hidden="true">
        {Array.from({ length: 36 }, (_, i) => (
          <span key={i} style={{ left: `${(i * 53) % 100}%`, animationDelay: `${(i % 12) * 0.18}s`, background: `hsl(${(i * 47) % 360} 90% 62%)` }} />
        ))}
      </div>
      <div className="podium">
        {order.map((p) => {
          const place = placeOf(p);
          return (
            <div key={p.uid || p.name} className={`podium-slot place-${place}${p.uid === myUid ? ' me' : ''}`}>
              <div className="podium-person">
                <span className="crown" aria-hidden="true">{crowns[place]}</span>
                <Avatar name={p.name} size={place === 1 ? 72 : 56} />
                <b>{p.name}{p.uid === myUid ? ' (you)' : ''}</b>
                <small>{p.team || ''}</small>
                <span className="podium-score">{fmt(p.score)} pts</span>
                {p.coins != null && <span className="podium-coins">🪙 +{fmt(p.coins)}</span>}
              </div>
              <div className="podium-block" style={{ height: heights[place], animationDelay: `${(3 - place) * 260}ms` }}>
                <span>{place}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="podium-standings card">
        <h3>Final standings</h3>
        <Standings players={players} myUid={myUid} />
      </div>
      <div className="hero-ctas">
        <button className="btn btn-primary btn-lg" onClick={() => go('leaderboards')}>See hostel league</button>
        <button className="btn btn-ghost btn-lg" onClick={() => go('lobby')}>Back to lobby</button>
      </div>
    </section>
  );
}

export default function Live({ store, user, contestId, go }) {
  const [state, setState] = useState(null);
  const [error, setError] = useState(null);
  const [picked, setPicked] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [dismissedPopupKey, setDismissedPopupKey] = useState('');
  const prevRanksRef = useRef(new Map());
  const advanceKeyRef = useRef('');
  const now = useNow(200);

  useEffect(() => {
    if (!contestId) return undefined;
    let unsub;
    try {
      unsub = store.watchContest(contestId, (s) => setState(s || null));
    } catch (err) {
      setError(err);
    }
    return () => { try { unsub?.(); } catch { /* noop */ } };
  }, [store, contestId]);

  const players = useMemo(() => byRank(state?.players || []), [state]);
  const me = players.find((p) => p.uid === user?.uid) || null;
  const phase = state?.status === 'cancelled' ? 'cancelled'
    : state?.phase || (state?.status === 'finished' ? 'podium' : 'lobby');
  const round = state?.round || 1;
  const question = state?.question || null;
  const qKey = question ? `${round}-${state?.questionIndex}-${question.id}` : '';

  // Remember ranks before reveal so arrows show the jump.
  useEffect(() => {
    if (phase !== 'reveal' && players.length) {
      prevRanksRef.current = new Map(players.map((p) => [p.uid, p.rank]));
    }
  }, [phase, players]);

  // New question → clear local pick (server myPick wins when present).
  useEffect(() => { setPicked(null); setSubmitting(false); }, [qKey]);
  const myPick = state?.myPick ?? picked;
  const answered = myPick != null || !!me?.answered;

  // Gentle auto-advance: only after a grace period past the deadline, so a
  // store that advances itself always wins; this rescues a stalled phase.
  useEffect(() => {
    const endsAt = phase === 'question' ? state?.questionEndsAt : state?.phaseEndsAt ?? state?.breakEndsAt;
    if (!endsAt || phase === 'lobby' || phase === 'podium' || phase === 'cancelled') return;
    if (now < endsAt + 2500) return;
    const key = `${phase}-${round}-${state?.questionIndex}-${endsAt}`;
    if (advanceKeyRef.current === key) return;
    advanceKeyRef.current = key;
    Promise.resolve(store.advance?.(contestId)).catch(() => {});
  }, [now, phase, round, state, store, contestId]);

  async function pick(option) {
    if (answered || submitting || !me?.alive) return;
    setPicked(option);
    setSubmitting(true);
    try {
      await store.submitAnswer(contestId, option);
    } catch (err) {
      setError(err);
      setPicked(null);
    } finally {
      setSubmitting(false);
    }
  }

  if (!contestId) {
    return (
      <main className="page narrow">
        <div className="card empty"><h3>No contest selected</h3>
          <button className="btn btn-primary" onClick={() => go('lobby')}>Go to lobby</button></div>
      </main>
    );
  }
  if (!state) {
    return <main className="page"><ErrorNote error={error} /><Spinner label="Joining the arena…" /></main>;
  }

  const spectating = phase !== 'podium' && phase !== 'lobby' && phase !== 'cancelled' && (!me || me.alive === false);
  const topScore = players[0]?.score || 0;
  const topOnePctScore = players[Math.max(0, Math.ceil(players.length * 0.01) - 1)]?.score ?? topScore;
  const vsFrac = topOnePctScore > 0 ? Math.min(1, (me?.score || 0) / topOnePctScore) : 0;
  const nudge = nudgeFor(me, players);
  const reveal = state.reveal || null;
  const revealPlayers = reveal?.standings?.length ? reveal.standings : players;
  const eligiblePlayers = players.filter((p) => p.alive !== false);
  const answeredCount = eligiblePlayers.filter((p) => p.answered).length;
  const popupKey = phase === 'reveal' ? `${round}-${state.questionIndex}` : '';
  const showPopup = phase === 'reveal' && reveal && dismissedPopupKey !== popupKey;

  return (
    <main className="page live-page">
      <header className="live-head">
        <button className="btn btn-ghost btn-sm" onClick={() => go('lobby')}>← Lobby</button>
        <div className="live-title">
          <h1>{state.title || 'Live Battle'}{state.demo ? ' · vs bots' : ''}</h1>
          <p className="muted">
            {ROUND_NAME[round] || `Round ${round}`}
            {phase === 'question' || phase === 'reveal'
              ? ` · Question ${(state.questionIndex ?? 0) + 1} of ${ROUND_QS[round] || '?'}`
              : ''}
            {' · '}👥 {players.length} in
          </p>
        </div>
        <div className="live-stats">
          <StatPill icon="⭐" label="XP" value={<CountUp value={me?.xp ?? user?.xp ?? 0} />} tone="xp" />
          <StatPill icon="🪙" label="coins" value={<CountUp value={me?.coins ?? user?.coins ?? 0} />} tone="coins" />
          <StreakFlame streak={me?.streak} />
        </div>
      </header>

      <ErrorNote error={error} />
      {spectating && (
        <div className="spectator-banner" role="status">
          👀 Spectating — {me
            ? `eliminated${me.eliminatedRound ? ` in Round ${me.eliminatedRound}` : ''}`
            : 'you are not a player in this contest'}.
          Questions and standings stay live; answers are locked.
        </div>
      )}

      {phase === 'cancelled' && (
        <section className="lobby-wait card">
          <div className="pulse-integral" aria-hidden="true">∫</div>
          <h2>This battle was cancelled</h2>
          <p className="muted">The host cancelled this contest. No points were awarded — head back to the lobby for the next battle.</p>
          <button className="btn btn-primary btn-lg" onClick={() => go('lobby')}>← Back to lobby</button>
        </section>
      )}

      {phase === 'lobby' && (
        <section className="lobby-wait card">
          <div className="pulse-integral" aria-hidden="true">∫</div>
          <h2>{state.status === 'live' ? 'Get ready…' : 'Waiting in the lobby'}</h2>
          <p className="muted">
            {state.phaseEndsAt && state.phaseEndsAt > now
              ? `Battle starts in ${countdownText(state.phaseEndsAt - now)}`
              : 'The host will start the battle. 90 seconds per question — every correct answer scores, faster answers earn more. Leaderboard pops up as soon as everyone has answered.'}
          </p>
          <div className="lobby-players">
            {players.map((p) => (
              <span key={p.uid} className={`lobby-chip${p.uid === user?.uid ? ' me' : ''}`}>
                <Avatar name={p.name} size={26} /> {p.name}
              </span>
            ))}
            {players.length === 0 && <span className="muted">You are first in. Others will appear here.</span>}
          </div>
          {user?.isAdmin && (
            <button className="btn btn-primary btn-lg" onClick={() => Promise.resolve(store.startContest?.(contestId)).catch(setError)}>
              ▶ Start battle (admin)
            </button>
          )}
        </section>
      )}

      {(phase === 'question' || phase === 'reveal') && (
        <div className="live-grid">
          <section className="question-zone">
            <div className="question-card card">
              <div className="question-top">
                <div>
                  <p className="eyebrow">{question?.family || 'Integral'} · Q{(state.questionIndex ?? 0) + 1}</p>
                  <h2>Evaluate</h2>
                </div>
                {phase === 'question' && (
                  <TimerRing endsAt={state.questionEndsAt} totalMs={state.questionMs || 90000} />
                )}
                {phase === 'reveal' && reveal && (
                  <div className={`verdict ${me?.correct ? 'right' : answered ? 'wrong' : 'skipped'}`}>
                    {me?.correct ? `✓ Correct${me.lastGain ? ` · +${fmt(me.lastGain)}` : ''}`
                      : answered ? '✗ Not this time' : '— No answer'}
                  </div>
                )}
              </div>

              <div className="question-tex">
                {question
                  ? <Tex latex={question.latex} plain={question.plain} />
                  : <span className="muted">Loading question…</span>}
              </div>

              {phase === 'question' && (
                <div className="timer-bar" aria-hidden="true">
                  <span style={{ width: `${state.questionEndsAt ? Math.max(0, Math.min(100, ((state.questionEndsAt - now) / (state.questionMs || 90000)) * 100)) : 0}%` }} />
                </div>
              )}

              <div className="options">
                {(question?.options || []).map((opt, i) => {
                  const isPick = same(myPick, opt);
                  const isAnswer = phase === 'reveal' && reveal && same(reveal.answer, opt);
                  const cls = [
                    'option',
                    isPick ? 'picked' : '',
                    isAnswer ? 'correct' : '',
                    phase === 'reveal' && isPick && !isAnswer ? 'wrong' : '',
                  ].join(' ');
                  return (
                    <button
                      key={`${i}-${String(opt)}`}
                      className={cls}
                      style={{ animationDelay: `${i * 70}ms` }}
                      disabled={phase !== 'question' || answered || submitting || !me?.alive}
                      onClick={() => pick(opt)}
                      aria-pressed={isPick}
                    >
                      <span className="option-letter">{LETTERS[i] || i + 1}</span>
                      <span className="option-value">{String(opt)}</span>
                      {isAnswer && <span className="option-mark">✓</span>}
                      {phase === 'reveal' && isPick && !isAnswer && <span className="option-mark">✗</span>}
                      {phase === 'question' && isPick && <span className="option-mark">Locked ✓</span>}
                    </button>
                  );
                })}
              </div>

              {phase === 'question' && (
                <p className="question-hint">
                  {spectating ? 'Spectating — options are locked.'
                    : answered ? `Answer locked ✓ · ${answeredCount}/${eligiblePlayers.length} answered — leaderboard pops up as soon as everyone has answered.`
                    : '200 base + up to 800 speed bonus = 1,000 max. Full bonus ≤10s. Wrong = 0.'}
                </p>
              )}

              {phase === 'reveal' && reveal && (
                <div className="reveal-box">
                  <p className="reveal-answer">
                    Answer: <b>{String(reveal.answer ?? '—')}</b>
                    {state.phaseEndsAt > now && <span className="muted"> · next in {countdownText(state.phaseEndsAt - now)}</span>}
                  </p>
                  {reveal.trick && (
                    <div className="trick"><span aria-hidden="true">💡</span><p><b>The trick:</b> {reveal.trick}</p></div>
                  )}
                </div>
              )}
            </div>

            {phase === 'reveal' && reveal && <FastestPopup fastest={reveal.fastest} />}
            {phase === 'reveal' && (
              <div className="card standings-card">
                <h3>Standings after Q{(state.questionIndex ?? 0) + 1}</h3>
                <Standings players={revealPlayers} myUid={user?.uid} prevRanks={prevRanksRef.current} showGain />
              </div>
            )}
          </section>

          <aside className="live-side">
            {me && (
              <div className="me-card card">
                <div className="me-top">
                  <Avatar name={me.name} size={46} />
                  <div>
                    <b>{me.name}</b>
                    <small>{me.team || ''}</small>
                  </div>
                  <span className="me-rank">#{me.rank ?? '—'}</span>
                </div>
                <div className="me-score"><CountUp value={me.score || 0} /> <small>points</small></div>
                {me.percentile != null && (
                  <p className="percentile">Better than <b>{Math.round(me.percentile)}%</b> of players</p>
                )}
                <div className="vs-top">
                  <div className="vs-labels"><span>You</span><span>Top 1%</span></div>
                  <div className="vs-bar"><span style={{ width: `${Math.round(vsFrac * 100)}%` }} /></div>
                  <small>{fmt(me.score)} / {fmt(topOnePctScore)} pts</small>
                </div>
                {nudge && <p className="nudge">{nudge}</p>}
              </div>
            )}
            <MiniBoard players={players} myUid={user?.uid} />
          </aside>
        </div>
      )}

      {phase === 'break' && (
        <section className="break-wrap">
          <div className="card break-card">
            <p className="eyebrow center">{ROUND_NAME[round] || `Round ${round}`} complete</p>
            <h2>☕ Break — breathe</h2>
            <p className="break-count">
              {state.breakEndsAt || state.phaseEndsAt
                ? `Next round in ${countdownText((state.breakEndsAt || state.phaseEndsAt) - now)}`
                : 'Next round starting soon…'}
            </p>
            <p className="muted">
              {round === 1 ? 'Top 16 advance to the semifinal.' : round === 2 ? 'Top 8 advance to the final.' : 'Final results coming up.'}
              {me && (me.alive ? ' You are through! 🎉' : ' You are out — keep spectating.')}
            </p>
          </div>
          <div className="card standings-card">
            <h3>Standings — who advanced</h3>
            <Standings players={players} myUid={user?.uid} prevRanks={prevRanksRef.current} />
          </div>
        </section>
      )}

      {phase === 'podium' && (
        <Podium podium={state.podium} players={players} myUid={user?.uid} go={go} />
      )}

      {showPopup && (
        <LeaderboardPopup
          reveal={reveal}
          players={revealPlayers}
          myUid={user?.uid}
          prevRanks={prevRanksRef.current}
          questionIndex={state.questionIndex ?? 0}
          phaseEndsAt={state.phaseEndsAt}
          now={now}
          onClose={() => setDismissedPopupKey(popupKey)}
        />
      )}
    </main>
  );
}
