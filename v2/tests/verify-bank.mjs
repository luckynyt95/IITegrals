// Verification for the IITegrals v2 question bank. No dependencies.
// Run: node tests/verify-bank.mjs
//
// Structural asserts: count, unique ids/forms/latex, options, integer answers,
// difficulty distribution, family coverage.
// Numeric check: EVERY question is integrated with tanh-sinh (double-exponential)
// quadrature and compared with its stated integer answer, tolerance 0.02.
// Finite intervals are split into panels of width <= 0.1 (tanh-sinh on each panel),
// which also tames interior kinks/jumps (floor, absolute value) that land on or
// near panel boundaries. Semi-infinite intervals: tanh-sinh panels out to
// a+60 (resp. b-60), then the tail [a+60, inf) under the substitution
// x = a+60 + t/(1-t), t in [0,1] (dx = dt/(1-t)^2), again tanh-sinh.
// Doubly-infinite intervals are split at 0 into two semi-infinite pieces.

import { QUESTIONS } from '../src/questions/bank.js';

const TOL = 0.02;
let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL', msg); };

// ---------- structural checks ----------
if (QUESTIONS.length < 150) fail(`count ${QUESTIONS.length} < 150`);
const seen = (key) => {
  const s = new Set();
  for (const q of QUESTIONS) {
    if (s.has(q[key])) fail(`duplicate ${key}: ${q[key]} (${q.id})`);
    s.add(q[key]);
  }
  return s;
};
seen('id'); seen('form'); seen('latex');

const families = new Map();
const difficulties = new Map();
for (const q of QUESTIONS) {
  families.set(q.family, (families.get(q.family) || 0) + 1);
  difficulties.set(q.difficulty, (difficulties.get(q.difficulty) || 0) + 1);
  if (!Number.isInteger(q.answer)) fail(`${q.id}: answer not integer: ${q.answer}`);
  if (!Array.isArray(q.options) || q.options.length !== 4) fail(`${q.id}: options not length 4`);
  else {
    if (new Set(q.options).size !== 4) fail(`${q.id}: options not distinct: ${q.options}`);
    if (!q.options.includes(q.answer)) fail(`${q.id}: answer ${q.answer} not in options ${q.options}`);
    if (!q.options.every(Number.isInteger)) fail(`${q.id}: non-integer option in ${q.options}`);
  }
  if (![1, 2, 3].includes(q.difficulty)) fail(`${q.id}: bad difficulty ${q.difficulty}`);
  if (typeof q.f !== 'function') fail(`${q.id}: f is not a function`);
  if (!(q.a < q.b)) fail(`${q.id}: a !< b (${q.a}, ${q.b})`);
  if (!q.latex || !q.plain || !q.trick || !q.form || !q.family) fail(`${q.id}: missing text field`);
}
if (families.size < 25) fail(`only ${families.size} families (< 25)`);
for (const [fam, n] of families) if (n > 12) fail(`family "${fam}" dominates with ${n} (> 12)`);
for (const d of [1, 2, 3]) {
  const n = difficulties.get(d) || 0;
  if (n < QUESTIONS.length * 0.1) fail(`difficulty ${d} underrepresented: ${n}/${QUESTIONS.length}`);
}

// ---------- tanh-sinh quadrature ----------
function tanhSinh(f, a, b, h = 0.05, K = 60) {
  const c = (a + b) / 2, d = (b - a) / 2;
  let s = 0;
  for (let k = -K; k <= K; k++) {
    const t = k * h;
    const sh = Math.sinh(t), ch = Math.cosh(t);
    const u = Math.tanh((Math.PI / 2) * sh);
    const x = c + d * u;
    const w = d * ((Math.PI / 2) * ch) / Math.cosh((Math.PI / 2) * sh) ** 2;
    if (!(w > 1e-17)) continue;
    const v = f(x);
    if (Number.isFinite(v)) s += w * v;
  }
  return s * h;
}

function panels(f, a, b, maxWidth = 1) {
  const n = Math.max(1, Math.ceil(Math.abs(b - a) / maxWidth));
  let s = 0;
  for (let i = 0; i < n; i++) s += tanhSinh(f, a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n);
  return s;
}

const TAIL = 60;
function integrateToInf(f, a) {
  // [a, a+TAIL] by panels, tail via x = a+TAIL + t/(1-t)
  let s = panels(f, a, a + TAIL, 0.5);
  const A = a + TAIL;
  const g = (t) => {
    if (t >= 1) return 0;
    const x = A + t / (1 - t);
    return f(x) / (1 - t) ** 2;
  };
  s += panels(g, 0, 1, 0.25);
  return s;
}
function integrateFromNegInf(f, b) {
  // mirror: substitute x -> -x
  return integrateToInf((t) => f(-t), -b);
}
function integrate(f, a, b) {
  if (a === -Infinity && b === Infinity) return integrateFromNegInf(f, 0) + integrateToInf(f, 0);
  if (b === Infinity) return integrateToInf(f, a);
  if (a === -Infinity) return integrateFromNegInf(f, b);
  return panels(f, a, b, 0.1);
}

// ---------- numeric check of every question ----------
let worst = { id: null, err: 0 };
for (const q of QUESTIONS) {
  let numeric;
  try {
    numeric = integrate(q.f, q.a, q.b);
  } catch (e) {
    fail(`${q.id}: integration threw ${e.message}`);
    continue;
  }
  const err = Math.abs(numeric - q.answer);
  if (err > worst.err) worst = { id: q.id, err };
  if (!Number.isFinite(numeric) || err >= TOL) {
    fail(`${q.id} [${q.form}] numeric=${numeric} answer=${q.answer} err=${err}`);
  }
}

// ---------- summary ----------
console.log(`questions: ${QUESTIONS.length}`);
console.log(`families: ${families.size}`);
for (const [fam, n] of [...families.entries()].sort((x, y) => y[1] - x[1])) {
  console.log(`  ${fam}: ${n}`);
}
console.log('difficulty:', [...difficulties.entries()].sort().map(([d, n]) => `${d}:${n}`).join(' '));
console.log(`worst numeric error: ${worst.err.toExponential(3)} (${worst.id}), tolerance ${TOL}`);

if (failures > 0) {
  console.error(`\n${failures} FAILURE(S)`);
  process.exit(1);
}
console.log('\nALL CHECKS PASSED');
