/**
 * GravityQuest snapshot validation: the typed guard layer for the JSON
 * boundary (loadState / deserializeRun / restoreSession).
 *
 * Hosts feed untrusted JSON back into the core (save files, network replays,
 * plugin state). Without validation, a malformed snapshot crashes deep inside
 * loadState with a raw "Cannot read properties of undefined" TypeError.
 * This module validates the parsed value against the RunSnapshot shape and
 * throws a clear, typed `SnapshotValidationError` instead, naming the exact
 * path of the first offending field.
 *
 * Pure data, zero DOM.
 */

/**
 * Thrown when a value passed to loadState / deserializeRun / restoreSession
 * does not match the expected RunSnapshot shape. The message names the exact
 * path of the first invalid field (e.g. "physics.flux.values[3]").
 */
export class SnapshotValidationError extends Error {
  /** Dotted path to the first invalid field, or '' when the root itself is bad. */
  readonly path: string;

  constructor(message: string, path: string) {
    super(`Invalid run snapshot: ${message}${path ? ` (at "${path}")` : ''}`);
    this.name = 'SnapshotValidationError';
    this.path = path;
  }
}

type Json = unknown;

/** Assert the value is a non-null, non-array plain object; return it typed. */
function expectObject(value: Json, path: string): Record<string, Json> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new SnapshotValidationError(`expected an object, got ${describe(value)}`, path);
  }
  return value as Record<string, Json>;
}

/** Assert the value is a finite number. */
function expectNumber(value: Json, path: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new SnapshotValidationError(`expected a finite number, got ${describe(value)}`, path);
  }
  return value;
}

/** Assert the value is an integer. */
function expectInteger(value: Json, path: string): number {
  const n = expectNumber(value, path);
  if (!Number.isInteger(n)) {
    throw new SnapshotValidationError(`expected an integer, got ${n}`, path);
  }
  return n;
}

/** Assert the value is one of the allowed literals. */
function expectOneOf<T extends string | number>(value: Json, allowed: readonly T[], path: string): T {
  if (!allowed.includes(value as T)) {
    throw new SnapshotValidationError(
      `expected one of ${allowed.map((a) => JSON.stringify(a)).join(', ')}, got ${describe(value)}`,
      path,
    );
  }
  return value as T;
}

/** Assert the value is a boolean. */
function expectBoolean(value: Json, path: string): boolean {
  if (typeof value !== 'boolean') {
    throw new SnapshotValidationError(`expected a boolean, got ${describe(value)}`, path);
  }
  return value;
}

/** Assert the value is an array and return it. */
function expectArray(value: Json, path: string): Json[] {
  if (!Array.isArray(value)) {
    throw new SnapshotValidationError(`expected an array, got ${describe(value)}`, path);
  }
  return value;
}

/** Short, safe description of a value for error messages (never dumps big data). */
function describe(value: Json): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return `array(${value.length})`;
  if (typeof value === 'string') return `string(${JSON.stringify(value.slice(0, 20))})`;
  if (typeof value === 'object') return 'object';
  return `${typeof value}(${String(value)})`;
}

/** Validate a {x, y} point object. */
function validatePoint(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectNumber(obj.x, `${path}.x`);
  expectNumber(obj.y, `${path}.y`);
}

/** Validate a {x, y, width} ledge object. */
function validateLedge(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectNumber(obj.x, `${path}.x`);
  expectNumber(obj.y, `${path}.y`);
  expectNumber(obj.width, `${path}.width`);
}

/** Validate a {id, x0, y0, x1, y1} room object. */
function validateRoom(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectInteger(obj.id, `${path}.id`);
  expectInteger(obj.x0, `${path}.x0`);
  expectInteger(obj.y0, `${path}.y0`);
  expectInteger(obj.x1, `${path}.x1`);
  expectInteger(obj.y1, `${path}.y1`);
}

/** Validate the level snapshot. */
function validateLevel(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectInteger(obj.seed, `${path}.seed`);
  const width = expectInteger(obj.width, `${path}.width`);
  const height = expectInteger(obj.height, `${path}.height`);
  if (width <= 0 || height <= 0) {
    throw new SnapshotValidationError(`expected positive dimensions, got ${width}x${height}`, path);
  }
  const grid = expectArray(obj.grid, `${path}.grid`);
  if (grid.length !== width * height) {
    throw new SnapshotValidationError(
      `expected ${width * height} tiles for a ${width}x${height} level, got ${grid.length}`,
      `${path}.grid`,
    );
  }
  for (let i = 0; i < grid.length; i += 1) {
    expectInteger(grid[i], `${path}.grid[${i}]`);
  }
  const rooms = expectArray(obj.rooms, `${path}.rooms`);
  rooms.forEach((r, i) => validateRoom(r, `${path}.rooms[${i}]`));
  const ledges = expectArray(obj.ledges, `${path}.ledges`);
  ledges.forEach((l, i) => validateLedge(l, `${path}.ledges[${i}]`));
  const anchors = expectArray(obj.ceilingAnchors, `${path}.ceilingAnchors`);
  anchors.forEach((a, i) => validatePoint(a, `${path}.ceilingAnchors[${i}]`));
  validatePoint(obj.exit, `${path}.exit`);
  validatePoint(obj.spawn, `${path}.spawn`);
}

/** Validate the physics snapshot (gravity, player body, flux field). */
function validatePhysics(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectOneOf(obj.gravity, [1, -1] as const, `${path}.gravity`);
  const player = expectObject(obj.player, `${path}.player`);
  expectNumber(player.x, `${path}.player.x`);
  expectNumber(player.y, `${path}.player.y`);
  expectNumber(player.vx, `${path}.player.vx`);
  expectNumber(player.vy, `${path}.player.vy`);
  expectBoolean(player.grounded, `${path}.player.grounded`);
  const flux = expectObject(obj.flux, `${path}.flux`);
  const fw = expectInteger(flux.width, `${path}.flux.width`);
  const fh = expectInteger(flux.height, `${path}.flux.height`);
  if (fw <= 0 || fh <= 0) {
    throw new SnapshotValidationError(`expected positive flux dimensions, got ${fw}x${fh}`, `${path}.flux`);
  }
  const values = expectArray(flux.values, `${path}.flux.values`);
  if (values.length !== fw * fh) {
    throw new SnapshotValidationError(
      `expected ${fw * fh} flux values for a ${fw}x${fh} field, got ${values.length}`,
      `${path}.flux.values`,
    );
  }
  for (let i = 0; i < values.length; i += 1) {
    expectNumber(values[i], `${path}.flux.values[${i}]`);
  }
  expectNumber(obj.lastFlipTick, `${path}.lastFlipTick`);
  expectNumber(obj.lastImpactSpeed, `${path}.lastImpactSpeed`);
}

/** Validate the inertia (flip charge) snapshot. */
function validateInertia(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectNumber(obj.charge, `${path}.charge`);
  expectNumber(obj.holdMs, `${path}.holdMs`);
  expectInteger(obj.flips, `${path}.flips`);
}

/** Validate the loot snapshot. */
function validateLoot(value: Json, path: string): void {
  const obj = expectObject(value, path);
  const items = expectArray(obj.items, `${path}.items`);
  items.forEach((item, i) => {
    const p = `${path}.items[${i}]`;
    const o = expectObject(item, p);
    expectInteger(o.id, `${p}.id`);
    expectOneOf(o.kind, ['coin', 'gem', 'relic'] as const, `${p}.kind`);
    expectNumber(o.x, `${p}.x`);
    expectNumber(o.y, `${p}.y`);
    expectNumber(o.vx, `${p}.vx`);
    expectNumber(o.vy, `${p}.vy`);
    expectBoolean(o.resting, `${p}.resting`);
    if (o.restSide !== null) {
      expectOneOf(o.restSide, [1, -1] as const, `${p}.restSide`);
    }
  });
  expectInteger(obj.collected, `${path}.collected`);
}

/** Validate the enemy snapshot. */
function validateEnemies(value: Json, path: string): void {
  const obj = expectObject(value, path);
  const enemies = expectArray(obj.enemies, `${path}.enemies`);
  enemies.forEach((enemy, i) => {
    const p = `${path}.enemies[${i}]`;
    const o = expectObject(enemy, p);
    expectInteger(o.id, `${p}.id`);
    expectNumber(o.x, `${p}.x`);
    expectNumber(o.y, `${p}.y`);
    expectNumber(o.vx, `${p}.vx`);
    expectNumber(o.vy, `${p}.vy`);
    expectBoolean(o.grounded, `${p}.grounded`);
    if (o.groundedSide !== null) {
      expectOneOf(o.groundedSide, [1, -1] as const, `${p}.groundedSide`);
    }
    expectOneOf(o.mode, ['patrol', 'chase'] as const, `${p}.mode`);
    expectOneOf(o.patrolDir, [-1, 1] as const, `${p}.patrolDir`);
    expectInteger(o.patrolMin, `${p}.patrolMin`);
    expectInteger(o.patrolMax, `${p}.patrolMax`);
    expectNumber(o.hp, `${p}.hp`);
  });
}

/** Validate the player health snapshot. */
function validateHealth(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectNumber(obj.hp, `${path}.hp`);
  expectNumber(obj.maxHp, `${path}.maxHp`);
  expectInteger(obj.invulnTicks, `${path}.invulnTicks`);
  expectNumber(obj.damageTaken, `${path}.damageTaken`);
  expectInteger(obj.hits, `${path}.hits`);
}

/** Validate the score snapshot. */
function validateScore(value: Json, path: string): void {
  const obj = expectObject(value, path);
  expectNumber(obj.score, `${path}.score`);
  expectNumber(obj.multiplier, `${path}.multiplier`);
  expectInteger(obj.lastComboTick, `${path}.lastComboTick`);
  if (obj.lastDebrisFlipTick !== null) {
    expectInteger(obj.lastDebrisFlipTick, `${path}.lastDebrisFlipTick`);
  }
  expectInteger(obj.slams, `${path}.slams`);
  expectInteger(obj.debrisHits, `${path}.debrisHits`);
}

/**
 * Validate an unknown value against the RunSnapshot shape. Throws a
 * SnapshotValidationError naming the first invalid field path, or returns the
 * value typed as RunSnapshot when it is well-formed.
 */
export function validateRunSnapshot(value: unknown): RunSnapshotLike {
  const obj = expectObject(value, '');
  expectInteger(obj.seed, 'seed');
  expectInteger(obj.tick, 'tick');
  validateLevel(obj.level, 'level');
  validatePhysics(obj.physics, 'physics');
  validateInertia(obj.inertia, 'inertia');
  expectOneOf(obj.moveDir, [-1, 0, 1] as const, 'moveDir');
  validateLoot(obj.loot, 'loot');
  validateEnemies(obj.enemies, 'enemies');
  validateHealth(obj.health, 'health');
  validateScore(obj.score, 'score');
  expectInteger(obj.floor, 'floor');
  expectInteger(obj.floorsCleared, 'floorsCleared');
  expectOneOf(obj.status, ['running', 'won', 'lost'] as const, 'status');
  expectOneOf(obj.cause, ['none', 'death', 'escaped'] as const, 'cause');
  return value as RunSnapshotLike;
}

/**
 * Parse a JSON string and validate it as a run snapshot. Throws a
 * SnapshotValidationError for malformed JSON, wrong shape, or invalid field
 * values — never a raw TypeError from deep inside loadState.
 */
export function parseRunSnapshot(json: string): RunSnapshotLike {
  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch (err) {
    const reason = err instanceof Error ? err.message : String(err);
    throw new SnapshotValidationError(`input is not valid JSON: ${reason}`, '');
  }
  return validateRunSnapshot(parsed);
}

/**
 * Minimal structural stand-in for RunSnapshot used by the validator. The
 * validator only checks shape, so it does not import the full type (avoiding
 * a circular import between serialize.ts and this module).
 */
export interface RunSnapshotLike {
  seed: number;
  tick: number;
  level: unknown;
  physics: unknown;
  inertia: unknown;
  moveDir: -1 | 0 | 1;
  loot: unknown;
  enemies: unknown;
  health: unknown;
  score: unknown;
  floor: number;
  floorsCleared: number;
  status: 'running' | 'won' | 'lost';
  cause: 'none' | 'death' | 'escaped';
}