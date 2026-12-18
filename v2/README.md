# IITegrals v2

Live integration battles for IIT Bombay — Vedantu WAVE-style synchronous
quiz: same question, same 90-second clock, leaderboard popup after every
question (the question ends as soon as everyone has selected — early
reveal, no waiting out the timer),
elimination cuts (unlimited → top 16 → top 8 → podium), plus a daily
challenge, weekly/monthly XP boards, a hostel team league, and practice.
No rating, no badges.

**Live:** https://ii-tegrals.vercel.app

Design rationale: [DESIGN.md](DESIGN.md).

## Run it (demo mode, zero setup)

```bash
npm install
npm run dev
```

With no Firebase env vars the app runs in **demo mode**: accounts, XP/coins
and contests live in `localStorage`, and live contests run against 24 bots
with shortened timers (question 15s / reveal 6s / break 10s; scoring still
uses real elapsed time, so speed bonuses are generous). Sign up — the first
demo user is admin — join the seeded demo contest, start it, play the full
R1 → R2 → R3 → podium flow. Demo passwords are stored with a trivial hash
(not plaintext, **not secure** — demo only, never reuse a real password).

```bash
npm test        # scoring/ranking unit tests (tests/test-logic.mjs)
npm run build   # production build
```

## Modes & scoring (summary)

- **Live**: R1 10Q unlimited entrants → top 16 → 5-min break → R2 10Q →
  top 8 → break → R3 5Q → podium. 90s/question.
- **Daily**: 10 date-seeded questions (same for everyone), async, daily board.
- **Weekly / monthly XP** leaderboards; **team league** = sum of each
  hostel/team's top-5 members' weekly XP. **Practice**: solo questions.
- **Score**: correct = 200 base + up to 800 speed bonus = 1000 max per
  question (full bonus within 10s, bonus smoothly smaller after, 0 at 90s;
  totals 11s = 990, 50s = 600, 90s = 200). Wrong/none = 0, streak resets,
  streaks add no points. Never negative. Ties: total time → max streak →
  accuracy → join order.
- **Coins**: 1000/700/500/300 (4–8)/150 (9–16)/50 participation.
  XP = score/10 + coins.

## Firebase setup (real multiplayer)

1. [Firebase Console](https://console.firebase.google.com) → **Add project**
   (e.g. `iitegrals`). Analytics optional.
2. **Build → Authentication → Get started → Email/Password → Enable.**
3. **Build → Firestore Database → Create database** (production mode, pick a
   region near India, e.g. `asia-south1`).
4. **Project settings → Your apps → Web (`</>`)** → register app → copy the
   `firebaseConfig` values into `.env.local` (see `.env.example`):
   `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`,
   `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`,
   `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`.
5. Deploy the security rules: Firestore → **Rules** tab → paste
   [`firestore.rules`](firestore.rules) → Publish. (Or with the Firebase CLI:
   `firebase deploy --only firestore:rules`.)
6. `npm run dev` — with the env vars present the store switches to Firebase
   mode automatically (`store.mode === 'firebase'`).

### First run: claim admin

Sign up with your own account first, then use the app's **claim admin**
action (`store.claimAdminIfNone()`). It works exactly once: it creates
`admins/{your uid}` and flips `setup/state.adminClaimed` in the same batch,
which the rules enforce. After that, only admins can create/start/advance
contests. Check the `admins` collection in the console after claiming and
delete any extras if two people raced the claim.

## Deploy (Vercel)

1. Push the repo to GitHub, import it in Vercel (framework preset: Vite;
   build `npm run build`, output `dist`). `vercel.json` already rewrites all
   routes to `index.html` for the SPA.
2. Add the six `VITE_FIREBASE_*` variables in Vercel → Settings →
   Environment Variables (or omit them to deploy the demo).
3. In Firebase Console → Authentication → Settings → **Authorized domains**,
   add your Vercel domain, or sign-in will be blocked.

## Question uniqueness

`src/questions/bank.js` exports `QUESTIONS` (`{id, form, family, difficulty,
latex, plain, answer, options, trick, f, a, b}`). Contest draws skip ids in
the used registry (`usedQuestions/{qid}` in Firestore, `localStorage` in
demo), prefer difficulty 2–3 in R1/R2 and 1–2 in R3, and shuffle option
order per draw. Drawn ids are registered immediately, so a question never
repeats across contests until the bank is exhausted; then oldest-used are
reused and the contest state sets `bankReused: true`. Daily questions are
date-seeded and don't consume the contest pool; practice prefers unused
questions. The contest state never exposes the answer before the reveal
phase (`question` has no `answer`; it appears only in `reveal`).

## Project layout

```
src/lib/scoring.js     pure scoring/ranking/coins/nudges (tested)
src/lib/store.js       createStore() facade: Firebase mode + demo switch
src/lib/demoEngine.js  demo mode engine (bots, localStorage)
src/lib/firebase.js    lazy Firebase bootstrap (dynamic import)
src/questions/bank.js  question bank
src/App.jsx, src/components/, src/styles.css   UI
tests/test-logic.mjs   npm test
firestore.rules        security rules (read the comments inside)
DESIGN.md              scoring, leaderboards, engagement, architecture
```

`index.html` must contain `<div id="root"></div>` and
`<script type="module" src="/src/main.jsx"></script>`.

## Known limitations (honest list)

- **Live Firebase project in use** (Auth + Firestore, asia-south1) behind
  https://ii-tegrals.vercel.app. The full multi-player flow still needs a
  real contest with friends to be battle-tested end to end.
- **The admin's tab drives live contests.** Phase advancement is attempted by
  any client when a timer expires, but rules only let admins write contest
  state — keep the admin tab open during a contest. A Cloud Function
  (scheduled/on-write) is the production fix.
- **Answers ship in the JS bundle** (the question bank is client-side), so a
  determined cheater can inspect them; contest state itself never reveals
  the answer early, and answer docs are create-only. Move the bank
  server-side before prize contests.
- **Player score docs are own-writable** (needed to join); a cheater could
  inflate their own score doc. Same fix as above: server-side scoring.
- **Weekly/monthly XP don't auto-reset in Firebase mode** (demo mode resets
  by period key). Reset `xpWeekly`/`xpMonthly` with a scheduled Cloud
  Function or a manual admin job each week/month.
- **Admin claim race**: rules make the first claim win; two simultaneous
  claims could both pass the pre-check — verify `admins` after claiming.
- Demo mode is single-browser: bots, not people; clearing site data wipes it.
