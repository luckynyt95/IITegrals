// DEMO mode engine: full IITegrals flow with no backend.
// Persistence: localStorage (in-memory shim when unavailable, e.g. Node).
// Opponents are bots; timers are shortened (question 15s / reveal 6s /
// break 10s) but scoring uses the real elapsed timeMs via scoring.js, so
// points are generous in demo (short timers, real elapsed scoring) — intentional.
//
// SECURITY NOTE: demo passwords are stored with a trivial hash purely so
// they are not plaintext in localStorage. This is NOT secure and must never
// be used for real accounts — Firebase mode handles real auth.
import { QUESTIONS } from '../questions/bank.js';
import { scoreAnswer, rankPlayers, coinsForRank, xpForContest, allEligibleAnswered } from './scoring.js';

export const TEAMS = [
  'Hostel 1', 'Hostel 2', 'Hostel 3', 'Hostel 4', 'Hostel 5', 'Hostel 6',
  'Hostel 7', 'Hostel 8', 'Hostel 9', 'Hostel 10', 'Hostel 12', 'Hostel 13',
  'Hostel 14', 'Hostel 15', 'Hostel 16', 'Tansa', 'Type-C', 'Faculty / Staff',
];

const Q_MS = 15_000, REVEAL_MS = 6_000, BREAK_MS = 10_000;
const BOT_COUNT = 24;
const BOT_NAMES = [
  'Aarav S.', 'Vihaan M.', 'Ananya R.', 'Kabir T.', 'Meera K.', 'Arjun P.',
  'Ishita D.', 'Rohan V.', 'Sanya G.', 'Aditya N.', 'Priya L.', 'Kunal B.',
  'Divya H.', 'Nikhil J.', 'Rhea C.', 'Varun A.', 'Tara F.', 'Manav Q.',
  'Kavya W.', 'Dev E.', 'Naina Z.', 'Yash U.', 'Ira O.', 'Sid X.',
];

// ---------- storage ----------
const mem = new Map();
const storage = {
  get(k) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : null; }
    catch { return mem.has(k) ? JSON.parse(mem.get(k)) : null; }
  },
  set(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); }
    catch { mem.set(k, JSON.stringify(v)); }
  },
};
const K = { users: 'iitegrals2.users', session: 'iitegrals2.session',
  contests: 'iitegrals2.contests', used: 'iitegrals2.usedIds',
  daily: 'iitegrals2.daily', leagueBots: 'iitegrals2.leagueBots', seeded: 'iitegrals2.seeded' };

// ---------- helpers ----------
const uid = () => 'u_' + Math.random().toString(36).slice(2, 10);
const shuffle = (arr, rnd = Math.random) => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const sameVal = (a, b) => String(a) === String(b);
function hashPw(pw) { // demo only — see header
  let h = 5381; const s = 'iitegrals-demo::' + pw;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0;
  return 'demo$' + h.toString(36);
}
function seededRnd(seedStr) {
  let h = 2166136261;
  for (const c of seedStr) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return (h >>> 0) / 4294967296; };
}
export const todayKey = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
function weekKey(d = new Date()) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3);
  const firstThu = new Date(Date.UTC(t.getUTCFullYear(), 0, 4));
  const fday = (firstThu.getUTCDay() + 6) % 7; firstThu.setUTCDate(firstThu.getUTCDate() - fday + 3);
  return `${t.getUTCFullYear()}-W${String(1 + Math.round((t - firstThu) / 6048e5)).padStart(2, '0')}`;
}
const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

// Fallback so demo is playable even before/without a question bank.
// Only used when QUESTIONS is empty; real bank always wins.
function fallbackBank() {
  return Array.from({ length: 60 }, (_, i) => {
    const n = (i % 5) + 1, a = i % 3, b = a + 2;
    const val = (b ** (n + 1) - a ** (n + 1)) / (n + 1);
    const opts = [val, val + 1, val * 2, Math.max(0, val - 1)];
    return { id: `fallback-${i}`, form: 'definite', family: 'power', difficulty: (i % 3) + 1,
      latex: `\\int_{${a}}^{${b}} x^{${n}}\\,dx`, plain: `∫[${a} to ${b}] x^${n} dx`,
      answer: val, options: [...new Set(opts)], trick: 'Power rule: ∫xⁿ = xⁿ⁺¹/(n+1).', f: `x^${n}`, a, b };
  });
}
const bank = () => (Array.isArray(QUESTIONS) && QUESTIONS.length ? QUESTIONS : fallbackBank());

/**
 * Draw `count` questions, preferring `difficulties`, skipping usedIds.
 * If the unused pool runs dry, reuse oldest-used first and flag reused.
 * Options are shuffled per draw; correct value kept in `answer`.
 */
export function drawQuestions(count, difficulties, usedIds, rnd = Math.random) {
  const all = bank();
  const unused = all.filter(q => !usedIds.includes(q.id));
  const preferred = shuffle(unused.filter(q => difficulties.includes(q.difficulty)), rnd);
  const rest = shuffle(unused.filter(q => !difficulties.includes(q.difficulty)), rnd);
  let picked = [...preferred, ...rest].slice(0, count);
  let reused = false;
  if (picked.length < count) {
    reused = true;
    const byId = new Map(all.map(q => [q.id, q]));
    const oldestFirst = usedIds.map(id => byId.get(id)).filter(Boolean)
      .filter(q => !picked.some(p => p.id === q.id));
    picked = [...picked, ...oldestFirst].slice(0, count);
    // Bank smaller than one round: repeat within the round as last resort.
    while (picked.length < count && all.length) picked.push(all[picked.length % all.length]);
  }
  return {
    reused,
    questions: picked.map(q => ({ ...q, options: shuffle(q.options ?? [], rnd), reused })),
  };
}

const publicQuestion = q => q ? {
  id: q.id, latex: q.latex, plain: q.plain, options: q.options, family: q.family,
} : null;

// ---------- store ----------
export function createDemoStore() {
  let authListeners = new Set();
  const loadUsers = () => storage.get(K.users) || [];
  const saveUsers = u => storage.set(K.users, u);
  const loadContests = () => storage.get(K.contests) || [];
  const saveContests = c => storage.set(K.contests, c);
  const me = () => {
    const sid = storage.get(K.session);
    return loadUsers().find(u => u.uid === sid) || null;
  };
  const publicUser = u => u ? {
    uid: u.uid, name: u.name, email: u.email, team: u.team,
    xp: u.xp || 0, coins: u.coins || 0, isAdmin: !!u.isAdmin,
  } : null;
  const notifyAuth = () => { const u = publicUser(me()); authListeners.forEach(cb => cb(u)); };

  function touchPeriods(u) {
    const wk = weekKey(), mk = monthKey();
    if (u.weekKey !== wk) { u.weekKey = wk; u.xpWeekly = 0; }
    if (u.monthKey !== mk) { u.monthKey = mk; u.xpMonthly = 0; }
    return u;
  }
  function awardXpCoins(userUid, xp, coins) {
    const users = loadUsers();
    const u = users.find(x => x.uid === userUid);
    if (!u) return;
    touchPeriods(u);
    u.xp = (u.xp || 0) + xp; u.coins = (u.coins || 0) + coins;
    u.xpWeekly = (u.xpWeekly || 0) + xp; u.xpMonthly = (u.xpMonthly || 0) + xp;
    saveUsers(users); notifyAuth();
  }

  // ----- bots / league seed -----
  function leagueBots() {
    let bots = storage.get(K.leagueBots);
    if (!bots) {
      const rnd = seededRnd('league-v1');
      bots = BOT_NAMES.concat(['Zoya R.', 'Om P.', 'Anvi S.', 'Rudra I.', 'Myra D.', 'Ayaan K.'])
        .map((name, i) => ({
          uid: 'bot_' + i, name, team: TEAMS[i % TEAMS.length],
          xpWeekly: Math.round(200 + rnd() * 2800),
          xpMonthly: Math.round(800 + rnd() * 9000),
          coins: Math.round(rnd() * 4000),
        }));
      storage.set(K.leagueBots, bots);
    }
    return bots;
  }
  function contestBots() {
    const rnd = Math.random;
    return shuffle(BOT_NAMES).slice(0, BOT_COUNT).map((name, i) => ({
      uid: 'bot_' + uid(), name, team: TEAMS[Math.floor(rnd() * TEAMS.length)],
      isBot: true, skill: 0.35 + rnd() * 0.55, // P(correct) before difficulty
      score: 0, streak: 0, maxStreak: 0, alive: true, joinOrder: i + 1,
      totalTimeMs: 0, correctCount: 0, answeredCount: 0,
      answered: false, correct: null, lastGain: 0,
    }));
  }

  // ----- contest engine -----
  const ROUND_QS = { 1: 10, 2: 10, 3: 5 };
  const ROUND_DIFF = { 1: [2, 3], 2: [2, 3], 3: [1, 2] };
  const CUT = { 1: 16, 2: 8 }; // survivors after R1 / R2

  function startQuestion(c, now) {
    const q = c.roundQuestions[c.questionIndex];
    c.phase = 'question'; c.current = q; c.reveal = null;
    c.questionStartedAt = now; c.questionEndsAt = now + Q_MS; c.phaseEndsAt = c.questionEndsAt;
    c.answers = {};
    // Plan bot answers: skill vs difficulty, response time skews fast for skilled bots.
    c.botPlan = {};
    for (const p of c.players) {
      p.answered = false; p.correct = null; p.lastGain = 0;
      if (!p.isBot || !p.alive) continue;
      const pCorrect = Math.min(0.95, Math.max(0.08,
        p.skill - 0.12 * ((q.difficulty || 2) - 2)));
      const correct = Math.random() < pCorrect;
      const wrongOpts = (q.options || []).filter(o => !sameVal(o, q.answer));
      const pick = correct || !wrongOpts.length ? q.answer
        : wrongOpts[Math.floor(Math.random() * wrongOpts.length)];
      const atMs = Math.round(2500 + Math.pow(Math.random(), 1.6) * (Q_MS - 3500) * (1.15 - p.skill * 0.5));
      c.botPlan[p.uid] = { pick, atMs: Math.min(atMs, Q_MS - 500) };
    }
  }

  function revealQuestion(c, now) {
    if (c.phase !== 'question') return; // double-advance guard
    const q = c.current;
    const prevRanks = new Map(rankedPlayers(c).map(p => [p.uid, p.rank]));
    const fastest = [];
    for (const p of c.players) {
      if (!p.alive) { p.correct = null; p.lastGain = 0; continue; }
      const a = c.answers[p.uid];
      const correct = !!a && sameVal(a.pick, q.answer);
      const { points, streak } = scoreAnswer({
        correct, timeMs: a ? a.timeMs : Q_MS, streakBefore: p.streak,
      });
      p.score += points; p.streak = streak;
      p.maxStreak = Math.max(p.maxStreak, streak);
      p.lastGain = points; p.correct = correct;
      if (a) { p.answeredCount++; p.totalTimeMs += a.timeMs; }
      else p.totalTimeMs += Q_MS;
      if (correct) { p.correctCount++; fastest.push({ name: p.name, timeMs: a.timeMs, gain: points }); }
    }
    fastest.sort((x, y) => x.timeMs - y.timeMs);
    c.phase = 'reveal'; c.phaseEndsAt = now + REVEAL_MS;
    c.reveal = {
      answer: q.answer, trick: q.trick || '', fastest: fastest.slice(0, 5),
      standings: rankedPlayers(c).map(p => ({
        uid: p.uid, name: p.name, team: p.team, score: p.score, rank: p.rank,
        prevRank: prevRanks.get(p.uid) ?? p.rank,
        streak: p.streak, lastGain: p.lastGain, alive: p.alive, percentile: p.percentile,
      })),
    };
  }

  function rankedPlayers(c) {
    return rankPlayers(c.players.map(p => ({
      ...p,
      accuracy: p.answeredCount ? p.correctCount / p.answeredCount : 0,
    })));
  }

  function drawRound(c, round) {
    const used = storage.get(K.used) || [];
    const { questions, reused } = drawQuestions(ROUND_QS[round], ROUND_DIFF[round], used);
    c.roundQuestions = questions; c.bankReused = !!reused;
    const newUsed = [...used];
    for (const q of questions) if (!newUsed.includes(q.id)) newUsed.push(q.id);
    storage.set(K.used, newUsed);
  }

  function finishContest(c, now) {
    c.phase = 'podium'; c.status = 'finished'; c.phaseEndsAt = null;
    c.podium = rankedPlayers(c).slice(0, 3).map(p => ({
      uid: p.uid, name: p.name, team: p.team, score: p.score, rank: p.rank,
      coins: coinsForRank(p.rank),
    }));
    if (!c.awarded) {
      c.awarded = true;
      const user = me();
      const mine = rankedPlayers(c).find(p => user && p.uid === user.uid);
      if (mine && mine.answeredCount > 0) {
        awardXpCoins(user.uid, xpForContest(mine.score, mine.rank), coinsForRank(mine.rank));
      }
    }
  }

  // Advance phases whose timers expired; apply due bot answers.
  // Returns true if anything changed.
  function tick(c, now = Date.now()) {
    if (c.status === 'cancelled' || c.phase === 'cancelled') return false;
    let changed = false;
    if (c.phase === 'question') {
      const elapsed = now - c.questionStartedAt;
      for (const [botUid, plan] of Object.entries(c.botPlan || {})) {
        if (plan.atMs <= elapsed && !c.answers[botUid]) {
          c.answers[botUid] = { pick: plan.pick, timeMs: plan.atMs };
          const p = c.players.find(x => x.uid === botUid);
          if (p) p.answered = true;
          changed = true;
        }
      }
    }
    // Early reveal: everyone eligible has selected -> leaderboard pops
    // up now, no waiting out the question timer.
    if (c.phase === 'question' && allEligibleAnswered(c.players, c.answers)) {
      revealQuestion(c, now);
      changed = true;
    }
    let guard = 0;
    while (c.phaseEndsAt && now >= c.phaseEndsAt && guard++ < 10) {
      changed = true;
      if (c.phase === 'question') revealQuestion(c, now);
      else if (c.phase === 'reveal') {
        if (c.questionIndex + 1 < ROUND_QS[c.round]) {
          c.questionIndex++; startQuestion(c, now);
        } else if (c.round < 3) {
          // Elimination cut, then break, then next round.
          // Cut among ALIVE players only — eliminated scores are frozen and
          // must not eat survivor slots.
          const ranked = rankPlayers(c.players.filter(p => p.alive));
          const survivors = new Set(ranked.slice(0, CUT[c.round]).map(p => p.uid));
          c.players.forEach(p => { if (!survivors.has(p.uid)) p.alive = false; });
          c.round++; c.questionIndex = 0;
          drawRound(c, c.round);
          c.phase = 'break'; c.current = null; c.reveal = null;
          c.breakEndsAt = now + BREAK_MS; c.phaseEndsAt = c.breakEndsAt;
        } else finishContest(c, now);
      } else if (c.phase === 'break') startQuestion(c, now);
      else break;
    }
    return changed;
  }

  function contestState(c) {
    const user = me();
    const ranked = rankedPlayers(c);
    const byUid = new Map(ranked.map(p => [p.uid, p]));
    return {
      id: c.id, title: c.title, status: c.status, round: c.round, phase: c.phase,
      questionIndex: c.questionIndex,
      question: c.phase === 'question' || c.phase === 'reveal' ? publicQuestion(c.current) : null,
      questionEndsAt: c.questionEndsAt || null,
      phaseEndsAt: c.phaseEndsAt || null,
      breakEndsAt: c.phase === 'break' ? c.breakEndsAt : null,
      players: c.players.map(p => {
        const r = byUid.get(p.uid);
        return {
          uid: p.uid, name: p.name, team: p.team, score: p.score,
          xp: Math.round(p.score / 10), streak: p.streak, maxStreak: p.maxStreak,
          rank: r.rank, alive: p.alive, answered: !!p.answered,
          correct: p.correct, lastGain: p.lastGain, totalTimeMs: p.totalTimeMs,
          percentile: r.percentile,
        };
      }).sort((a, b) => a.rank - b.rank),
      reveal: c.phase === 'reveal' ? c.reveal : null,
      podium: c.phase === 'podium' ? c.podium : null,
      myPick: user && c.answers && c.answers[user.uid] ? c.answers[user.uid].pick : null,
      demo: true, bankReused: !!c.bankReused,
    };
  }

  function seedDemoContest() {
    const contests = loadContests();
    if (!contests.length && !storage.get(K.seeded)) {
      storage.set(K.seeded, true);
      contests.push({
        id: 'demo-' + uid(), title: 'Friday Night Integrals (Demo)',
        startsAt: Date.now() + 5 * 60_000, status: 'lobby', demo: true,
        round: 1, phase: 'lobby', questionIndex: 0, players: contestBots(),
        answers: {}, reveal: null, podium: null, current: null, phaseEndsAt: null,
      });
      saveContests(contests);
    }
    return loadContests();
  }

  // ----- public API -----
  return {
    mode: 'demo',
    teams: TEAMS,

    onAuth(cb) { authListeners.add(cb); cb(publicUser(me())); return () => authListeners.delete(cb); },

    async signUp({ name, email, password, team }) {
      const users = loadUsers();
      if (users.some(u => u.email.toLowerCase() === String(email).toLowerCase()))
        throw new Error('An account with this email already exists. Sign in instead.');
      const u = touchPeriods({
        uid: uid(), name, email, team: team || TEAMS[0], passHash: hashPw(password),
        xp: 0, coins: 0, xpWeekly: 0, xpMonthly: 0,
        isAdmin: users.length === 0, // first demo user is admin for testing
        createdAt: Date.now(),
      });
      users.push(u); saveUsers(users);
      storage.set(K.session, u.uid); notifyAuth();
      return publicUser(u);
    },
    async signIn({ email, password }) {
      const u = loadUsers().find(x => x.email.toLowerCase() === String(email).toLowerCase());
      if (!u || u.passHash !== hashPw(password)) throw new Error('Wrong email or password.');
      storage.set(K.session, u.uid); notifyAuth();
      return publicUser(u);
    },
    async signOut() { storage.set(K.session, null); notifyAuth(); },
    async claimAdminIfNone() {
      const user = me(); if (!user) return false;
      if (user.isAdmin) return true;
      const users = loadUsers();
      if (users.some(u => u.isAdmin)) return false;
      users.find(u => u.uid === user.uid).isAdmin = true;
      saveUsers(users); notifyAuth(); return true;
    },

    async createContest({ title, startsAt } = {}) {
      const contests = loadContests();
      const c = {
        id: 'demo-' + uid(), title: title || 'IITegrals Live',
        startsAt: startsAt || Date.now(), status: 'lobby', demo: true,
        round: 1, phase: 'lobby', questionIndex: 0, players: contestBots(),
        answers: {}, reveal: null, podium: null, current: null, phaseEndsAt: null,
      };
      contests.unshift(c); saveContests(contests);
      return c.id;
    },
    async listContests() {
      return seedDemoContest().map(c => ({
        id: c.id, title: c.title, startsAt: c.startsAt, status: c.status,
        phase: c.phase, demo: !!c.demo, players: c.players.length,
      }));
    },
    async joinContest(id) {
      const user = me(); if (!user) throw new Error('Sign in first.');
      const contests = loadContests();
      const c = contests.find(x => x.id === id);
      if (!c) throw new Error('Contest not found.');
      if (c.status === 'cancelled') throw new Error('This battle was cancelled.');
      if (!c.players.some(p => p.uid === user.uid)) {
        c.players.push({
          uid: user.uid, name: user.name, team: user.team, isBot: false,
          score: 0, streak: 0, maxStreak: 0, alive: true,
          joinOrder: c.players.length + 1, totalTimeMs: 0,
          correctCount: 0, answeredCount: 0, answered: false, correct: null, lastGain: 0,
        });
        saveContests(contests);
      }
      return id;
    },
    watchContest(id, cb) {
      let lastJson = '';
      const emit = () => {
        const contests = loadContests();
        const c = contests.find(x => x.id === id);
        if (!c) { cb(null); return; }
        if (tick(c)) saveContests(contests);
        const state = contestState(c);
        const json = JSON.stringify(state);
        if (json !== lastJson) { lastJson = json; cb(state); }
      };
      emit();
      const timer = setInterval(emit, 250);
      return () => clearInterval(timer);
    },
    async submitAnswer(contestId, optionValue) {
      const user = me(); if (!user) throw new Error('Sign in first.');
      const contests = loadContests();
      const c = contests.find(x => x.id === contestId);
      if (!c || c.phase !== 'question') return false;
      const p = c.players.find(x => x.uid === user.uid);
      if (!p || !p.alive || c.answers[user.uid]) return false;
      c.answers[user.uid] = {
        pick: optionValue,
        timeMs: Math.min(Date.now() - c.questionStartedAt, Q_MS),
      };
      p.answered = true;
      tick(c); // last answer in -> early reveal + leaderboard popup
      saveContests(contests);
      return true;
    },
    async startContest(id) {
      const contests = loadContests();
      const c = contests.find(x => x.id === id);
      if (!c || c.phase !== 'lobby' || c.status === 'cancelled') return false;
      c.status = 'live'; c.round = 1; c.questionIndex = 0;
      drawRound(c, 1);
      startQuestion(c, Date.now());
      saveContests(contests);
      return true;
    },
    async advance(id) { // force next phase (admin skip / timer expiry)
      const contests = loadContests();
      const c = contests.find(x => x.id === id);
      if (!c || !c.phaseEndsAt || c.status === 'cancelled') return false;
      c.phaseEndsAt = Date.now() - 1;
      tick(c);
      saveContests(contests);
      return true;
    },
    async cancelContest(id) {
      const contests = loadContests();
      const c = contests.find(x => x.id === id);
      if (!c || c.status === 'finished') return false;
      c.status = 'cancelled'; c.phase = 'cancelled'; c.cancelledAt = Date.now();
      c.phaseEndsAt = null; c.current = null; c.reveal = null;
      saveContests(contests);
      return true;
    },
    async deleteContest(id) {
      const contests = loadContests().filter(x => x.id !== id);
      storage.set(K.seeded, true); // don't resurrect the seed demo contest
      saveContests(contests);
      return true;
    },

    async getDaily() {
      const date = todayKey();
      const rnd = seededRnd('daily-' + date);
      const questions = shuffle(bank(), rnd).slice(0, 10)
        .map(q => ({ ...publicQuestion(q), options: shuffle(q.options ?? [], rnd) }));
      const daily = storage.get(K.daily) || {};
      const user = me();
      const mine = user ? daily[date]?.[user.uid] : null;
      return {
        date, questions,
        myScore: mine ? mine.score : null,
        done: !!mine,
        leaderboard: dailyLeaderboard(date, daily),
      };
    },
    async submitDaily(answers) {
      const date = todayKey();
      const rnd = seededRnd('daily-' + date);
      const questions = shuffle(bank(), rnd).slice(0, 10);
      const byId = new Map(questions.map(q => [q.id, q]));
      let score = 0, correct = 0, streak = 0, totalTimeMs = 0;
      for (const a of answers) {
        const q = byId.get(a.id); if (!q) continue;
        const isCorrect = sameVal(a.pick, q.answer);
        const r = scoreAnswer({ correct: isCorrect, timeMs: a.timeMs, streakBefore: streak });
        score += r.points; streak = r.streak; totalTimeMs += a.timeMs || 0;
        if (isCorrect) correct++;
      }
      const user = me();
      if (user) {
        const daily = storage.get(K.daily) || {};
        daily[date] = daily[date] || {};
        const first = !daily[date][user.uid];
        if (first || score > daily[date][user.uid].score) {
          daily[date][user.uid] = { name: user.name, team: user.team, score, timeMs: totalTimeMs };
          storage.set(K.daily, daily);
        }
        if (first) awardXpCoins(user.uid, Math.round(score / 10), 0);
      }
      return { score, correct };
    },

    async getLeaderboards() {
      const humans = loadUsers().map(u => { touchPeriods(u); return u; });
      saveUsers(humans);
      const all = [...humans.map(u => ({
        name: u.name, team: u.team, xpWeekly: u.xpWeekly || 0,
        xpMonthly: u.xpMonthly || 0, coins: u.coins || 0,
      })), ...leagueBots()];
      const board = key => [...all].sort((a, b) => b[key] - a[key]).slice(0, 50)
        .map(p => ({ name: p.name, team: p.team, xp: p[key], coins: p.coins }));
      const byTeam = new Map();
      for (const p of all) {
        if (!byTeam.has(p.team)) byTeam.set(p.team, []);
        byTeam.get(p.team).push(p);
      }
      const league = [...byTeam.entries()].map(([team, members]) => {
        const top5 = [...members].sort((a, b) => b.xpWeekly - a.xpWeekly).slice(0, 5);
        return {
          team, members: members.length,
          xp: top5.reduce((s, p) => s + p.xpWeekly, 0), // VSPL-style: top-5 sum
          top5: top5.map(p => p.name),
        };
      }).sort((a, b) => b.xp - a.xp);
      return { weekly: board('xpWeekly'), monthly: board('xpMonthly'), league };
    },

    async getPracticeQuestion(excludeIds = []) {
      const used = storage.get(K.used) || [];
      const pool = bank().filter(q => !excludeIds.includes(q.id));
      const fresh = pool.filter(q => !used.includes(q.id));
      const src = fresh.length ? fresh : pool.length ? pool : bank();
      const q = src[Math.floor(Math.random() * src.length)];
      return { ...q, options: shuffle(q.options ?? []) }; // full entry incl. answer/trick
    },
  };

  function dailyLeaderboard(date, daily) {
    const rnd = seededRnd('daily-bots-' + date);
    const bots = shuffle(BOT_NAMES, seededRnd('daily-names-' + date)).slice(0, 20)
      .map((name, i) => ({
        name, team: TEAMS[Math.floor(rnd() * TEAMS.length)],
        score: Math.round(2500 + rnd() * 6500),
        timeMs: Math.round(120_000 + rnd() * 500_000),
      }));
    const humans = Object.values(daily[date] || {});
    return [...bots, ...humans].sort((a, b) => b.score - a.score || a.timeMs - b.timeMs);
  }
}
