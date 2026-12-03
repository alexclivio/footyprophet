import { useEffect, useState } from 'react';
import type { CurrentRoundResponse, MatchDto, RoundMatchesResponse } from '@pronostico/shared';
import { apiFetch } from './api';
import './App.css';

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

interface CentreContent {
  main: string;
  sub: string;
  subMod: string;
}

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
  const d = new Date(m.kickoffAt);
  const time = d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return { main: time, sub: '', subMod: 'scheduled' };
}

function MatchCard({ match }: { match: MatchDto }) {
  const { main, sub, subMod } = centreContent(match);
  const { homeTeam, awayTeam } = match;
  return (
    <div className="match-card">
      <div className="match-teams">
        <div className="team">
          {homeTeam.crestUrl && (
            <img className="team__crest" src={homeTeam.crestUrl} alt="" />
          )}
          <span className="team__name">{homeTeam.shortName}</span>
        </div>

        <div className="match-centre">
          <div className="match-centre__main">{main}</div>
          {sub && (
            <div className={`match-centre__sub match-centre__sub--${subMod}`}>{sub}</div>
          )}
        </div>

        <div className="team team--away">
          {awayTeam.crestUrl && (
            <img className="team__crest" src={awayTeam.crestUrl} alt="" />
          )}
          <span className="team__name">{awayTeam.shortName}</span>
        </div>
      </div>
    </div>
  );
}

export default function App() {
  const [current, setCurrent] = useState<CurrentRoundResponse | null>(null);
  const [roundMatches, setRoundMatches] = useState<RoundMatchesResponse>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<CurrentRoundResponse>('/api/rounds/current')
      .then(({ season, round }) => {
        setCurrent({ season, round });
        return apiFetch<RoundMatchesResponse>(`/api/rounds/${season}/${round}/matches`);
      })
      .then(data => {
        setRoundMatches(data);
        setLoading(false);
      })
      .catch(err => {
        setError(err instanceof Error ? err.message : 'Something went wrong');
        setLoading(false);
      });
  }, []);

  const groups = groupByDate(roundMatches);

  return (
    <>
      <header className="header">
        <div className="header__title">Pronostico</div>
        {current && (
          <div className="header__subtitle">
            Round {current.round} · {formatSeason(current.season)}
          </div>
        )}
      </header>

      <main className="main">
        {loading && <p className="status-message">Loading…</p>}
        {error && <p className="status-message">{error}</p>}
        {!loading && !error && groups.map(([date, dayMatches]) => (
          <div key={date} className="date-group">
            <div className="date-heading">{date}</div>
            <div className="match-list">
              {dayMatches.map(m => <MatchCard key={m.id} match={m} />)}
            </div>
          </div>
        ))}
      </main>
    </>
  );
}
