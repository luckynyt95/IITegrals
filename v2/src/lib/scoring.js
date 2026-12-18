// Pure scoring / ranking logic for IITegrals v2. No I/O, no globals.
// Imported by the demo engine, the Firebase store, and tests/test-logic.mjs.

export const QUESTION_TIME_MS = 90_000;
export const SPEED_FULL_MS = 10_000;
export const BASE_POINTS = 200;
export const MAX_SPEED_BONUS = 800;
export const MAX_POINTS = BASE_POINTS + MAX_SPEED_BONUS; // 1000

/**
 * Score one answer — Ronnie's rule, positive addition only:
 * correct = 200 base + speed bonus (up to 800) = 1000 max per question.
 *   speedBonus = 800 if answered within 10s,
 *                then smoothly smaller, reaching 0 at 90s.
 *   Totals: <=10s = 1000, 11s = 990, 50s = 600, 90s = 200.
 * Wrong / no answer: 0 points, streak resets to 0. Never negative.
 * Streaks add NO points (flame display + tie-break only).
 * @returns {{points:number, streak:number, speedBonus:number, streakBonus:number}}
 */
export function scoreAnswer({ correct, timeMs = 0, streakBefore = 0 } = {}) {
  if (!correct) return { points: 0, streak: 0, speedBonus: 0, streakBonus: 0 };
  const tSec = Math.max(0, Number(timeMs) || 0) / 1000;
  const speedBonus = tSec <= 10
    ? MAX_SPEED_BONUS
    : Math.max(0, Math.round(MAX_SPEED_BONUS - 10 * (tSec - 10)));
  const streak = (Number(streakBefore) || 0) + 1;
  return { points: BASE_POINTS + speedBonus, streak, speedBonus, streakBonus: 0 };
}

function accuracyOf(p) {
  if (typeof p.accuracy === 'number') return p.accuracy;
  const answered = p.answeredCount ?? p.answeredTotal ?? 0;
  const correct = p.correctCount ?? 0;
  return answered > 0 ? correct / answered : 0;
}

/**
 * Rank players. Tie-break chain (in order):
 *   score desc -> totalTimeMs asc -> maxStreak desc -> accuracy desc -> joinOrder asc
 * Returns a NEW array of shallow copies with `rank` (1-based) and
 * `percentile` added. Percentile = % of the field you are strictly ahead
 * of: rank 1 of N -> ~100, last -> 0. Single player -> 100.
 * Input players: {uid?, score, totalTimeMs?, maxStreak?, accuracy?|
 *                 correctCount?, answeredCount?, joinOrder?}
 */
export function rankPlayers(players = []) {
  const sorted = [...players].sort((a, b) => {
    if ((b.score || 0) !== (a.score || 0)) return (b.score || 0) - (a.score || 0);
    const ta = a.totalTimeMs ?? Infinity, tb = b.totalTimeMs ?? Infinity;
    if (ta !== tb) return ta - tb;
    if ((b.maxStreak || 0) !== (a.maxStreak || 0)) return (b.maxStreak || 0) - (a.maxStreak || 0);
    const accDiff = accuracyOf(b) - accuracyOf(a);
    if (accDiff !== 0) return accDiff;
    return (a.joinOrder ?? Infinity) - (b.joinOrder ?? Infinity);
  });
  const n = sorted.length;
  return sorted.map((p, i) => ({
    ...p,
    rank: i + 1,
    percentile: n <= 1 ? 100 : Math.round(((n - 1 - i) / (n - 1)) * 100),
  }));
}

/**
 * True when every eligible (alive) player has answered the current
 * question — the early-reveal trigger: the leaderboard pops up as soon
 * as everyone has selected an option instead of waiting out the timer.
 * `answered` may be a Set/Map of uids, an answers object keyed by uid,
 * or an array of uids / answer records with `uid`.
 */
export function allEligibleAnswered(players = [], answered) {
  const eligible = (players || []).filter(p => p && p.alive !== false);
  if (!eligible.length) return false;
  let has;
  if (!answered) has = () => false;
  else if (answered instanceof Set || answered instanceof Map) has = uid => answered.has(uid);
  else if (Array.isArray(answered)) {
    const set = new Set(answered.map(a => (a && typeof a === 'object' ? a.uid : a)));
    has = uid => set.has(uid);
  } else has = uid => Object.prototype.hasOwnProperty.call(answered, uid);
  return eligible.every(p => has(p.uid));
}

/** Coins by final rank. Participation 50 for everyone else who played. */
export function coinsForRank(rank) {
  if (!rank || rank < 1) return 0;
  if (rank === 1) return 1000;
  if (rank === 2) return 700;
  if (rank === 3) return 500;
  if (rank <= 8) return 300;
  if (rank <= 16) return 150;
  return 50;
}

/**
 * Human nudge for a player inside a ranked list (output of rankPlayers).
 * `player` may be an entry from `ranked` or any object with uid/rank.
 */
export function nudgeFor(player, ranked = []) {
  if (!player || !ranked.length) return '';
  const me = ranked.find(p => (player.uid && p.uid === player.uid) || p.rank === player.rank) || player;
  const idx = ranked.findIndex(p => p === me || (me.uid && p.uid === me.uid));
  if (idx === -1) return '';
  if (idx === 0) {
    const gap = ranked.length > 1 ? (me.score || 0) - (ranked[1].score || 0) : 0;
    return gap > 0 ? `You're leading by ${gap} points!` : "You're leading!";
  }
  const above = ranked[idx - 1];
  const diff = (above.score || 0) - (me.score || 0);
  if (diff <= 0) return `Tied on points with Rank #${above.rank} — answer faster to break the tie!`;
  return `${diff} points away from Rank #${above.rank}!`;
}

/** XP awarded for a contest: score scaled down + coins, so XP tracks both. */
export function xpForContest(score, rank) {
  return Math.round((score || 0) / 10) + coinsForRank(rank);
}
