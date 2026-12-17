// Pure scoring / ranking logic for IITegrals v2. No I/O, no globals.
// Imported by the demo engine, the Firebase store, and tests/test-logic.mjs.

export const QUESTION_TIME_MS = 90_000;
export const SPEED_FULL_MS = 10_000;
export const BASE_POINTS = 600;
export const MAX_SPEED_BONUS = 400;
export const MAX_STREAK_BONUS = 200;

/**
 * Score one answer.
 * correct: 600 base + speedBonus + streakBonus
 *   speedBonus: 400 if timeMs <= 10s, linear decay to 0 at 90s, 0 beyond.
 *   streak = streakBefore + 1
 *   streakBonus: streak >= 3 ? min(200, 50 * (streak - 2)) : 0
 * wrong / no answer: 0 points, streak resets to 0.
 * @returns {{points:number, streak:number, speedBonus:number, streakBonus:number}}
 */
export function scoreAnswer({ correct, timeMs = 0, streakBefore = 0 } = {}) {
  if (!correct) return { points: 0, streak: 0, speedBonus: 0, streakBonus: 0 };
  const t = Math.max(0, Number(timeMs) || 0);
  let speedBonus;
  if (t <= SPEED_FULL_MS) speedBonus = MAX_SPEED_BONUS;
  else if (t >= QUESTION_TIME_MS) speedBonus = 0;
  else speedBonus = Math.round(
    MAX_SPEED_BONUS * (QUESTION_TIME_MS - t) / (QUESTION_TIME_MS - SPEED_FULL_MS)
  );
  const streak = (Number(streakBefore) || 0) + 1;
  const streakBonus = streak >= 3 ? Math.min(MAX_STREAK_BONUS, 50 * (streak - 2)) : 0;
  return { points: BASE_POINTS + speedBonus + streakBonus, streak, speedBonus, streakBonus };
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
