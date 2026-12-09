import { describe, expect, it } from 'vitest';
import {
  createRun,
  stepRun,
  applyInput,
  CORE_VERSION,
  createEnemyState,
  stepEnemies,
  createPlayerHealth,
  resolveEnemyContact,
  PATROL_SPEED,
  CHASE_SPEED,
  CHASE_RADIUS,
  PLAYER_MAX_HP,
  CONTACT_DAMAGE,
  CONTACT_RADIUS,
  HIT_INVULN_TICKS,
} from '../src/core/index';

describe('scaffold smoke test', () => {
  it('exposes the core version', () => {
    expect(CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('creates a deterministic run state for a seed', () => {
    const a = createRun(42);
    const b = createRun(42);
    expect(a).toEqual(b);
    expect(a.seed).toBe(42);
    expect(a.tick).toBe(0);
  });

  it('rejects non-integer seeds', () => {
    expect(() => createRun(1.5)).toThrow(TypeError);
  });
});

describe('enemy integration', () => {
  it('spawns enemies in createRun', () => {
    const run = createRun(7);
    expect(run.enemies).toBeDefined();
    expect(run.enemies.enemies.length).toBeGreaterThan(0);
    // Let enemies settle, then confirm they are grounded on the face
    // opposite gravity.
    for (let i = 0; i < 120; i += 1) {
      stepRun(run);
    }
    for (const enemy of run.enemies.enemies) {
      expect(enemy.groundedSide).toBe(-run.physics.gravity);
    }
  });

  it('initializes player health in createRun', () => {
    const run = createRun(7);
    expect(run.health).toEqual(createPlayerHealth());
    expect(run.health.hp).toBe(PLAYER_MAX_HP);
    expect(run.health.invulnTicks).toBe(0);
  });

  it('updates enemies in stepRun', () => {
    const run = createRun(11);
    const before = run.enemies.enemies.map((e) => ({ x: e.x, y: e.y }));
    for (let i = 0; i < 120; i += 1) {
      stepRun(run);
    }
    const moved = run.enemies.enemies.some((e, i) => e.x !== before[i].x || e.y !== before[i].y);
    expect(moved).toBe(true);
    // Enemies remain surface-bound after stepping.
    for (const enemy of run.enemies.enemies) {
      expect(enemy.groundedSide).toBe(-run.physics.gravity);
    }
  });

  it('applies enemy contact damage through the step loop', () => {
    const run = createRun(11);
    // Pin a chasing enemy right on top of the player.
    const enemy = run.enemies.enemies[0];
    enemy.x = run.physics.player.x;
    enemy.y = run.physics.player.y;
    enemy.mode = 'chase';
    stepRun(run);
    expect(run.health.hp).toBe(PLAYER_MAX_HP - CONTACT_DAMAGE);
    expect(run.health.invulnTicks).toBeGreaterThan(0);
    // A second immediate contact is blocked by invulnerability frames.
    enemy.x = run.physics.player.x;
    enemy.y = run.physics.player.y;
    stepRun(run);
    expect(run.health.hp).toBe(PLAYER_MAX_HP - CONTACT_DAMAGE);
  });

  it('re-exports the enemy module surface from the core index', () => {
    expect(typeof createEnemyState).toBe('function');
    expect(typeof stepEnemies).toBe('function');
    expect(typeof createPlayerHealth).toBe('function');
    expect(typeof resolveEnemyContact).toBe('function');
    expect(PATROL_SPEED).toBeGreaterThan(0);
    expect(CHASE_SPEED).toBeGreaterThan(0);
    expect(CHASE_RADIUS).toBeGreaterThan(0);
    expect(CONTACT_RADIUS).toBeGreaterThan(0);
    expect(HIT_INVULN_TICKS).toBeGreaterThan(0);
  });

  it('keeps runs deterministic with enemies active', () => {
    const play = (seed: number) => {
      const run = createRun(seed);
      applyInput(run, 'moveRight');
      for (let i = 0; i < 300; i += 1) {
        stepRun(run);
      }
      return run;
    };
    const a = play(23);
    const b = play(23);
    expect(a.tick).toBe(b.tick);
    expect(a.physics.player.x).toBe(b.physics.player.x);
    expect(a.enemies.enemies).toEqual(b.enemies.enemies);
    expect(a.health).toEqual(b.health);
  });
});