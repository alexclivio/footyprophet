import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MatchDto, MeResponse, OpenRoundResponse, PredictionDto, RoundMatchesResponse } from '@footyprophet/shared';
import { apiFetch } from './api';
import { authClient } from './auth-client';
import './App.css';

const MAX_ROUND = 38;

type RoundState = 'past' | 'open' | 'future';
type SaveStatus = 'idle' | 'saving' | 'saved' | 'error' | 'started';

function getUrlRound(): number | null {
  const m = window.location.pathname.match(/^\/round\/(\d+)$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 1 && n <= MAX_ROUND ? n : null;
}

function formatKickoffForCard(isoString: string): string {
  const d = new Date(isoString);
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${weekday} · ${time}`;
}

// First 3 chars of shortName uppercased.
// Known limitation: "AC Milan" → "ACM" (needs tla field in schema for "MIL").
function teamCode(shortName: string): string {
  return shortName.slice(0, 3).toUpperCase();
}

// ── SVG icons (exact paths from design) ─────────────────────────────────────

function IconChevronLeft({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 18l-6-6 6-6"/>
    </svg>
  );
}

function IconChevronRight({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18l6-6-6-6"/>
    </svg>
  );
}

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

function IconStar({ filled }: { filled: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l2.8 5.7 6.2.9-4.5 4.4 1.1 6.2L12 17.3 6.4 20.2l1.1-6.2L3 9.6l6.2-.9z"/>
    </svg>
  );
}

// ── Prediction card (open round, not locked, signed in) ──────────────────────

interface PredictionCardProps {
  match: MatchDto;
  season: number;
  onPredictionSaved: (matchId: number, pred: PredictionDto) => void;
  onBankerChange: (newBankerMatchId: number) => void;
}

function PredictionCard({ match, season, onPredictionSaved, onBankerChange }: PredictionCardProps) {
  const { homeTeam, awayTeam } = match;
  const isBanker = match.prediction?.isBanker ?? false;

  const [expanded, setExpanded] = useState(match.prediction === null);
  const [homeGoals, setHomeGoals] = useState(match.prediction?.homeGoals ?? 0);
  const [awayGoals, setAwayGoals] = useState(match.prediction?.awayGoals ?? 0);
  const [touched, setTouched] = useState(match.prediction !== null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(match.prediction !== null ? 'saved' : 'idle');
  const [bankerLoading, setBankerLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => { if (debounceRef.current) clearTimeout(debounceRef.current); };
  }, []);

  function scheduleAutosave(hg: number, ag: number) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSaveStatus('saving');
    debounceRef.current = setTimeout(async () => {
      try {
        const pred = await apiFetch<PredictionDto>(`/api/matches/${match.id}/prediction`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ homeGoals: hg, awayGoals: ag }),
        });
        setSaveStatus('saved');
        onPredictionSaved(match.id, pred);
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        setSaveStatus(msg.toLowerCase().includes('started') ? 'started' : 'error');
      }
    }, 300);
  }

  function handleGoalChange(field: 'home' | 'away', delta: number) {
    const newHome = field === 'home' ? Math.max(0, Math.min(20, homeGoals + delta)) : homeGoals;
    const newAway = field === 'away' ? Math.max(0, Math.min(20, awayGoals + delta)) : awayGoals;
    if (newHome === homeGoals && newAway === awayGoals) return;
    setHomeGoals(newHome);
    setAwayGoals(newAway);
    if (!touched) setTouched(true);
    scheduleAutosave(newHome, newAway);
  }

  async function handleBankerClick() {
    if (bankerLoading) return;
    setBankerLoading(true);
    try {
      await apiFetch(`/api/rounds/${season}/${match.round}/banker`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: match.id }),
      });
      onBankerChange(match.id);
    } catch {
      // silently ignore
    } finally {
      setBankerLoading(false);
    }
  }

  const statusText =
    saveStatus === 'saving'  ? 'Saving…'
    : saveStatus === 'saved'   ? 'Saved automatically'
    : saveStatus === 'started' ? 'Match started — last pick counts'
    : saveStatus === 'error'   ? 'Error saving — try again'
    : 'Set your prediction';

  const statusGood = saveStatus === 'saved' || saveStatus === 'started';

  const hCode = teamCode(homeTeam.shortName);
  const aCode = teamCode(awayTeam.shortName);

  return (
    <article className={`card${isBanker ? ' card--banker' : ''}`}>
      {/* Header: kickoff time + banker button */}
      <div className="card-header">
        <span className="card-header__when">
          {formatKickoffForCard(match.kickoffAt)}
          {!expanded && saveStatus === 'saved' && (
            <span className="card-header__saved"> · Saved</span>
          )}
        </span>
        <button
          className={`banker-btn${isBanker ? ' banker-btn--on' : ''}`}
          onClick={handleBankerClick}
          disabled={bankerLoading}
          aria-pressed={isBanker}
        >
          <IconStar filled={isBanker} />
          {isBanker ? 'Banker · 2x' : 'Make banker'}
        </button>
      </div>

      {expanded ? (
        /* ── Expanded: code chip + full name + steppers ── */
        <>
          {/* Home row */}
          <div className="edit-team-row">
            <span className="edit-team-label">
              <span className="chip chip--code" aria-hidden="true">{hCode}</span>
              {homeTeam.shortName}
            </span>
            <div className="stepper">
              <button className="stepper__btn" onClick={() => handleGoalChange('home', -1)} aria-label="Fewer home goals">−</button>
              <span className={`stepper__val${!touched ? ' stepper__val--muted' : ''}`}>
                {touched ? homeGoals : '–'}
              </span>
              <button className="stepper__btn" onClick={() => handleGoalChange('home', 1)} aria-label="More home goals">+</button>
            </div>
          </div>

          {/* Away row */}
          <div className="edit-team-row">
            <span className="edit-team-label">
              <span className="chip chip--code" aria-hidden="true">{aCode}</span>
              {awayTeam.shortName}
            </span>
            <div className="stepper">
              <button className="stepper__btn" onClick={() => handleGoalChange('away', -1)} aria-label="Fewer away goals">−</button>
              <span className={`stepper__val${!touched ? ' stepper__val--muted' : ''}`}>
                {touched ? awayGoals : '–'}
              </span>
              <button className="stepper__btn" onClick={() => handleGoalChange('away', 1)} aria-label="More away goals">+</button>
            </div>
          </div>

          {/* Footer: status + Done */}
          <div className="card-footer">
            <span className={`card-status${statusGood ? ' card-status--good' : ''}`}>
              {statusText}
            </span>
            <button
              className={`done-btn${saveStatus === 'saved' ? ' done-btn--active' : ''}`}
              onClick={() => { if (saveStatus === 'saved') setExpanded(false); }}
            >
              Done
            </button>
          </div>
        </>
      ) : (
        /* ── Collapsed: CODE+CREST | pill | CREST+CODE  [Edit] ── */
        <div className="set-row">
          <div
            className="set-row__grid"
            aria-label={`${homeTeam.shortName} ${homeGoals}, ${awayTeam.shortName} ${awayGoals}`}
          >
            <div className="score-grid__home">
              <span className="score-grid__code">{hCode}</span>
              <span className="chip" aria-hidden="true">
                {homeTeam.crestUrl && <img src={homeTeam.crestUrl} alt="" />}
              </span>
            </div>
            <span className="score-pill">{homeGoals}–{awayGoals}</span>
            <div className="score-grid__away">
              <span className="chip" aria-hidden="true">
                {awayTeam.crestUrl && <img src={awayTeam.crestUrl} alt="" />}
              </span>
              <span className="score-grid__code">{aCode}</span>
            </div>
          </div>
          <button className="edit-btn" onClick={() => setExpanded(true)} aria-label="Edit prediction">Edit</button>
        </div>
      )}
    </article>
  );
}

// ── Fixture card (past / future / locked / signed-out) ───────────────────────

function FixtureCard({ match }: { match: MatchDto }) {
  const { homeTeam, awayTeam } = match;
  const hCode = teamCode(homeTeam.shortName);
  const aCode = teamCode(awayTeam.shortName);

  const isFinished = match.status === 'finished' && match.homeScore !== null && match.awayScore !== null;

  const whenText = (() => {
    const base = formatKickoffForCard(match.kickoffAt);
    if (isFinished) return `${new Date(match.kickoffAt).toLocaleDateString('en-US', { weekday: 'short' })} · Full time · Locked`;
    if (match.status === 'postponed') return `${new Date(match.kickoffAt).toLocaleDateString('en-US', { weekday: 'short' })} · Postponed`;
    if (match.status === 'cancelled') return `${new Date(match.kickoffAt).toLocaleDateString('en-US', { weekday: 'short' })} · Cancelled`;
    if (match.isLocked) return `${base} · Locked`;
    return base;
  })();

  const ptsText = match.prediction?.points != null ? `+${match.prediction.points} pts` : null;

  const pickText = (() => {
    if (!match.prediction) return null;
    const { homeGoals, awayGoals, result } = match.prediction;
    const resultLabel =
      result === 'exact' ? 'Exact'
      : result === 'outcome' ? 'Result'
      : result === 'miss' ? 'Miss'
      : null;
    return { score: `${homeGoals}–${awayGoals}`, result: resultLabel };
  })();

  return (
    <article className="card" style={{ gap: '8px' }}>
      <div className="card-header">
        <span className="card-header__when">{whenText}</span>
        {ptsText && <span className="pts-badge">{ptsText}</span>}
      </div>
      <div
        className="score-grid"
        aria-label={isFinished
          ? `${homeTeam.shortName} ${match.homeScore}, ${awayTeam.shortName} ${match.awayScore}`
          : `${homeTeam.shortName} vs ${awayTeam.shortName}`}
      >
        <div className="score-grid__home">
          <span className="score-grid__code">{hCode}</span>
          <span className="chip" aria-hidden="true">
            {homeTeam.crestUrl && <img src={homeTeam.crestUrl} alt="" />}
          </span>
        </div>
        {isFinished ? (
          <span className="score-pill">{match.homeScore}–{match.awayScore}</span>
        ) : match.status === 'postponed' ? (
          <span className="kickoff-time">PPD</span>
        ) : match.status === 'cancelled' ? (
          <span className="kickoff-time">VOI</span>
        ) : (
          <span className="kickoff-time">
            {new Date(match.kickoffAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })}
          </span>
        )}
        <div className="score-grid__away">
          <span className="chip" aria-hidden="true">
            {awayTeam.crestUrl && <img src={awayTeam.crestUrl} alt="" />}
          </span>
          <span className="score-grid__code">{aCode}</span>
        </div>
      </div>
      {pickText && (
        <span className="pick-line">
          Your pick: {pickText.score}
          {pickText.result && (
            <> · <span className="pick-line__result">{pickText.result}</span></>
          )}
        </span>
      )}
    </article>
  );
}

// ── MatchCard dispatcher ──────────────────────────────────────────────────────

function MatchCard({
  match,
  season,
  roundState,
  currentUser,
  onPredictionSaved,
  onBankerChange,
}: {
  match: MatchDto;
  season: number | null;
  roundState: RoundState;
  currentUser: MeResponse | null | undefined;
  onPredictionSaved: (matchId: number, pred: PredictionDto) => void;
  onBankerChange: (newBankerMatchId: number) => void;
}) {
  const canPredict =
    roundState === 'open'
    && !match.isLocked
    && currentUser !== null
    && currentUser !== undefined
    && season !== null;

  if (canPredict) {
    return (
      <PredictionCard
        match={match}
        season={season}
        onPredictionSaved={onPredictionSaved}
        onBankerChange={onBankerChange}
      />
    );
  }

  return <FixtureCard match={match} />;
}

// ── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  // Dark mode — set before paint to avoid flash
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

  // Avatar dropdown
  const [avatarOpen, setAvatarOpen] = useState(false);
  const avatarRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!avatarOpen) return;
    function handleClick(e: MouseEvent) {
      if (avatarRef.current && !avatarRef.current.contains(e.target as Node)) {
        setAvatarOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [avatarOpen]);

  // Auth state
  const [currentUser, setCurrentUser] = useState<MeResponse | null | undefined>(undefined);
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSubmitting, setUsernameSubmitting] = useState(false);

  // Round state
  const [season, setSeason] = useState<number | null>(null);
  const [openRound, setOpenRound] = useState<number | null>(null);
  const [displayRound, setDisplayRound] = useState<number | null>(getUrlRound());
  const [roundMatches, setRoundMatches] = useState<RoundMatchesResponse>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<MeResponse>('/api/me')
      .then(me => setCurrentUser(me))
      .catch(() => setCurrentUser(null));
  }, []);

  async function handleSignIn() {
    await authClient.signIn.social({ provider: 'google', callbackURL: '/' });
  }

  async function handleSignOut() {
    await authClient.signOut();
    setCurrentUser(null);
    setAvatarOpen(false);
  }

  async function handleChooseUsername(e: React.FormEvent) {
    e.preventDefault();
    setUsernameError(null);
    setUsernameSubmitting(true);
    try {
      const updated = await apiFetch<MeResponse>('/api/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: usernameInput }),
      });
      setCurrentUser(updated);
    } catch (err) {
      setUsernameError(err instanceof Error ? err.message : 'Something went wrong');
    } finally {
      setUsernameSubmitting(false);
    }
  }

  useEffect(() => {
    apiFetch<OpenRoundResponse>('/api/rounds/open')
      .then(({ season: s, round: open }) => {
        setSeason(s);
        setOpenRound(open);
        const urlRound = getUrlRound();
        const round = urlRound ?? open;
        if (!urlRound) window.history.replaceState(null, '', `/round/${round}`);
        setDisplayRound(round);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : 'Something went wrong');
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    const onPopState = () => {
      const r = getUrlRound();
      if (r !== null) { setRoundMatches([]); setLoading(true); setDisplayRound(r); }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    if (season === null || displayRound === null) return;
    let cancelled = false;
    setLoading(true);
    apiFetch<RoundMatchesResponse>(`/api/rounds/${season}/${displayRound}/matches`)
      .then(data => { if (!cancelled) { setRoundMatches(data); setLoading(false); } })
      .catch(err => { if (!cancelled) { setError(err instanceof Error ? err.message : 'Something went wrong'); setLoading(false); } });
    return () => { cancelled = true; };
  }, [season, displayRound, currentUser]);

  const navigate = (round: number) => {
    window.history.pushState(null, '', `/round/${round}`);
    setRoundMatches([]);
    setLoading(true);
    setDisplayRound(round);
  };

  function handlePredictionSaved(matchId: number, pred: PredictionDto) {
    setRoundMatches(prev => prev.map(m => m.id === matchId ? { ...m, prediction: pred } : m));
  }

  function handleBankerChange(newBankerMatchId: number) {
    setRoundMatches(prev => prev.map(m => ({
      ...m,
      prediction: m.prediction
        ? { ...m.prediction, isBanker: m.id === newBankerMatchId }
        : m.prediction,
    })));
  }

  const roundState: RoundState =
    openRound === null || displayRound === null ? 'open'
    : displayRound < openRound  ? 'past'
    : displayRound === openRound ? 'open'
    : 'future';

  const isSignedIn = currentUser !== null && currentUser !== undefined;
  const avatarInitial = isSignedIn
    ? (currentUser.username ?? currentUser.email).charAt(0).toUpperCase()
    : '';

  const predictedCount = roundMatches.filter(m => m.prediction !== null).length;
  const roundPoints = roundMatches.reduce((sum, m) => sum + (m.prediction?.points ?? 0), 0);
  const totalMatches = roundMatches.length;

  const roundSubtitle =
    roundState === 'open'   ? 'Open · each match locks at kickoff'
    : roundState === 'future' ? 'Predictions not open yet'
    : '';

  // Shared round nav button content
  const prevBtn = (className: string, iconSize?: number) => (
    <button
      className={className}
      onClick={() => displayRound && navigate(displayRound - 1)}
      disabled={!displayRound || displayRound <= 1}
      aria-label="Previous round"
    >
      <IconChevronLeft size={iconSize} />
    </button>
  );

  const nextBtn = (className: string, iconSize?: number) => (
    <button
      className={className}
      onClick={() => displayRound && navigate(displayRound + 1)}
      disabled={!displayRound || displayRound >= MAX_ROUND}
      aria-label="Next round"
    >
      <IconChevronRight size={iconSize} />
    </button>
  );

  return (
    <>
      {/* ── Header ── */}
      <header className="fp-header">
        <div className="fp-header__inner">
          {/* Logo + desktop nav */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '32px' }}>
            <a href="/" className="fp-logo">
              <span className="fp-logo__badge">FP</span>
              <span className="fp-logo__name">FootyProphet</span>
            </a>
            <nav className="header-nav" aria-label="Main">
              <a href="/" className="header-nav__link header-nav__link--active">Fixtures</a>
              <a href="/leaderboard" className="header-nav__link">Leaderboard</a>
            </nav>
          </div>

          {/* Theme toggle + user */}
          <div className="fp-header__right">
            <button
              className="theme-btn"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <IconSun /> : <IconMoon />}
            </button>

            {/* Desktop: avatar + username text */}
            {isSignedIn && (
              <div className="desktop-user">
                <span className="avatar" aria-hidden="true">{avatarInitial}</span>
                @{currentUser.username ?? currentUser.email.split('@')[0]}
              </div>
            )}

            {/* Mobile: avatar with dropdown / Sign in button */}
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
                  {avatarInitial}
                </button>
                {avatarOpen && (
                  <div className="avatar-menu">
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

      {/* ── Round nav bar (mobile only, sticky below header) ── */}
      {displayRound !== null && (
        <nav className="round-bar" aria-label="Round">
          {prevBtn('round-bar__btn')}
          <div className="round-bar__center">
            <h1 className="round-bar__title">Round {displayRound}</h1>
            {roundSubtitle && <span className="round-bar__sub">{roundSubtitle}</span>}
          </div>
          {nextBtn('round-bar__btn')}
        </nav>
      )}

      {/* ── Username picker banner ── */}
      {isSignedIn && currentUser.username === null && (
        <div className="username-banner">
          <span className="username-banner__label">Choose a username to start predicting:</span>
          <form style={{ display: 'flex', gap: '8px', alignItems: 'center', flexWrap: 'wrap' }} onSubmit={handleChooseUsername}>
            <input
              className="username-input"
              type="text"
              placeholder="e.g. alex123"
              value={usernameInput}
              onChange={e => setUsernameInput(e.target.value)}
              minLength={3}
              maxLength={20}
              required
            />
            <button className="username-btn" type="submit" disabled={usernameSubmitting}>
              {usernameSubmitting ? 'Saving…' : 'Save'}
            </button>
          </form>
          {usernameError && <span className="username-error">{usernameError}</span>}
        </div>
      )}

      {/* ── Main ── */}
      <main className="fp-main">
        {/* Round row + stats (desktop only) */}
        {displayRound !== null && (
          <div className="round-row">
            <div className="round-row__left">
              {prevBtn('round-row__btn', 18)}
              <div className="round-row__title-wrap">
                <h1 className="round-row__title">Round {displayRound}</h1>
                {roundSubtitle && <span className="round-row__sub">{roundSubtitle}</span>}
              </div>
              {nextBtn('round-row__btn', 18)}
            </div>
            {isSignedIn && !loading && (
              <div className="stats-boxes">
                <div className="stats-box">
                  <span className="stats-box__label">Predicted</span>
                  <span className="stats-box__value">
                    {predictedCount}{' '}
                    <span className="stats-box__of">of {totalMatches}</span>
                  </span>
                </div>
                <div className="stats-box">
                  <span className="stats-box__label">Round points</span>
                  <span className="stats-box__value">{roundPoints}</span>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Mobile stats card */}
        {isSignedIn && !loading && (
          <div className="stats-card">
            <div className="stats-card__group">
              <span className="stats-card__label">Predicted</span>
              <span className="stats-card__value">
                {predictedCount}{' '}
                <span className="stats-card__of">of {totalMatches}</span>
              </span>
            </div>
            <div className="stats-card__group stats-card__group--right">
              <span className="stats-card__label">Round points</span>
              <span className="stats-card__value">{roundPoints}</span>
            </div>
          </div>
        )}

        {/* Match cards */}
        {loading && <p className="status-msg">Loading…</p>}
        {error && <p className="status-msg">{error}</p>}

        {!loading && !error && (
          <div className="cards-area">
            {roundMatches.map(m => (
              <MatchCard
                key={m.id}
                match={m}
                season={season}
                roundState={roundState}
                currentUser={currentUser}
                onPredictionSaved={handlePredictionSaved}
                onBankerChange={handleBankerChange}
              />
            ))}
          </div>
        )}
      </main>

      {/* ── Mobile bottom nav ── */}
      <nav className="bottom-nav" aria-label="Main">
        <a href="/" className="bottom-nav__link bottom-nav__link--active">
          <IconCalendar />
          Fixtures
        </a>
        <a href="/leaderboard" className="bottom-nav__link">
          <IconBars />
          Leaderboard
        </a>
      </nav>
    </>
  );
}
