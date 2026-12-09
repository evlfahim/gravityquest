/**
 * Headless run simulator CLI.
 *
 *   npm run sim -- --seed 7 --ticks 5000
 *
 * Plays a deterministic run with a simple greedy autopilot (walk toward the
 * exit, flip gravity when the exit is on the opposite surface) and prints a
 * run summary line. Exits 0 on success, 1 on bad arguments.
 */

import {
  createRun,
  stepRun,
  applyInput,
  summarizeRun,
  type RunState,
  type RunSummary,
} from '../core/index';

interface SimArgs {
  seed: number;
  ticks: number;
}

/** Parse `--seed N --ticks N` from argv. Throws on missing/invalid values. */
export function parseArgs(argv: string[]): SimArgs {
  let seed: number | null = null;
  let ticks: number | null = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--seed' && i + 1 < argv.length) {
      seed = Number(argv[i + 1]);
      i += 1;
    } else if (arg === '--ticks' && i + 1 < argv.length) {
      ticks = Number(argv[i + 1]);
      i += 1;
    }
  }
  if (seed === null || !Number.isInteger(seed)) {
    throw new Error('missing or invalid --seed (an integer is required)');
  }
  if (ticks === null || !Number.isInteger(ticks) || ticks < 0) {
    throw new Error('missing or invalid --ticks (a non-negative integer is required)');
  }
  return { seed, ticks };
}

/**
 * Greedy autopilot: walk horizontally toward the exit portal. When the exit
 * sits on the surface opposite the current gravity (the player would have to
 * flip to reach it), commit a sustained flip hold. When the player is stuck
 * against a wall (no horizontal progress), flip gravity to reorient and try a
 * different surface. Flips are charged through the public input API only —
 * the same API the browser shell and the bot use.
 */
export function autopilotTick(run: RunState, lastX = run.physics.player.x): void {
  const { player } = run.physics;
  const exitX = run.level.exit.x + 0.5;

  // Horizontal intent toward the exit.
  const dx = exitX - player.x;
  if (dx > 0.25) {
    applyInput(run, 'moveRight');
  } else if (dx < -0.25) {
    applyInput(run, 'moveLeft');
  } else {
    applyInput(run, 'moveStop');
  }

  // Flip when the exit is not on the surface gravity currently pulls to:
  // the player must be grounded on the exit's side to touch it.
  const exitSide = run.level.exit.y > player.y ? 1 : -1;
  const needsFlip = player.grounded && exitSide !== run.physics.gravity;
  if (needsFlip && run.inertia.charge >= 40) {
    // One sustained hold per tick batch: hold ~200ms, then release to commit.
    applyInput(run, 'flip', 200);
    applyInput(run, 'flip', 0);
    return;
  }

  // Stuck detection: grounded with no horizontal progress since the last
  // tick — pressed against a wall or a floor tile at a room boundary.
  const stuck = player.grounded && Math.abs(player.x - lastX) < 0.01;
  if (!stuck) return;

  if (run.inertia.charge >= 40) {
    // Charged enough: flip gravity to reorient and try the other surface.
    applyInput(run, 'flip', 200);
    applyInput(run, 'flip', 0);
  } else {
    // Not charged enough to flip: oscillate against the obstacle to bank
    // movement charge (charge refills from tiles traveled) until a flip is
    // affordable.
    applyInput(run, dx >= 0 ? 'moveLeft' : 'moveRight');
  }
}

/** Run the simulation and return the final summary. */
export function simulate(seed: number, ticks: number): RunSummary {
  const run = createRun(seed);
  let lastX = run.physics.player.x;
  for (let t = 0; t < ticks && run.status === 'running'; t += 1) {
    autopilotTick(run, lastX);
    stepRun(run);
    lastX = run.physics.player.x;
  }
  return summarizeRun(run);
}

/** Format a summary as the CLI's one-line summary output. */
export function formatSummary(s: RunSummary): string {
  const outcome =
    s.status === 'won'
      ? 'WON'
      : s.status === 'lost'
        ? `LOST (${s.cause})`
        : 'RUNNING';
  return (
    `seed=${s.seed} outcome=${outcome} ticks=${s.ticks} ` +
    `floor=${s.floor}/${5} cleared=${s.floorsCleared} score=${s.score} ` +
    `flips=${s.flips} loot=${s.lootCollected} hp=${s.hp}/${s.maxHp} ` +
    `hits=${s.hits} slams=${s.slams} enemiesAlive=${s.enemiesAlive} ` +
    `level=${s.levelHash}`
  );
}

function main(): void {
  let args: SimArgs;
  try {
    args = parseArgs(process.argv.slice(2));
  } catch (err) {
    console.error(`[gravityquest sim] ${(err as Error).message}`);
    console.error('usage: npm run sim -- --seed <int> --ticks <int>');
    process.exit(1);
  }
  const summary = simulate(args.seed, args.ticks);
  console.log(formatSummary(summary));
}

// Only run the CLI when executed directly (e.g. `npm run sim`), not when
// imported by tests or the autopilot bot.
const invokedDirectly =
  typeof process !== 'undefined' &&
  process.argv[1] !== undefined &&
  /(^|[\\/])sim\.(ts|js)$/.test(process.argv[1]);
if (invokedDirectly) {
  main();
}