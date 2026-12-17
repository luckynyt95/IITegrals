import React, { useCallback, useEffect, useState } from 'react';
import { countdownText, Empty, ErrorNote, Spinner, useNow, whenText } from './ui.jsx';

function defaultStart() {
  const d = new Date(Date.now() + 10 * 60 * 1000);
  d.setSeconds(0, 0);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function Admin({ store, user, go }) {
  const [title, setTitle] = useState('Weekly Integration Battle');
  const [startsAt, setStartsAt] = useState(defaultStart);
  const [demo, setDemo] = useState(store?.mode === 'demo');
  const [contests, setContests] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const now = useNow(1000);

  const load = useCallback(async () => {
    try {
      const list = await store.listContests();
      setContests(Array.isArray(list) ? list : []);
    } catch (err) {
      setError(err);
      setContests([]);
    }
  }, [store]);

  useEffect(() => { load(); }, [load]);

  async function act(key, fn, doneMsg) {
    setBusy(key);
    setError(null);
    setNotice(null);
    try {
      const out = await fn();
      if (doneMsg) setNotice(typeof doneMsg === 'function' ? doneMsg(out) : doneMsg);
      await load();
      return out;
    } catch (err) {
      setError(err);
      return null;
    } finally {
      setBusy('');
    }
  }

  async function create(e) {
    e.preventDefault();
    const ts = new Date(startsAt).getTime();
    if (!title.trim()) return setError('Give the contest a title.');
    if (!Number.isFinite(ts)) return setError('Pick a valid start time.');
    const id = await act('create',
      () => store.createContest({ title: title.trim(), startsAt: ts, demo }),
      'Contest created. Players can join from the lobby.');
    if (id) setNotice(`Contest created (${id}). Players can join from the lobby.`);
    return undefined;
  }

  async function quickDemo() {
    const id = await act('demo',
      () => store.createContest({ title: 'Demo Battle vs Bots', startsAt: Date.now(), demo: true }),
      'Demo battle created.');
    if (id) {
      await act('demo-join', () => store.joinContest?.(id));
      go('live', { contestId: id });
    }
  }

  if (!user?.isAdmin) {
    return (
      <main className="page narrow">
        <div className="card empty">
          <div className="empty-icon" aria-hidden="true">🔐</div>
          <h3>Admin only</h3>
          <p>Contest controls live here. If no admin exists yet, the first account can claim it.</p>
          <ErrorNote error={error} />
          {notice && <p className="notice">{notice}</p>}
          <button className="btn btn-primary" disabled={busy === 'claim'}
            onClick={() => act('claim', () => store.claimAdminIfNone?.(),
              (ok) => (ok ? 'You are now admin. Reloading controls…' : 'An admin already exists.'))}>
            {busy === 'claim' ? 'Checking…' : 'Claim admin (if none exists)'}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="page narrow-wide">
      <header className="page-head">
        <div>
          <p className="eyebrow">ADMIN</p>
          <h1>Run the arena</h1>
          <p className="muted">Create contests, start battles, force-advance a stuck phase.</p>
        </div>
        <button className="btn btn-ghost" onClick={load}>↻ Refresh</button>
      </header>

      <ErrorNote error={error} />
      {notice && <p className="notice" role="status">{notice}</p>}

      <section className="card admin-create">
        <h2>Create contest</h2>
        <form className="form" onSubmit={create}>
          <label>
            Title
            <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekly Integration Battle" required />
          </label>
          <label>
            Starts at
            <input type="datetime-local" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} required />
          </label>
          <label className="check-row">
            <input type="checkbox" checked={demo} onChange={(e) => setDemo(e.target.checked)} />
            <span><b>Demo contest</b> — fill the arena with bots (great for testing the full flow)</span>
          </label>
          <div className="hero-ctas left">
            <button className="btn btn-primary" disabled={busy === 'create'}>
              {busy === 'create' ? 'Creating…' : 'Create contest'}
            </button>
            <button type="button" className="btn btn-ghost" disabled={busy === 'demo'} onClick={quickDemo}>
              {busy === 'demo' ? 'Spawning bots…' : '🤖 Instant demo battle vs bots'}
            </button>
          </div>
        </form>
      </section>

      <section className="card standings-card">
        <h3>All contests</h3>
        {contests === null && <Spinner label="Loading contests…" />}
        {contests !== null && contests.length === 0 && <Empty title="No contests yet">Create the first one above.</Empty>}
        <div className="admin-list">
          {(contests || []).map((c) => (
            <div key={c.id} className="admin-row">
              <div className="board-name">
                <b>{c.title || 'Contest'}{c.demo ? ' · vs bots' : ''}</b>
                <small>
                  {c.status || 'lobby'} · {whenText(c.startsAt)}
                  {c.players != null ? ` · ${c.players} players` : ''}
                  {c.startsAt > now && c.status !== 'live' ? ` · in ${countdownText(c.startsAt - now)}` : ''}
                </small>
              </div>
              <div className="admin-actions">
                <button className="btn btn-ghost btn-sm" onClick={() => go('live', { contestId: c.id })}>Open</button>
                <button className="btn btn-primary btn-sm" disabled={busy === `start-${c.id}` || c.status === 'live' || c.status === 'finished' || c.status === 'cancelled'}
                  onClick={() => act(`start-${c.id}`, () => store.startContest(c.id), 'Battle started!')}>
                  ▶ Start
                </button>
                <button className="btn btn-ghost btn-sm" disabled={busy === `adv-${c.id}` || c.status === 'finished' || c.status === 'cancelled'}
                  onClick={() => act(`adv-${c.id}`, () => store.advance(c.id), 'Advanced to next phase.')}>
                  ⏭ Advance
                </button>
                {c.status !== 'finished' && c.status !== 'cancelled' && (
                  <button className="btn btn-danger btn-sm" disabled={busy === `cancel-${c.id}`}
                    onClick={() => {
                      if (!window.confirm(`Cancel "${c.title || 'this battle'}"? Players in it will see it as cancelled and no points will be awarded.`)) return;
                      act(`cancel-${c.id}`, () => store.cancelContest(c.id), 'Battle cancelled.');
                    }}>
                    ✕ Cancel battle
                  </button>
                )}
                {(c.status === 'cancelled' || c.status === 'finished') && (
                  <button className="btn btn-danger btn-sm" disabled={busy === `del-${c.id}`}
                    onClick={() => {
                      if (!window.confirm(`Remove "${c.title || 'this battle'}" from the list permanently?`)) return;
                      act(`del-${c.id}`, () => store.deleteContest(c.id), 'Battle removed.');
                    }}>
                    🗑 Remove
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
