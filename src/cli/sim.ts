/**
 * Headless CLI entry points live here.
 *
 * - sim.ts:     `npm run sim -- --seed 7 --ticks 5000` prints a run summary.
 * - balance.ts: `npm run balance` sweeps seeds and writes balance-report.json.
 *
 * Both are implemented in step 8; this placeholder keeps the npm scripts
 * valid from the scaffold onward.
 */

export {};

const args = process.argv.slice(2);
console.log(`[gravityquest cli] scaffold placeholder; args: ${args.length ? args.join(' ') : '(none)'}`);