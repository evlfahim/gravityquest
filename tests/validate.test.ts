/**
 * Step 23: snapshot input validation.
 *
 * restoreSession / loadState / deserializeRun must throw a clear typed
 * SnapshotValidationError on malformed JSON or wrong-shape input instead of a
 * raw "Cannot read properties of undefined" TypeError.
 */

import { describe, it, expect } from 'vitest';
import {
  createSession,
  restoreSession,
  loadState,
  deserializeRun,
  SnapshotValidationError,
  validateRunSnapshot,
  parseRunSnapshot,
} from '../src/core/index';

/** Build a valid snapshot string from a fresh run. */
function validJson(seed = 5): string {
  const session = createSession(seed);
  return session.serialize();
}

/** Mutate a valid snapshot: parse, apply fn, re-stringify. */
function mutate(json: string, fn: (obj: Record<string, unknown>) => void): string {
  const obj = JSON.parse(json) as Record<string, unknown>;
  fn(obj);
  return JSON.stringify(obj);
}

describe('snapshot validation (step 23)', () => {
  it('restoreSession throws SnapshotValidationError on valid JSON with wrong shape', () => {
    // The exact regression from QA: '{"seed": 5}' used to throw a raw
    // "Cannot read properties of undefined (reading 'seed')" TypeError.
    expect(() => restoreSession('{"seed": 5}')).toThrow(SnapshotValidationError);
    expect(() => restoreSession('{"seed": 5}')).toThrow(/Invalid run snapshot/);
  });

  it('restoreSession throws SnapshotValidationError on malformed JSON', () => {
    expect(() => restoreSession('not json at all')).toThrow(SnapshotValidationError);
    expect(() => restoreSession('not json at all')).toThrow(/not valid JSON/);
    expect(() => restoreSession('')).toThrow(SnapshotValidationError);
    expect(() => restoreSession('{"seed":')).toThrow(SnapshotValidationError);
  });

  it('restoreSession never throws a raw TypeError on malformed input', () => {
    const badInputs = [
      '{"seed": 5}',
      'null',
      '[]',
      '"a string"',
      '42',
      'garbage',
      '{"level": {}}',
      '{"seed": 1, "tick": 0, "level": null}',
    ];
    for (const input of badInputs) {
      let error: unknown;
      try {
        restoreSession(input);
      } catch (err) {
        error = err;
      }
      expect(error, `restoreSession(${input}) should throw`).toBeInstanceOf(SnapshotValidationError);
      expect((error as Error).name).toBe('SnapshotValidationError');
    }
  });

  it('loadState throws SnapshotValidationError on wrong-shape objects', () => {
    expect(() => loadState({ seed: 5 } as never)).toThrow(SnapshotValidationError);
    expect(() => loadState(null as never)).toThrow(SnapshotValidationError);
    expect(() => loadState(undefined as never)).toThrow(SnapshotValidationError);
    expect(() => loadState('nope' as never)).toThrow(SnapshotValidationError);
  });

  it('deserializeRun throws SnapshotValidationError on malformed JSON', () => {
    expect(() => deserializeRun('{oops')).toThrow(SnapshotValidationError);
    expect(() => deserializeRun('{"seed": 5}')).toThrow(SnapshotValidationError);
  });

  it('the error names the path of the first invalid field', () => {
    const good = validJson(5);
    // Remove the physics section entirely.
    const noPhysics = mutate(good, (obj) => {
      delete obj.physics;
    });
    try {
      restoreSession(noPhysics);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SnapshotValidationError);
      expect((err as SnapshotValidationError).path).toBe('physics');
      expect((err as Error).message).toContain('physics');
    }

    // Corrupt a nested field: physics.gravity must be 1 or -1.
    const badGravity = mutate(good, (obj) => {
      (obj.physics as Record<string, unknown>).gravity = 0;
    });
    try {
      restoreSession(badGravity);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SnapshotValidationError);
      expect((err as SnapshotValidationError).path).toBe('physics.gravity');
    }

    // Corrupt a flux value: must be a finite number.
    const badFlux = mutate(good, (obj) => {
      const flux = (obj.physics as Record<string, unknown>).flux as Record<string, unknown>;
      (flux.values as unknown[])[0] = 'NaN-ish';
    });
    try {
      restoreSession(badFlux);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SnapshotValidationError);
      expect((err as SnapshotValidationError).path).toMatch(/^physics\.flux\.values\[\d+\]$/);
    }

    // Wrong grid length for the declared level dimensions.
    const badGrid = mutate(good, (obj) => {
      const level = obj.level as Record<string, unknown>;
      (level.grid as unknown[]) = (level.grid as unknown[]).slice(0, 3);
    });
    try {
      restoreSession(badGrid);
      expect.unreachable('should have thrown');
    } catch (err) {
      expect(err).toBeInstanceOf(SnapshotValidationError);
      expect((err as SnapshotValidationError).path).toBe('level.grid');
    }
  });

  it('validateRunSnapshot accepts a real snapshot and rejects wrong shapes', () => {
    const session = createSession(7);
    const snapshot = session.getState();
    expect(() => validateRunSnapshot(snapshot)).not.toThrow();
    expect(() => validateRunSnapshot({ ...snapshot, status: 'paused' })).toThrow(SnapshotValidationError);
    expect(() => validateRunSnapshot({ ...snapshot, moveDir: 2 })).toThrow(SnapshotValidationError);
    expect(() => validateRunSnapshot({ ...snapshot, seed: 'seven' })).toThrow(SnapshotValidationError);
  });

  it('parseRunSnapshot round-trips a serialized session', () => {
    const session = createSession(11);
    const json = session.serialize();
    const snapshot = parseRunSnapshot(json);
    expect(snapshot.seed).toBe(11);
    expect(() => parseRunSnapshot('[]')).toThrow(SnapshotValidationError);
  });

  it('a restored session from valid JSON still works exactly as before', () => {
    const session = createSession(3);
    for (let i = 0; i < 50; i += 1) session.step();
    const restored = restoreSession(session.serialize());
    for (let i = 0; i < 50; i += 1) {
      session.step();
      restored.step();
    }
    expect(restored.getState()).toEqual(session.getState());
    restored.destroy();
    session.destroy();
  });
});