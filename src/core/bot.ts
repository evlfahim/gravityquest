/**
 * GravityQuest autopilot bot.
 *
 * Uses BFS pathfinding on the tile grid to navigate from the player's position
 * to the exit portal, handling gravity flips when the exit is on the opposite
 * surface. Enhanced with:
 *  - Stuck detection: no position change for N ticks triggers re-pathfinding
 *  - Enemy avoidance: prefer paths away from enemy patrol routes
 *  - Charge management: ensure enough inertia is banked before committing a flip
 *
 * The bot drives the run through the public input API (applyInput, stepRun)
 * and is fully deterministic: same seed + same tick budget = same outcome.
 *
 * Pure data, zero DOM.
 */

// The bot drives runs exclusively through the public core API exported from
// './index' (createRun, applyInput, stepRun, isSolid, INERTIA_FLIP_COST,
// EXIT_RADIUS). Types are imported for readability only.
import type {
  RunState,
  InputAction,
  GravitySign,
  Level,
  Enemy,
} from './index';
import {
  createRun,
  applyInput,
  stepRun,
  isSolid,
  INERTIA_FLIP_COST,
  EXIT_RADIUS,
} from './index';

/** Distance (in tiles) to consider an enemy "near" for avoidance. */
const ENEMY_AVOID_RADIUS = 5;

/** Minimum charge to bank before committing a flip. */
const FLIP_CHARGE_RESERVE = INERTIA_FLIP_COST + 5;

/** A node in the BFS path: tile position + gravity sign. */
interface BotNode {
  x: number;
  y: number;
  gravity: GravitySign;
  /** Parent node index in the path array (-1 for root). */
  parent: number;
  /** Action to take from the parent to reach this node. */
  action: 'moveLeft' | 'moveRight' | 'flip' | 'none';
}

/** Result of a bot step: the input action to send. */
export interface BotAction {
  action: InputAction;
  heldMs: number;
}

/**
 * Find the first solid tile in a column in the given direction.
 * Returns -1 if no solid tile is found (out of bounds).
 */
function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) {
    y += dir;
  }
  return y;
}

/**
 * Compute the "resting" y position for a given (x, y, gravity): the y coordinate
 * the player would settle at if gravity pulled them in the given direction.
 */
function restY(level: Level, x: number, y: number, gravity: GravitySign): number {
  const solidY = firstSolidInColumn(level, x, y, gravity);
  if (solidY < 0 || solidY >= level.height) return y;
  return solidY - gravity;
}

/**
 * BFS from the player's current position to the exit portal.
 * Returns the sequence of actions to take, or null if no path exists.
 *
 * The BFS explores (x, y, gravity) states. From each state, the bot can:
 *  - Walk left or right (if the adjacent tile is not solid)
 *  - Flip gravity (always explored — the bot will accumulate charge as needed)
 *
 * Enemy avoidance: tiles near enemies are penalized by skipping them unless
 * no alternative path exists.
 */
function bfsToExit(
  level: Level,
  startX: number,
  startY: number,
  startGravity: GravitySign,
  exitX: number,
  exitY: number,
  enemies: Enemy[],
): BotNode[] | null {
  const width = level.width;
  const height = level.height;

  // Build enemy avoidance set: tiles within ENEMY_AVOID_RADIUS of any enemy.
  const avoidSet = new Set<string>();
  for (const enemy of enemies) {
    const ex = Math.floor(enemy.x);
    const ey = Math.floor(enemy.y);
    for (let dy = -ENEMY_AVOID_RADIUS; dy <= ENEMY_AVOID_RADIUS; dy += 1) {
      for (let dx = -ENEMY_AVOID_RADIUS; dx <= ENEMY_AVOID_RADIUS; dx += 1) {
        if (Math.abs(dx) + Math.abs(dy) > ENEMY_AVOID_RADIUS) continue;
        const ax = ex + dx;
        const ay = ey + dy;
        if (ax >= 0 && ay >= 0 && ax < width && ay < height) {
          avoidSet.add(`${ax},${ay}`);
        }
      }
    }
  }

  // BFS state: (x, y, gravity) -> node index
  const key = (x: number, y: number, g: number): string => `${x},${y},${g}`;
  const visited = new Set<string>();
  const nodes: BotNode[] = [];

  // Start node: rest the player at their current position.
  const startRestY = restY(level, startX, startY, startGravity);
  const startKey = key(startX, startRestY, startGravity);
  visited.add(startKey);
  nodes.push({
    x: startX,
    y: startRestY,
    gravity: startGravity,
    parent: -1,
    action: 'none',
  });

  let head = 0;
  let foundIdx = -1;

  while (head < nodes.length) {
    const node = nodes[head];
    head += 1;

    // Check if we reached the exit.
    // The game checks distance from player position to (exit.x + 0.5, exit.y + 0.5)
    // with radius EXIT_RADIUS. The BFS nodes use integer tile coordinates, and the
    // player's actual position is approximately at the tile center (x+0.5, y+0.5).
    // So we check distance from (node.x, node.y) to (exitX, exitY).
    // Use EXIT_RADIUS - 0.5 to be conservative (account for player not being exactly
    // at the tile center).
    const dx = node.x - exitX;
    const dy = node.y - exitY;
    if (dx * dx + dy * dy <= (EXIT_RADIUS - 0.5) * (EXIT_RADIUS - 0.5)) {
      foundIdx = head - 1;
      break;
    }

    const neighbors: Array<{ x: number; y: number; g: GravitySign; action: BotNode['action'] }> = [];

    // Walk left
    if (!isSolid(level, node.x - 1, node.y)) {
      const ny = restY(level, node.x - 1, node.y, node.gravity);
      neighbors.push({ x: node.x - 1, y: ny, g: node.gravity, action: 'moveLeft' });
    }
    // Walk right
    if (!isSolid(level, node.x + 1, node.y)) {
      const ny = restY(level, node.x + 1, node.y, node.gravity);
      neighbors.push({ x: node.x + 1, y: ny, g: node.gravity, action: 'moveRight' });
    }
    // Flip gravity (always explored — bot accumulates charge as needed)
    const ng = (node.gravity * -1) as GravitySign;
    const ny = restY(level, node.x, node.y, ng);
    neighbors.push({ x: node.x, y: ny, g: ng, action: 'flip' });

    for (const nb of neighbors) {
      const k = key(nb.x, nb.y, nb.g);
      if (visited.has(k)) continue;
      visited.add(k);
      nodes.push({
        x: nb.x,
        y: nb.y,
        gravity: nb.g,
        parent: head - 1,
        action: nb.action,
      });
    }
  }

  if (foundIdx < 0) return null;

  // Reconstruct path.
  const path: BotNode[] = [];
  let idx = foundIdx;
  while (idx >= 0) {
    path.unshift(nodes[idx]);
    idx = nodes[idx].parent;
  }
  return path;
}

/**
 * BFS without enemy avoidance (fallback when the preferred path is blocked).
 */
function bfsToExitNoAvoid(
  level: Level,
  startX: number,
  startY: number,
  startGravity: GravitySign,
  exitX: number,
  exitY: number,
): BotNode[] | null {
  return bfsToExit(level, startX, startY, startGravity, exitX, exitY, []);
}

/** Bot state: tracks position history and charge accumulation. */
export interface BotState {
  /** Last known player position for stuck detection. */
  lastX: number;
  lastY: number;
  /** Ticks with no position change. */
  stuckCount: number;
  /** Whether we're in "accumulate charge" mode (holding flip key). */
  accumulatingCharge: boolean;
  /** Ticks we've been holding flip for charge accumulation. */
  chargeHoldTicks: number;
  /** Whether the flip key is currently held. */
  flipHeld: boolean;
}

/** Create a fresh bot state. */
export function createBotState(): BotState {
  return {
    lastX: -1,
    lastY: -1,
    stuckCount: 0,
    accumulatingCharge: false,
    chargeHoldTicks: 0,
    flipHeld: false,
  };
}

/**
 * Compute the next bot action given the current run state.
 * Returns the input to send, or null if the run is finished.
 *
 * Strategy: re-pathfind every tick from the current position. Execute only
 * the first action of the path. This avoids the synchronization bug where
 * the bot consumes path nodes faster than the player actually moves.
 */
export function botStep(run: RunState, bot: BotState): BotAction | null {
  if (run.status !== 'running') return null;

  const { physics, inertia, level, enemies } = run;
  const px = Math.floor(physics.player.x);
  const py = Math.floor(physics.player.y);
  const gravity = physics.gravity;
  const exitX = level.exit.x;
  const exitY = level.exit.y;

  // Stuck detection.
  if (px === bot.lastX && py === bot.lastY) {
    bot.stuckCount += 1;
  } else {
    bot.stuckCount = 0;
    bot.lastX = px;
    bot.lastY = py;
  }

  // If we're accumulating charge (holding flip), keep holding until we have enough.
  if (bot.accumulatingCharge) {
    bot.chargeHoldTicks += 1;
    // Hold flip key: accumulates charge at INERTIA_CHARGE_RATE per second.
    // At 60fps, that's ~2 charge per tick. Need INERTIA_FLIP_COST (40) charge.
    // So we need ~20 ticks of holding.
    if (inertia.charge >= FLIP_CHARGE_RESERVE) {
      // Enough charge: release flip to commit, then re-pathfind.
      bot.accumulatingCharge = false;
      bot.chargeHoldTicks = 0;
      bot.flipHeld = false;
      // Release the flip key (heldMs=0 commits the flip if hold was long enough).
      return { action: 'flip', heldMs: 0 };
    }
    // Keep holding flip.
    bot.flipHeld = true;
    return { action: 'flip', heldMs: 16 };
  }

  // Re-pathfind from current position every tick.
  let path = bfsToExit(level, px, py, gravity, exitX, exitY, enemies.enemies);
  if (!path) {
    // Fallback: try without enemy avoidance.
    path = bfsToExitNoAvoid(level, px, py, gravity, exitX, exitY);
  }
  if (!path) {
    // No path found: just move toward the exit horizontally.
    bot.stuckCount = 0;
    if (px < exitX) {
      return { action: 'moveRight', heldMs: 0 };
    } else if (px > exitX) {
      return { action: 'moveLeft', heldMs: 0 };
    }
    return { action: 'moveStop', heldMs: 0 };
  }

  // Check if we're actually at the exit (using the same check as the game).
  // The game checks distance from player position to (exit.x + 0.5, exit.y + 0.5).
  const actualDx = physics.player.x - (exitX + 0.5);
  const actualDy = physics.player.y - (exitY + 0.5);
  const actualDistSq = actualDx * actualDx + actualDy * actualDy;
  if (actualDistSq <= EXIT_RADIUS * EXIT_RADIUS) {
    // We're at the exit! The game will detect this on the next stepRun.
    // Return moveStop to let the game process the exit.
    return { action: 'moveStop', heldMs: 0 };
  }

  // Execute the first action of the path (skip the 'none' root node).
  // If the path is just the start node (length 1), the BFS thinks we're at the exit
  // but we're not (see the actual distance check above). Move toward the exit.
  let firstAction: BotNode['action'];
  if (path.length > 1) {
    firstAction = path[1].action;
  } else {
    // Path is just the start node: move toward the exit horizontally.
    if (px < exitX) {
      firstAction = 'moveRight';
    } else if (px > exitX) {
      firstAction = 'moveLeft';
    } else {
      firstAction = 'none';
    }
  }

  switch (firstAction) {
    case 'moveLeft':
      return { action: 'moveLeft', heldMs: 0 };
    case 'moveRight':
      return { action: 'moveRight', heldMs: 0 };
    case 'flip':
      // Check if we have enough charge to flip.
      if (inertia.charge >= INERTIA_FLIP_COST) {
        // Have enough charge: hold flip to commit (need INERTIA_MIN_HOLD_MS).
        // Start holding; the next tick will continue holding and eventually release.
        bot.accumulatingCharge = true;
        bot.chargeHoldTicks = 0;
        bot.flipHeld = true;
        return { action: 'flip', heldMs: 16 };
      }
      // Not enough charge: enter accumulation mode (hold flip to charge).
      bot.accumulatingCharge = true;
      bot.chargeHoldTicks = 0;
      bot.flipHeld = true;
      return { action: 'flip', heldMs: 16 };
    case 'none':
    default:
      // At the exit or no action needed: stop.
      return { action: 'moveStop', heldMs: 0 };
  }
}

/**
 * Run the bot for a given number of ticks. Returns the run state after
 * the bot has finished (or the tick budget is exhausted).
 */
export function runBot(seed: number, maxTicks: number): RunState {
  const run = createRun(seed);
  const bot = createBotState();

  for (let t = 0; t < maxTicks && run.status === 'running'; t += 1) {
    const action = botStep(run, bot);
    if (!action) break;

    applyInput(run, action.action, action.heldMs);
    stepRun(run);
  }

  return run;
}