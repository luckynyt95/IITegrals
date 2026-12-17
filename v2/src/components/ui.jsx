import React, { useEffect, useState } from 'react';

// Must match the store's TEAMS list exactly (league grouping is by string).
export const TEAMS = [
  'Hostel 1', 'Hostel 2', 'Hostel 3', 'Hostel 4', 'Hostel 5', 'Hostel 6',
  'Hostel 7', 'Hostel 8', 'Hostel 9', 'Hostel 10', 'Hostel 12', 'Hostel 13',
  'Hostel 14', 'Hostel 15', 'Hostel 16', 'Tansa', 'Type-C', 'Faculty / Staff',
];

export const fmt = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.round(v).toLocaleString('en-IN') : '0';
};

export const initials = (name) =>
  String(name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?';

const HUES = [262, 322, 190, 36, 152, 210, 0, 96];
export const hueFor = (seed) => {
  const s = String(seed || 'x');
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return HUES[h % HUES.length];
};

export function Avatar({ name, size = 38 }) {
  const hue = hueFor(name);
  return (
    <span
      className="avatar"
      style={{
        width: size, height: size, fontSize: size * 0.38,
        background: `linear-gradient(135deg,hsl(${hue} 85% 58%),hsl(${(hue + 60) % 360} 85% 46%))`,
      }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/** Re-render clock. intervalMs small only where a countdown is visible. */
export function useNow(intervalMs = 250, active = true) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return undefined;
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, active]);
  return now;
}

export function countdownText(ms) {
  if (!Number.isFinite(ms)) return '--:--';
  const s = Math.max(0, Math.ceil(ms / 1000));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m ${String(sec).padStart(2, '0')}s`;
  return `${m}:${String(sec).padStart(2, '0')}`;
}

export function whenText(ts) {
  const t = Number(ts);
  if (!Number.isFinite(t) || t <= 0) return 'Time TBA';
  return new Date(t).toLocaleString('en-IN', {
    weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit',
  });
}

/** Circular countdown ring synced to an epoch-ms deadline. */
export function TimerRing({ endsAt, totalMs = 90000, size = 92 }) {
  const now = useNow(100, !!endsAt);
  const left = endsAt ? Math.max(0, endsAt - now) : 0;
  const frac = totalMs > 0 ? Math.min(1, left / totalMs) : 0;
  const r = (size - 10) / 2;
  const c = 2 * Math.PI * r;
  const danger = left <= 10000 && left > 0;
  return (
    <div className={`timer-ring${danger ? ' danger' : ''}`} style={{ width: size, height: size }} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds left`}>
      <svg width={size} height={size}>
        <defs>
          <linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#22d3ee" />
            <stop offset="55%" stopColor="#8b5cf6" />
            <stop offset="100%" stopColor="#ec4899" />
          </linearGradient>
        </defs>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" />
        <circle
          cx={size / 2} cy={size / 2} r={r} className="ring-fill"
          strokeDasharray={c} strokeDashoffset={c * (1 - frac)}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-center">
        <strong>{Math.ceil(left / 1000)}</strong>
        <small>sec</small>
      </div>
    </div>
  );
}

export function StreakFlame({ streak }) {
  const s = Number(streak) || 0;
  if (s < 2) return null;
  return (
    <span className={`streak${s >= 5 ? ' hot' : ''}`} title={`${s} correct in a row`}>
      <span className="flame" aria-hidden="true">🔥</span>
      <b>×{s}</b>
      <small>streak</small>
    </span>
  );
}

export function StatPill({ icon, label, value, tone = '' }) {
  return (
    <span className={`stat-pill ${tone}`}>
      <span aria-hidden="true">{icon}</span>
      <b>{value}</b>
      <small>{label}</small>
    </span>
  );
}

export function Empty({ icon = '∫', title, children }) {
  return (
    <div className="empty card">
      <div className="empty-icon" aria-hidden="true">{icon}</div>
      <h3>{title}</h3>
      {children && <p>{children}</p>}
    </div>
  );
}

export function Spinner({ label = 'Loading the arena…' }) {
  return (
    <div className="spinner-wrap" role="status">
      <div className="spinner" aria-hidden="true">∫</div>
      <p>{label}</p>
    </div>
  );
}

export function ErrorNote({ error }) {
  if (!error) return null;
  const msg = typeof error === 'string' ? error : error?.message || 'Something went wrong. Try again.';
  return <div className="error-note" role="alert">{msg}</div>;
}

/** Animated number that counts toward its target (XP / coins / score). */
export function CountUp({ value, duration = 700 }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(target);
  useEffect(() => {
    const from = shown;
    if (from === target) return undefined;
    const start = performance.now();
    let raf;
    const tick = (t) => {
      const p = Math.min(1, (t - start) / duration);
      setShown(Math.round(from + (target - from) * (1 - (1 - p) ** 3)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, duration]);
  return <>{fmt(shown)}</>;
}
