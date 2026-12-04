import type { PredictionResult } from '@footyprophet/shared';

type Outcome = 'home' | 'draw' | 'away';

function getOutcome(home: number, away: number): Outcome {
  if (home > away) return 'home';
  if (away > home) return 'away';
  return 'draw';
}

export function scorePrediction(
  predHome: number,
  predAway: number,
  actualHome: number,
  actualAway: number,
  isBanker: boolean,
): { points: number; result: PredictionResult } {
  if (predHome === actualHome && predAway === actualAway) {
    return { points: isBanker ? 6 : 3, result: 'exact' };
  }
  if (getOutcome(predHome, predAway) === getOutcome(actualHome, actualAway)) {
    return { points: isBanker ? 2 : 1, result: 'outcome' };
  }
  return { points: 0, result: 'miss' };
}
