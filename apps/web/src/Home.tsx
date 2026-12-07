import { useEffect, useLayoutEffect, useState } from 'react';
import type { MatchDto, MeResponse, OpenRoundResponse, RoundMatchesResponse } from '@footyprophet/shared';
import { apiFetch } from './api';
import { authClient } from './auth-client';
import './Home.css';

// ── Helpers ──────────────────────────────────────────────────────────────────

function teamCode(shortName: string): string {
  return shortName.slice(0, 3).toUpperCase();
}

function dateRange(matches: MatchDto[]): string {
  if (!matches.length) return '';
  const all = matches.map(m => new Date(m.kickoffAt));
  all.sort((a, b) => a.getTime() - b.getTime());
  const first = all[0];
  const last = all[all.length - 1];
  const mo = (d: Date) => d.toLocaleDateString('en-US', { month: 'short' });
  const da = (d: Date) => d.getDate();
  if (mo(first) === mo(last)) return `${mo(first)} ${da(first)}–${da(last)}`;
  return `${mo(first)} ${da(first)}–${mo(last)} ${da(last)}`;
}

function formatWhen(isoString: string): string {
  const d = new Date(isoString);
  const wd = d.toLocaleDateString('en-US', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${wd}\n${time}`;
}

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

// ── Preview card (rendered twice: mobile-only section and desktop hero column) ─

interface PreviewCardProps {
  openRound: number | null;
  range: string;
  previewMatches: MatchDto[];
  totalMatches: number;
  fixturesHref: string;
}

function PreviewCard({ openRound, range, previewMatches, totalMatches, fixturesHref }: PreviewCardProps) {
  return (
    <div className="hp-preview">
      <div className="hp-preview__header">
        <h2>{openRound ? `Round ${openRound}` : 'Round —'}</h2>
        <span>{range || '—'}</span>
      </div>
      {previewMatches.map(m => (
        <div key={m.id} className="hp-preview__row">
          <div className="hp-preview__teams">
            <div className="hp-preview__team">
              <span className="hp-preview__chip" aria-hidden="true">
                {m.homeTeam.crestUrl
                  ? <img src={m.homeTeam.crestUrl} alt="" />
                  : teamCode(m.homeTeam.shortName)}
              </span>
              <span>{m.homeTeam.shortName}</span>
            </div>
            <div className="hp-preview__team">
              <span className="hp-preview__chip" aria-hidden="true">
                {m.awayTeam.crestUrl
                  ? <img src={m.awayTeam.crestUrl} alt="" />
                  : teamCode(m.awayTeam.shortName)}
              </span>
              <span>{m.awayTeam.shortName}</span>
            </div>
          </div>
          <span className="hp-preview__when">{formatWhen(m.kickoffAt)}</span>
        </div>
      ))}
      <a href={fixturesHref} className="hp-preview__see-all">
        See all {totalMatches || '—'} matches
      </a>
    </div>
  );
}

// ── Home ─────────────────────────────────────────────────────────────────────

export default function Home() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [accountDeleted] = useState(() => {
    const p = new URLSearchParams(window.location.search);
    if (p.get('deleted') === '1') {
      history.replaceState(null, '', '/');
      return true;
    }
    return false;
  });

  useLayoutEffect(() => {
    if (darkMode) {
      document.documentElement.setAttribute('data-theme', 'dark');
    } else {
      document.documentElement.removeAttribute('data-theme');
    }
    localStorage.setItem('theme', darkMode ? 'dark' : 'light');
  }, [darkMode]);

  // Auth state: undefined = checking, null = signed out
  const [authChecked, setAuthChecked] = useState(false);

  const [openRound, setOpenRound] = useState<number | null>(null);
  const [previewMatches, setPreviewMatches] = useState<MatchDto[]>([]);
  const [totalMatches, setTotalMatches] = useState(0);

  useEffect(() => {
    apiFetch<MeResponse>('/api/me')
      .then(() => {
        // Signed in — redirect to open round
        apiFetch<OpenRoundResponse>('/api/rounds/open')
          .then(({ round }) => { window.location.href = `/round/${round}`; })
          .catch(() => { window.location.href = '/round/1'; });
      })
      .catch(() => {
        // Signed out — load preview data
        setAuthChecked(true);
        apiFetch<OpenRoundResponse>('/api/rounds/open')
          .then(({ season: s, round }) => {
            setOpenRound(round);
            return apiFetch<RoundMatchesResponse>(`/api/rounds/${s}/${round}/matches`);
          })
          .then(matches => {
            const sorted = [...matches].sort(
              (a, b) => new Date(a.kickoffAt).getTime() - new Date(b.kickoffAt).getTime()
            );
            setTotalMatches(matches.length);
            setPreviewMatches(sorted.slice(0, 4));
          })
          .catch(() => {/* preview is best-effort */});
      });
  }, []);

  async function handleSignIn() {
    await authClient.signIn.social({ provider: 'google', callbackURL: '/' });
  }

  const fixturesHref = openRound ? `/round/${openRound}` : '/round/1';
  const range = dateRange(previewMatches);

  // Don't render home content until we've confirmed the user is signed out,
  // to avoid a flash before the signed-in redirect kicks in.
  if (!authChecked) return null;

  const previewProps: PreviewCardProps = { openRound, range, previewMatches, totalMatches, fixturesHref };

  return (
    <>
      {accountDeleted && (
        <div className="hp-deleted-banner" role="alert">
          Your account has been deleted.
        </div>
      )}
      {/* ── Header ── */}
      <header className="hp-header">
        <div className="hp-header__inner">
          <div className="hp-header__left">
            <a href="/" className="hp-logo">
              <img src="/logo.svg" alt="" width="28" height="28" className="fp-logo__img" />
              <span className="hp-logo__name">King of Calcio</span>
            </a>
            <nav className="hp-nav" aria-label="Main">
              <a href={fixturesHref} className="hp-nav__link">Fixtures</a>
              <a href="/leaderboard" className="hp-nav__link">Leaderboard</a>
            </nav>
          </div>

          <div className="hp-header__right">
            <button
              className="hp-theme-btn"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <IconSun /> : <IconMoon />}
            </button>

            {/* Mobile: plain text link */}
            <button className="hp-header__signin-link" onClick={handleSignIn}>Sign in</button>

            {/* Desktop: outlined G-icon button */}
            <button className="hp-header__signin-btn" onClick={handleSignIn}>
              <span className="hp-g hp-g--header" aria-hidden="true">G</span>
              Sign in with Google
            </button>
          </div>
        </div>
      </header>

      {/* ── Hero section ── */}
      <section className="hp-hero">
        <div className="hp-hero__inner">
          {/* Copy column */}
          <div className="hp-hero__copy">
            {openRound && (
              <span className="hp-badge">Serie A · Round {openRound} is open</span>
            )}
            <h1 className="hp-h1">Call every score.</h1>
            <p className="hp-desc">
              Predict the exact score of every Serie A match. Earn 1 point for the right result
              and 3 for the exact score, then climb the leaderboard.
            </p>
            <div className="hp-cta">
              <button className="hp-cta__google" onClick={handleSignIn}>
                <span className="hp-g hp-g--outlined" aria-hidden="true">G</span>
                Sign in with Google
              </button>
              <a href={fixturesHref} className="hp-cta__browse">
                <span className="hp-mobile-only">Browse fixtures without signing in</span>
                <span className="hp-desktop-only">Browse fixtures</span>
              </a>
            </div>
          </div>

          {/* Round preview card — right column on desktop, hidden on mobile */}
          <div className="hp-hero__preview--desktop">
            <PreviewCard {...previewProps} />
          </div>
        </div>
      </section>

      {/* ── How it works ── */}
      <section className="hp-how">
        <h2 className="hp-how__title">How it works</h2>
        <div className="hp-steps">
          <div className="hp-step">
            <span className="hp-step__num">1</span>
            <div>
              <h3>Predict</h3>
              <p>Enter a score for every match in the open round.</p>
            </div>
          </div>
          <div className="hp-step">
            <span className="hp-step__num">2</span>
            <div>
              <h3>Locks at kickoff</h3>
              <p>Change your mind until each match starts.</p>
            </div>
          </div>
          <div className="hp-step">
            <span className="hp-step__num">3</span>
            <div>
              <h3>Score points</h3>
              <p>1 for the result, 3 for the exact score. Pick one match for 2× points.</p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Round preview card — below how-it-works on mobile, hidden on desktop ── */}
      <div className="hp-preview-wrap--mobile">
        <PreviewCard {...previewProps} />
      </div>

      {/* ── Footer ── */}
      <footer className="hp-footer">
        <div className="hp-footer__inner">
          <span>Fixtures and results from football-data.org</span>
          <a href="/privacy" className="hp-footer__link">Privacy</a>
        </div>
      </footer>
    </>
  );
}
