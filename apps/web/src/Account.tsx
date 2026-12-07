import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MeResponse } from '@footyprophet/shared';
import { apiFetch } from './api';
import { authClient } from './auth-client';
import './Account.css';

// ── SVG icons ────────────────────────────────────────────────────────────────

function IconSun() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <circle cx="12" cy="12" r="4"/>
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>
    </svg>
  );
}

function IconMoon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>
    </svg>
  );
}

// ── Account page ─────────────────────────────────────────────────────────────

export default function Account() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useLayoutEffect(() => {
    if (darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    localStorage.setItem('theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Auth: undefined = loading, null = signed out
  const [currentUser, setCurrentUser] = useState<MeResponse | null | undefined>(undefined);

  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!avatarOpen) return;
    function onDown(e: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) {
        setAvatarOpen(false);
      }
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [avatarOpen]);

  useEffect(() => {
    apiFetch<MeResponse>('/api/me')
      .then(user => setCurrentUser(user))
      .catch(() => {
        // Not signed in — redirect to home
        window.location.href = '/';
      });
  }, []);

  // ── Username change form ──────────────────────────────────────────────────

  const [usernameInput, setUsernameInput] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSuccess, setUsernameSuccess] = useState(false);
  const [usernameSaving, setUsernameSaving] = useState(false);

  useEffect(() => {
    if (currentUser?.username) setUsernameInput(currentUser.username);
  }, [currentUser]);

  async function handleSaveUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    setUsernameError(null);
    setUsernameSuccess(false);
    setUsernameSaving(true);
    try {
      const updated = await apiFetch<MeResponse>('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput }),
      });
      setCurrentUser(updated);
      setUsernameSuccess(true);
    } catch (err) {
      setUsernameError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setUsernameSaving(false);
    }
  }

  // ── Delete account ────────────────────────────────────────────────────────

  const [showConfirm, setShowConfirm] = useState(false);
  const [confirmInput, setConfirmInput] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  async function handleDelete() {
    if (!currentUser?.username || confirmInput !== currentUser.username) return;
    setDeleteError(null);
    setDeleteLoading(true);
    try {
      await apiFetch<{ ok: boolean }>('/api/me', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: confirmInput }),
      });
      window.location.href = '/?deleted=1';
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Something went wrong');
      setDeleteLoading(false);
    }
  }

  async function handleSignOut() {
    await authClient.signOut();
    window.location.href = '/';
  }

  // ── Derived display ───────────────────────────────────────────────────────

  if (currentUser === undefined || currentUser === null) return null;

  const avatarInitial = currentUser
    ? (currentUser.username ?? currentUser.email).charAt(0).toUpperCase()
    : '';

  const nextUsernameChangeDate = currentUser?.usernameChangedAt
    ? new Date(new Date(currentUser.usernameChangedAt).getTime() + 30 * 24 * 60 * 60 * 1000)
    : null;
  const canChangeUsername = !nextUsernameChangeDate || new Date() >= nextUsernameChangeDate;

  const displayName = currentUser
    ? (currentUser.username ? `@${currentUser.username}` : currentUser.email.split('@')[0])
    : '';

  return (
    <>
      {/* ── Header ── */}
      <header className="acc-header">
        <div className="acc-header__inner">
          <div className="acc-header__left">
            <a href="/" className="acc-logo">
              <span className="acc-logo__badge">FP</span>
              <span className="acc-logo__name">FootyProphet</span>
            </a>
            <nav className="acc-nav" aria-label="Main">
              <a href="/round/1" className="acc-nav__link">Fixtures</a>
              <a href="/leaderboard" className="acc-nav__link">Leaderboard</a>
            </nav>
          </div>

          <div className="acc-header__right">
            <button
              className="acc-theme-btn"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <IconSun /> : <IconMoon />}
            </button>

            {currentUser && (
              <div className="acc-avatar-wrap" ref={avatarRef}>
                <button
                  className="acc-avatar"
                  onClick={() => setAvatarOpen(o => !o)}
                  aria-label="Account menu"
                  aria-expanded={avatarOpen}
                >
                  {currentUser.image
                    ? <img src={currentUser.image} alt="" className="acc-avatar__photo" />
                    : avatarInitial}
                </button>
                {avatarOpen && (
                  <div className="acc-avatar-menu">
                    <div className="acc-avatar-menu__username">{displayName}</div>
                    <span className="acc-avatar-menu__item acc-avatar-menu__item--active">Account</span>
                    <button className="acc-avatar-menu__item" onClick={handleSignOut}>Sign out</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Main ── */}
      <main className="acc-main">
        <div className="acc-inner">
          <h1 className="acc-title">Account</h1>

          {/* Profile + username card */}
          <section className="acc-card">
            <div className="acc-card__header">
              <div className="acc-profile">
                <div className="acc-profile__avatar">
                  {currentUser.image
                    ? <img src={currentUser.image} alt="" className="acc-profile__photo" />
                    : <span>{avatarInitial}</span>}
                </div>
                <div className="acc-profile__info">
                  <span className="acc-profile__name">{displayName}</span>
                  <span className="acc-profile__email">{currentUser.email}</span>
                </div>
              </div>
            </div>

            <div className="acc-card__body">
              <h2 className="acc-section-title">Username</h2>

              {!canChangeUsername && nextUsernameChangeDate && (
                <p className="acc-cooldown">
                  You can change your username again on{' '}
                  <strong>{nextUsernameChangeDate.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</strong>.
                </p>
              )}

              <form className="acc-username-form" onSubmit={handleSaveUsername}>
                <input
                  className="acc-input"
                  type="text"
                  value={usernameInput}
                  onChange={e => { setUsernameInput(e.target.value); setUsernameError(null); setUsernameSuccess(false); }}
                  placeholder="Username"
                  minLength={3}
                  maxLength={20}
                  pattern="[a-zA-Z0-9][a-zA-Z0-9_]*"
                  disabled={!canChangeUsername || usernameSaving}
                  aria-label="Username"
                />
                <button
                  type="submit"
                  className="acc-btn acc-btn--primary"
                  disabled={!canChangeUsername || usernameSaving || usernameInput === currentUser.username}
                >
                  {usernameSaving ? 'Saving…' : 'Save'}
                </button>
              </form>
              <p className="acc-hint">3–20 characters. Letters, numbers and underscores. Must start with a letter or number.</p>

              {usernameError && <p className="acc-error">{usernameError}</p>}
              {usernameSuccess && <p className="acc-success">Username updated.</p>}
            </div>
          </section>

          {/* Danger zone */}
          {currentUser.username && (
            <section className="acc-card acc-card--danger">
              <div className="acc-card__body">
                <h2 className="acc-section-title acc-section-title--danger">Danger zone</h2>
                <p className="acc-danger-desc">
                  Permanently deletes your account, all your predictions, and your leaderboard entries. This cannot be undone.
                </p>
                <button
                  className="acc-btn acc-btn--danger"
                  onClick={() => { setShowConfirm(true); setConfirmInput(''); setDeleteError(null); }}
                >
                  Delete account
                </button>
              </div>
            </section>
          )}
        </div>
      </main>

      {/* ── Delete confirm dialog ── */}
      {showConfirm && currentUser.username && (
        <div
          className="acc-modal-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-dialog-title"
          onClick={e => { if (e.target === e.currentTarget) setShowConfirm(false); }}
        >
          <div className="acc-modal">
            <h2 id="delete-dialog-title" className="acc-modal__title">Delete your account?</h2>
            <p className="acc-modal__desc">
              This permanently removes your account, predictions, and leaderboard history. It cannot be undone.
            </p>
            <p className="acc-modal__prompt">
              Type <strong>@{currentUser.username}</strong> to confirm:
            </p>
            <input
              className="acc-input"
              type="text"
              value={confirmInput}
              onChange={e => { setConfirmInput(e.target.value); setDeleteError(null); }}
              placeholder={currentUser.username}
              autoComplete="off"
              autoFocus
            />
            {deleteError && <p className="acc-error">{deleteError}</p>}
            <div className="acc-modal__actions">
              <button
                className="acc-btn acc-btn--danger"
                onClick={handleDelete}
                disabled={confirmInput !== currentUser.username || deleteLoading}
              >
                {deleteLoading ? 'Deleting…' : 'Delete account'}
              </button>
              <button
                className="acc-btn acc-btn--secondary"
                onClick={() => setShowConfirm(false)}
                disabled={deleteLoading}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
