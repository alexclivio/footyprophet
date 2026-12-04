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

// 3-letter short code from team shortName.
// TODO: replace with tla field once added to schema (e.g. "AC Milan" gives "ACM" here, not "MIL")
function teamCode(shortName: string): string {
  return shortName.slice(0, 3).toUpperCase();
}

function groupByDate(matchList: MatchDto[]): [string, MatchDto[]][] {
  const groups = new Map<string, MatchDto[]>();
  for (const m of matchList) {
    const label = new Date(m.kickoffAt).toLocaleDateString('en-GB', {
      weekday: 'long', day: 'numeric', month: 'long',
    });
    const bucket = groups.get(label) ?? [];
    bucket.push(m);
    groups.set(label, bucket);
  }
  return [...groups.entries()];
}

// ── SVG icons ────────────────────────────────────────────────────────────────

function IconCalendar() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
      <line x1="16" y1="2" x2="16" y2="6"/>
      <line x1="8" y1="2" x2="8" y2="6"/>
      <line x1="3" y1="10" x2="21" y2="10"/>
    </svg>
  );
}

function IconBars() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="18" y1="20" x2="18" y2="10"/>
      <line x1="12" y1="20" x2="12" y2="4"/>
      <line x1="6" y1="20" x2="6" y2="14"/>
    </svg>
  );
}

// ── Crest circle ─────────────────────────────────────────────────────────────

function CrestCircle({ crestUrl }: { crestUrl: string | null }) {
  return (
    <div className="crest-circle">
      {crestUrl && <img src={crestUrl} alt="" />}
    </div>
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

  const statusMod =
    saveStatus === 'saved'  ? 'saved'
    : saveStatus === 'saving' ? 'saving'
    : saveStatus === 'error' || saveStatus === 'started' ? 'error'
    : 'prompt';

  const statusText =
    saveStatus === 'saving'  ? 'Saving…'
    : saveStatus === 'saved'   ? 'Saved automatically'
    : saveStatus === 'started' ? 'Match started — last pick counts'
    : saveStatus === 'error'   ? 'Error saving — try again'
    : 'Set your prediction';

  return (
    <div className={`match-card match-card--open${isBanker ? ' match-card--banker' : ''}`}>
      {/* Header: kickoff time + banker button */}
      <div className="card-header">
        <span className="card-header__meta">
          {formatKickoffForCard(match.kickoffAt)}
          {saveStatus === 'saved' && <span className="card-header__saved"> · Saved</span>}
        </span>
        <button
          className={`banker-btn${isBanker ? ' banker-btn--active' : ''}`}
          onClick={handleBankerClick}
          disabled={saveStatus !== 'saved' || bankerLoading}
          aria-label={isBanker ? 'Remove banker' : 'Make this your banker'}
        >
          {isBanker ? '★ Banker · 2×' : '☆ Make banker'}
        </button>
      </div>

      {expanded ? (
        /* ── Expanded: steppers with code badge + full name ── */
        <>
          <div className="stepper-row">
            <div className="stepper-team">
              <CrestCircle crestUrl={homeTeam.crestUrl} />
              <span className="stepper-team__name">{homeTeam.shortName}</span>
            </div>
            <div className="stepper">
              <button className="stepper__btn" onClick={() => handleGoalChange('home', -1)} aria-label="Fewer home goals">−</button>
              <span className={`stepper__value${!touched ? ' stepper__value--dash' : ''}`}>
                {touched ? homeGoals : '–'}
              </span>
              <button className="stepper__btn" onClick={() => handleGoalChange('home', 1)} aria-label="More home goals">+</button>
            </div>
          </div>

          <div className="stepper-row">
            <div className="stepper-team">
              <CrestCircle crestUrl={awayTeam.crestUrl} />
              <span className="stepper-team__name">{awayTeam.shortName}</span>
            </div>
            <div className="stepper">
              <button className="stepper__btn" onClick={() => handleGoalChange('away', -1)} aria-label="Fewer away goals">−</button>
              <span className={`stepper__value${!touched ? ' stepper__value--dash' : ''}`}>
                {touched ? awayGoals : '–'}
              </span>
              <button className="stepper__btn" onClick={() => handleGoalChange('away', 1)} aria-label="More away goals">+</button>
            </div>
          </div>

          <div className="card-footer">
            <span className={`card-footer__status card-footer__status--${statusMod}`}>
              {statusText}
            </span>
            <button
              className={`done-btn${saveStatus === 'saved' ? ' done-btn--active' : ''}`}
              onClick={() => { if (saveStatus === 'saved') setExpanded(false); }}
              disabled={saveStatus !== 'saved'}
            >
              Done
            </button>
          </div>
        </>
      ) : (
        /* ── Collapsed: CODE+CREST | pill | CREST+CODE  [Edit] ── */
        <div className="collapsed-row">
          <div className="collapsed-row__teams">
            <div className="collapsed-row__home">
              <span className="team-code">{teamCode(homeTeam.shortName)}</span>
              <CrestCircle crestUrl={homeTeam.crestUrl} />
            </div>
            <span className="score-pill">{homeGoals}–{awayGoals}</span>
            <div className="collapsed-row__away">
              <CrestCircle crestUrl={awayTeam.crestUrl} />
              <span className="team-code">{teamCode(awayTeam.shortName)}</span>
            </div>
          </div>
          <button className="edit-btn" onClick={() => setExpanded(true)}>Edit</button>
        </div>
      )}
    </div>
  );
}

// ── Generic fixture card (past / future / locked) ─────────────────────────────

function FixtureCard({ match, roundState }: { match: MatchDto; roundState: RoundState }) {
  const { homeTeam, awayTeam } = match;

  let centreEl: React.ReactNode;
  let subText = '';
  let subMod = '';

  if (match.status === 'finished' && match.homeScore !== null && match.awayScore !== null) {
    centreEl = <span className="score-pill">{match.homeScore}–{match.awayScore}</span>;
    subText = 'FT';
    subMod = 'finished';
  } else if (match.status === 'postponed') {
    centreEl = <span className="score-pill">PPD</span>;
    subMod = 'postponed';
  } else if (match.status === 'cancelled') {
    centreEl = <span className="score-pill">VOI</span>;
    subMod = 'cancelled';
  } else {
    const time = new Date(match.kickoffAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
    centreEl = <span className="score-pill">{time}</span>;
  }

  return (
    <div className={`match-card match-card--${roundState}`}>
      <div className="fixture-row">
        <div className="fixture-row__home">
          <span className="team-code">{teamCode(homeTeam.shortName)}</span>
          <CrestCircle crestUrl={homeTeam.crestUrl} />
        </div>
        <div className="fixture-row__centre">
          {centreEl}
          {subText && <div className={`fixture-row__sub fixture-row__sub--${subMod}`}>{subText}</div>}
        </div>
        <div className="fixture-row__away">
          <CrestCircle crestUrl={awayTeam.crestUrl} />
          <span className="team-code">{teamCode(awayTeam.shortName)}</span>
        </div>
      </div>
    </div>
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

  return <FixtureCard match={match} roundState={roundState} />;
}

// ── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  // Dark mode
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

  const groups = groupByDate(roundMatches);
  const isSignedIn = currentUser !== null && currentUser !== undefined;
  const avatarInitial = isSignedIn
    ? (currentUser.username ?? currentUser.email).charAt(0).toUpperCase()
    : '';

  const predictedCount = roundMatches.filter(m => m.prediction !== null).length;
  const roundPoints = roundMatches.reduce((sum, m) => sum + (m.prediction?.points ?? 0), 0);

  return (
    <>
      {/* ── Header ── */}
      <header className="header">
        <div className="header__left">
          <div className="header__logo">FP</div>
          <span className="header__wordmark">FootyProphet</span>
          <nav className="header__nav">
            <a href="/" className="header__nav-link header__nav-link--active">Fixtures</a>
            <a href="/leaderboard" className="header__nav-link">Leaderboard</a>
          </nav>
        </div>

        <div className="header__right">
          <button
            className="theme-toggle"
            onClick={() => setDarkMode(d => !d)}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? '☀' : '🌙'}
          </button>

          {currentUser === null && (
            <button className="btn-signin" onClick={handleSignIn}>Sign in</button>
          )}

          {isSignedIn && (
            <>
              {currentUser.username && (
                <span className="header__username">@{currentUser.username}</span>
              )}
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
            </>
          )}
        </div>
      </header>

      {/* ── Username picker banner ── */}
      {isSignedIn && currentUser.username === null && (
        <div className="username-banner">
          <form className="username-form" onSubmit={handleChooseUsername}>
            <span className="username-banner__label">Choose a username to start predicting:</span>
            <input
              className="username-form__input"
              type="text"
              placeholder="e.g. alex123"
              value={usernameInput}
              onChange={e => setUsernameInput(e.target.value)}
              minLength={3}
              maxLength={20}
              required
            />
            <button className="btn-sm" type="submit" disabled={usernameSubmitting}>
              {usernameSubmitting ? 'Saving…' : 'Save'}
            </button>
            {usernameError && <span className="username-form__error">{usernameError}</span>}
          </form>
        </div>
      )}

      {/* ── Main content ── */}
      <main className="main">
        <div className="round-section">
          {/* Round navigator */}
          {displayRound !== null && (
            <div className="round-nav">
              <button
                className="round-nav__btn"
                onClick={() => navigate(displayRound - 1)}
                disabled={displayRound <= 1}
                aria-label="Previous round"
              >
                ‹
              </button>
              <div className="round-nav__label">
                <div className="round-nav__title">Round {displayRound}</div>
                {roundState === 'open' && (
                  <div className="round-nav__subtitle">Open · each match locks at kickoff</div>
                )}
              </div>
              <button
                className="round-nav__btn"
                onClick={() => navigate(displayRound + 1)}
                disabled={displayRound >= MAX_ROUND}
                aria-label="Next round"
              >
                ›
              </button>
            </div>
          )}

          {/* Stats (open round + signed in) */}
          {roundState === 'open' && isSignedIn && !loading && (
            <div className="round-stats">
              <div className="round-stat">
                <div className="round-stat__label">Predicted</div>
                <div className="round-stat__value">
                  {predictedCount} <span>of {roundMatches.length}</span>
                </div>
              </div>
              <div className="round-stat">
                <div className="round-stat__label">Round points</div>
                <div className="round-stat__value">{roundPoints}</div>
              </div>
            </div>
          )}
        </div>

        {roundState === 'future' && !loading && (
          <p className="round-notice">Predictions for this round aren't open yet.</p>
        )}

        {loading && <p className="status-message">Loading…</p>}
        {error && <p className="status-message">{error}</p>}

        {!loading && !error && groups.map(([date, dayMatches]) => (
          <div key={date} className="date-group">
            <div className="date-heading">{date}</div>
            <div className="match-list">
              {dayMatches.map(m => (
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
          </div>
        ))}
      </main>

      {/* ── Mobile bottom nav ── */}
      <nav className="bottom-nav" aria-label="Main navigation">
        <a href="/" className="bottom-nav__item bottom-nav__item--active">
          <IconCalendar />
          Fixtures
        </a>
        <a href="/leaderboard" className="bottom-nav__item">
          <IconBars />
          Leaderboard
        </a>
      </nav>
    </>
  );
}
