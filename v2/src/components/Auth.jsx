import React, { useState } from 'react';
import { ErrorNote, TEAMS } from './ui.jsx';

export default function Auth({ store, go, nextView }) {
  const [mode, setMode] = useState('signup');
  const [form, setForm] = useState({ name: '', email: '', password: '', team: TEAMS[0] });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));

  async function submit(e) {
    e.preventDefault();
    setError(null);
    if (mode === 'signup' && !form.name.trim()) return setError('Tell us your name — it goes on the leaderboard.');
    if (!/^\S+@\S+\.\S+$/.test(form.email.trim())) return setError('That email looks off.');
    if (form.password.length < 6) return setError('Password needs at least 6 characters.');
    setBusy(true);
    try {
      if (mode === 'signup') {
        await store.signUp({ name: form.name.trim(), email: form.email.trim(), password: form.password, team: form.team });
      } else {
        await store.signIn({ email: form.email.trim(), password: form.password });
      }
      go(nextView || 'lobby');
    } catch (err) {
      setError(err);
    } finally {
      setBusy(false);
    }
    return undefined;
  }

  return (
    <main className="page narrow">
      <div className="auth-card card">
        <div className="auth-mark" aria-hidden="true">∫</div>
        <h1>{mode === 'signup' ? 'Join the arena' : 'Welcome back'}</h1>
        <p className="muted">
          {mode === 'signup'
            ? 'Pick your hostel — every point you score lifts your team in the league.'
            : 'Your streak missed you. Sign in and get back in.'}
        </p>

        <div className="tabs" role="tablist" aria-label="Auth mode">
          <button role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(null); }}>Sign up</button>
          <button role="tab" aria-selected={mode === 'signin'} className={mode === 'signin' ? 'active' : ''} onClick={() => { setMode('signin'); setError(null); }}>Sign in</button>
        </div>

        <form onSubmit={submit} className="form">
          {mode === 'signup' && (
            <>
              <label>
                Your name
                <input value={form.name} onChange={set('name')} placeholder="e.g. Lucky Verma" autoComplete="name" required />
              </label>
              <label>
                Hostel / team
                <select value={form.team} onChange={set('team')}>
                  {TEAMS.map((t) => <option key={t} value={t}>{t}</option>)}
                </select>
              </label>
            </>
          )}
          <label>
            Email
            <input type="email" value={form.email} onChange={set('email')} placeholder="you@iitb.ac.in" autoComplete="email" required />
          </label>
          <label>
            Password
            <input type="password" value={form.password} onChange={set('password')} placeholder="••••••••" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required />
          </label>
          <ErrorNote error={error} />
          <button className="btn btn-primary btn-lg btn-block" disabled={busy}>
            {busy ? 'Entering…' : mode === 'signup' ? 'Create account & play' : 'Sign in & play'}
          </button>
        </form>
        {store?.mode === 'demo' && (
          <p className="demo-hint">Demo mode: your account lives only in this browser, and battles run against bots.</p>
        )}
      </div>
    </main>
  );
}
