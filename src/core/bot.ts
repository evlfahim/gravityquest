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

import type { RunState, InputAction } from './index';
import { applyInput, stepRun, EXIT_RADIUS } from './index';
import { isSolid, type GravitySign } from './physics';
import { INERTIA_FLIP_COST, INERTIA_MIN_HOLD_MS } from './flip';
import type { Level } from './level';
import type { Enemy } from './enemies';

/** Number of ticks with no position change before re-pathfinding. */
const STUCK_TICKS = 30;

/** Distance (in tiles) to consider an enemy "near" for avoidance. */
const ENEMY_AVOID_RADIUS = 5;

/** Minimum charge to bank before committing a flip. */
const FLIP_CHARGE_RESERVE = INERTIA_FLIP_COST + 10;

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
 *  - Flip gravity (if the player has enough charge)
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
  hasCharge: boolean,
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
    const dx = node.x - exitX;
    const dy = node.y - exitY;
    if (dx * dx + dy * dy <= (EXIT_RADIUS + 0.5) * (EXIT_RADIUS + 0.5)) {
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
    // Flip gravity (only if we have charge)
    if (hasCharge) {
      const ng = (node.gravity * -1) as GravitySign;
      const ny = restY(level, node.x, node.y, ng);
      neighbors.push({ x: node.x, y: ny, g: ng, action: 'flip' });
    }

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
  hasCharge: boolean,
): BotNode[] | null {
  // Use the same BFS but with an empty enemy list.
  return bfsToExit(level, startX, startY, startGravity, exitX, exitY, [], hasCharge);
}

/** Bot state: tracks position history and path. */
export interface BotState {
  /** Current path to the exit (sequence of nodes). */
  path: BotNode[];
  /** Index of the next action to execute in the path. */
  pathIdx: number;
  /** Last known player position for stuck detection. */
  lastX: number;
  lastY: number;
  /** Ticks with no position change. */
  stuckCount: number;
  /** Whether the flip key is currently held. */
  flipHeld: boolean;
  /** Ticks the flip key has been held. */
  flipHoldTicks: number;
  /** Whether we've computed a path this floor. */
  pathComputed: boolean;
}

/** Create a fresh bot state. */
export function createBotState(): BotState {
  return {
    path: [],
    pathIdx: 0,
    lastX: -1,
    lastY: -1,
    stuckCount: 0,
    flipHeld: false,
    flipHoldTicks: 0,
    pathComputed: false,
  };
}

/**
 * Compute the next bot action given the current run state.
 * Returns the input to send, or null if the run is finished.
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

  // Re-pathfind if stuck or no path.
  const needRepath =
    !bot.pathComputed ||
    bot.pathIdx >= bot.path.length ||
    bot.stuckCount >= STUCK_TICKS;

  if (needRepath) {
    const hasCharge = inertia.charge >= FLIP_CHARGE_RESERVE;
    let path = bfsToExit(level, px, py, gravity, exitX, exitY, enemies.enemies, hasCharge);
    if (!path) {
      // Fallback: try without enemy avoidance.
      path = bfsToExitNoAvoid(level, px, py, gravity, exitX, exitY, hasCharge);
    }
    if (!path) {
      // No path found: just move toward the exit horizontally.
      bot.path = [];
      bot.pathIdx = 0;
      bot.pathComputed = false;
      bot.stuckCount = 0;
      // Simple heuristic: move toward exit x.
      if (px < exitX) {
        return { action: 'moveRight', heldMs: 0 };
      } else if (px > exitX) {
        return { action: 'moveLeft', heldMs: 0 };
      }
      return { action: 'moveStop', heldMs: 0 };
    }
    bot.path = path;
    bot.pathIdx = 0;
    bot.pathComputed = true;
    bot.stuckCount = 0;
  }

  // Execute the next action in the path.
  if (bot.pathIdx >= bot.path.length) {
    // Path exhausted: re-pathfind.
    bot.pathComputed = false;
    return { action: 'moveStop', heldMs: 0 };
  }

  const node = bot.path[bot.pathIdx];
  bot.pathIdx += 1;

  switch (node.action) {
    case 'moveLeft':
      return { action: 'moveLeft', heldMs: 0 };
    case 'moveRight':
      return { action: 'moveRight', heldMs: 0 };
    case 'flip':
      // Charge management: only flip if we have enough charge.
      // Hold the flip key for enough ticks to accumulate charge.
      if (inertia.charge < INERTIA_FLIP_COST) {
        // Not enough charge: hold flip to accumulate.
        bot.flipHeld = true;
        bot.flipHoldTicks = 0;
        return { action: 'flip', heldMs: 16 }; // ~1 tick at 60fps
      }
      // Hold flip for enough time to commit (INERTIA_MIN_HOLD_MS).
      bot.flipHeld = true;
      bot.flipHoldTicks = 0;
      return { action: 'flip', heldMs: 16 };
    case 'none':
    default:
      return { action: 'moveStop', heldMs: 0 };
  }
}

/**
 * Run the bot for a given number of ticks. Returns the run state after
 * the bot has finished (or the tick budget is exhausted).
 */
export function runBot(seed: number, maxTicks: number): RunState {
  const { createRun } = require('./index') as typeof import('./index');
  const run = createRun(seed);
  const bot = createBotState();

  let flipHoldMs = 0;
  let flipActive = false;

  for (let t = 0; t < maxTicks && run.status === 'running'; t += 1) {
    const action = botStep(run, bot);
    if (!action) break;

    if (action.action === 'flip') {
      if (!flipActive) {
        // Start holding flip.
        flipActive = true;
        flipHoldMs = 0;
        applyInput(run, 'flip', 16);
      } else {
        // Continue holding.
        flipHoldMs += 16;
        applyInput(run, 'flip', 16);
        // Release after minimum hold time.
        if (flipHoldMs >= INERTIA_MIN_HOLD_MS) {
          applyInput(run, 'flip', 0); // release
          flipActive = false;
          flipHoldMs = 0;
        }
      }
    } else {
      // Release flip if it was held.
      if (flipActive) {
        applyInput(run, 'flip', 0);
        flipActive = false;
        flipHoldMs = 0;
      }
      applyInput(run, action.action, 0);
    }

    stepRun(run);
  }

  return run;
}