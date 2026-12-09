/**
 * GravityQuest core event emitter.
 *
 * A tiny, typed, DOM-free pub/sub used by the plugin boundary: hosts subscribe
 * to simulation events (flip, lootLanded, enemyFlipped, damage, runEnd) and
 * drive their own rendering/audio/UI from them. No DOM, no window, no timers.
 *
 * Deterministic: emitting an event never changes simulation state.
 */

/** A committed gravity flip. */
export interface FlipEvent {
  type: 'flip';
  /** Tick the flip was committed on. */
  tick: number;
  /** Gravity sign AFTER the flip. */
  gravity: 1 | -1;
  /** Total committed flips so far in the run. */
  flips: number;
}

/** A loot item came to rest on a surface. */
export interface LootLandedEvent {
  type: 'lootLanded';
  tick: number;
  /** Loot item id. */
  id: number;
  /** Gravity sign of the surface the item settled on. */
  restSide: 1 | -1;
}

/** An enemy's grounded surface changed (it flipped to the opposite face). */
export interface EnemyFlippedEvent {
  type: 'enemyFlipped';
  tick: number;
  /** Enemy id. */
  id: number;
  /** Gravity sign of the surface the enemy now stands on. */
  groundedSide: 1 | -1;
}

/** The player took damage. */
export interface DamageEvent {
  type: 'damage';
  tick: number;
  /** Damage applied this tick. */
  amount: number;
  /** Player hp after the hit. */
  hp: number;
  /** What caused the damage. */
  source: 'enemy' | 'debris';
}

/** The run ended (won or lost). */
export interface RunEndEvent {
  type: 'runEnd';
  tick: number;
  status: 'won' | 'lost';
  cause: 'death' | 'escaped';
  /** Final score. */
  score: number;
}

/** Every event the core emits, as a discriminated union. */
export type CoreEvent =
  | FlipEvent
  | LootLandedEvent
  | EnemyFlippedEvent
  | DamageEvent
  | RunEndEvent;

/** Event type names, for typed subscribe calls. */
export type CoreEventType = CoreEvent['type'];

/** A listener receives one event. */
export type CoreListener<E extends CoreEvent = CoreEvent> = (event: E) => void;

/** Handle returned by subscribe; call it to unsubscribe. */
export type Unsubscribe = () => void;

/** The emitter interface exposed on the plugin API. */
export interface CoreEmitter {
  /** Subscribe to one event type (or all types with '*'). Returns an unsubscribe fn. */
  on<T extends CoreEventType>(type: T, listener: CoreListener<Extract<CoreEvent, { type: T }>>): Unsubscribe;
  /** Subscribe to every event. */
  on(type: '*', listener: CoreListener): Unsubscribe;
  /** Emit an event to all listeners of its type (and to '*' listeners). */
  emit(event: CoreEvent): void;
  /** Remove a previously registered listener. */
  off(type: CoreEventType | '*', listener: CoreListener<any>): void;
  /** Remove all listeners (optionally only for one type). */
  clear(type?: CoreEventType | '*'): void;
}

/**
 * Create a fresh emitter. Listener errors are isolated: a throwing listener
 * never prevents other listeners from receiving the event.
 */
export function createEmitter(): CoreEmitter {
  const listeners = new Map<CoreEventType | '*', CoreListener<any>[]>();

  const on = <T extends CoreEventType>(
    type: T | '*',
    listener: CoreListener<any>,
  ): Unsubscribe => {
    const list = listeners.get(type);
    if (list) {
      list.push(listener);
    } else {
      listeners.set(type, [listener]);
    }
    let removed = false;
    return () => {
      if (removed) return;
      removed = true;
      const list2 = listeners.get(type);
      if (!list2) return;
      const i = list2.indexOf(listener);
      if (i >= 0) list2.splice(i, 1);
    };
  };

  const emit = (event: CoreEvent): void => {
    const typed = listeners.get(event.type);
    if (typed) {
      for (const listener of typed.slice()) {
        try {
          listener(event);
        } catch {
          // Listener errors are isolated: never break the simulation.
        }
      }
    }
    const all = listeners.get('*');
    if (all) {
      for (const listener of all.slice()) {
        try {
          listener(event);
        } catch {
          // Isolated as above.
        }
      }
    }
  };

  const off = (type: CoreEventType | '*', listener: CoreListener<any>): void => {
    const list = listeners.get(type);
    if (!list) return;
    const i = list.indexOf(listener);
    if (i >= 0) list.splice(i, 1);
  };

  const clear = (type?: CoreEventType | '*'): void => {
    if (type === undefined) {
      listeners.clear();
    } else {
      listeners.delete(type);
    }
  };

  return { on, emit, off, clear };
}