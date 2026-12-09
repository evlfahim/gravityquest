/**
 * Deterministic seeded RNG for GravityQuest.
 *
 * Pure data, zero DOM. Uses mulberry32: fast, 32-bit state, fully
 * reproducible from an integer seed. Two runs created with the same seed
 * must produce byte-identical worlds.
 */

export interface Rng {
  /** Seed this RNG was created from. */
  readonly seed: number;
  /** Number of values drawn so far (useful for replay logs). */
  readonly draws: number;
  /** Next float in [0, 1). */
  next(): number;
  /** Integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number;
  /** True with probability p (0..1). */
  chance(p: number): boolean;
  /** Uniformly pick an element from a non-empty array. */
  pick<T>(items: readonly T[]): T;
  /** Fisher-Yates shuffle, returns a new array. */
  shuffle<T>(items: readonly T[]): T[];
}

/** Expand an integer seed into a well-mixed 32-bit state (splitmix32-style). */
function mixSeed(seed: number): number {
  let s = seed >>> 0;
  s = (s + 0x6d2b79f5) >>> 0;
  let t = s;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return (t ^ (t >>> 14)) >>> 0;
}

/** Create a deterministic RNG from an integer seed. */
export function createRng(seed: number): Rng {
  if (!Number.isInteger(seed)) {
    throw new TypeError('seed must be an integer');
  }
  let state = mixSeed(seed);
  let draws = 0;

  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    draws += 1;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const rng: Rng = {
    seed,
    get draws() {
      return draws;
    },
    next,
    nextInt(min, max) {
      if (max < min) throw new RangeError('max must be >= min');
      return min + Math.floor(next() * (max - min + 1));
    },
    chance(p) {
      if (p < 0 || p > 1) throw new RangeError('p must be in [0, 1]');
      return next() < p;
    },
    pick(items) {
      if (items.length === 0) throw new RangeError('cannot pick from empty array');
      return items[Math.floor(next() * items.length)];
    },
    shuffle(items) {
      const out = items.slice();
      for (let i = out.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
  return rng;
}