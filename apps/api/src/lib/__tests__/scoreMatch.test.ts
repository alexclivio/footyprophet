import { describe, it, expect } from 'vitest';
import { scorePrediction } from '../scoreMatch';

describe('scorePrediction', () => {
  // ── Exact score ──────────────────────────────────────────────────────────────

  it('exact score, not banker → 3 pts, exact', () => {
    expect(scorePrediction(2, 1, 2, 1, false)).toEqual({ points: 3, result: 'exact' });
  });

  it('exact score 0-0, not banker → 3 pts, exact', () => {
    expect(scorePrediction(0, 0, 0, 0, false)).toEqual({ points: 3, result: 'exact' });
  });

  it('exact score, banker → 6 pts, exact (2× applied)', () => {
    expect(scorePrediction(2, 1, 2, 1, true)).toEqual({ points: 6, result: 'exact' });
  });

  it('exact score 0-0, banker → 6 pts, exact', () => {
    expect(scorePrediction(0, 0, 0, 0, true)).toEqual({ points: 6, result: 'exact' });
  });

  // ── Correct outcome only ─────────────────────────────────────────────────────

  it('correct home-win outcome, wrong score, not banker → 1 pt, outcome', () => {
    expect(scorePrediction(1, 0, 3, 1, false)).toEqual({ points: 1, result: 'outcome' });
  });

  it('correct draw outcome, wrong score, not banker → 1 pt, outcome', () => {
    expect(scorePrediction(1, 1, 2, 2, false)).toEqual({ points: 1, result: 'outcome' });
  });

  it('correct away-win outcome, wrong score, not banker → 1 pt, outcome', () => {
    expect(scorePrediction(0, 2, 1, 3, false)).toEqual({ points: 1, result: 'outcome' });
  });

  it('correct outcome, banker → 2 pts, outcome (2× applied)', () => {
    expect(scorePrediction(1, 0, 3, 1, true)).toEqual({ points: 2, result: 'outcome' });
  });

  it('correct draw outcome, banker → 2 pts, outcome', () => {
    expect(scorePrediction(1, 1, 2, 2, true)).toEqual({ points: 2, result: 'outcome' });
  });

  // ── Wrong outcome ─────────────────────────────────────────────────────────────

  it('predicted home win, actual away win, not banker → 0 pts, miss', () => {
    expect(scorePrediction(2, 0, 0, 1, false)).toEqual({ points: 0, result: 'miss' });
  });

  it('predicted draw, actual home win, not banker → 0 pts, miss', () => {
    expect(scorePrediction(1, 1, 2, 0, false)).toEqual({ points: 0, result: 'miss' });
  });

  it('wrong outcome, banker → 0 pts, miss (banker gives nothing on a miss)', () => {
    expect(scorePrediction(2, 0, 0, 1, true)).toEqual({ points: 0, result: 'miss' });
  });

  it('predicted draw, actual away win, banker → 0 pts, miss', () => {
    expect(scorePrediction(0, 0, 0, 1, true)).toEqual({ points: 0, result: 'miss' });
  });

  // ── Edge: exact score IS also correct outcome (never double-counts) ──────────

  it('exact high-scoring draw, not banker → 3 pts, exact (not 1)', () => {
    expect(scorePrediction(3, 3, 3, 3, false)).toEqual({ points: 3, result: 'exact' });
  });
});
