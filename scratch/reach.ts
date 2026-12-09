import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

// BFS over grounded surface states (player cell tx, ty, gravity g).
// Transitions: walk left/right (fall to next surface if ledge ends),
// flip (fall in -g direction to the next surface, gravity becomes -g).
function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

function reachable(level: Level, sx: number, sy: number, sg: 1 | -1, targets: [number, number, 1 | -1][]): boolean {
  const key = (x: number, y: number, g: number) => `${x},${y},${g}`;
  const targetKeys = new Set(targets.map(([x, y, g]) => key(x, y, g)));
  const seen = new Set<string>();
  const queue: [number, number, 1 | -1][] = [[sx, sy, sg]];
  seen.add(key(sx, sy, sg));
  while (queue.length > 0) {
    const [x, y, g] = queue.shift()!;
    if (targetKeys.has(key(x, y, g))) return true;
    // walk left/right
    for (const d of [-1, 1] as const) {
      const nx = x + d;
      if (isSolid(level, nx, y)) continue;
      const solidY = firstSolidInColumn(level, nx, y, g);
      if (solidY < 0 || solidY >= level.height) continue;
      const ny = solidY - g; // player cell rests against the solid cell
      const k = key(nx, ny, g);
      if (!seen.has(k)) { seen.add(k); queue.push([nx, ny, g]); }
    }
    // flip: fall in -g direction
    const ng = (g * -1) as 1 | -1;
    const solidY = firstSolidInColumn(level, x, y, ng);
    if (solidY >= 0 && solidY < level.height) {
      const ny = solidY + g; // player cell rests against the solid cell on the new side
      const k = key(x, ny, ng);
      if (!seen.has(k)) { seen.add(k); queue.push([x, ny, ng]); }
    }
  }
  return false;
}

for (const seed of [1, 2, 3, 4, 5, 7, 11, 13, 21, 42]) {
  const lv = generateLevel(seed);
  // Exit sits on the last room's floor tile (exit.y = y1+1). The player
  // reaches it by standing on the floor row above it (or adjacent cells).
  const targets: [number, number, 1 | -1][] = [];
  for (const dx of [-1, 0, 1]) {
    targets.push([lv.exit.x + dx, lv.exit.y - 1, 1]);
  }
  const ok = reachable(lv, lv.spawn.x, lv.spawn.y, 1, targets);
  console.log(`seed=${seed} spawn=(${lv.spawn.x},${lv.spawn.y}) exit=(${lv.exit.x},${lv.exit.y}) reachable=${ok}`);
}