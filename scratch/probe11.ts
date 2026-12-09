import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

function reachableSet(level: Level, sx: number, sy: number, sg: 1 | -1): Set<string> {
  const key = (x: number, y: number, g: number) => `${x},${y},${g}`;
  const seen = new Set<string>();
  const queue: [number, number, 1 | -1][] = [[sx, sy, sg]];
  seen.add(key(sx, sy, sg));
  while (queue.length > 0) {
    const [x, y, g] = queue.shift()!;
    for (const d of [-1, 1] as const) {
      const nx = x + d;
      if (isSolid(level, nx, y)) continue;
      const solidY = firstSolidInColumn(level, nx, y, g);
      if (solidY < 0 || solidY >= level.height) continue;
      const ny = solidY - g;
      const k = key(nx, ny, g);
      if (!seen.has(k)) { seen.add(k); queue.push([nx, ny, g]); }
    }
    const ng = (g * -1) as 1 | -1;
    const solidY = firstSolidInColumn(level, x, y, ng);
    if (solidY >= 0 && solidY < level.height) {
      const ny = solidY + g;
      const k = key(x, ny, ng);
      if (!seen.has(k)) { seen.add(k); queue.push([x, ny, ng]); }
    }
  }
  return seen;
}

// The manual patch didn't work. Let me trace why.
// Room0 = [1-12]x[20-27], Room1 = [11-19]x[12-21].
// Corridor row 23 from x=6..15. Shaft at x=15.
// After patch: (14,23) empty, (15,22) empty, (15,11) Ceiling.
// From room0 at (12,27) g=1, flip to g=-1: player rises.
// First solid above (12,27)? Column 12: rows 20..27 empty (room0), row 22 Floor
// (room1 floor, x=11..19). Wait, (12,22) — is it Floor or Ceiling?
// Room1 floor row 22 spans x=11..19. Corridor carveLine(6,15,23) set row 22 to
// Ceiling for x=6..15. So (12,22) is Ceiling (solid).
// Player rising from (12,27) stops at (12,23), standing on (12,22) [Ceiling].
// From (12,23) g=-1, walk right to (13,23) [empty, corridor]. Grounded: (13,22)
// is Ceiling (solid). Yes.
// Walk to (14,23) [empty, patched]. Grounded: (14,22) — what is it?
// (14,22) is Floor (shaft left wall, overwriting corridor ceiling). Solid.
// So the player is grounded at (14,23). Walk to (15,23) [shaft, empty].
// Grounded: (15,22) — patched to empty. NOT grounded.
// But the player can still move horizontally. The player moves to (15,23).
// Next tick, gravity (g=-1) pulls the player up. The player rises.
// First solid above (15,23)? Column 15: y=1..30 empty (shaft), except (15,11)
// patched to Ceiling. So the player rises from (15,23) to (15,12), stopping at
// (15,12), standing on (15,11) [Ceiling]. The player is in room1!
// But the reachable set says room1 has only 8 reachable cells. Let me check
// whether (15,12) is in the reachable set.
const lv = generateLevel(1);
lv.grid[23 * lv.width + 14] = 0;
lv.grid[22 * lv.width + 15] = 0;
lv.grid[11 * lv.width + 15] = 3;
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
console.log('(15,12) g=-1:', seen.has('15,12,-1'));
console.log('(15,12) g=1:', seen.has('15,12,1'));
console.log('(14,23) g=-1:', seen.has('14,23,-1'));
console.log('(15,23) g=-1:', seen.has('15,23,-1'));
console.log('(13,23) g=-1:', seen.has('13,23,-1'));
// The reachable set uses a simplified model: walk left/right, then snap to the
// first solid in the gravity direction. It doesn't model "rising through an
// opening". Let me check the walk transition from (14,23) to (15,23).
// From (14,23) g=-1, walk right to (15,23). The reachable set checks:
//   nx = 15, is (15,23) solid? No.
//   solidY = firstSolidInColumn(15, 23, -1) = first solid above (15,23) with g=-1.
//   Column 15: y=22 empty (patched), y=21..12 empty (room1 interior + shaft),
//   y=11 Ceiling (patched). So first solid above is y=11.
//   ny = solidY - g = 11 - (-1) = 12. So the state is (15,12,-1).
//   Is (15,12,-1) in the seen set? It should be added.
// Let me check if (14,23,-1) is in the seen set first.
console.log('---');
// The issue might be that (14,23,-1) is not reachable. Let me check.
// From (13,23,-1), walk right to (14,23). (14,23) is empty (patched).
// solidY = firstSolidInColumn(14, 23, -1) = first solid above (14,23) with g=-1.
// Column 14: y=22 Floor (shaft wall), y=21..12 Floor (shaft wall), etc.
// Wait, carveShaft set col 14 to Floor for ALL y. So (14,22) is Floor, (14,21)
// is Floor, ..., (14,12) is Floor. The first solid above (14,23) is y=22.
// ny = solidY - g = 22 - (-1) = 23. So the state is (14,23,-1). Same as current.
// So (14,23,-1) should be reachable from (13,23,-1).
// Let me check if (13,23,-1) is reachable.
console.log('(13,23) g=-1:', seen.has('13,23,-1'));
console.log('(12,23) g=-1:', seen.has('12,23,-1'));
// From (12,27,-1)... wait, the spawn is (6,27) g=1. Let me trace the path.
// The reachable set starts at (6,27,1). From there, walk left/right along row 27.
// Room0 floor row 28 spans x=1..12. So the player walks x=1..12 at row 27.
// From (12,27,1), flip to g=-1. The reachable set's flip transition:
//   ng = -1. solidY = firstSolidInColumn(12, 27, -1) = first solid above (12,27).
//   Column 12: y=26..20 empty (room0), y=19 Ceiling (room0 ceiling), y=22 Floor
//   (room1 floor). Wait, (12,22) — room1 floor row 22 spans x=11..19. But the
//   corridor carveLine(6,15,23) set row 22 to Ceiling for x=6..15. So (12,22) is
//   Ceiling. But room1's floor was carved first (Floor), then the corridor
//   overwrote it (Ceiling). Both are solid.
//   Actually, let me check the actual tile at (12,22).
console.log('(12,22) tile:', lv.grid[22 * lv.width + 12]);
console.log('(12,19) tile:', lv.grid[19 * lv.width + 12]);
// firstSolidInColumn(12, 27, -1): y=26, 25, ..., 20 empty, y=19 Ceiling? Or
// y=22 Ceiling? The first solid above (12,27) is the first solid tile in column
// 12 going up from y=27. y=26..20 are empty (room0 interior). y=19 is Ceiling
// (room0 ceiling). But y=22 is also Ceiling (corridor). The first solid going up
// from y=27 is y=22 (since 22 < 26). Wait, going up means decreasing y. y=26, 25,
// 24, 23, 22. (12,22) is Ceiling (solid). So first solid above is y=22.
// ny = solidY - g = 22 - (-1) = 23. So the state is (12,23,-1).
// Is (12,23,-1) in the seen set? It should be added by the flip transition.
console.log('(12,23) g=-1 in seen:', seen.has('12,23,-1'));
