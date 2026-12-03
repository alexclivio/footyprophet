import { useEffect, useState } from 'react';
import type { MatchDto, MeResponse, OpenRoundResponse, RoundMatchesResponse } from '@footyprophet/shared';
import { apiFetch } from './api';
import { authClient } from './auth-client';
import './App.css';

const MAX_ROUND = 38;

type RoundState = 'past' | 'open' | 'future';

function getUrlRound(): number | null {
  const m = window.location.pathname.match(/^\/round\/(\d+)$/);
  if (!m) return null;
  const n = parseInt(m[1], 10);
  return n >= 1 && n <= MAX_ROUND ? n : null;
}

function formatSeason(season: number): string {
  return `${season}/${String(season + 1).slice(2)}`;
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
    return { main: `${m.homeScore} - ${m.awayScore}`, sub: 'FT', subMod: 'finished' };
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

function MatchCard({ match, roundState }: { match: MatchDto; roundState: RoundState }) {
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

      {/* Placeholder row for step 7: prediction inputs (open) or prediction result (past) */}
      <div className="match-prediction" />
    </div>
  );
}

export default function App() {
  // undefined = not yet checked, null = not signed in, object = signed in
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

  // Check sign-in status once on mount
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

  // On mount: resolve open round, then set the display round from URL or open round
  useEffect(() => {
    apiFetch<OpenRoundResponse>('/api/rounds/open')
      .then(({ season: s, round: open }) => {
        setSeason(s);
        setOpenRound(open);
        const urlRound = getUrlRound();
        const round = urlRound ?? open;
        if (!urlRound) {
          window.history.replaceState(null, '', `/round/${round}`);
        }
        setDisplayRound(round);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : 'Something went wrong');
        setLoading(false);
      });
  }, []);

  // Browser back / forward — reset display state before changing round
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

  // Fetch matches whenever the displayed round changes.
  // Uses a cancellation flag so a slow earlier fetch can't overwrite a newer one.
  useEffect(() => {
    if (season === null || displayRound === null) return;
    let cancelled = false;
    apiFetch<RoundMatchesResponse>(`/api/rounds/${season}/${displayRound}/matches`)
      .then(data => {
        if (!cancelled) {
          setRoundMatches(data);
          setLoading(false);
        }
      })
      .catch(err => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Something went wrong');
          setLoading(false);
        }
      });
    return () => { cancelled = true; };
  }, [season, displayRound]);

  const navigate = (round: number) => {
    window.history.pushState(null, '', `/round/${round}`);
    setRoundMatches([]);
    setLoading(true);
    setDisplayRound(round);
  };

  const roundState: RoundState =
    openRound === null || displayRound === null ? 'open'
    : displayRound < openRound ? 'past'
    : displayRound === openRound ? 'open'
    : 'future';

  const groups = groupByDate(roundMatches);

  return (
    <>
      <header className="header">
        <div className="header__title">FootyProphet</div>
        <div className="header__right">
          {season !== null && displayRound !== null && (
            <span className="header__subtitle">{formatSeason(season)} · Serie A</span>
          )}
          {currentUser === undefined && null}
          {currentUser === null && (
            <button className="btn btn--auth" onClick={handleSignIn}>
              Sign in with Google
            </button>
          )}
          {currentUser !== null && currentUser !== undefined && (
            <div className="header__user">
              {currentUser.username && (
                <span className="header__username">@{currentUser.username}</span>
              )}
              <button className="btn btn--auth btn--signout" onClick={handleSignOut}>
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>

      {currentUser !== null && currentUser !== undefined && currentUser.username === null && (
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
            <span className="round-nav__label">
              Round {displayRound}
              {roundState === 'open' && <span className="round-nav__badge">Open</span>}
            </span>
            <button
              className="round-nav__btn"
              onClick={() => navigate(displayRound + 1)}
              disabled={displayRound >= MAX_ROUND}
            >
              Next →
            </button>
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
                <MatchCard key={m.id} match={m} roundState={roundState} />
              ))}
            </div>
          </div>
        ))}
      </main>
    </>
  );
}
