# ∫ IITegrals — Live Integration Battles

Weekly live integration contests for IITians. Tough definite integrals,
integer answers, 90 seconds each, 4 options, one locked pick.

**Format:** Round 1 — unlimited players, 10 questions → top 16.
5-minute break. Round 2 — 10 questions → top 8. 5-minute break.
Round 3 — 5 manipulative questions → podium (top 3). Top 30 gain rating;
losses start only after rank 30.
Leaderboard is shown after every question (reveal phase with answer + solution sketch).

**Scoring:** correct in ≤10s = 100 points; then `max(20, round(100 − (t−10)))`
(so 50s = 60, 90s = 20). Wrong pick or no pick = 0. Ties break by lower total
answer time, then earlier join.

**Ratings (Codeforces-style):** everyone starts at 1200 (Newbie). Rating
delta is **one smooth monotonic curve by final rank** — log-interpolated
(in log(rank)) through anchors, no bands, no jumps (biggest step 16 between
1st and 2nd, then 1–3 per rank):

| Rank | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 12 | 16 | 20 | 24 | 30 | 31 | 40 | 60 | 100 | 200 | 500+ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Δ | +80 | +64 | +52 | +43 | +36 | +30 | +25 | +21 | +14 | +10 | +7 | +5 | +2 | −1 | −8 | −16 | −24 | −32 | −40 |

In between, e.g. 9th +19, 10th +17, 14th +12, 18th +8, 28th +3, 35th −4,
50th −12, 80th −21, 150th −29. Top 30 always gain, rank 31+ always loses
(in a field of 30 or fewer, nobody loses). A small field-strength adjustment
— `clamp(round((avgOpponentRating − playerRating)/25), −10, +10)` using
pre-contest ratings — is added, so beating a stronger field gains more and
losing to one costs less; sign is clamped (rank ≤30 delta ≥ +1, rank >30
delta ≤ −1). Rating floor is **800** (a loss at the floor is softened).
Demo and practice never change rating.
Badges: Newbie <1300 (grey), Pupil 1300+ (green),
Specialist 1500+ (cyan), Expert 1700+ (blue), Candidate Master 1900+ (violet),
Master 2100+ (orange), Grandmaster 2400+ (red).

## How questions stay fresh (and correct)

`lib/questions.js` is a **parametric template engine with 43 families**:
King property/symmetry, Feynman parameter, Beta/Gamma, Wallis, series
expansion, substitution disguises, odd/even, partial fractions, trig
identities, log integrals, Gaussian moments, Dirichlet/Frullani, Chebyshev,
residue-style trig integrals, and more.

For every question slot the engine:

1. Picks a family (varied within a round; Round 3 prefers manipulative-but-easier families).
2. Draws random parameters from a seeded RNG (seed = contest id + start time + randomness).
3. **Numerically verifies** the integral with tanh–sinh (double-exponential)
   quadrature — which handles endpoint singularities (ln x, 1/√x) and infinite
   limits — and rejects/regenerates if the numeric value does not match the
   claimed integer answer.
4. Hashes template + parameters + LaTeX; the hash is stored forever in
   `usedHashes`, so **no question ever repeats** in a later contest.
5. Builds 3 plausible integer distractors, shuffles the 4 options, and stores
   a 1–3 line solution sketch shown only in the reveal phase.

The correct answer is never sent to the browser before the reveal; picks are
validated server-side against phase, eligibility, and one-pick locking.

`engine/question_engine.cpp` is a dependency-free C++17 CLI mirroring the core
families with the same numerical verification, for offline auditing:

```bash
g++ -O2 -std=c++17 -o question_engine engine/question_engine.cpp
./question_engine 42 200   # seed, count -> prints verified questions
```

## Run locally

```bash
node server.js          # http://localhost:3000  (Node >= 18, zero dependencies)
npm test                # 36 checks: generator, scoring, full 20-player contest, ratings
```

State persists to `data/db.json` (users, ratings, contests, used-question
hashes). Passwords are scrypt-hashed; sessions are HttpOnly cookies.

**Admin:** the first registered user is admin (or set `ADMIN_USERNAME`).
Admin creates/schedules contests, can start one in 15 seconds, and can enable
**demo mode** (12s questions, 4s reveals, 8s breaks, optional bot players,
no rating changes) to test the full flow with friends before a real battle.

**Weekly recurrence:** when a rated contest finishes, next week's contest is
auto-created at the same weekday/time with fresh questions. Admin can cancel
any scheduled contest via the API (`POST /api/contests/:id/cancel`).

**Practice mode** (`#/practice`) serves endless solo questions from the same
generator with a 90s timer; it never affects rating or contest question history.

## Deploy on Vercel

The repo is deploy-ready: `api/index.js` is the serverless entry and
`vercel.json` routes everything to it (static files are bundled via
`includeFiles`).

1. Import the project into Vercel (framework preset: Other; no build command).
2. Create a **Vercel Blob** store and connect it to the project — this sets
   `BLOB_READ_WRITE_TOKEN`. With that env var present, the whole app state is
   persisted as one JSON blob (`iitegrals-db.json`) with in-memory cache +
   write-through, so signups/ratings/contests survive serverless restarts.
3. Optionally set `ADMIN_USERNAME` to Ronnie's username so admin rights do not
   depend on signup order. **Important:** sign up with that username first,
   before sharing the link.
4. Deploy, open the site, sign up, create a demo contest with bots to verify,
   then schedule the first real weekly battle.

### Known limitations

- **Blob concurrency:** state is a single JSON blob; two serverless instances
  writing at the exact same moment can overwrite each other (last write wins).
  Fine for a friends-scale weekly contest (one contest at a time, 1s polling);
  if it grows to hundreds of simultaneous players, move state to Postgres/KV.
- Contest timing is server-authoritative and derived from timestamps, so all
  clients stay in sync via 1-second polling — no websockets needed.
- Joining closes when Round 1 starts; latecomers can spectate.
- Demo contests never change ratings.

## Project layout

```
server.js                 auth, contest engine, ratings, API, static hosting
lib/questions.js          43-family parametric question engine + verification
public/                   index.html, app.js (SPA), style.css — KaTeX via CDN, plain-text fallback
api/index.js              Vercel serverless entry
engine/question_engine.cpp  C++17 offline question verifier
tests/test.js             full test suite (node tests/test.js)
data/db.json              local state (created at runtime; not in git)
```
