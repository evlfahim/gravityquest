/**
 * GravityQuest balance sweep CLI (step 19).
 *
 *   npm run balance                 # sweep 10 seeds
 *   npm run balance -- --seeds 20   # sweep 20 seeds
 *   npm run balance -- --ticks 6000 # larger tick budget per seed
 *
 * Runs N seeds headlessly with the autopilot bot, collects per-seed outcomes,
 * writes balance-report.json, and asserts the balance gates:
 *  - every seed reaches a terminal state within the tick budget (no seed is
 *    stuck/unwinnable — the bot completes or dies on every seed)
 *  - the win rate lands in the challenging 30-70% band (the game is neither
 *    trivially easy nor too punishing)
 *  - the median flips-per-run is above 1 (gravity is actually being used)
 *
 * The tuned constants (charge rate, flux decay, enemy speed, contact damage,
 * player survivability) are recorded in the report so a future balance pass
 * can diff against them.
 */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  runBot,
  summarizeRun,
  INERTIA_CHARGE_RATE,
  INERTIA_FLIP_COST,
  FLUX_DECAY,
  FLUX_INJECT,
  PATROL_SPEED,
  CHASE_SPEED,
  CHASE_RADIUS,
  CONTACT_DAMAGE,
  HIT_INVULN_TICKS,
  PLAYER_MAX_HP,
  type RunSummary,
} from '../core/index';

/** Default number of seeds swept. */
export const DEFAULT_SEED_COUNT = 10;

/** Default per-seed tick budget. */
export const DEFAULT_TICK_BUDGET = 6000;

/**
 * Minimum win rate for the sweep to pass. The balance target is a challenging
 * ~30-60% bot win rate (step 22): a sweep below this floor means the game is
 * too punishing (seeds effectively unwinnable); above the ceiling it means the
 * difficulty knobs were never turned.
 */
export const MIN_WIN_RATE = 0.3;

/** Maximum win rate for the sweep to pass (the game must offer real challenge). */
export const MAX_WIN_RATE = 0.7;

/** Minimum median flips-per-run for the sweep to pass. */
export const MIN_MEDIAN_FLIPS = 1;

interface BalanceArgs {
  seeds: number;
  ticks: number;
}

/** Parse `--seeds N --ticks N` from argv, falling back to defaults. */
export function parseBalanceArgs(argv: string[]): BalanceArgs {
  let seeds = DEFAULT_SEED_COUNT;
  let ticks = DEFAULT_TICK_BUDGET;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--seeds' && i + 1 < argv.length) {
      seeds = Number(argv[i + 1]);
      i += 1;
    } else if (arg === '--ticks' && i + 1 < argv.length) {
      ticks = Number(argv[i + 1]);
      i += 1;
    }
  }
  if (!Number.isInteger(seeds) || seeds < 1) {
    throw new Error('missing or invalid --seeds (a positive integer is required)');
  }
  if (!Number.isInteger(ticks) || ticks < 1) {
    throw new Error('missing or invalid --ticks (a positive integer is required)');
  }
  return { seeds, ticks };
}

/** Median of a sorted numeric array (even lengths average the middle pair). */
export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[mid - 1] + sorted[mid]) / 2
    : sorted[mid];
}

/** Per-seed result row in the balance report. */
export interface SeedResult {
  seed: number;
  status: string;
  cause: string;
  ticks: number;
  floor: number;
  floorsCleared: number;
  score: number;
  flips: number;
  hits: number;
  damageTaken: number;
  hp: number;
}

/** The full balance report written to balance-report.json. */
export interface BalanceReport {
  /** Seed sweep parameters. */
  config: {
    seedCount: number;
    tickBudget: number;
    seeds: number[];
  };
  /** Tuned constants the sweep ran against (recorded for future diffs). */
  tunedConstants: {
    inertiaChargeRate: number;
    inertiaFlipCost: number;
    fluxDecay: number;
    fluxInject: number;
    patrolSpeed: number;
    chaseSpeed: number;
    chaseRadius: number;
    contactDamage: number;
    hitInvulnTicks: number;
    playerMaxHp: number;
  };
  /** Aggregate metrics. */
  metrics: {
    winRate: number;
    wins: number;
    losses: number;
    medianFlips: number;
    meanFlips: number;
    medianTicks: number;
    meanScore: number;
    meanFloorsCleared: number;
    meanHits: number;
  };
  /** Per-seed outcomes. */
  results: SeedResult[];
}

/** Run the sweep and build the report (no I/O, no assertions). */
export function runBalanceSweep(seedCount: number, tickBudget: number): BalanceReport {
  const seeds: number[] = [];
  for (let i = 1; i <= seedCount; i += 1) seeds.push(i);

  const results: SeedResult[] = [];
  for (const seed of seeds) {
    const run = runBot(seed, tickBudget);
    const s: RunSummary = summarizeRun(run);
    results.push({
      seed: s.seed,
      status: s.status,
      cause: s.cause,
      ticks: s.ticks,
      floor: s.floor,
      floorsCleared: s.floorsCleared,
      score: s.score,
      flips: s.flips,
      hits: s.hits,
      damageTaken: Math.round(s.damageTaken * 100) / 100,
      hp: Math.round(s.hp * 100) / 100,
    });
  }

  const wins = results.filter((r) => r.status === 'won').length;
  const losses = results.filter((r) => r.status === 'lost').length;
  const flips = results.map((r) => r.flips);
  const ticks = results.map((r) => r.ticks);
  const scores = results.map((r) => r.score);
  const cleared = results.map((r) => r.floorsCleared);
  const hits = results.map((r) => r.hits);

  return {
    config: { seedCount, tickBudget, seeds },
    tunedConstants: {
      inertiaChargeRate: INERTIA_CHARGE_RATE,
      inertiaFlipCost: INERTIA_FLIP_COST,
      fluxDecay: FLUX_DECAY,
      fluxInject: FLUX_INJECT,
      patrolSpeed: PATROL_SPEED,
      chaseSpeed: CHASE_SPEED,
      chaseRadius: CHASE_RADIUS,
      contactDamage: CONTACT_DAMAGE,
      hitInvulnTicks: HIT_INVULN_TICKS,
      playerMaxHp: PLAYER_MAX_HP,
    },
    metrics: {
      winRate: wins / seedCount,
      wins,
      losses,
      medianFlips: median(flips),
      meanFlips: flips.reduce((a, b) => a + b, 0) / seedCount,
      medianTicks: median(ticks),
      meanScore: scores.reduce((a, b) => a + b, 0) / seedCount,
      meanFloorsCleared: cleared.reduce((a, b) => a + b, 0) / seedCount,
      meanHits: hits.reduce((a, b) => a + b, 0) / seedCount,
    },
    results,
  };
}

/**
 * Assert the balance gates on a report. Throws with a descriptive message on
 * the first failed gate. Gates:
 *  1. every seed reached a terminal state (no seed is stuck/unwinnable)
 *  2. win rate is within [MIN_WIN_RATE, MAX_WIN_RATE] (challenging but winnable)
 *  3. median flips-per-run > MIN_MEDIAN_FLIPS (gravity is actually used)
 */
export function assertBalanceGates(report: BalanceReport): void {
  const stuck = report.results.filter(
    (r) => r.status !== 'won' && r.status !== 'lost',
  );
  if (stuck.length > 0) {
    throw new Error(
      `unwinnable seeds detected: ${stuck.map((r) => r.seed).join(', ')} ` +
        `did not reach a terminal state within ${report.config.tickBudget} ticks`,
    );
  }
  if (report.metrics.winRate < MIN_WIN_RATE) {
    throw new Error(
      `win rate ${(report.metrics.winRate * 100).toFixed(1)}% is below the ` +
        `${(MIN_WIN_RATE * 100).toFixed(0)}% minimum: the game is too punishing`,
    );
  }
  if (report.metrics.winRate > MAX_WIN_RATE) {
    throw new Error(
      `win rate ${(report.metrics.winRate * 100).toFixed(1)}% is above the ` +
        `${(MAX_WIN_RATE * 100).toFixed(0)}% maximum: the game is too easy`,
    );
  }
  if (report.metrics.medianFlips <= MIN_MEDIAN_FLIPS) {
    throw new Error(
      `median flips-per-run ${report.metrics.medianFlips} is not above ` +
        `${MIN_MEDIAN_FLIPS}: gravity flipping is not being exercised`,
    );
  }
}

function main(): void {
  let args: BalanceArgs;
  try {
    args = parseBalanceArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[gravityquest balance] ${(err as Error).message}`);
    console.error('usage: npm run balance -- [--seeds <int>] [--ticks <int>]');
    process.exit(1);
  }

  console.log(
    `[gravityquest balance] sweeping ${args.seeds} seeds ` +
      `(tick budget ${args.ticks})...`,
  );
  const report = runBalanceSweep(args.seeds, args.ticks);

  const outPath = resolve(process.cwd(), 'balance-report.json');
  writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
  console.log(`[gravityquest balance] wrote ${outPath}`);

  for (const r of report.results) {
    console.log(
      `  seed=${r.seed} ${r.status.toUpperCase()} (${r.cause}) ` +
        `floor=${r.floor} cleared=${r.floorsCleared} flips=${r.flips} ` +
        `hits=${r.hits} score=${r.score} ticks=${r.ticks}`,
    );
  }

  const m = report.metrics;
  console.log(
    `[gravityquest balance] winRate=${(m.winRate * 100).toFixed(1)}% ` +
      `wins=${m.wins} losses=${m.losses} medianFlips=${m.medianFlips} ` +
      `meanScore=${m.meanScore.toFixed(1)} meanFloorsCleared=${m.meanFloorsCleared.toFixed(2)}`,
  );

  try {
    assertBalanceGates(report);
  } catch (err) {
    console.error(`[gravityquest balance] FAIL: ${(err as Error).message}`);
    process.exit(1);
  }
  console.log('[gravityquest balance] PASS: all balance gates satisfied.');
}

// Only run the CLI when executed directly (e.g. `npm run balance`), not when
// imported by tests.
const invokedDirectly =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  /(^|[\\/])balance\.(ts|js)$/.test(process.argv[1]);
if (invokedDirectly) {
  main();
}