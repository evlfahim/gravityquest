/**
 * GravityQuest sustained-input flip charge (Inertia).
 *
 * Flipping gravity is a resource decision, not a spammable button:
 *  - holding the flip key accumulates Inertia charge over time
 *  - a single tap (hold shorter than INERTIA_MIN_HOLD_MS) NEVER flips
 *  - committing a flip spends INERTIA_FLIP_COST charge
 *  - charge refills from movement (tiles traveled), looting, and taking hits
 *
 * Pure data, zero DOM. The browser shell (or the headless bot) drives this
 * through the run-level `applyInput` API in index.ts.
 */

/** Maximum Inertia charge the player can hold. */
export const INERTIA_MAX = 100;

/** Charge accumulated per second while the flip key is held. */
export const INERTIA_CHARGE_RATE = 120;

/**
 * Minimum hold time in milliseconds before a release can commit a flip.
 * Any tap shorter than this produces no flip, no matter the charge.
 */
export const INERTIA_MIN_HOLD_MS = 150;

/** Charge spent by one committed flip. */
export const INERTIA_FLIP_COST = 40;

/** Charge regained per tile the player moves (grounded or not). */
export const INERTIA_MOVE_REGEN = 0.6;

/** Charge regained when the player takes a hit (step 7 wires this up). */
export const INERTIA_HIT_REGEN = 30;

/** Charge regained per loot pickup (step 5 wires this up). */
export const INERTIA_LOOT_REGEN = 20;

/** The player's Inertia charge state. */
export interface InertiaState {
  /** Current charge, in [0, INERTIA_MAX]. */
  charge: number;
  /** Milliseconds the flip key has been continuously held (0 when not held). */
  holdMs: number;
  /** Total committed flips this run. */
  flips: number;
}

/** Create a fresh, empty Inertia state. */
export function createInertiaState(): InertiaState {
  return { charge: 0, holdMs: 0, flips: 0 };
}

function clampCharge(charge: number): number {
  if (charge < 0) return 0;
  if (charge > INERTIA_MAX) return INERTIA_MAX;
  return charge;
}

/**
 * Accumulate charge while the flip key is held. `dtMs` is the elapsed hold
 * time since the previous hold call (e.g. one frame's worth).
 */
export function holdFlip(inertia: InertiaState, dtMs: number): void {
  if (dtMs <= 0) return;
  inertia.holdMs += dtMs;
  inertia.charge = clampCharge(
    inertia.charge + (INERTIA_CHARGE_RATE * dtMs) / 1000,
  );
}

/**
 * Release the flip key. Returns true only when the release commits a flip:
 * the hold must have lasted at least INERTIA_MIN_HOLD_MS and the charge must
 * cover INERTIA_FLIP_COST. A committed flip spends the cost; a tap or an
 * under-charged release spends nothing and flips nothing. Either way the
 * hold timer resets.
 */
export function releaseFlip(inertia: InertiaState): boolean {
  const committed =
    inertia.holdMs >= INERTIA_MIN_HOLD_MS && inertia.charge >= INERTIA_FLIP_COST;
  if (committed) {
    inertia.charge = clampCharge(inertia.charge - INERTIA_FLIP_COST);
    inertia.flips += 1;
  } else {
    // A tap or an under-charged release spends nothing and flips nothing:
    // the accumulated charge is discarded so spamming taps is never a
    // shortcut to a flip.
    inertia.charge = 0;
  }
  inertia.holdMs = 0;
  return committed;
}

/** Refill charge from movement: `tiles` is the distance traveled this tick. */
export function addMoveCharge(inertia: InertiaState, tiles: number): void {
  inertia.charge = clampCharge(inertia.charge + INERTIA_MOVE_REGEN * Math.abs(tiles));
}

/** Refill charge from taking a hit (surviving a hit is a resource decision). */
export function addHitCharge(
  inertia: InertiaState,
  amount: number = INERTIA_HIT_REGEN,
): void {
  inertia.charge = clampCharge(inertia.charge + amount);
}

/** Refill charge from looting (loot is literally above you — flipping pays). */
export function addLootCharge(
  inertia: InertiaState,
  amount: number = INERTIA_LOOT_REGEN,
): void {
  inertia.charge = clampCharge(inertia.charge + amount);
}