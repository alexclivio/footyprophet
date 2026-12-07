// Shared app shell: header (logo + nav + theme + avatar) + bottom nav.
// All three app pages (Fixtures, Leaderboard, Account) render inside this.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MeResponse } from '@footyprophet/shared';
import { authClient } from './auth-client';
import { KitAvatar } from './KitAvatar';
import './Layout.css';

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

function IconCalendar() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="17" rx="2"/>
      <path d="M3 9h18M8 2v4M16 2v4"/>
    </svg>
  );
}

function IconBars() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M8 21V11M16 21V7M12 21V3"/>
    </svg>
  );
}

interface LayoutProps {
  /** Which nav tab to highlight. Undefined = neither (e.g. Account page). */
  activePage?: 'fixtures' | 'leaderboard';
  /** Pass from the page's own currentUser state. undefined = loading, null = signed out. */
  currentUser: MeResponse | null | undefined;
  children: React.ReactNode;
}

export default function Layout({ activePage, currentUser, children }: LayoutProps) {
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

  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!avatarOpen) return;
    function onDown(e: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) setAvatarOpen(false);
    }
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [avatarOpen]);

  async function handleSignIn() {
    await authClient.signIn.social({ provider: 'google', callbackURL: '/fixtures' });
  }

  async function handleSignOut() {
    await authClient.signOut();
    window.location.href = '/';
  }

  const isSignedIn = currentUser !== null && currentUser !== undefined;

  return (
    <div className="fp-shell">
      <header className="fp-header">
        <div className="fp-header__inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '32px' }}>
            <a href="/fixtures" className="fp-logo">
              <img src="/logo.svg" alt="" width="28" height="28" className="fp-logo__img" />
              <span className="fp-logo__name">King of Calcio</span>
            </a>
            <nav className="header-nav" aria-label="Main">
              <a
                href="/fixtures"
                className={`header-nav__link${activePage === 'fixtures' ? ' header-nav__link--active' : ''}`}
              >
                Fixtures
              </a>
              <a
                href="/leaderboard"
                className={`header-nav__link${activePage === 'leaderboard' ? ' header-nav__link--active' : ''}`}
              >
                Leaderboard
              </a>
            </nav>
          </div>

          <div className="fp-header__right">
            <button
              className="theme-btn"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <IconSun /> : <IconMoon />}
            </button>

            {currentUser === null && (
              <button className="sign-in-btn" onClick={handleSignIn}>Sign in</button>
            )}

            {isSignedIn && (
              <div className="avatar-wrap" ref={avatarRef}>
                <button
                  className="avatar"
                  onClick={() => setAvatarOpen(o => !o)}
                  aria-label="Account menu"
                  aria-expanded={avatarOpen}
                >
                  <KitAvatar
                    userId={currentUser.id}
                    username={currentUser.username ?? currentUser.email}
                    size={32}
                    kitPrimary={currentUser.kitPrimary}
                    kitSecondary={currentUser.kitSecondary}
                    kitPattern={currentUser.kitPattern}
                    kitText={currentUser.kitText}
                  />
                </button>
                {avatarOpen && (
                  <div className="avatar-menu">
                    <div className="avatar-menu__username">
                      @{currentUser.username ?? currentUser.email.split('@')[0]}
                    </div>
                    <a href="/account" className="avatar-menu__item avatar-menu__item--link">
                      Account
                    </a>
                    <button className="avatar-menu__item" onClick={handleSignOut}>
                      Sign out
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      <div className="fp-shell__content">{children}</div>

      <footer className="fp-footer">
        <div className="fp-footer__inner">
          <span>Fixtures and results from football-data.org</span>
          <a href="/privacy" className="fp-footer__link">Privacy</a>
        </div>
      </footer>

      <nav className="bottom-nav" aria-label="Main">
        <a
          href="/fixtures"
          className={`bottom-nav__link${activePage === 'fixtures' ? ' bottom-nav__link--active' : ''}`}
        >
          <IconCalendar />
          Fixtures
        </a>
        <a
          href="/leaderboard"
          className={`bottom-nav__link${activePage === 'leaderboard' ? ' bottom-nav__link--active' : ''}`}
        >
          <IconBars />
          Leaderboard
        </a>
      </nav>
    </div>
  );
}
