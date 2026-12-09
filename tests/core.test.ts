import { describe, expect, it } from 'vitest';
import { createRun, CORE_VERSION } from '../src/core/index';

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