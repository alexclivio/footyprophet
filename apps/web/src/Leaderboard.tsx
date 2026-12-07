import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type {
  CurrentRoundResponse,
  LeaderboardEntry,
  LeaderboardResponse,
  MeResponse,
} from '@footyprophet/shared';
import { apiFetch } from './api';
import { authClient } from './auth-client';
import './Leaderboard.css';

type Tab = 'round' | 'season';

const MAX_ROUND = 38;
const POLL_INTERVAL_MS = 60_000;

function getTabFromUrl(): Tab {
  return window.location.pathname.startsWith('/leaderboard/season') ? 'season' : 'round';
}

function getRoundFromUrl(): number | null {
  const m = window.location.pathname.match(/^\/leaderboard\/round\/(\d+)$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 1 && n <= MAX_ROUND ? n : null;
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

function IconChevronDown() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M6 9l6 6 6-6"/>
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

// ── Round picker dropdown ────────────────────────────────────────────────────

function RoundPicker({
  round,
  maxRound,
  onSelect,
}: {
  round: number;
  maxRound: number;
  onSelect: (r: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function close(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const rounds = Array.from({ length: maxRound }, (_, i) => i + 1).reverse();

  return (
    <div ref={ref} className="lb-picker">
      <button className="lb-picker__btn" onClick={() => setOpen(o => !o)} aria-expanded={open}>
        Round {round}
        <IconChevronDown />
      </button>
      {open && (
        <ul className="lb-picker__menu" role="listbox" aria-label="Select round">
          {rounds.map(r => (
            <li key={r} role="option" aria-selected={r === round}>
              <button
                className={`lb-picker__item${r === round ? ' lb-picker__item--active' : ''}`}
                onClick={() => { onSelect(r); setOpen(false); }}
              >
                Round {r}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Leaderboard table ────────────────────────────────────────────────────────

function LeaderboardTable({
  rows,
  ownRow,
  tab,
}: {
  rows: LeaderboardEntry[];
  ownRow: LeaderboardEntry | null;
  tab: Tab;
}) {
  const isOwnInRows = ownRow && rows.some(r => r.isOwnRow);

  return (
    <div className="lb-table-wrap">
      <div role="table" aria-label={tab === 'round' ? 'Round standings' : 'Season standings'} className="lb-table">
        {/* Header */}
        <div role="row" className="lb-table__header">
          <span role="columnheader" className="lb-col--rank">#</span>
          <span role="columnheader" className="lb-col--player">Player</span>
          <span role="columnheader" className="lb-col--results">Results</span>
          <span role="columnheader" className="lb-col--exact">Exact</span>
          <span role="columnheader" className="lb-col--pts">Pts</span>
        </div>

        {/* Rows */}
        {rows.map((r, i) => (
          <div
            key={i}
            role="row"
            className={`lb-table__row${r.isOwnRow ? ' lb-table__row--own' : ''}`}
          >
            <span role="cell" className="lb-col--rank lb-rank">{r.rank}</span>
            <span role="cell" className="lb-col--player lb-player">
              {r.isOwnRow ? `You · @${r.username}` : `@${r.username}`}
            </span>
            <span role="cell" className="lb-col--results lb-muted">{r.outcomeCount}</span>
            <span role="cell" className="lb-col--exact lb-muted">{r.exactCount}</span>
            <span role="cell" className="lb-col--pts lb-pts">{r.points}</span>
          </div>
        ))}

        {rows.length === 0 && (
          <div className="lb-empty">No predictions scored yet</div>
        )}

        {/* ⋯ separator + pinned own row when user is outside the visible list */}
        {ownRow && !isOwnInRows && (
          <>
            <div role="presentation" className="lb-ellipsis-row" aria-hidden="true">⋯</div>
            <div role="row" aria-label="Your position" className="lb-table__row lb-table__row--own lb-table__row--pinned-desktop">
              <span role="cell" className="lb-col--rank lb-rank">{ownRow.rank}</span>
              <span role="cell" className="lb-col--player lb-player">You · @{ownRow.username}</span>
              <span role="cell" className="lb-col--results lb-muted">{ownRow.outcomeCount}</span>
              <span role="cell" className="lb-col--exact lb-muted">{ownRow.exactCount}</span>
              <span role="cell" className="lb-col--pts lb-pts">{ownRow.points}</span>
            </div>
          </>
        )}
      </div>
      <p className="lb-tiebreak-note">Ties: most exact scores, then most correct results.</p>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export default function Leaderboard() {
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

  const [tab, setTab] = useState<Tab>(getTabFromUrl());
  const [currentUser, setCurrentUser] = useState<MeResponse | null | undefined>(undefined);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);

  // Season / round meta
  const [season, setSeason] = useState<number | null>(null);
  const [currentRound, setCurrentRound] = useState<number | null>(null);
  const [maxRound, setMaxRound] = useState(MAX_ROUND);
  const [selectedRound, setSelectedRound] = useState<number | null>(getRoundFromUrl());

  // Leaderboard data
  const [data, setData] = useState<LeaderboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Poll flag: round is "in progress" when it has at least one finished match
  const isRoundInProgress =
    tab === 'round' &&
    data?.meta.playedMatches !== undefined &&
    data.meta.playedMatches > 0 &&
    data.meta.playedMatches < (data.meta.totalMatches ?? 10);

  // ── Auth & round init ────────────────────────────────────────────────────────

  useEffect(() => {
    apiFetch<MeResponse>('/api/me')
      .then(me => setCurrentUser(me))
      .catch(() => setCurrentUser(null));
  }, []);

  useEffect(() => {
    // Get current round from API (round board defaults to current round per CLAUDE.md)
    apiFetch<CurrentRoundResponse>('/api/rounds/current')
      .then(({ season: s, round }) => {
        setSeason(s);
        setCurrentRound(round);
        setMaxRound(MAX_ROUND);
        if (selectedRound === null) setSelectedRound(round);
      })
      .catch(() => {/* keep defaults */});
  }, []);

  // ── Avatar close-on-outside-click ───────────────────────────────────────────

  useEffect(() => {
    if (!avatarOpen) return;
    function close(e: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) setAvatarOpen(false);
    }
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [avatarOpen]);

  // ── Fetch leaderboard ────────────────────────────────────────────────────────

  async function fetchData(s: number, t: Tab, r: number) {
    setLoading(true);
    setError(null);
    try {
      if (t === 'season') {
        const res = await apiFetch<LeaderboardResponse>(`/api/leaderboard/season?season=${s}`);
        setData(res);
      } else {
        const res = await apiFetch<LeaderboardResponse>(`/api/leaderboard/round?season=${s}&round=${r}`);
        setData(res);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (season === null || selectedRound === null) return;
    void fetchData(season, tab, selectedRound);
  }, [season, tab, selectedRound, currentUser]);

  // Poll every 60s while round is in progress
  useEffect(() => {
    if (!isRoundInProgress || season === null || selectedRound === null) return;
    const id = setInterval(() => {
      void fetchData(season, tab, selectedRound);
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [isRoundInProgress, season, tab, selectedRound]);

  // ── Tab / round navigation ───────────────────────────────────────────────────

  function switchTab(t: Tab) {
    setTab(t);
    const path = t === 'season' ? '/leaderboard/season' : `/leaderboard/round/${selectedRound ?? currentRound ?? 1}`;
    window.history.pushState(null, '', path);
  }

  function selectRound(r: number) {
    setSelectedRound(r);
    window.history.pushState(null, '', `/leaderboard/round/${r}`);
  }

  // ── Derived display ──────────────────────────────────────────────────────────

  const isSignedIn = currentUser !== null && currentUser !== undefined;
  const avatarInitial = isSignedIn
    ? (currentUser.username ?? currentUser.email).charAt(0).toUpperCase()
    : '';

  async function handleSignIn() {
    await authClient.signIn.social({ provider: 'google', callbackURL: '/' });
  }

  async function handleSignOut() {
    await authClient.signOut();
    setCurrentUser(null);
    setAvatarOpen(false);
  }

  const rows = data?.rows ?? [];
  const ownRow = data?.ownRow ?? null;
  const isOwnInRows = ownRow !== null && rows.some(r => r.isOwnRow);
  const totalPlayers = data?.meta.totalPlayers ?? 0;
  const playedMatches = data?.meta.playedMatches;
  const totalMatches  = data?.meta.totalMatches;
  const completedRounds = data?.meta.completedRounds;
  const bankerMatch = data?.meta.bankerMatch;
  const bestRound = data?.meta.bestRound;

  const p = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;
  const metaText = tab === 'round'
    ? (playedMatches !== undefined && totalMatches !== undefined
        ? `${playedMatches} of ${totalMatches} played`
        : '')
    : (completedRounds !== undefined && completedRounds > 0 && totalPlayers > 0
        ? `After ${p(completedRounds, 'round')} · ${p(totalPlayers, 'player')}`
        : totalPlayers > 0 ? p(totalPlayers, 'player') : '');

  const displaySeason = data?.meta.season ?? season;
  const seasonLabel = displaySeason ? `${displaySeason}/${String(displaySeason + 1).slice(2)}` : '—';

  return (
    <>
      {/* ── Header ── */}
      <header className="lb-header">
        <div className="lb-header__inner">
          <div className="lb-header__left">
            <a href="/" className="lb-logo">
              <span className="lb-logo__badge">FP</span>
              <span className="lb-logo__name">FootyProphet</span>
            </a>
            <nav className="lb-nav" aria-label="Main">
              <a href="/" className="lb-nav__link">Fixtures</a>
              <a href="/leaderboard" aria-current="page" className="lb-nav__link lb-nav__link--active">Leaderboard</a>
            </nav>
          </div>

          <div className="lb-header__right">
            <button
              className="lb-theme-btn"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <IconSun /> : <IconMoon />}
            </button>

            {isSignedIn && (
              <>
                <span className="lb-username-display">
                  {currentUser.image
                    ? <img src={currentUser.image} alt="" className="lb-avatar-sm lb-avatar-sm--photo" aria-hidden="true" />
                    : <span className="lb-avatar-sm">{avatarInitial}</span>}
                  @{currentUser.username ?? currentUser.email.split('@')[0]}
                </span>
                <div className="lb-avatar-wrap" ref={avatarRef}>
                  <button
                    className="lb-avatar"
                    onClick={() => setAvatarOpen(o => !o)}
                    aria-label="Account menu"
                    aria-expanded={avatarOpen}
                  >
                    {currentUser.image
                      ? <img src={currentUser.image} alt="" className="lb-avatar__photo" />
                      : avatarInitial}
                  </button>
                  {avatarOpen && (
                    <div className="lb-avatar-menu">
                      <div className="lb-avatar-menu__username">@{currentUser.username ?? currentUser.email.split('@')[0]}</div>
                      <a href="/account" className="lb-avatar-menu__item lb-avatar-menu__item--link">Account</a>
                      <button className="lb-avatar-menu__item" onClick={handleSignOut}>Sign out</button>
                    </div>
                  )}
                </div>
              </>
            )}

            {currentUser === null && (
              <button className="lb-sign-in-btn" onClick={handleSignIn}>Sign in</button>
            )}
          </div>
        </div>
      </header>

      {/* ── Mobile header panel (title + tabs + picker) ── */}
      <div className="lb-panel lb-panel--mobile">
        <h1 className="lb-title">Leaderboard</h1>

        <div role="tablist" aria-label="Leaderboard" className="lb-tabs">
          <button
            role="tab" aria-selected={tab === 'round'}
            className={`lb-tab${tab === 'round' ? ' lb-tab--active' : ''}`}
            onClick={() => switchTab('round')}
          >Round</button>
          <button
            role="tab" aria-selected={tab === 'season'}
            className={`lb-tab${tab === 'season' ? ' lb-tab--active' : ''}`}
            onClick={() => switchTab('season')}
          >Season</button>
        </div>

        <div className="lb-picker-row">
          {tab === 'round' && selectedRound !== null ? (
            <RoundPicker round={selectedRound} maxRound={maxRound} onSelect={selectRound} />
          ) : (
            <button className="lb-picker__btn" disabled>{seasonLabel}</button>
          )}
          <span className="lb-meta-text">{metaText}</span>
        </div>
      </div>

      {/* ── Main ── */}
      <main className="lb-main">
        {/* Desktop: title + tabs + picker row */}
        <div className="lb-controls lb-controls--desktop">
          <h1 className="lb-title">Leaderboard</h1>
          <div className="lb-controls__right">
            <div role="tablist" aria-label="Leaderboard" className="lb-tabs">
              <button
                role="tab" aria-selected={tab === 'round'}
                className={`lb-tab${tab === 'round' ? ' lb-tab--active' : ''}`}
                onClick={() => switchTab('round')}
              >Round</button>
              <button
                role="tab" aria-selected={tab === 'season'}
                className={`lb-tab${tab === 'season' ? ' lb-tab--active' : ''}`}
                onClick={() => switchTab('season')}
              >Season</button>
            </div>
            {tab === 'round' && selectedRound !== null ? (
              <RoundPicker round={selectedRound} maxRound={maxRound} onSelect={selectRound} />
            ) : (
              <button className="lb-picker__btn lb-picker__btn--disabled">{seasonLabel}</button>
            )}
          </div>
        </div>

        {/* Two-column layout on desktop */}
        <div className="lb-layout">
          {/* Table column */}
          <div className="lb-table-col">
            <div className="lb-card">
              <div className="lb-card__header">
                <h2 className="lb-card__title">
                  {tab === 'round' ? `Round ${selectedRound ?? '—'} standings` : 'Season standings'}
                </h2>
                <span className="lb-card__meta">
                  {tab === 'round' && playedMatches !== undefined && totalMatches !== undefined
                    ? `${playedMatches} of ${totalMatches} played · updates as matches finish`
                    : tab === 'season' && completedRounds !== undefined && completedRounds > 0 && totalPlayers > 0
                      ? `After ${p(completedRounds, 'round')} · ${p(totalPlayers, 'player')}`
                      : tab === 'season' && totalPlayers > 0
                        ? p(totalPlayers, 'player')
                        : ''}
                </span>
              </div>

              {loading && <p className="lb-status">Loading…</p>}
              {error && <p className="lb-status lb-status--error">{error}</p>}

              {!loading && !error && (
                <LeaderboardTable rows={rows} ownRow={ownRow} tab={tab} />
              )}
            </div>
          </div>

          {/* Aside column (desktop only) */}
          {isSignedIn && (
            <aside className="lb-aside">
              <div className="lb-card lb-aside__card">
                <h2 className="lb-card__title">
                  {tab === 'round' ? 'Your round' : 'Your season'}
                </h2>
                <div className="lb-aside__stats">
                  <div>
                    <span className="lb-aside__label">Rank</span>
                    <span className="lb-aside__value">{ownRow?.rank ?? '—'}</span>
                  </div>
                  <div>
                    <span className="lb-aside__label">Points</span>
                    <span className="lb-aside__value">{ownRow?.points ?? 0}</span>
                  </div>
                </div>
                {ownRow && tab === 'round' && (() => {
                  const matchesLeft = (totalMatches ?? 0) - (playedMatches ?? 0);
                  let desc = '';
                  if (matchesLeft === 0) {
                    desc = 'Round complete.';
                  } else {
                    desc = `${matchesLeft} match${matchesLeft === 1 ? '' : 'es'} still to play.`;
                    if (bankerMatch === null) {
                      desc += " You haven't picked your 2× points match yet.";
                    } else if (bankerMatch && !bankerMatch.isLocked) {
                      const day = new Date(bankerMatch.kickoffAt).toLocaleDateString('en-US', { weekday: 'long' });
                      desc += ` Your 2× points match, ${bankerMatch.homeTeam} v ${bankerMatch.awayTeam}, kicks off ${day}.`;
                    }
                  }
                  return <p className="lb-aside__desc">{desc}</p>;
                })()}
                {ownRow && tab === 'season' && (() => {
                  const firstPts = rows[0]?.points ?? 0;
                  const myPts = ownRow.points;
                  const behind = firstPts - myPts;
                  let desc = ownRow.rank === 1 ? "You're 1st." : `${behind} point${behind === 1 ? '' : 's'} behind 1st.`;
                  if (bestRound) {
                    desc += ` Best round: Round ${bestRound.round}, ${p(bestRound.points, 'point')}.`;
                  }
                  return <p className="lb-aside__desc">{desc}</p>;
                })()}
                <a href={tab === 'round'
                    ? `/round/${selectedRound ?? currentRound ?? 1}`
                    : `/round/${currentRound ?? 1}`}
                  className="lb-aside__link"
                >
                  View my predictions
                </a>
              </div>
              <div className="lb-card lb-aside__card">
                <h2 className="lb-card__title">Scoring</h2>
                <p className="lb-scoring-text">
                  Correct result: 1 pt<br />
                  Exact score: 3 pts<br />
                  2× points match: doubled
                </p>
              </div>
            </aside>
          )}
        </div>
      </main>

      {/* ── Mobile pinned own row: only when user is outside the visible list ── */}
      {isSignedIn && ownRow && !isOwnInRows && (
        <div role="row" aria-label="Your position" className="lb-own-row-mobile">
          <span className="lb-col--rank lb-rank">{ownRow.rank}</span>
          <span className="lb-col--player lb-player">You · @{ownRow.username}</span>
          <span className="lb-col--exact lb-muted">{ownRow.exactCount}</span>
          <span className="lb-col--pts lb-pts">{ownRow.points}</span>
        </div>
      )}

      {/* ── Mobile bottom nav ── */}
      <nav className="lb-bottom-nav" aria-label="Main">
        <a href="/" className="lb-bottom-nav__link">
          <IconCalendar />
          Fixtures
        </a>
        <a href="/leaderboard" aria-current="page" className="lb-bottom-nav__link lb-bottom-nav__link--active">
          <IconBars />
          Leaderboard
        </a>
      </nav>
    </>
  );
}
