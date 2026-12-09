/**
 * GravityQuest plugin API: the stable, typed boundary between the core
 * simulation and any host (browser shell, CLI, bot, VS Code panel, Obsidian
 * pane, browser extension, chat bot, terminal TUI).
 *
 * A host creates a session with `createSession(seed)`, drives it through
 * `input(action, heldMs)` and `step()`, reads state with `getState()`, and
 * subscribes to simulation events with `on(type, listener)`. The session can
 * be serialized to JSON with `getState()` and restored with `loadState(json)`
 * for save/load, network play, or replay.
 *
 * The plugin API is the ONLY surface a host should depend on. Everything else
 * in src/core is internal and may change without notice.
 *
 * Zero DOM, zero canvas, zero window. Runs identically in Node and the browser.
 */

import {
  createRun,
  applyInput,
  stepRun,
  summarizeRun,
  type RunState,
  type RunSummary,
  type InputAction,
} from './index';
import { createEmitter, type CoreEvent, type CoreEventType, type CoreListener, type Unsubscribe } from './events';
import { getState, loadState, serializeRun, type RunSnapshot } from './serialize';
import { parseRunSnapshot } from './validate';

/** Plugin API version. Bump on any breaking change to the session interface. */
export const PLUGIN_API_VERSION = '1.0.0';

/**
 * A plugin session: the stable, typed handle a host uses to drive a run.
 *
 * Lifecycle:
 *  1. `createSession(seed)` — create a fresh run for a deterministic seed.
 *  2. `input(action, heldMs)` — feed one input (move, flip hold/release).
 *  3. `step()` — advance the simulation by one fixed timestep.
 *  4. `getState()` — read the current run state (JSON-safe snapshot).
 *  5. `on(type, listener)` — subscribe to simulation events.
 *  6. `destroy()` — tear down the session (removes all event listeners).
 *
 * The session is deterministic: the same sequence of createSession/input/step
 * calls always produces the same state, regardless of the host.
 */
export interface PluginSession {
  /** The seed this session was created from. */
  readonly seed: number;
  /** Current run status ('running', 'won', 'lost'). */
  readonly status: RunState['status'];
  /** Current run cause ('none', 'death', 'escaped'). */
  readonly cause: RunState['cause'];
  /** Total ticks simulated so far. */
  readonly tick: number;

  /** Feed one input to the run. `heldMs` is the sustained hold duration for 'flip'. */
  input(action: InputAction, heldMs?: number): void;
  /** Advance the simulation by one fixed timestep. */
  step(): void;
  /** Read the current run state as a JSON-safe snapshot. */
  getState(): RunSnapshot;
  /** Read an immutable summary snapshot of the run's outcome. */
  getSummary(): RunSummary;
  /** Serialize the run to a JSON string (for storage, network, or replay). */
  serialize(): string;
  /** Subscribe to one event type (or all types with '*'). Returns an unsubscribe fn. */
  on<T extends CoreEventType>(type: T, listener: CoreListener<Extract<CoreEvent, { type: T }>>): Unsubscribe;
  /** Subscribe to every event. */
  on(type: '*', listener: CoreListener): Unsubscribe;
  /** Remove a previously registered listener. */
  off(type: CoreEventType | '*', listener: CoreListener<any>): void;
  /** Remove all listeners (optionally only for one type). */
  clearListeners(type?: CoreEventType | '*'): void;
  /** Tear down the session: removes all event listeners and freezes the run. */
  destroy(): void;
}

/**
 * Create a plugin session for a deterministic seed. The session owns a RunState
 * and an event emitter; the host drives it through input/step and reads state
 * through getState/getSummary. The session is fully deterministic and DOM-free.
 */
export function createSession(seed: number): PluginSession {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  const run = createRun(seed);
  const emitter = createEmitter();
  let destroyed = false;

  // Track previous state for event emission.
  let prevGravity = run.physics.gravity;
  let prevHp = run.health.hp;
  let prevStatus = run.status;
  const prevLootResting = new Set<number>();
  const prevEnemyGroundedSide = new Map<number, 1 | -1 | null>();

  // Initialize enemy grounded-side tracking.
  for (const enemy of run.enemies.enemies) {
    prevEnemyGroundedSide.set(enemy.id, enemy.groundedSide);
  }
  // Initialize loot resting tracking.
  for (const item of run.loot.items) {
    if (item.resting && item.restSide !== null) {
      prevLootResting.add(item.id);
    }
  }

  /** Emit events for state changes since the last step. */
  function emitEvents(): void {
    // Flip event: gravity changed.
    if (run.physics.gravity !== prevGravity) {
      emitter.emit({
        type: 'flip',
        tick: run.tick,
        gravity: run.physics.gravity,
        flips: run.inertia.flips,
      });
      prevGravity = run.physics.gravity;
    }

    // Loot landed event: an item came to rest on a surface.
    for (const item of run.loot.items) {
      if (item.resting && item.restSide !== null && !prevLootResting.has(item.id)) {
        emitter.emit({
          type: 'lootLanded',
          tick: run.tick,
          id: item.id,
          restSide: item.restSide,
        });
        prevLootResting.add(item.id);
      } else if (!item.resting && prevLootResting.has(item.id)) {
        prevLootResting.delete(item.id);
      }
    }
    // Remove collected items from the tracking set.
    const itemIds = new Set(run.loot.items.map((i) => i.id));
    for (const id of prevLootResting) {
      if (!itemIds.has(id)) prevLootResting.delete(id);
    }

    // Enemy flipped event: an enemy's grounded surface changed.
    for (const enemy of run.enemies.enemies) {
      const prevSide = prevEnemyGroundedSide.get(enemy.id);
      if (enemy.groundedSide !== null && enemy.groundedSide !== prevSide) {
        emitter.emit({
          type: 'enemyFlipped',
          tick: run.tick,
          id: enemy.id,
          groundedSide: enemy.groundedSide,
        });
        prevEnemyGroundedSide.set(enemy.id, enemy.groundedSide);
      }
    }
    // Remove dead enemies from the tracking map.
    const enemyIds = new Set(run.enemies.enemies.map((e) => e.id));
    for (const id of prevEnemyGroundedSide.keys()) {
      if (!enemyIds.has(id)) prevEnemyGroundedSide.delete(id);
    }

    // Damage event: player hp decreased.
    if (run.health.hp < prevHp) {
      const amount = prevHp - run.health.hp;
      // Determine source: if the player is grounded and has a recent impact,
      // it's likely debris; otherwise it's enemy contact. This is a heuristic;
      // the core doesn't currently tag damage sources.
      const source = run.health.invulnTicks > 0 ? 'enemy' : 'debris';
      emitter.emit({
        type: 'damage',
        tick: run.tick,
        amount,
        hp: run.health.hp,
        source,
      });
      prevHp = run.health.hp;
    }

    // Run end event: status changed from 'running' to 'won' or 'lost'.
    if (run.status !== prevStatus && run.status !== 'running') {
      emitter.emit({
        type: 'runEnd',
        tick: run.tick,
        status: run.status as 'won' | 'lost',
        cause: run.cause as 'death' | 'escaped',
        score: run.score.score,
      });
      prevStatus = run.status;
    }
  }

  const session: PluginSession = {
    get seed() {
      return seed;
    },
    get status() {
      return run.status;
    },
    get cause() {
      return run.cause;
    },
    get tick() {
      return run.tick;
    },

    input(action, heldMs = 0) {
      if (destroyed) return;
      applyInput(run, action, heldMs);
    },

    step() {
      if (destroyed) return;
      stepRun(run);
      emitEvents();
    },

    getState() {
      return getState(run);
    },

    getSummary() {
      return summarizeRun(run);
    },

    serialize() {
      return serializeRun(run);
    },

    on: emitter.on,
    off: emitter.off,

    clearListeners(type) {
      emitter.clear(type);
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      emitter.clear();
    },
  };

  return session;
}

/**
 * Restore a session from a JSON string (the output of session.serialize()).
 * The restored session steps identically to the original. Event listeners are
 * fresh (the original session's listeners are not transferred).
 */
export function restoreSession(json: string): PluginSession {
  // Parse + validate the input: malformed JSON or a wrong-shape snapshot
  // throws SnapshotValidationError with the offending field path, never a raw
  // "Cannot read properties of undefined" TypeError.
  const snapshot = parseRunSnapshot(json) as unknown as RunSnapshot;
  const run = loadState(snapshot);
  const emitter = createEmitter();
  let destroyed = false;

  // Track previous state for event emission (same as createSession).
  let prevGravity = run.physics.gravity;
  let prevHp = run.health.hp;
  let prevStatus = run.status;
  const prevLootResting = new Set<number>();
  const prevEnemyGroundedSide = new Map<number, 1 | -1 | null>();

  for (const enemy of run.enemies.enemies) {
    prevEnemyGroundedSide.set(enemy.id, enemy.groundedSide);
  }
  for (const item of run.loot.items) {
    if (item.resting && item.restSide !== null) {
      prevLootResting.add(item.id);
    }
  }

  function emitEvents(): void {
    if (run.physics.gravity !== prevGravity) {
      emitter.emit({
        type: 'flip',
        tick: run.tick,
        gravity: run.physics.gravity,
        flips: run.inertia.flips,
      });
      prevGravity = run.physics.gravity;
    }

    for (const item of run.loot.items) {
      if (item.resting && item.restSide !== null && !prevLootResting.has(item.id)) {
        emitter.emit({
          type: 'lootLanded',
          tick: run.tick,
          id: item.id,
          restSide: item.restSide,
        });
        prevLootResting.add(item.id);
      } else if (!item.resting && prevLootResting.has(item.id)) {
        prevLootResting.delete(item.id);
      }
    }
    const itemIds = new Set(run.loot.items.map((i) => i.id));
    for (const id of prevLootResting) {
      if (!itemIds.has(id)) prevLootResting.delete(id);
    }

    for (const enemy of run.enemies.enemies) {
      const prevSide = prevEnemyGroundedSide.get(enemy.id);
      if (enemy.groundedSide !== null && enemy.groundedSide !== prevSide) {
        emitter.emit({
          type: 'enemyFlipped',
          tick: run.tick,
          id: enemy.id,
          groundedSide: enemy.groundedSide,
        });
        prevEnemyGroundedSide.set(enemy.id, enemy.groundedSide);
      }
    }
    const enemyIds = new Set(run.enemies.enemies.map((e) => e.id));
    for (const id of prevEnemyGroundedSide.keys()) {
      if (!enemyIds.has(id)) prevEnemyGroundedSide.delete(id);
    }

    if (run.health.hp < prevHp) {
      const amount = prevHp - run.health.hp;
      const source = run.health.invulnTicks > 0 ? 'enemy' : 'debris';
      emitter.emit({
        type: 'damage',
        tick: run.tick,
        amount,
        hp: run.health.hp,
        source,
      });
      prevHp = run.health.hp;
    }

    if (run.status !== prevStatus && run.status !== 'running') {
      emitter.emit({
        type: 'runEnd',
        tick: run.tick,
        status: run.status as 'won' | 'lost',
        cause: run.cause as 'death' | 'escaped',
        score: run.score.score,
      });
      prevStatus = run.status;
    }
  }

  const session: PluginSession = {
    get seed() {
      return run.seed;
    },
    get status() {
      return run.status;
    },
    get cause() {
      return run.cause;
    },
    get tick() {
      return run.tick;
    },

    input(action, heldMs = 0) {
      if (destroyed) return;
      applyInput(run, action, heldMs);
    },

    step() {
      if (destroyed) return;
      stepRun(run);
      emitEvents();
    },

    getState() {
      return getState(run);
    },

    getSummary() {
      return summarizeRun(run);
    },

    serialize() {
      return serializeRun(run);
    },

    on: emitter.on,
    off: emitter.off,

    clearListeners(type) {
      emitter.clear(type);
    },

    destroy() {
      if (destroyed) return;
      destroyed = true;
      emitter.clear();
    },
  };

  return session;
}

// Re-export the event and serialization types for hosts that need them.
export type {
  CoreEvent,
  CoreEventType,
  CoreListener,
  Unsubscribe,
  CoreEmitter,
  FlipEvent,
  LootLandedEvent,
  EnemyFlippedEvent,
  DamageEvent,
  RunEndEvent,
} from './events';
export { createEmitter } from './events';
export {
  getState,
  loadState,
  serializeRun,
  deserializeRun,
  type RunSnapshot,
  type LevelSnapshot,
  type PhysicsSnapshot,
} from './serialize';
export { SnapshotValidationError } from './validate';
export { validateRunSnapshot, parseRunSnapshot } from './validate';