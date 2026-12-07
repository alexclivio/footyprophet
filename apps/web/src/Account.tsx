import { useEffect, useState } from 'react';
import type { MeResponse } from '@footyprophet/shared';
import { RESERVED_USERNAMES, validateUsernameFormat } from '@footyprophet/shared';
import { apiFetch } from './api';
import { KitAvatar } from './KitAvatar';
import KitCustomizer from './KitCustomizer';
import Layout from './Layout';
import './Account.css';

export default function Account() {
  const [currentUser, setCurrentUser] = useState<MeResponse | null | undefined>(undefined);

  useEffect(() => {
    apiFetch<MeResponse>('/api/me')
      .then(user => setCurrentUser(user))
      .catch(() => {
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

  function getClientUsernameError(value: string): string | null {
    if (!value) return null;
    const result = validateUsernameFormat(value);
    if (!result.ok) return result.error;
    if ((RESERVED_USERNAMES as readonly string[]).includes(result.normalized)) {
      return "That username isn't allowed. Please choose another.";
    }
    return null;
  }

  async function handleSaveUsername(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser) return;
    const clientErr = getClientUsernameError(usernameInput);
    if (clientErr) { setUsernameError(clientErr); return; }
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

  // ── Derived display ───────────────────────────────────────────────────────

  const nextUsernameChangeDate = currentUser?.usernameChangedAt
    ? new Date(new Date(currentUser.usernameChangedAt).getTime() + 30 * 24 * 60 * 60 * 1000)
    : null;
  const canChangeUsername = !nextUsernameChangeDate || new Date() >= nextUsernameChangeDate;

  const displayName = currentUser
    ? (currentUser.username ? `@${currentUser.username}` : currentUser.email.split('@')[0])
    : '';

  return (
    <Layout currentUser={currentUser}>
      {currentUser !== undefined && currentUser !== null && (
        <>
          <main className="acc-main">
            <div className="acc-inner">
              <h1 className="acc-title">Account</h1>

              {/* Profile + username card */}
              <section className="acc-card">
                <div className="acc-card__header">
                  <div className="acc-profile">
                    <div className="acc-profile__avatar">
                      <KitAvatar
                        userId={currentUser.id}
                        username={currentUser.username ?? currentUser.email}
                        size={56}
                        kitPrimary={currentUser.kitPrimary}
                        kitSecondary={currentUser.kitSecondary}
                        kitPattern={currentUser.kitPattern}
                        kitText={currentUser.kitText}
                      />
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
                      className="fp-input"
                      type="text"
                      value={usernameInput}
                      onChange={e => {
                        const v = e.target.value;
                        setUsernameInput(v);
                        setUsernameSuccess(false);
                        setUsernameError(getClientUsernameError(v));
                      }}
                      placeholder="Username"
                      maxLength={20}
                      disabled={!canChangeUsername || usernameSaving}
                      aria-label="Username"
                      aria-describedby="username-hint"
                    />
                    <button
                      type="submit"
                      className="acc-btn acc-btn--primary"
                      disabled={!canChangeUsername || usernameSaving || usernameInput === currentUser.username || !!getClientUsernameError(usernameInput)}
                    >
                      {usernameSaving ? 'Saving…' : 'Save'}
                    </button>
                  </form>
                  <p id="username-hint" className="acc-hint">3–20 characters. Letters (a–z), numbers and underscores. Must start with a letter.</p>

                  {usernameError && <p className="acc-error">{usernameError}</p>}
                  {usernameSuccess && <p className="acc-success">Username updated.</p>}
                </div>
              </section>

              {/* Kit customiser */}
              <KitCustomizer
                currentUser={currentUser}
                onSaved={updated => setCurrentUser(updated)}
              />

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
                  className="fp-input"
                  type="text"
                  value={confirmInput}
                  onChange={e => { setConfirmInput(e.target.value); setDeleteError(null); }}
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
      )}
    </Layout>
  );
}
