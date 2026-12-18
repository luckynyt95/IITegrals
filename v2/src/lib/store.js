// Store facade. UI imports ONLY createStore() from here.
//   VITE_FIREBASE_API_KEY (+ project/app id) present -> Firebase mode
//   otherwise                                        -> DEMO mode (bots)
//
// Firebase data model:
//   users/{uid}                 profile + xp/coins/xpWeekly/xpMonthly (+ period keys)
//   admins/{uid}                presence = admin
//   setup/state                 { adminClaimed, adminUid }
//   contests/{id}               state doc: phase, round, questionIndex,
//                               questionStartedAt/questionEndsAt/phaseEndsAt (ms epoch),
//                               currentQuestion snapshot WITHOUT answer,
//                               reveal {answer,trick,fastest,standings}, podium
//   contests/{id}/players/{uid} score/streak/alive/joinOrder/... (see demo shape)
//   contests/{id}/answers/{round}_{questionIndex}_{uid}  {uid,pick,timeMs,...}
//   daily/{date}/scores/{uid}   {name,team,score,timeMs}
//   usedQuestions/{qid}         {usedAt, contestId} — no-repeat registry
//
// KNOWN LIMITATIONS (Firebase mode, best-effort — not tested against a live
// project): phase advancement is driven by a client whose timer expired.
// firestore.rules only let admins write contest state, so the admin's tab
// must stay open during a live contest (any client attempts advance(), only
// the admin's write succeeds). The question bank ships in the JS bundle, so
// answers are technically inspectable by a determined cheater; the contest
// state itself never exposes the answer before reveal. Move advancement +
// scoring to a Cloud Function before running prize contests.
import { hasFirebaseConfig, getFirebase } from './firebase.js';
import { createDemoStore, drawQuestions, TEAMS, todayKey } from './demoEngine.js';
import { QUESTIONS } from '../questions/bank.js';
import { scoreAnswer, rankPlayers, coinsForRank, xpForContest, allEligibleAnswered } from './scoring.js';

export { TEAMS };

const Q_MS = 90_000, REVEAL_MS = 12_000, BREAK_MS = 5 * 60_000;
const ROUND_QS = { 1: 10, 2: 10, 3: 5 };
const ROUND_DIFF = { 1: [2, 3], 2: [2, 3], 3: [1, 2] };
const CUT = { 1: 16, 2: 8 };
const sameVal = (a, b) => String(a) === String(b);
const shuffle = a => { const x = [...a]; for (let i = x.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [x[i], x[j]] = [x[j], x[i]]; } return x; };
const seededRnd = seed => {
  let h = 2166136261;
  for (const c of seed) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
};
const seededShuffle = (arr, rnd) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

export function createStore() {
  return hasFirebaseConfig() ? createFirebaseStore() : createDemoStore();
}

function createFirebaseStore() {
  let fbPromise = null;
  const fb = () => (fbPromise ??= getFirebase());
  let currentUser = null; // {uid,name,email,team,xp,coins,isAdmin}
  const advancing = new Set(); // contestId:phase:round:qIndex in flight (double-advance guard)

  async function loadProfile(uid) {
    const { db, fsMod } = await fb();
    const [userSnap, adminSnap] = await Promise.all([
      fsMod.getDoc(fsMod.doc(db, 'users', uid)),
      fsMod.getDoc(fsMod.doc(db, 'admins', uid)),
    ]);
    const d = userSnap.exists() ? userSnap.data() : {};
    return {
      uid, name: d.name || 'Player', email: d.email || '', team: d.team || TEAMS[0],
      xp: d.xp || 0, coins: d.coins || 0, isAdmin: adminSnap.exists(),
    };
  }

  async function usedIds() {
    const { db, fsMod } = await fb();
    const snap = await fsMod.getDocs(fsMod.collection(db, 'usedQuestions'));
    return snap.docs.map(d => d.id);
  }

  // Draw a round's questions and register them as used (admin write).
  async function drawAndRegister(contestId, round) {
    const { db, fsMod } = await fb();
    const { questions, reused } = drawQuestions(ROUND_QS[round], ROUND_DIFF[round], await usedIds());
    const batch = fsMod.writeBatch(db);
    for (const q of questions)
      batch.set(fsMod.doc(db, 'usedQuestions', q.id), { usedAt: Date.now(), contestId, reused });
    await batch.commit();
    return { questions, reused };
  }

  const questionSnapshot = q => ({
    id: q.id, latex: q.latex, plain: q.plain, options: q.options, family: q.family,
  });

  async function setQuestionPhase(contestId, round, questionIndex, questions) {
    const { db, fsMod } = await fb();
    const now = Date.now();
    await fsMod.updateDoc(fsMod.doc(db, 'contests', contestId), {
      status: 'live', phase: 'question', round, questionIndex,
      roundQuestionIds: questions.map(q => q.id),
      // Options order is per-contest (shuffled at draw). The advancing
      // client re-derives the answer from the bundled bank by id.
      roundOptions: Object.fromEntries(questions.map(q => [q.id, q.options])),
      currentQuestion: questionSnapshot(questions[questionIndex]),
      questionStartedAt: now, questionEndsAt: now + Q_MS, phaseEndsAt: now + Q_MS,
      reveal: null,
    });
  }

  const store = {
    mode: 'firebase',
    teams: TEAMS,

    onAuth(cb) {
      let unsub = () => {};
      fb().then(({ auth, authMod }) => {
        unsub = authMod.onAuthStateChanged(auth, async user => {
          currentUser = user ? await loadProfile(user.uid) : null;
          cb(currentUser);
        });
      }).catch(() => cb(null));
      return () => unsub();
    },

    async signUp({ name, email, password, team }) {
      const { auth, db, authMod, fsMod } = await fb();
      const cred = await authMod.createUserWithEmailAndPassword(auth, email, password);
      await fsMod.setDoc(fsMod.doc(db, 'users', cred.user.uid), {
        name, email, team: team || TEAMS[0], xp: 0, coins: 0,
        xpWeekly: 0, xpMonthly: 0, createdAt: Date.now(),
      });
      currentUser = await loadProfile(cred.user.uid);
      return currentUser;
    },
    async signIn({ email, password }) {
      const { auth, authMod } = await fb();
      const cred = await authMod.signInWithEmailAndPassword(auth, email, password);
      currentUser = await loadProfile(cred.user.uid);
      return currentUser;
    },
    async signOut() {
      const { auth, authMod } = await fb();
      await authMod.signOut(auth); currentUser = null;
    },
    async claimAdminIfNone() {
      if (!currentUser) return false;
      if (currentUser.isAdmin) return true;
      const { db, fsMod } = await fb();
      const setupSnap = await fsMod.getDoc(fsMod.doc(db, 'setup', 'state'));
      if (setupSnap.exists() && setupSnap.data().adminClaimed) return false;
      const batch = fsMod.writeBatch(db);
      batch.set(fsMod.doc(db, 'admins', currentUser.uid), { claimedAt: Date.now() });
      batch.set(fsMod.doc(db, 'setup', 'state'),
        { adminClaimed: true, adminUid: currentUser.uid }, { merge: true });
      await batch.commit(); // rules enforce the same-batch flag flip
      currentUser = { ...currentUser, isAdmin: true };
      return true;
    },

    async createContest({ title, startsAt } = {}) {
      const { db, fsMod } = await fb();
      const ref = await fsMod.addDoc(fsMod.collection(db, 'contests'), {
        title: title || 'IITegrals Live', startsAt: startsAt || Date.now(),
        status: 'lobby', phase: 'lobby', round: 1, questionIndex: 0,
        currentQuestion: null, reveal: null, podium: null, phaseEndsAt: null,
        createdBy: currentUser?.uid || null, createdAt: Date.now(),
      });
      return ref.id;
    },
    async listContests() {
      const { db, fsMod } = await fb();
      const snap = await fsMod.getDocs(
        fsMod.query(fsMod.collection(db, 'contests'), fsMod.orderBy('startsAt', 'desc')));
      const out = [];
      for (const d of snap.docs) {
        const players = await fsMod.getCountFromServer(
          fsMod.collection(db, 'contests', d.id, 'players'));
        out.push({
          id: d.id, title: d.data().title, startsAt: d.data().startsAt,
          status: d.data().status, phase: d.data().phase, demo: !!d.data().demo,
          players: players.data().count,
        });
      }
      return out;
    },
    async joinContest(id) {
      if (!currentUser) throw new Error('Sign in first.');
      const { db, fsMod } = await fb();
      const cSnap = await fsMod.getDoc(fsMod.doc(db, 'contests', id));
      if (!cSnap.exists()) throw new Error('Contest not found.');
      if (cSnap.data().status === 'cancelled') throw new Error('This battle was cancelled.');
      const ref = fsMod.doc(db, 'contests', id, 'players', currentUser.uid);
      const snap = await fsMod.getDoc(ref);
      if (!snap.exists()) {
        await fsMod.setDoc(ref, {
          uid: currentUser.uid, name: currentUser.name, team: currentUser.team,
          score: 0, streak: 0, maxStreak: 0, alive: true, joinOrder: Date.now(),
          totalTimeMs: 0, correctCount: 0, answeredCount: 0,
          answered: false, correct: null, lastGain: 0, awarded: false,
        });
      }
      return id;
    },

    watchContest(id, cb) {
      let contest = null, players = [], myPick = null, stopped = false;
      const emit = () => { if (!stopped && contest) cb(buildState()); };
      const buildState = () => {
        const ranked = rankPlayers(players.map(p => ({
          ...p, accuracy: p.answeredCount ? p.correctCount / p.answeredCount : 0,
        })));
        const byUid = new Map(ranked.map(p => [p.uid, p]));
        return {
          id, title: contest.title, status: contest.status, round: contest.round,
          phase: contest.phase, questionIndex: contest.questionIndex,
          question: (contest.phase === 'question' || contest.phase === 'reveal')
            ? contest.currentQuestion : null,
          questionEndsAt: contest.questionEndsAt || null,
          phaseEndsAt: contest.phaseEndsAt || null,
          breakEndsAt: contest.phase === 'break' ? contest.phaseEndsAt : null,
          players: players.map(p => {
            const r = byUid.get(p.uid);
            return {
              uid: p.uid, name: p.name, team: p.team, score: p.score || 0,
              xp: Math.round((p.score || 0) / 10), streak: p.streak || 0,
              maxStreak: p.maxStreak || 0, rank: r.rank, alive: p.alive !== false,
              answered: !!p.answered, correct: p.correct ?? null,
              lastGain: p.lastGain || 0, totalTimeMs: p.totalTimeMs || 0,
              percentile: r.percentile,
            };
          }).sort((a, b) => a.rank - b.rank),
          reveal: contest.phase === 'reveal' ? contest.reveal : null,
          podium: contest.phase === 'podium' ? contest.podium : null,
          myPick, demo: false, bankReused: !!contest.bankReused,
        };
      };
      let unsubs = [];
      fb().then(({ db, fsMod }) => {
        unsubs.push(fsMod.onSnapshot(fsMod.doc(db, 'contests', id), snap => {
          contest = snap.exists() ? snap.data() : null;
          if (!contest) { cb(null); return; }
          // Reflect my own pick (answers are create-only, one per question).
          if (contest.phase === 'question' && currentUser) {
            fsMod.getDoc(fsMod.doc(db, 'contests', id, 'answers',
              `${contest.round}_${contest.questionIndex}_${currentUser.uid}`))
              .then(a => { const pick = a.exists() ? a.data().pick : null;
                if (pick !== myPick) { myPick = pick; emit(); } })
              .catch(() => {});
          } else if (contest.phase !== 'reveal') myPick = null;
          // Self-award coins/XP once at podium (rules: users write own doc).
          const mine = players.find(p => currentUser && p.uid === currentUser.uid);
          if (contest.phase === 'podium' && mine && !mine.awarded && mine.answeredCount > 0)
            awardSelf(id, mine, players).catch(() => {});
          emit();
        }));
        unsubs.push(fsMod.onSnapshot(
          fsMod.collection(db, 'contests', id, 'players'), snap => {
            players = snap.docs.map(d => d.data()); emit();
          }));
      }).catch(() => cb(null));
      // Timer driver: any client may attempt; only admin writes succeed.
      // Early reveal: as soon as every eligible player has selected an
      // option, advance to reveal (leaderboard popup) without waiting
      // out the 90s — admin tab picks this up within ~1s of last answer.
      const timer = setInterval(() => {
        if (!contest || contest.status === 'cancelled') return;
        if (contest.phase === 'question' &&
            allEligibleAnswered(players, players.filter(p => p.answered).map(p => p.uid))) {
          store.advance(id, { auto: true, early: true }).catch(() => {});
          return;
        }
        if (contest.phaseEndsAt && Date.now() >= contest.phaseEndsAt &&
            contest.phase !== 'podium' && contest.phase !== 'lobby' && contest.phase !== 'cancelled')
          store.advance(id, { auto: true }).catch(() => {});
      }, 1000);
      return () => { stopped = true; clearInterval(timer); unsubs.forEach(u => u()); };

      async function awardSelf(contestId, mine, allPlayers) {
        const { db, fsMod } = await fb();
        const ranked = rankPlayers(allPlayers);
        const meRanked = ranked.find(p => p.uid === mine.uid);
        const coins = coinsForRank(meRanked.rank);
        const xp = xpForContest(mine.score, meRanked.rank);
        const userRef = fsMod.doc(db, 'users', mine.uid);
        const snap = await fsMod.getDoc(userRef);
        const d = snap.data() || {};
        await fsMod.updateDoc(userRef, {
          xp: (d.xp || 0) + xp, coins: (d.coins || 0) + coins,
          xpWeekly: (d.xpWeekly || 0) + xp, xpMonthly: (d.xpMonthly || 0) + xp,
        });
        await fsMod.updateDoc(
          fsMod.doc(db, 'contests', contestId, 'players', mine.uid), { awarded: true });
        currentUser = await loadProfile(mine.uid);
      }
    },

    async submitAnswer(contestId, optionValue) {
      if (!currentUser) throw new Error('Sign in first.');
      const { db, fsMod } = await fb();
      const cSnap = await fsMod.getDoc(fsMod.doc(db, 'contests', contestId));
      const c = cSnap.data();
      if (!c || c.phase !== 'question') return false;
      const answerId = `${c.round}_${c.questionIndex}_${currentUser.uid}`;
      try {
        await fsMod.setDoc(fsMod.doc(db, 'contests', contestId, 'answers', answerId), {
          uid: currentUser.uid, pick: optionValue,
          timeMs: Math.min(Date.now() - c.questionStartedAt, Q_MS),
          round: c.round, questionIndex: c.questionIndex, createdAt: Date.now(),
        });
      } catch { return false; } // already answered (create-only rule) or offline
      await fsMod.updateDoc(
        fsMod.doc(db, 'contests', contestId, 'players', currentUser.uid),
        { answered: true }).catch(() => {});
      // If I was the last eligible player to select, pop the leaderboard
      // now. Non-admin attempts are denied by rules; the admin tab's
      // 1s driver catches the all-answered state instead.
      store.advance(contestId, { auto: true, early: true }).catch(() => {});
      return true;
    },

    async startContest(id) {
      const { db, fsMod } = await fb();
      const snap = await fsMod.getDoc(fsMod.doc(db, 'contests', id));
      if (!snap.exists() || snap.data().phase !== 'lobby' || snap.data().status === 'cancelled') return false;
      const { questions, reused } = await drawAndRegister(id, 1);
      await fsMod.updateDoc(fsMod.doc(db, 'contests', id), { bankReused: reused });
      await setQuestionPhase(id, 1, 0, questions);
      return true;
    },

    // Force (admin) or timer-expired ({auto:true}) phase transition.
    async advance(id, { auto = false, early = false } = {}) {
      const { db, fsMod } = await fb();
      const cRef = fsMod.doc(db, 'contests', id);
      const c = (await fsMod.getDoc(cRef)).data();
      if (!c || c.status === 'cancelled' || c.phase === 'cancelled' || c.phase === 'lobby' || c.phase === 'podium') return false;
      if (auto && !early && (!c.phaseEndsAt || Date.now() < c.phaseEndsAt)) return false;
      if (early && c.phase !== 'question') return false;
      const advanceKey = `${id}:${c.phase}:${c.round}:${c.questionIndex}`;
      if (advancing.has(advanceKey)) return false;
      advancing.add(advanceKey);
      try {
        return await advanceInner();
      } finally {
        advancing.delete(advanceKey);
      }

      async function advanceInner() {
      const now = Date.now();
      const playersSnap = await fsMod.getDocs(fsMod.collection(db, 'contests', id, 'players'));
      const players = playersSnap.docs.map(d => d.data());
      const bankById = new Map(QUESTIONS.map(q => [q.id, q]));

      if (c.phase === 'question') {
        const q = bankById.get(c.currentQuestion.id);
        const ansSnap = await fsMod.getDocs(fsMod.query(
          fsMod.collection(db, 'contests', id, 'answers'),
          fsMod.where('round', '==', c.round),
          fsMod.where('questionIndex', '==', c.questionIndex)));
        const answers = new Map(ansSnap.docs.map(d => [d.data().uid, d.data()]));
        // Early reveal only when truly everyone eligible has selected.
        if (early && !allEligibleAnswered(players, answers)) return false;
        const prevRanks = new Map(rankPlayers(players).map(p => [p.uid, p.rank]));
        const batch = fsMod.writeBatch(db);
        const fastest = [];
        const updated = players.map(p => {
          if (p.alive === false) return p;
          const a = answers.get(p.uid);
          const correct = !!a && q && sameVal(a.pick, q.answer);
          const { points, streak } = scoreAnswer({
            correct, timeMs: a ? a.timeMs : Q_MS, streakBefore: p.streak || 0,
          });
          if (correct) fastest.push({ name: p.name, timeMs: a.timeMs, gain: points });
          const next = {
            ...p, score: (p.score || 0) + points, streak,
            maxStreak: Math.max(p.maxStreak || 0, streak),
            lastGain: points, correct, answered: !!a,
            answeredCount: (p.answeredCount || 0) + (a ? 1 : 0),
            correctCount: (p.correctCount || 0) + (correct ? 1 : 0),
            totalTimeMs: (p.totalTimeMs || 0) + (a ? a.timeMs : Q_MS),
          };
          batch.update(fsMod.doc(db, 'contests', id, 'players', p.uid), next);
          return next;
        });
        fastest.sort((x, y) => x.timeMs - y.timeMs);
        const standings = rankPlayers(updated).map(p => ({
          uid: p.uid, name: p.name, team: p.team, score: p.score, rank: p.rank,
          prevRank: prevRanks.get(p.uid) ?? p.rank,
          streak: p.streak, lastGain: p.lastGain, alive: p.alive !== false,
          percentile: p.percentile,
        }));
        batch.update(cRef, {
          phase: 'reveal', phaseEndsAt: now + REVEAL_MS,
          reveal: { answer: q?.answer ?? null, trick: q?.trick || '', fastest: fastest.slice(0, 5), standings },
        });
        await batch.commit();
        return true;
      }

      if (c.phase === 'reveal') {
        if (c.questionIndex + 1 < ROUND_QS[c.round]) {
          const questions = c.roundQuestionIds.map(qid => ({
            ...bankById.get(qid), options: c.roundOptions?.[qid] || bankById.get(qid)?.options,
          }));
          await resetAnswered(id, players);
          await setQuestionPhase(id, c.round, c.questionIndex + 1, questions);
        } else if (c.round < 3) {
          const ranked = rankPlayers(players.filter(p => p.alive !== false));
          const survivors = new Set(ranked.slice(0, CUT[c.round]).map(p => p.uid));
          const batch = fsMod.writeBatch(db);
          for (const p of players)
            if (!survivors.has(p.uid))
              batch.update(fsMod.doc(db, 'contests', id, 'players', p.uid), { alive: false });
          batch.update(cRef, {
            phase: 'break', round: c.round + 1, questionIndex: 0,
            currentQuestion: null, reveal: null, phaseEndsAt: now + BREAK_MS,
          });
          await batch.commit();
        } else {
          const ranked = rankPlayers(players);
          await fsMod.updateDoc(cRef, {
            phase: 'podium', status: 'finished', phaseEndsAt: null,
            podium: ranked.slice(0, 3).map(p => ({
              uid: p.uid, name: p.name, team: p.team, score: p.score,
              rank: p.rank, coins: coinsForRank(p.rank),
            })),
          });
        }
        return true;
      }

      if (c.phase === 'break') {
        const { questions, reused } = await drawAndRegister(id, c.round);
        await fsMod.updateDoc(cRef, { bankReused: reused });
        await resetAnswered(id, players);
        await setQuestionPhase(id, c.round, 0, questions);
        return true;
      }
      return false;
      }

      async function resetAnswered(contestId, ps) {
        const batch = fsMod.writeBatch(db);
        for (const p of ps)
          batch.update(fsMod.doc(db, 'contests', contestId, 'players', p.uid),
            { answered: false, correct: null, lastGain: 0 });
        await batch.commit();
      }
    },

    async cancelContest(id) {
      const { db, fsMod } = await fb();
      const ref = fsMod.doc(db, 'contests', id);
      const snap = await fsMod.getDoc(ref);
      if (!snap.exists() || snap.data().status === 'finished') return false;
      await fsMod.updateDoc(ref, {
        status: 'cancelled', phase: 'cancelled', cancelledAt: Date.now(),
        phaseEndsAt: null, currentQuestion: null, reveal: null,
      });
      return true;
    },
    async deleteContest(id) {
      const { db, fsMod } = await fb();
      // Deletes the contest doc only; players/answers subcollections are
      // orphaned in Firestore (invisible to the app). Acceptable for a
      // friends' league; recursive delete needs a Cloud Function.
      await fsMod.deleteDoc(fsMod.doc(db, 'contests', id));
      return true;
    },

    async getDaily() {
      const date = todayKey();
      const rnd = seededRnd('daily-' + date);
      const questions = seededShuffle(QUESTIONS, rnd).slice(0, 10).map(q => ({
        id: q.id, latex: q.latex, plain: q.plain, family: q.family,
        options: seededShuffle(q.options ?? [], rnd),
      }));
      const { db, fsMod } = await fb();
      const snap = await fsMod.getDocs(fsMod.collection(db, 'daily', date, 'scores'));
      const leaderboard = snap.docs.map(d => d.data())
        .sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
      const mine = currentUser
        ? snap.docs.find(d => d.id === currentUser.uid)?.data() : null;
      return { date, questions, myScore: mine ? mine.score : null, done: !!mine, leaderboard };
    },
    async submitDaily(answers) {
      const date = todayKey();
      const rnd = seededRnd('daily-' + date);
      const questions = seededShuffle(QUESTIONS, rnd).slice(0, 10);
      const byId = new Map(questions.map(q => [q.id, q]));
      let score = 0, correct = 0, streak = 0, totalTimeMs = 0;
      for (const a of answers) {
        const q = byId.get(a.id); if (!q) continue;
        const isCorrect = sameVal(a.pick, q.answer);
        const r = scoreAnswer({ correct: isCorrect, timeMs: a.timeMs, streakBefore: streak });
        score += r.points; streak = r.streak; totalTimeMs += a.timeMs || 0;
        if (isCorrect) correct++;
      }
      if (currentUser) {
        const { db, fsMod } = await fb();
        const ref = fsMod.doc(db, 'daily', date, 'scores', currentUser.uid);
        const existing = await fsMod.getDoc(ref);
        if (!existing.exists() || score > existing.data().score)
          await fsMod.setDoc(ref, {
            name: currentUser.name, team: currentUser.team, score, timeMs: totalTimeMs,
          });
        if (!existing.exists()) { // XP once per day
          const userRef = fsMod.doc(db, 'users', currentUser.uid);
          const d = (await fsMod.getDoc(userRef)).data() || {};
          const xp = Math.round(score / 10);
          await fsMod.updateDoc(userRef, {
            xp: (d.xp || 0) + xp,
            xpWeekly: (d.xpWeekly || 0) + xp, xpMonthly: (d.xpMonthly || 0) + xp,
          });
        }
      }
      return { score, correct };
    },

    async getLeaderboards() {
      const { db, fsMod } = await fb();
      const snap = await fsMod.getDocs(fsMod.collection(db, 'users'));
      const all = snap.docs.map(d => d.data());
      // NOTE: xpWeekly/xpMonthly are not auto-reset server-side; reset via a
      // scheduled Cloud Function or manual admin job (see README).
      const board = key => [...all].sort((a, b) => (b[key] || 0) - (a[key] || 0))
        .slice(0, 50).map(p => ({ name: p.name, team: p.team, xp: p[key] || 0, coins: p.coins || 0 }));
      const byTeam = new Map();
      for (const p of all) {
        if (!byTeam.has(p.team)) byTeam.set(p.team, []);
        byTeam.get(p.team).push(p);
      }
      const league = [...byTeam.entries()].map(([team, members]) => {
        const top5 = [...members].sort((a, b) => (b.xpWeekly || 0) - (a.xpWeekly || 0)).slice(0, 5);
        return {
          team, members: members.length,
          xp: top5.reduce((s, p) => s + (p.xpWeekly || 0), 0),
          top5: top5.map(p => p.name),
        };
      }).sort((a, b) => b.xp - a.xp);
      return { weekly: board('xpWeekly'), monthly: board('xpMonthly'), league };
    },

    async getPracticeQuestion(excludeIds = []) {
      let used = [];
      try { used = await usedIds(); } catch { /* practice works offline-ish */ }
      const pool = QUESTIONS.filter(q => !excludeIds.includes(q.id));
      const fresh = pool.filter(q => !used.includes(q.id));
      const src = fresh.length ? fresh : pool.length ? pool : QUESTIONS;
      const q = src[Math.floor(Math.random() * src.length)];
      return { ...q, options: shuffle(q.options ?? []) };
    },
  };
  return store;
}
