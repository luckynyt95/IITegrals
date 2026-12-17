import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createStore } from './lib/store.js';
import Landing from './components/Landing.jsx';
import Auth from './components/Auth.jsx';
import Lobby from './components/Lobby.jsx';
import Live from './components/Live.jsx';
import Daily from './components/Daily.jsx';
import Leaderboards from './components/Leaderboards.jsx';
import Practice from './components/Practice.jsx';
import Admin from './components/Admin.jsx';
import { Avatar, CountUp, Spinner, StatPill } from './components/ui.jsx';

/** Last-resort stub so a store construction failure shows UI, not a blank page. */
function stubStore() {
  return {
    mode: 'demo',
    onAuth: (cb) => { cb(null); return () => {}; },
    signUp: async () => { throw new Error('Store unavailable.'); },
    signIn: async () => { throw new Error('Store unavailable.'); },
    signOut: async () => {},
    claimAdminIfNone: async () => false,
    createContest: async () => { throw new Error('Store unavailable.'); },
    listContests: async () => [],
    joinContest: async () => {},
    watchContest: (id, cb) => { cb(null); return () => {}; },
    submitAnswer: async () => {},
    startContest: async () => {},
    advance: async () => {},
    cancelContest: async () => {},
    deleteContest: async () => {},
    getDaily: async () => ({ date: '', questions: [], myScore: 0, leaderboard: [], done: false }),
    submitDaily: async () => ({ score: 0, correct: 0 }),
    getLeaderboards: async () => ({ weekly: [], monthly: [], league: [] }),
    getPracticeQuestion: async () => null,
  };
}

const NAV = [
  { id: 'home', label: 'Home' },
  { id: 'lobby', label: '⚔️ Battles' },
  { id: 'daily', label: 'Daily' },
  { id: 'practice', label: 'Practice' },
  { id: 'leaderboards', label: 'League' },
];
const PROTECTED = new Set(['lobby', 'live', 'daily', 'practice', 'leaderboards', 'admin']);

function initialTheme() {
  if (typeof document !== 'undefined' && document.documentElement.dataset.theme) {
    return document.documentElement.dataset.theme;
  }
  try {
    const saved = localStorage.getItem('iitegrals-theme');
    if (saved === 'dark' || saved === 'light') return saved;
  } catch { /* private mode */ }
  return window.matchMedia?.('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

function ThemeToggle({ theme, onToggle }) {
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      className="theme-toggle"
      onClick={onToggle}
      aria-label={`Switch to ${next} mode`}
      aria-pressed={theme === 'light'}
      title={`Switch to ${next} mode`}
    >
      <svg className="icon-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="4.2" fill="currentColor" stroke="none" />
        <path d="M12 2.5v2.6M12 18.9v2.6M2.5 12h2.6M18.9 12h2.6M5 5l1.8 1.8M17.2 17.2L19 19M19 5l-1.8 1.8M6.8 17.2L5 19" />
      </svg>
      <svg className="icon-moon" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M20.6 14.2A8.8 8.8 0 1 1 9.8 3.4a7.2 7.2 0 1 0 10.8 10.8Z" />
      </svg>
    </button>
  );
}

export default function App() {
  const store = useMemo(() => {
    try {
      return createStore() || stubStore();
    } catch {
      return stubStore();
    }
  }, []);

  const [user, setUser] = useState(undefined); // undefined = auth not resolved yet
  const [route, setRoute] = useState({ view: 'home' });
  const [theme, setTheme] = useState(initialTheme);

  const applyTheme = useCallback((next) => {
    document.documentElement.dataset.theme = next;
    document.documentElement.style.colorScheme = next;
    document.querySelector('meta[name="theme-color"]')
      ?.setAttribute('content', next === 'light' ? '#f3f1ff' : '#070714');
    try { localStorage.setItem('iitegrals-theme', next); } catch { /* private mode */ }
    setTheme(next);
  }, []);

  const toggleTheme = useCallback((event) => {
    const next = theme === 'dark' ? 'light' : 'dark';
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) { applyTheme(next); return; }

    const btn = event?.currentTarget;
    const rect = btn?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2;
    const y = rect ? rect.top + rect.height / 2 : 40;

    if (typeof document.startViewTransition === 'function') {
      const radius = Math.hypot(
        Math.max(x, window.innerWidth - x),
        Math.max(y, window.innerHeight - y),
      );
      const transition = document.startViewTransition(() => applyTheme(next));
      transition.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${radius}px at ${x}px ${y}px)`] },
          { duration: 650, easing: 'ease-in-out', pseudoElement: '::view-transition-new(root)' },
        );
      }).catch(() => {});
      return;
    }

    // Fallback: 0.6s surface cross-fade + full-page gradient sweep.
    const root = document.documentElement;
    root.classList.add('theme-animating');
    const sweep = document.createElement('div');
    sweep.className = 'theme-sweep';
    sweep.setAttribute('aria-hidden', 'true');
    document.body.appendChild(sweep);
    applyTheme(next);
    window.setTimeout(() => { root.classList.remove('theme-animating'); sweep.remove(); }, 800);
  }, [theme, applyTheme]);
  const claimedRef = useRef(false);

  const go = useCallback((view, params = {}) => {
    setRoute({ view, ...params });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    let unsub;
    try {
      unsub = store.onAuth((u) => setUser(u || null));
    } catch {
      setUser(null);
    }
    return () => { try { unsub?.(); } catch { /* noop */ } };
  }, [store]);

  // First signed-in account becomes admin if nobody holds it yet.
  useEffect(() => {
    if (!user || user.isAdmin || claimedRef.current) return;
    claimedRef.current = true;
    Promise.resolve(store.claimAdminIfNone?.()).catch(() => {});
  }, [user, store]);

  // Route guards.
  useEffect(() => {
    if (user === undefined) return;
    if (!user && PROTECTED.has(route.view)) {
      setRoute({ view: 'auth', next: route.view === 'live' ? 'lobby' : route.view });
    } else if (user && route.view === 'auth') {
      setRoute({ view: route.next || 'lobby' });
    }
  }, [user, route.view, route.next]);

  async function signOut() {
    try { await store.signOut?.(); } catch { /* noop */ }
    claimedRef.current = false;
    go('home');
  }

  const view = route.view;
  const navActive = view === 'live' ? 'lobby' : view;

  return (
    <div className="app">
      <div className="arena-bg" aria-hidden="true">
        <span className="blob b1" /><span className="blob b2" /><span className="blob b3" />
        <span className="grid-overlay" />
      </div>

      {store.mode === 'demo' && (
        <div className="demo-banner" role="status">
          🧪 Demo Mode — playing locally vs bots. Accounts and scores stay in this browser.
        </div>
      )}

      <header className="topbar">
        <button className="logo" onClick={() => go('home')} aria-label="IITegrals home">
          <span className="logo-mark" aria-hidden="true">∫</span>
          <span className="logo-text">IIT<b>egrals</b></span>
        </button>

        <nav className="main-nav" aria-label="Main">
          {NAV.map((n) => (
            <button key={n.id} className={navActive === n.id ? 'active' : ''} onClick={() => go(n.id)}>
              {n.label}
            </button>
          ))}
          {user?.isAdmin && (
            <button className={view === 'admin' ? 'active' : ''} onClick={() => go('admin')}>Admin</button>
          )}
        </nav>

        <ThemeToggle theme={theme} onToggle={toggleTheme} />

        <div className="profile-head">
          {user === undefined && <span className="muted small">…</span>}
          {user === null && (
            <button className="btn btn-primary btn-sm" onClick={() => go('auth')}>Sign in</button>
          )}
          {user && (
            <>
              <StatPill icon="⭐" label="XP" value={<CountUp value={user.xp || 0} />} tone="xp" />
              <StatPill icon="🪙" label="coins" value={<CountUp value={user.coins || 0} />} tone="coins" />
              <div className="profile-id">
                <Avatar name={user.name} size={36} />
                <span>
                  <b>{user.name || 'Player'}{user.isAdmin ? ' · admin' : ''}</b>
                  <small>{user.team || ''}</small>
                </span>
              </div>
              <button className="btn btn-ghost btn-sm" onClick={signOut}>Sign out</button>
            </>
          )}
        </div>
      </header>

      {user === undefined && view !== 'home' ? (
        <main className="page"><Spinner /></main>
      ) : (
        <>
          {view === 'home' && <Landing store={store} user={user} go={go} />}
          {view === 'auth' && <Auth store={store} go={go} nextView={route.next} />}
          {view === 'lobby' && user && <Lobby store={store} user={user} go={go} />}
          {view === 'live' && user && (
            <Live store={store} user={user} contestId={route.contestId} go={go} />
          )}
          {view === 'daily' && user && <Daily store={store} user={user} go={go} />}
          {view === 'practice' && user && <Practice store={store} user={user} go={go} />}
          {view === 'leaderboards' && user && <Leaderboards store={store} user={user} go={go} />}
          {view === 'admin' && user && <Admin store={store} user={user} go={go} />}
        </>
      )}

      <footer className="footer">
        <span className="logo-mark small-mark" aria-hidden="true">∫</span>
        <p>
          IITegrals — live integration battles at IIT Bombay.
          Every correct answer scores: 200 base + up to 800 speed bonus = 1,000 max (full bonus within 10 seconds). Wrong = 0.
        </p>
      </footer>
    </div>
  );
}
