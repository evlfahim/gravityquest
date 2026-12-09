/**
 * Rendering helpers. Pure functions only; the Canvas adapter lives here
 * in later steps. No core-simulation logic belongs in this folder.
 */

/** Linear interpolation, used by camera and animation code. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Clamp a value into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}