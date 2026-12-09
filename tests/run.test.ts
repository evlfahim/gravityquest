import { describe, expect, it } from 'vitest';
import {
  createRun,
  stepRun,
  applyInput,
  advanceFloor,
  checkExitPortal,
  checkDeath,
  summarizeRun,
  deriveFloorSeed,
  hashLevel,
  MAX_FLOORS,
  EXIT_RADIUS,
  PLAYER_MAX_HP,
  CONTACT_DAMAGE,
} from '../src/core/index';

describe('run loop: floor progression', () => {
  it('advances to a fresh floor when the player touches the exit portal', () => {
    const run = createRun(7);
    const firstHash = hashLevel(run.level);
    // Teleport the player onto the exit portal and step.
    run.physics.player.x = run.level.exit.x + 0.5;
    run.physics.player.y = run.level.exit.y + 0.5;
    stepRun(run);
    expect(run.floor).toBe(2);
    expect(run.floorsCleared).toBe(1);
    expect(run.status).toBe('running');
    expect(hashLevel(run.level)).not.toBe(firstHash);
    // The player respawns at the new floor's spawn point.
    expect(run.physics.player.x).toBe(run.level.spawn.x + 0.5);
    expect(run.physics.player.y).toBe(run.level.spawn.y + 0.5);
  });

  it('derives floor levels deterministically from the run seed', () => {
    expect(deriveFloorSeed(7, 1)).toBe(7);
    const a = deriveFloorSeed(7, 3);
    const b = deriveFloorSeed(7, 3);
    expect(a).toBe(b);
    expect(Number.isInteger(a)).toBe(true);
    // Different floors give different seeds (and thus different levels).
    expect(deriveFloorSeed(7, 2)).not.toBe(deriveFloorSeed(7, 3));
  });

  it('carries health, score, and inertia across floors', () => {
    const run = createRun(7);
    run.health.hp = 42;
    run.score.score = 500;
    run.inertia.charge = 30;
    run.inertia.flips = 4;
    run.physics.player.x = run.level.exit.x + 0.5;
    run.physics.player.y = run.level.exit.y + 0.5;
    stepRun(run);
    expect(run.health.hp).toBe(42);
    expect(run.score.score).toBe(500);
    expect(run.inertia.charge).toBe(30);
    expect(run.inertia.flips).toBe(4);
  });

  it('wins the run by clearing the exit on the last floor', () => {
    const run = createRun(7);
    run.floor = MAX_FLOORS;
    run.physics.player.x = run.level.exit.x + 0.5;
    run.physics.player.y = run.level.exit.y + 0.5;
    stepRun(run);
    expect(run.status).toBe('won');
    expect(run.cause).toBe('escaped');
    expect(run.floorsCleared).toBe(1); // only the final floor was cleared here
  });

  it('freezes a finished run: further steps are no-ops', () => {
    const run = createRun(7);
    run.status = 'won';
    run.cause = 'escaped';
    const before = { ...run.physics.player };
    applyInput(run, 'moveRight');
    stepRun(run);
    expect(run.tick).toBe(0);
    expect(run.physics.player.x).toBe(before.x);
    expect(run.moveDir).toBe(0); // input ignored once the run is over
  });

  it('checkExitPortal only fires within the exit radius', () => {
    const run = createRun(7);
    // Far from the portal: no advance.
    run.physics.player.x = run.level.spawn.x + 0.5;
    run.physics.player.y = run.level.spawn.y + 0.5;
    expect(checkExitPortal(run)).toBe(false);
    expect(run.floor).toBe(1);
    // Just inside the radius: advance.
    run.physics.player.x = run.level.exit.x + 0.5 + (EXIT_RADIUS - 0.1);
    run.physics.player.y = run.level.exit.y + 0.5;
    expect(checkExitPortal(run)).toBe(true);
    expect(run.floor).toBe(2);
  });
});

describe('run loop: death', () => {
  it('ends the run as a loss when hp reaches 0', () => {
    const run = createRun(7);
    run.health.hp = 0;
    expect(checkDeath(run)).toBe(true);
    expect(run.status).toBe('lost');
    expect(run.cause).toBe('death');
  });

  it('stepRun detects death and freezes the run', () => {
    const run = createRun(7);
    run.health.hp = 0;
    stepRun(run);
    expect(run.status).toBe('lost');
    expect(run.cause).toBe('death');
    const tickAfterDeath = run.tick;
    stepRun(run);
    expect(run.tick).toBe(tickAfterDeath); // frozen
  });

  it('death through enemy contact ends the run', () => {
    const run = createRun(11);
    run.health.hp = CONTACT_DAMAGE; // one contact hit finishes the player
    const enemy = run.enemies.enemies[0];
    enemy.x = run.physics.player.x;
    enemy.y = run.physics.player.y;
    enemy.mode = 'chase';
    stepRun(run);
    expect(run.health.hp).toBe(0);
    expect(run.status).toBe('lost');
    expect(run.cause).toBe('death');
  });

  it('checkDeath is a no-op above 0 hp', () => {
    const run = createRun(7);
    expect(run.health.hp).toBe(PLAYER_MAX_HP);
    expect(checkDeath(run)).toBe(false);
    expect(run.status).toBe('running');
  });
});

describe('run summary', () => {
  it('summarizes a fresh run', () => {
    const run = createRun(7);
    const s = summarizeRun(run);
    expect(s.seed).toBe(7);
    expect(s.status).toBe('running');
    expect(s.cause).toBe('none');
    expect(s.ticks).toBe(0);
    expect(s.floor).toBe(1);
    expect(s.floorsCleared).toBe(0);
    expect(s.score).toBe(0);
    expect(s.flips).toBe(0);
    expect(s.hp).toBe(PLAYER_MAX_HP);
    expect(s.levelHash).toBe(hashLevel(run.level));
  });

  it('summarizes a won run after clearing every floor', () => {
    const run = createRun(7);
    for (let f = 0; f < MAX_FLOORS; f += 1) {
      run.physics.player.x = run.level.exit.x + 0.5;
      run.physics.player.y = run.level.exit.y + 0.5;
      stepRun(run);
    }
    const s = summarizeRun(run);
    expect(s.status).toBe('won');
    expect(s.cause).toBe('escaped');
    expect(s.floor).toBe(MAX_FLOORS);
    expect(s.floorsCleared).toBe(MAX_FLOORS);
  });

  it('advanceFloor refuses to run on a finished run', () => {
    const run = createRun(7);
    run.status = 'lost';
    run.cause = 'death';
    expect(advanceFloor(run)).toBe(false);
    expect(run.floor).toBe(1);
  });

  it('run summaries are deterministic for the same seed and inputs', () => {
    const play = (seed: number) => {
      const run = createRun(seed);
      applyInput(run, 'moveRight');
      for (let i = 0; i < 600; i += 1) {
        stepRun(run);
      }
      return summarizeRun(run);
    };
    expect(play(23)).toEqual(play(23));
  });
});