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

function formatSeason(season: number): string {
  return `${season}/${String(season + 1).slice(2)}`;
}

function formatKickoffForCard(isoString: string): string {
  const d = new Date(isoString);
  const weekday = d.toLocaleDateString('en-US', { weekday: 'short' });
  const time = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${weekday} · ${time}`;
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

interface CentreContent { main: string; sub: string; subMod: string; }

function centreContent(m: MatchDto): CentreContent {
  if (m.status === 'finished') {
    return { main: `${m.homeScore} – ${m.awayScore}`, sub: 'FT', subMod: 'finished' };
  }
  if (m.status === 'postponed') {
    return { main: 'PPD', sub: 'Postponed', subMod: 'postponed' };
  }
  if (m.status === 'cancelled') {
    return { main: 'VOI', sub: 'Void', subMod: 'cancelled' };
  }
  const time = new Date(m.kickoffAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return { main: time, sub: '', subMod: 'scheduled' };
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
      // silently ignore; the state stays unchanged
    } finally {
      setBankerLoading(false);
    }
  }

  const statusMod: string =
    saveStatus === 'saved'               ? 'saved'
    : saveStatus === 'saving'            ? 'saving'
    : saveStatus === 'error' || saveStatus === 'started' ? 'error'
    : 'prompt';

  const statusText: string =
    saveStatus === 'saving'              ? 'Saving…'
    : saveStatus === 'saved'             ? 'Saved automatically'
    : saveStatus === 'started'           ? 'Match started — last pick counts'
    : saveStatus === 'error'             ? 'Error saving — try again'
    : 'Set your prediction';

  return (
    <div className={`match-card match-card--open${isBanker ? ' match-card--banker' : ''}`}>
      {/* Header: kickoff time + banker button */}
      <div className="card-header">
        <span className="card-header__meta">
          {formatKickoffForCard(match.kickoffAt)}
          {saveStatus === 'saved' && (
            <span className="card-header__saved"> · Saved</span>
          )}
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
        /* ── Expanded view: steppers ── */
        <>
          <div className="stepper-row">
            <div className="stepper-team">
              {homeTeam.crestUrl && <img className="team__crest" src={homeTeam.crestUrl} alt="" />}
              <span className="stepper-team__name">{homeTeam.shortName}</span>
            </div>
            <div className="stepper">
              <button
                className="stepper__btn"
                onClick={() => handleGoalChange('home', -1)}
                aria-label="Fewer home goals"
              >−</button>
              <span className={`stepper__value${!touched ? ' stepper__value--dash' : ''}`}>
                {touched ? homeGoals : '–'}
              </span>
              <button
                className="stepper__btn"
                onClick={() => handleGoalChange('home', 1)}
                aria-label="More home goals"
              >+</button>
            </div>
          </div>

          <div className="stepper-row">
            <div className="stepper-team">
              {awayTeam.crestUrl && <img className="team__crest" src={awayTeam.crestUrl} alt="" />}
              <span className="stepper-team__name">{awayTeam.shortName}</span>
            </div>
            <div className="stepper">
              <button
                className="stepper__btn"
                onClick={() => handleGoalChange('away', -1)}
                aria-label="Fewer away goals"
              >−</button>
              <span className={`stepper__value${!touched ? ' stepper__value--dash' : ''}`}>
                {touched ? awayGoals : '–'}
              </span>
              <button
                className="stepper__btn"
                onClick={() => handleGoalChange('away', 1)}
                aria-label="More away goals"
              >+</button>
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
        /* ── Collapsed view: score summary + Edit ── */
        <div className="card-collapsed">
          <div className="match-teams">
            <div className="team">
              {homeTeam.crestUrl && <img className="team__crest" src={homeTeam.crestUrl} alt="" />}
              <span className="team__name">{homeTeam.shortName}</span>
            </div>
            <div className="match-centre">
              <div className="match-centre__main">{homeGoals}–{awayGoals}</div>
            </div>
            <div className="team team--away">
              {awayTeam.crestUrl && <img className="team__crest" src={awayTeam.crestUrl} alt="" />}
              <span className="team__name">{awayTeam.shortName}</span>
            </div>
          </div>
          <button className="edit-btn" onClick={() => setExpanded(true)}>Edit</button>
        </div>
      )}
    </div>
  );
}

// ── Generic fixture card (past / future / locked — Phase 3 will improve these) ─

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

  // Fallback: fixture display (Phase 3 will add locked/result/signed-out views)
  const { main, sub, subMod } = centreContent(match);
  const { homeTeam, awayTeam } = match;
  return (
    <div className={`match-card match-card--${roundState}`}>
      <div className="match-teams">
        <div className="team">
          {homeTeam.crestUrl && <img className="team__crest" src={homeTeam.crestUrl} alt="" />}
          <span className="team__name">{homeTeam.shortName}</span>
        </div>
        <div className="match-centre">
          <div className="match-centre__main">{main}</div>
          {sub && <div className={`match-centre__sub match-centre__sub--${subMod}`}>{sub}</div>}
        </div>
        <div className="team team--away">
          {awayTeam.crestUrl && <img className="team__crest" src={awayTeam.crestUrl} alt="" />}
          <span className="team__name">{awayTeam.shortName}</span>
        </div>
      </div>
    </div>
  );
}

// ── App ──────────────────────────────────────────────────────────────────────

export default function App() {
  // Dark mode: read localStorage then system preference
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

  // Auth state: undefined = not yet checked, null = signed out, object = signed in
  const [currentUser, setCurrentUser] = useState<MeResponse | null | undefined>(undefined);
  const [usernameInput, setUsernameInput] = useState('');
  const [usernameError, setUsernameError] = useState<string | null>(null);
  const [usernameSubmitting, setUsernameSubmitting] = useState(false);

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
      if (r !== null) {
        setRoundMatches([]);
        setLoading(true);
        setDisplayRound(r);
      }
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

  // Update a single match's prediction after autosave
  function handlePredictionSaved(matchId: number, pred: PredictionDto) {
    setRoundMatches(prev => prev.map(m =>
      m.id === matchId ? { ...m, prediction: pred } : m
    ));
  }

  // After a banker change, update isBanker across all matches in the round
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
  const predictedCount = roundMatches.filter(m => m.prediction !== null).length;
  const roundPoints = roundMatches.reduce((sum, m) => sum + (m.prediction?.points ?? 0), 0);

  return (
    <>
      <header className="header">
        <div className="header__title">FootyProphet</div>
        <div className="header__right">
          {season !== null && displayRound !== null && (
            <span className="header__subtitle">{formatSeason(season)} · Serie A</span>
          )}

          <button
            className="theme-toggle"
            onClick={() => setDarkMode(d => !d)}
            aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
          >
            {darkMode ? '☀' : '🌙'}
          </button>

          {currentUser === null && (
            <button className="btn btn--auth" onClick={handleSignIn}>
              Sign in
            </button>
          )}
          {isSignedIn && (
            <div className="header__user">
              {currentUser.username && (
                <span className="header__username">@{currentUser.username}</span>
              )}
              <button className="btn btn--signout" onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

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
            <button className="btn" type="submit" disabled={usernameSubmitting}>
              {usernameSubmitting ? 'Saving…' : 'Save'}
            </button>
            {usernameError && <span className="username-form__error">{usernameError}</span>}
          </form>
        </div>
      )}

      <main className="main">
        {displayRound !== null && (
          <div className="round-nav">
            <button
              className="round-nav__btn"
              onClick={() => navigate(displayRound - 1)}
              disabled={displayRound <= 1}
            >
              ← Prev
            </button>
            <div className="round-nav__label">
              <div className="round-nav__title">
                Round {displayRound}
                {roundState === 'open' && <span className="round-nav__badge">Open</span>}
              </div>
              {roundState === 'open' && (
                <div className="round-nav__subtitle">Each match locks at kickoff</div>
              )}
            </div>
            <button
              className="round-nav__btn"
              onClick={() => navigate(displayRound + 1)}
              disabled={displayRound >= MAX_ROUND}
            >
              Next →
            </button>
          </div>
        )}

        {/* Stats bar: show for open round when signed in */}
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
    </>
  );
}
