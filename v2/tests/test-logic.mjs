// Run: npm test   (node tests/test-logic.mjs)
import assert from 'node:assert/strict';
import { scoreAnswer, rankPlayers, coinsForRank, nudgeFor, allEligibleAnswered } from '../src/lib/scoring.js';

let n = 0;
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); n++; console.log('ok -', msg); };

// --- scoreAnswer (Ronnie's rule: 200 base + up to 800 speed bonus = 1000 max) ---
eq(scoreAnswer({ correct: true, timeMs: 5_000, streakBefore: 0 }).points, 1000, 'correct 5s = 200 base + 800 bonus = 1000 max');
eq(scoreAnswer({ correct: true, timeMs: 10_000, streakBefore: 0 }).points, 1000, 'exactly 10s = 1000');
eq(scoreAnswer({ correct: true, timeMs: 11_000, streakBefore: 0 }).points, 990, '11s = 200 base + 790 bonus = 990');
eq(scoreAnswer({ correct: true, timeMs: 50_000, streakBefore: 0 }).points, 600, '50s = 200 base + 400 bonus = 600');
eq(scoreAnswer({ correct: true, timeMs: 90_000, streakBefore: 0 }).points, 200, '90s = 200 base + 0 bonus = 200');
eq(scoreAnswer({ correct: true, timeMs: 120_000, streakBefore: 0 }).points, 200, 'beyond 90s = 200 base, bonus 0, never negative');
eq(scoreAnswer({ correct: false, timeMs: 3_000, streakBefore: 5 }), { points: 0, streak: 0, speedBonus: 0, streakBonus: 0 }, 'wrong = 0, streak reset');
eq(scoreAnswer({ correct: false, timeMs: 90_000, streakBefore: 0 }).points, 0, 'no answer = 0');
eq(scoreAnswer({ correct: true, timeMs: 5_000, streakBefore: 2 }), { points: 1000, streak: 3, speedBonus: 800, streakBonus: 0 }, 'streak 3 adds no points');
eq(scoreAnswer({ correct: true, timeMs: 5_000, streakBefore: 20 }).points, 1000, 'long streak still max 1000, no streak points');
eq(scoreAnswer({ correct: true, timeMs: 50_000, streakBefore: 9 }).points, 600, 'streak adds no points to base + bonus');

// --- rankPlayers tie-breaks ---
const P = (uid, o) => ({ uid, score: 0, totalTimeMs: 0, maxStreak: 0, accuracy: 0, joinOrder: 0, ...o });
let ranked = rankPlayers([
  P('low',   { score: 500 }),
  P('high',  { score: 900 }),
  P('mid',   { score: 700 }),
]);
eq(ranked.map(p => p.uid), ['high', 'mid', 'low'], 'score desc');
eq(ranked.map(p => p.rank), [1, 2, 3], 'ranks are 1-based');
eq(ranked[0].percentile, 100, 'leader percentile 100');
eq(ranked[2].percentile, 0, 'last percentile 0');

ranked = rankPlayers([
  P('slow',      { score: 1000, totalTimeMs: 60_000 }),
  P('fast',      { score: 1000, totalTimeMs: 30_000 }),
]);
eq(ranked[0].uid, 'fast', 'tie on score -> lower total time wins');

ranked = rankPlayers([
  P('streaky', { score: 1000, totalTimeMs: 30_000, maxStreak: 5 }),
  P('flat',    { score: 1000, totalTimeMs: 30_000, maxStreak: 2 }),
]);
eq(ranked[0].uid, 'streaky', 'tie on time -> higher max streak wins');

ranked = rankPlayers([
  P('accurate', { score: 1000, totalTimeMs: 30_000, maxStreak: 3, accuracy: 0.9 }),
  P('sloppy',   { score: 1000, totalTimeMs: 30_000, maxStreak: 3, accuracy: 0.6 }),
]);
eq(ranked[0].uid, 'accurate', 'tie on streak -> higher accuracy wins');

ranked = rankPlayers([
  P('second-in', { score: 1000, totalTimeMs: 30_000, maxStreak: 3, accuracy: 0.8, joinOrder: 2 }),
  P('first-in',  { score: 1000, totalTimeMs: 30_000, maxStreak: 3, accuracy: 0.8, joinOrder: 1 }),
]);
eq(ranked[0].uid, 'first-in', 'full tie -> earlier joinOrder wins');

eq(rankPlayers([]), [], 'empty field ranks empty');
eq(rankPlayers([P('solo', { score: 10 })])[0].percentile, 100, 'solo percentile 100');
// accuracy derived from counts when accuracy field absent
ranked = rankPlayers([
  { uid: 'a', score: 100, totalTimeMs: 1, maxStreak: 1, correctCount: 1, answeredCount: 4, joinOrder: 1 },
  { uid: 'b', score: 100, totalTimeMs: 1, maxStreak: 1, correctCount: 3, answeredCount: 4, joinOrder: 2 },
]);
eq(ranked[0].uid, 'b', 'accuracy derived from correct/answered counts');
// input not mutated
const input = [P('x', { score: 1 }), P('y', { score: 2 })];
rankPlayers(input);
eq(input.map(p => p.uid), ['x', 'y'], 'rankPlayers does not mutate input order');

// --- coinsForRank ---
eq([1,2,3,4,8,9,16,17,100].map(coinsForRank), [1000,700,500,300,300,150,150,50,50], 'coin tiers');
eq(coinsForRank(0), 0, 'no rank -> no coins');

// --- nudgeFor ---
ranked = rankPlayers([P('me', { score: 1000 }), P('above', { score: 1015 }), P('top', { score: 2000 })]);
eq(nudgeFor(ranked.find(p => p.uid === 'me'), ranked), '15 points away from Rank #2!', 'nudge shows gap to rank above');
eq(nudgeFor(ranked[0], ranked), "You're leading by 985 points!", 'leader nudge');
eq(nudgeFor({ uid: 'me' }, ranked), '15 points away from Rank #2!', 'nudge resolves player by uid');


// --- allEligibleAnswered (early reveal trigger) ---
const alive = (...uids) => uids.map(uid => ({ uid, alive: true }));
eq(allEligibleAnswered(alive('a', 'b'), { a: {}, b: {} }), true, 'all eligible answered -> early reveal');
eq(allEligibleAnswered(alive('a', 'b'), { a: {} }), false, 'one pending -> no early reveal');
eq(allEligibleAnswered([{ uid: 'a', alive: true }, { uid: 'b', alive: false }], { a: {} }), true, 'eliminated players do not block reveal');
eq(allEligibleAnswered([], {}), false, 'no eligible players -> no reveal');
eq(allEligibleAnswered(alive('a'), new Set(['a'])), true, 'Set of uids accepted');
eq(allEligibleAnswered(alive('a', 'b'), ['a', 'b']), true, 'array of uids accepted');
eq(allEligibleAnswered(alive('a'), null), false, 'no answers -> no reveal');

console.log(`\nAll ${n} assertions passed.`);
