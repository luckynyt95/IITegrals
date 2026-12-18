# IITegrals v2 — Design

Live integration battles for IIT Bombay, modelled on Vedantu's WAVE live-quiz
format: everyone answers the same question at the same time, the leaderboard
moves after every question, and the field is cut round by round until a
podium. Web app (React + Vite + Firebase), playable on phone or laptop in a
hostel room or lecture hall. **No rating, no badges** — score, coins, XP and
rank are the whole economy; they reset/are earned fresh and never brand a
player permanently.

Modes: **Live tournament** (R1 unlimited entrants, 10 questions → top 16 →
5-min break → R2 10 questions → top 8 → break → R3 5 questions → podium),
**Daily challenge** (10 questions, async, daily leaderboard), **weekly /
monthly XP leaderboards**, **team league** (hostel/team picked at signup),
**practice** (solo, untimed pressure-free).

---

## 1. Scoring & ranking algorithm

### Per-question score (`src/lib/scoring.js`, pure functions)

90 seconds per question. Integer-answer MCQs, one tap, no negative marking —
speed and nerve are the skill being measured, not risk aversion.

```
correct:  points = 200 (base) + speedBonus        = 1000 max per question
          speedBonus = 800                          if answered within 10s
                     = smoothly smaller after 10s, reaching 0 at 90s
          totals: ≤10s = 1000 · 11s = 990 · 50s = 600 · 90s = 200
wrong / no answer: 0 points, streak resets to 0. Never negative.
Streaks add no points — flame display and tie-breaks only.
```

Design choices, and why:

- **200 base + up to 800 speed bonus**: every correct answer earns, and
  seeing the trick fast earns the most. Positive addition only — points are
  built up, never taken away.
- **10s full-bonus window**: the "I saw the trick instantly" reward. The
  first 10 seconds is where an integration trick is either seen or not.
- **Smooth bonus after 10s**: the bonus gets smaller the longer you take,
  reaching 0 at 90s, so a correct answer at the buzzer still earns its
  200 base.
- **Streak flame, no streak points**: consistency shows as fire and breaks
  ties, but the score stays purely accuracy + speed.
- **No negative marking**: with 4 options and elimination cuts, negative
  marking makes the bottom half stop answering. Zero + streak reset is
  punishment enough, and everyone keeps tapping till the last question.

### Ranking & tie-breaks

`rankPlayers()` sorts by, in order:

1. **score** descending
2. **totalTimeMs** ascending (sum of answer times; unanswered counts full 90s)
3. **maxStreak** descending
4. **accuracy** descending (correct ÷ answered)
5. **joinOrder** ascending (first in, first served — deterministic, no coin flips)

Each player also gets a **percentile** (% of the field strictly behind them),
because "top 8% of 214" motivates the midfield in a way "rank 17" doesn't.
Elimination cuts (top 16, top 8) rank **alive players only** — frozen scores
of eliminated players never eat a survivor slot.

### Coins & XP

Coins by final rank: 1st 1000, 2nd 700, 3rd 500, 4–8th 300, 9–16th 150,
everyone else who played 50 (participation). XP = score/10 + coins, feeding
the weekly/monthly boards and the team league. Daily challenge XP = score/10,
awarded once per day.

### Nudges

`nudgeFor(player, ranked)` produces the micro-copy that keeps players
answering: `"15 points away from Rank #5!"`, `"You're leading by 985 points!"`,
tie-break hints. The next rank is always one good question away — say so.

---

## 2. Multi-tier leaderboard structure

One leaderboard is a hierarchy; five nested ones are a game. Every player
should be able to find a board where they are *close to someone*.

| Tier | Board | Window | What it rewards |
|---|---|---|---|
| Micro | **Fastest correct** (per question, in reveal) | 90s | Raw recognition speed — top 3 correct by time, shown with ms and points gained. Every correct answer scores; this only highlights the fastest |
| Micro | **Live standings** (after every question) | one contest | Rank, percentile, streak flame, gap-to-next-rank nudge |
| Daily | **Daily challenge** | 24h | Showing up; same 10 questions for everyone, date-seeded |
| Weekly | **Weekly XP** | Mon–Sun | Habit; resets so a first-year can beat a fourth-year this week |
| Monthly | **Monthly XP** | calendar month | Sustained grind |
| League | **Team / hostel league** | weekly | Belonging; see below |

### Team league (VSPL-style)

Team (hostel) is picked at signup. **Weekly team XP = sum of the team's top-5
members' weekly XP.** Top-5 (not total) is deliberate: a 400-bed hostel can't
win by headcount alone, a small hostel with five grinders can, and every
member near their team's 5th slot has a personal reason to play one more
daily. The league table shows team XP, member count, and the top-5 names —
being *named* in your hostel's top 5 is the reward.

### Reward tiers

Coins scale steeply at the top (1000/700/500) to make the podium feel like a
prize, flatten through the finalists (300/150), and never hit zero for anyone
who played (50). XP is the long-game currency; coins are the contest-night
currency. No rating (no permanent skill number to protect, so nobody sits out
to defend it) and no badges (nothing to collect-and-quit).

---

## 3. UI/UX engagement triggers

(The UI itself is built separately; these are the triggers the data layer is
shaped to feed — every field below exists in the contest state.)

- **Synchronous countdown**: `questionEndsAt` drives one shared timer; the
  whole room feels the same last 10 seconds.
- **Answered-count pressure**: `players[].answered` lets the UI show
  "143/214 answered" ticking up live — social proof that pushes ditherers.
- **Lock-in feedback**: `myPick` confirms your tap instantly; no changing
  answers (server-side create-only), so commitment is real.
- **Reveal moment**: `reveal.{answer, trick, fastest, standings}` — correct
  answer, the one-line trick ("King property: x → a+b−x…"), fastest
  correct top 3, and the reshuffled standings, in one beat — shown as a
  leaderboard popup overlay over the live screen. The question ends as
  soon as every eligible player has selected (early reveal, no waiting
  out the 90s timer), and the popup appears at that moment. The trick line is the
  learning payload; it turns a loss into "oh, that's the move."
- **Streak flame**: `streak`/`maxStreak` per player; a visible streak makes
  the next question personal.
- **Gap nudges**: `nudgeFor()` copy under your rank after every reveal.
- **Elimination drama**: `alive` flags + 5-min breaks before R2/R3; the cut
  line (rank 16/8) is highlighted during the last questions of a round so
  players near it play like it's a final.
- **Percentile framing**: "Top 12%" for everyone not on the podium.
- **Podium + coins**: top 3 with coin awards; participation coins for all.
- **Daily habit loop**: 10 questions, same for everyone, resets at midnight;
  yesterday's board is gone, so the streak is *showing up*, not defending.
- **Hostel identity**: team on every leaderboard row; league top-5 naming.

---

## 4. Technical architecture

```
Browser (React + Vite SPA, Vercel)
  src/lib/scoring.js     pure scoring/ranking (unit-tested, no I/O)
  src/lib/store.js       createStore() facade — the only API the UI calls
  src/lib/demoEngine.js  DEMO mode: localStorage + 24 bots, full flow offline
  src/lib/firebase.js    lazy Firebase bootstrap (dynamic import)
  src/questions/bank.js  QUESTIONS: {id, form, family, difficulty, latex,
                         plain, answer, options, trick, f, a, b}
        │
        ├── no VITE_FIREBASE_* env → DEMO mode (bots, shortened timers)
        └── env present → Firebase Auth (email/password) + Firestore
```

**Mode switch**: `createStore()` checks for `VITE_FIREBASE_API_KEY` etc.
Demo mode needs zero setup — clone, `npm run dev`, play against bots.
Firebase SDK is dynamic-imported, so demo builds never load it.

**Firestore model**: `users/{uid}` (profile, xp/coins/xpWeekly/xpMonthly),
`admins/{uid}`, `setup/state` (admin-claim flag), `contests/{id}` (state doc:
phase/round/questionIndex, phase timestamps in ms epoch, current question
snapshot **without the answer**, reveal, podium),
`contests/{id}/players/{uid}`, `contests/{id}/answers/{round}_{q}_{uid}`
(create-only — one shot per question, enforced by rules),
`daily/{date}/scores/{uid}`, `usedQuestions/{qid}` (no-repeat registry).
Realtime via `onSnapshot` on the contest + players.

**Phase machine**: `lobby → question → reveal → (question | break | podium)`.
Timestamps (`phaseEndsAt`) are the source of truth; any client whose timer
expires attempts `advance()`, and Firestore rules only let the admin's write
succeed — so the admin's tab drives the show (see README limitations; a Cloud
Function is the production upgrade). Scoring at reveal reads all answers for
that question, applies `scoreAnswer`, writes player docs + reveal in one batch.

**Question uniqueness**: draws filter out `usedQuestions`, prefer difficulty
2–3 in R1/R2 and 1–2 in R3, shuffle option order per draw, and register drawn
ids as used. If the bank runs dry, oldest-used questions are reused and the
contest state flags `bankReused`. Daily questions are date-seeded (same 10
for everyone that day) and don't consume the contest pool.

### Sample leaderboard state (contest, during reveal)

```json
{
  "id": "c_8f3k2", "title": "Friday Night Integrals", "status": "live",
  "round": 2, "phase": "reveal", "questionIndex": 6,
  "question": { "id": "q041", "latex": "\\int_0^2 \\frac{dx}{1+e^{x-1}}",
                "plain": "integral 0 to 2 of dx/(1+e^(x-1))",
                "options": [3, 1, 0, 2], "family": "King property" },
  "questionEndsAt": 1766000090000, "phaseEndsAt": 1766000102000,
  "breakEndsAt": null, "myPick": 1, "demo": false,
  "players": [
    { "uid": "u_ronnie", "name": "Ronnie", "team": "Hostel 5", "score": 8420,
      "xp": 842, "streak": 4, "maxStreak": 5, "rank": 1, "alive": true,
      "answered": true, "correct": true, "lastGain": 1000,
      "totalTimeMs": 213000, "percentile": 100 },
    { "uid": "u_aarav", "name": "Aarav S.", "team": "Hostel 2", "score": 8405,
      "xp": 841, "streak": 2, "maxStreak": 6, "rank": 2, "alive": true,
      "answered": true, "correct": true, "lastGain": 880,
      "totalTimeMs": 198500, "percentile": 96 }
  ],
  "reveal": {
    "answer": 1,
    "trick": "King x->2-x: the two forms sum to 1, so 2I = 2, I = 1.",
    "fastest": [ { "name": "Ronnie", "timeMs": 4200, "gain": 1000 } ],
    "standings": [ { "uid": "u_ronnie", "name": "Ronnie", "team": "Hostel 5",
                     "score": 6420, "rank": 1, "streak": 4, "lastGain": 1000,
                     "alive": true, "percentile": 100 } ]
  },
  "podium": null
}
```

Note the answer appears **only** inside `reveal`, never in `question`.

### Core scoring / ranking code

```js
export function scoreAnswer({ correct, timeMs = 0, streakBefore = 0 } = {}) {
  if (!correct) return { points: 0, streak: 0, speedBonus: 0, streakBonus: 0 };
  const tSec = Math.max(0, Number(timeMs) || 0) / 1000;
  const speedBonus = tSec <= 10
    ? 800
    : Math.max(0, Math.round(800 - 10 * (tSec - 10)));
  const streak = (Number(streakBefore) || 0) + 1;
  return { points: 200 + speedBonus, streak, speedBonus, streakBonus: 0 };
}

export function rankPlayers(players = []) {
  const sorted = [...players].sort((a, b) =>
    (b.score || 0) - (a.score || 0) ||                              // score desc
    (a.totalTimeMs ?? Infinity) - (b.totalTimeMs ?? Infinity) ||    // faster total
    (b.maxStreak || 0) - (a.maxStreak || 0) ||                      // longer streak
    accuracyOf(b) - accuracyOf(a) ||                                // accuracy
    (a.joinOrder ?? Infinity) - (b.joinOrder ?? Infinity));         // joined first
  const n = sorted.length;
  return sorted.map((p, i) => ({
    ...p, rank: i + 1,
    percentile: n <= 1 ? 100 : Math.round(((n - 1 - i) / (n - 1)) * 100),
  }));
}
```

Full implementation + tests: `src/lib/scoring.js`, `tests/test-logic.mjs`
(`npm test`).
