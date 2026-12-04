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

// ── SVG icons ────────────────────────────────────────────────────────────────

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

// ── Prediction card (open round, not locked, signed in with username) ─────────

interface PredictionCardProps {
  match: MatchDto;
  season: number;
  onPredictionSaved: (matchId: number, pred: PredictionDto) => void;
  onBankerChange: (newBankerMatchId: number) => () => void;
}

function PredictionCard({ match, season, onPredictionSaved, onBankerChange }: PredictionCardProps) {
  const { homeTeam, awayTeam } = match;
  const isBanker = match.prediction?.isBanker ?? false;

  const [mode, setMode] = useState<'edit' | 'set'>(match.prediction !== null ? 'set' : 'edit');
  const [homeGoals, setHomeGoals] = useState<number | null>(match.prediction?.homeGoals ?? null);
  const [awayGoals, setAwayGoals] = useState<number | null>(match.prediction?.awayGoals ?? null);
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(match.prediction !== null ? 'saved' : 'idle');
  const [bankerLoading, setBankerLoading] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Track latest goals for flush-on-unmount without stale closures
  const latestGoalsRef = useRef<{ home: number | null; away: number | null }>({
    home: match.prediction?.homeGoals ?? null,
    away: match.prediction?.awayGoals ?? null,
  });

  useEffect(() => {
    latestGoalsRef.current = { home: homeGoals, away: awayGoals };
  }, [homeGoals, awayGoals]);

  // On unmount (round navigation), flush any pending debounced save
  const matchIdRef = useRef(match.id);
  useEffect(() => {
    return () => {
      if (debounceRef.current) {
        clearTimeout(debounceRef.current);
        const { home, away } = latestGoalsRef.current;
        if (home !== null && away !== null) {
          void apiFetch(`/api/matches/${matchIdRef.current}/prediction`, {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ homeGoals: home, awayGoals: away }),
          });
        }
      }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function scheduleAutosave(h: number, a: number) {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    setSaveStatus('saving');
    debounceRef.current = setTimeout(async () => {
      debounceRef.current = null;
      try {
        const pred = await apiFetch<PredictionDto>(`/api/matches/${match.id}/prediction`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ homeGoals: h, awayGoals: a }),
        });
        setSaveStatus('saved');
        onPredictionSaved(match.id, pred);
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        setSaveStatus(msg.toLowerCase().includes('started') ? 'started' : 'error');
      }
    }, 300);
  }

  // Design rule: first stepper tap on a null value sets it to 0 (delta not applied)
  function handleGoalChange(field: 'home' | 'away', delta: number) {
    const rawH = homeGoals;
    const rawA = awayGoals;
    const newH = field === 'home'
      ? (rawH === null ? 0 : Math.max(0, Math.min(20, rawH + delta)))
      : rawH;
    const newA = field === 'away'
      ? (rawA === null ? 0 : Math.max(0, Math.min(20, rawA + delta)))
      : rawA;
    setHomeGoals(newH);
    setAwayGoals(newA);
    if (newH !== null && newA !== null) {
      scheduleAutosave(newH, newA);
    }
  }

  async function handleDoneOrEdit() {
    if (mode === 'set') {
      setMode('edit');
      return;
    }
    if (homeGoals === null || awayGoals === null) return; // button is visually disabled

    if (debounceRef.current) {
      // Flush: cancel debounce, save immediately before collapsing
      clearTimeout(debounceRef.current);
      debounceRef.current = null;
      setSaveStatus('saving');
      try {
        const pred = await apiFetch<PredictionDto>(`/api/matches/${match.id}/prediction`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ homeGoals, awayGoals }),
        });
        setSaveStatus('saved');
        onPredictionSaved(match.id, pred);
        setMode('set');
      } catch (e) {
        const msg = e instanceof Error ? e.message : '';
        setSaveStatus(msg.toLowerCase().includes('started') ? 'started' : 'error');
      }
      return;
    }

    if (saveStatus === 'saved') setMode('set');
  }

  async function handleBankerClick() {
    if (bankerLoading) return;
    setBankerLoading(true);
    const rollback = onBankerChange(match.id); // optimistic update
    try {
      await apiFetch(`/api/rounds/${season}/${match.round}/banker`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ matchId: match.id }),
      });
    } catch {
      rollback(); // revert optimistic update
    } finally {
      setBankerLoading(false);
    }
  }

  const done = homeGoals !== null && awayGoals !== null;
  const isSet = mode === 'set' && done;
  const stepVis: React.CSSProperties['visibility'] = isSet ? 'hidden' : 'visible';

  const statusText = isSet
    ? 'Saved · tap Edit to change'
    : done
      ? (saveStatus === 'saving'   ? 'Saving…'
       : saveStatus === 'started'  ? 'This match has started · locked'
       : saveStatus === 'error'    ? 'Save failed · try again'
       : 'Saved automatically')
    : 'Set your prediction';
  const statusColor =
    (!isSet && done && saveStatus === 'started') ? 'var(--banker)'
    : (!isSet && done && saveStatus === 'error')   ? 'var(--banker)'
    : (!isSet && done && saveStatus === 'saved')   ? 'var(--good)'
    : 'var(--muted)';

  const btnBg     = isSet ? 'var(--surface)' : (done ? '#15803D' : 'var(--seg)');
  const btnColor  = isSet ? 'var(--text3)'   : (done ? '#FFFFFF'  : 'var(--muted)');
  const btnBorder = isSet ? 'var(--border)'  : (done ? '#15803D'  : 'var(--seg)');

  return (
    <article className={`card${isBanker ? ' card--banker' : ''}`}>
      {/* Row 1: kickoff time + 2× button */}
      <div className="card-row-top">
        <span className="card-when">
          {formatKickoffForCard(match.kickoffAt)}
          {isSet && saveStatus === 'saved' && <span className="card-saved"> · Saved</span>}
        </span>
        <button
          className={`banker-btn${isBanker ? ' banker-btn--on' : ''}`}
          onClick={handleBankerClick}
          disabled={bankerLoading}
          aria-pressed={isBanker}
        >
          <IconStar filled={isBanker} />
          2× points
        </button>
      </div>

      {/* Row 2: Home team + stepper */}
      <div className="card-row-team">
        <span className="team-label">
          <span className="chip" aria-hidden="true">
            {homeTeam.crestUrl && <img src={homeTeam.crestUrl} alt="" />}
          </span>
          <span className="team-name">{homeTeam.shortName}</span>
        </span>
        <div className="stepper-group">
          <button className="stepper-btn" style={{ visibility: stepVis }} onClick={() => handleGoalChange('home', -1)} aria-label="Fewer home goals">−</button>
          <span className="stepper-val" style={{ color: homeGoals === null ? 'var(--muted)' : 'var(--text)' }}>
            {homeGoals === null ? '–' : homeGoals}
          </span>
          <button className="stepper-btn" style={{ visibility: stepVis }} onClick={() => handleGoalChange('home', 1)} aria-label="More home goals">+</button>
        </div>
      </div>

      {/* Row 3: Away team + stepper */}
      <div className="card-row-team">
        <span className="team-label">
          <span className="chip" aria-hidden="true">
            {awayTeam.crestUrl && <img src={awayTeam.crestUrl} alt="" />}
          </span>
          <span className="team-name">{awayTeam.shortName}</span>
        </span>
        <div className="stepper-group">
          <button className="stepper-btn" style={{ visibility: stepVis }} onClick={() => handleGoalChange('away', -1)} aria-label="Fewer away goals">−</button>
          <span className="stepper-val" style={{ color: awayGoals === null ? 'var(--muted)' : 'var(--text)' }}>
            {awayGoals === null ? '–' : awayGoals}
          </span>
          <button className="stepper-btn" style={{ visibility: stepVis }} onClick={() => handleGoalChange('away', 1)} aria-label="More away goals">+</button>
        </div>
      </div>

      {/* Row 4: Status text + Done/Edit button */}
      <div className="card-row-bottom">
        <span className="card-status" style={{ color: statusColor }}>{statusText}</span>
        <button
          className="card-btn"
          onClick={handleDoneOrEdit}
          aria-disabled={!isSet && !done ? 'true' : 'false'}
          style={{ background: btnBg, color: btnColor, borderColor: btnBorder }}
        >
          {isSet ? 'Edit' : 'Done'}
        </button>
      </div>
    </article>
  );
}

// ── Fixture card (locked / past / future / signed-out) ───────────────────────
// Same 4-row structure as PredictionCard so grid rows stay the same height.

function FixtureCard({ match }: { match: MatchDto }) {
  const { homeTeam, awayTeam } = match;
  const isFinished = match.status === 'finished';

  const whenText = (() => {
    const wd = new Date(match.kickoffAt).toLocaleDateString('en-US', { weekday: 'short' });
    if (isFinished)                    return `${wd} · Full time · Locked`;
    if (match.status === 'postponed')  return `${wd} · Postponed`;
    if (match.status === 'cancelled')  return `${wd} · Cancelled`;
    if (match.isLocked)                return `${wd} · In progress`;
    return formatKickoffForCard(match.kickoffAt);
  })();

  const pts = match.prediction?.points ?? null;
  const ptsText = pts !== null ? `+${pts} pts` : null;
  const ptsBadgeClass =
    (pts === 6 || pts === 2) ? 'pts-badge pts-badge--banker'
    : (pts === 3 || pts === 1) ? 'pts-badge'
    : 'pts-badge pts-badge--muted';

  const pickText = (() => {
    if (!match.prediction) return null;
    const { homeGoals, awayGoals, result, isBanker } = match.prediction;
    if (homeGoals === null || awayGoals === null) return null;
    const r = result === 'exact' ? 'Exact' : result === 'outcome' ? 'Result' : result === 'miss' ? 'Miss' : null;
    return { score: `${homeGoals}–${awayGoals}`, result: r, isBanker };
  })();

  return (
    <article className={`card${pickText?.isBanker ? ' card--banker' : ''}`}>
      {/* Row 1: kickoff time + pts badge */}
      <div className="card-row-top">
        <span className="card-when">{whenText}</span>
        {ptsText && <span className={ptsBadgeClass}>{ptsText}</span>}
      </div>

      {/* Row 2: Home team + score.
          margin-right:48px on the score aligns it with the value in PredictionCard's
          stepper group (44px button + 4px gap = 48px offset from the right edge). */}
      <div className="card-row-team">
        <span className="team-label">
          <span className="chip" aria-hidden="true">
            {homeTeam.crestUrl && <img src={homeTeam.crestUrl} alt="" />}
          </span>
          <span className="team-name">{homeTeam.shortName}</span>
        </span>
        <span className="score-val">
          {match.homeScore !== null ? match.homeScore : '–'}
        </span>
      </div>

      {/* Row 3: Away team + score */}
      <div className="card-row-team">
        <span className="team-label">
          <span className="chip" aria-hidden="true">
            {awayTeam.crestUrl && <img src={awayTeam.crestUrl} alt="" />}
          </span>
          <span className="team-name">{awayTeam.shortName}</span>
        </span>
        <span className="score-val">
          {match.awayScore !== null ? match.awayScore : '–'}
        </span>
      </div>

      {/* Row 4: Pick line (or empty row to maintain uniform card height) */}
      <div className="card-row-bottom">
        {pickText && (
          <span className="pick-line">
            Your pick: {pickText.score}
            {pickText.result && <> · <span className="pick-line__result">{pickText.result}</span></>}
            {pickText.isBanker && <> · <span className="pick-line__banker">2× points</span></>}
          </span>
        )}
      </div>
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
  onBankerChange: (newBankerMatchId: number) => () => void;
}) {
  const canPredict =
    roundState === 'open'
    && !match.isLocked
    && currentUser !== null
    && currentUser !== undefined
    && currentUser.username !== null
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

  // Optimistic banker update. Returns a rollback function.
  function handleBankerChange(newBankerMatchId: number): () => void {
    const snapshot = roundMatches;
    setRoundMatches(prev => prev.map(m => ({
      ...m,
      prediction: m.prediction
        ? { ...m.prediction, isBanker: m.id === newBankerMatchId }
        : m.prediction,
    })));
    return () => setRoundMatches(snapshot);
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

          <div className="fp-header__right">
            <button
              className="theme-btn"
              onClick={() => setDarkMode(d => !d)}
              aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            >
              {darkMode ? <IconSun /> : <IconMoon />}
            </button>

            {isSignedIn && (
              <div className="desktop-user">
                <span className="avatar" aria-hidden="true">{avatarInitial}</span>
                @{currentUser.username ?? currentUser.email.split('@')[0]}
              </div>
            )}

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
                    <button className="avatar-menu__item" onClick={handleSignOut}>Sign out</button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {/* ── Round nav bar (mobile, sticky below header) ── */}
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
        {/* Round row + stats boxes (desktop only) */}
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

        {/* 2× hint text: open round, signed in with username */}
        {isSignedIn && currentUser.username !== null && roundState === 'open' && !loading && (
          <p className="hint-text">
            Pick one match per round for <span className="hint-text__banker">2× points</span>.
          </p>
        )}

        {loading && <p className="status-msg">Loading…</p>}
        {error && <p className="status-msg">{error}</p>}

        {!loading && !error && (
          <>
            {roundState === 'future' && (
              <p className="status-msg" style={{ paddingTop: 0 }}>Predictions not open yet</p>
            )}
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
          </>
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
