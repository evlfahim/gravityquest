import { describe, expect, it } from 'vitest';
import { createRng, generateLevel, hashLevel, createRun, Tile } from '../src/core/index';

describe('seeded RNG', () => {
  it('produces identical sequences for the same seed', () => {
    const a = createRng(123);
    const b = createRng(123);
    const seqA = Array.from({ length: 100 }, () => a.next());
    const seqB = Array.from({ length: 100 }, () => b.next());
    expect(seqA).toEqual(seqB);
  });

  it('produces different sequences for different seeds', () => {
    const a = createRng(1);
    const b = createRng(2);
    expect(a.next()).not.toBe(b.next());
  });

  it('keeps nextInt within bounds', () => {
    const rng = createRng(7);
    for (let i = 0; i < 200; i += 1) {
      const v = rng.nextInt(3, 9);
      expect(v).toBeGreaterThanOrEqual(3);
      expect(v).toBeLessThanOrEqual(9);
    }
  });

  it('rejects non-integer seeds', () => {
    expect(() => createRng(1.5)).toThrow(TypeError);
  });
});

describe('level generator', () => {
  const SEEDS = [1, 7, 42, 1337, 99999];

  it('produces identical map hashes for the same seed across 5 seeds', () => {
    for (const seed of SEEDS) {
      const hashes = new Set<string>();
      for (let attempt = 0; attempt < 3; attempt += 1) {
        hashes.add(hashLevel(generateLevel(seed)));
      }
      expect(hashes.size, `seed ${seed} must be deterministic`).toBe(1);
    }
  });

  it('produces different maps for different seeds', () => {
    const hashes = new Set(SEEDS.map((s) => hashLevel(generateLevel(s))));
    expect(hashes.size).toBe(SEEDS.length);
  });

  it('generates rooms, ledges, ceiling anchors, and an exit portal', () => {
    for (const seed of SEEDS) {
      const level = generateLevel(seed);
      expect(level.rooms.length).toBeGreaterThanOrEqual(5);
      expect(level.ledges.length).toBeGreaterThanOrEqual(level.rooms.length);
      expect(level.ceilingAnchors.length).toBeGreaterThanOrEqual(level.rooms.length);
      expect(level.exit).toBeDefined();
      expect(level.spawn).toBeDefined();
    }
  });

  it('has a solid border and floor/ceiling rows under/over rooms', () => {
    const level = generateLevel(42);
    const at = (x: number, y: number): Tile => level.grid[y * level.width + x];
    // Border walls.
    for (let x = 0; x < level.width; x += 1) {
      expect(at(x, 0)).toBe(Tile.Wall);
      expect(at(x, level.height - 1)).toBe(Tile.Wall);
    }
    for (let y = 0; y < level.height; y += 1) {
      expect(at(0, y)).toBe(Tile.Wall);
      expect(at(level.width - 1, y)).toBe(Tile.Wall);
    }
    // Spawn stands on a floor tile; exit sits on a floor tile.
    expect(at(level.spawn.x, level.spawn.y + 1)).toBe(Tile.Floor);
    expect(at(level.exit.x, level.exit.y)).toBe(Tile.Floor);
    // Spawn and exit interiors are walkable.
    expect(at(level.spawn.x, level.spawn.y)).toBe(Tile.Empty);
    expect(at(level.exit.x, level.exit.y - 1)).toBe(Tile.Empty);
  });

  it('is exposed through createRun deterministically', () => {
    const a = createRun(7);
    const b = createRun(7);
    expect(hashLevel(a.level)).toBe(hashLevel(b.level));
    expect(a.level).toEqual(b.level);
  });
});