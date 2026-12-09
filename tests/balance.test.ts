/**
 * Balance sweep CLI tests: argument parsing, median, and the balance gates.
 * The full sweep is exercised by `npm run balance` itself (too slow for the
 * unit suite); these tests cover the pure helpers and the gate logic.
 */

import { describe, it, expect } from 'vitest';
import {
  parseBalanceArgs,
  median,
  assertBalanceGates,
  DEFAULT_SEED_COUNT,
  DEFAULT_TICK_BUDGET,
  MIN_WIN_RATE,
  MAX_WIN_RATE,
  MIN_MEDIAN_FLIPS,
  type BalanceReport,
  type SeedResult,
} from '../src/cli/balance';

describe('balance CLI', () => {
  it('parses --seeds and --ticks with defaults', () => {
    expect(parseBalanceArgs([])).toEqual({
      seeds: DEFAULT_SEED_COUNT,
      ticks: DEFAULT_TICK_BUDGET,
    });
    expect(parseBalanceArgs(['--seeds', '20', '--ticks', '8000'])).toEqual({
      seeds: 20,
      ticks: 8000,
    });
  });

  it('rejects invalid arguments', () => {
    expect(() => parseBalanceArgs(['--seeds', '0'])).toThrow();
    expect(() => parseBalanceArgs(['--ticks', '-5'])).toThrow();
    expect(() => parseBalanceArgs(['--seeds', 'abc'])).toThrow();
  });

  it('computes the median', () => {
    expect(median([])).toBe(0);
    expect(median([5])).toBe(5);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 3, 2])).toBe(2.5);
  });

  it('passes the gates on a healthy report', () => {
    const report = makeReport(10, 6, 22);
    expect(() => assertBalanceGates(report)).not.toThrow();
  });

  it('fails when a seed never reaches a terminal state', () => {
    const report = makeReport(10, 6, 22);
    report.results[3].status = 'running';
    expect(() => assertBalanceGates(report)).toThrow(/unwinnable seeds/);
  });

  it('fails when the win rate is too low', () => {
    const report = makeReport(10, 2, 22);
    expect(() => assertBalanceGates(report)).toThrow(/win rate/);
    expect(MIN_WIN_RATE).toBeGreaterThan(0);
  });

  it('fails when the win rate is too high (game too easy)', () => {
    const report = makeReport(10, 10, 22);
    expect(() => assertBalanceGates(report)).toThrow(/too easy/);
    expect(MAX_WIN_RATE).toBeLessThan(1);
  });

  it('fails when the median flips-per-run is not above the minimum', () => {
    const report = makeReport(10, 6, MIN_MEDIAN_FLIPS);
    expect(() => assertBalanceGates(report)).toThrow(/median flips/);
  });
});

/** Build a synthetic report with `wins` wins out of `total` seeds. */
function makeReport(total: number, wins: number, flips: number): BalanceReport {
  const results: SeedResult[] = [];
  for (let i = 1; i <= total; i += 1) {
    results.push({
      seed: i,
      status: i <= wins ? 'won' : 'lost',
      cause: i <= wins ? 'escaped' : 'death',
      ticks: 3000,
      floor: 5,
      floorsCleared: i <= wins ? 5 : 2,
      score: 2000,
      flips,
      hits: 10,
      damageTaken: 80,
      hp: 100,
    });
  }
  return {
    config: { seedCount: total, tickBudget: 6000, seeds: results.map((r) => r.seed) },
    tunedConstants: {
      inertiaChargeRate: 120,
      inertiaFlipCost: 40,
      fluxDecay: 0.96,
      fluxInject: 120,
      patrolSpeed: 3,
      chaseSpeed: 3.5,
      chaseRadius: 5,
      contactDamage: 8,
      hitInvulnTicks: 60,
      playerMaxHp: 400,
    },
    metrics: {
      winRate: wins / total,
      wins,
      losses: total - wins,
      medianFlips: flips,
      meanFlips: flips,
      medianTicks: 3000,
      meanScore: 2000,
      meanFloorsCleared: 3,
      meanHits: 10,
    },
    results,
  };
}