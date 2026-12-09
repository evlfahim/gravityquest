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

// Simulate the fix: carveShaft only carves the column empty where currently Wall,
// and does NOT write side walls. Let me manually apply this to seed 1 and check.
const lv = generateLevel(1);
// I can't easily re-generate with the fix, so let me just check: if the shaft
// column x=15 were empty (as it is) and room1's ceiling (row 11) at x=15 were
// solid (not overwritten), would the player reach room1?
// From (13,23) g=-1 [corridor], walk to (14,23)? (14,23) is Floor (shaft wall).
// Blocked. So even with the ceiling fix, the corridor is still blocked.
// The corridor must also be fixed: the shaft's left wall should not overwrite
// the corridor.
// Let me check: if (14,23) were empty (corridor not overwritten), would the
// player reach room1?
// From (13,23) g=-1, walk to (14,23) [empty], then (15,23) [shaft, empty].
// At (15,23) g=-1, grounded check: (15,22) — if the shaft carved an opening in
// room1's floor, (15,22) is empty. Not grounded. The player rises.
// Column 15: y=1..30 empty (shaft). If room1's ceiling (row 11) at x=15 is solid,
// the player rising from (15,23) stops at (15,12), standing on (15,11) [Ceiling].
// The player is in room1, standing on the ceiling. SUCCESS!
// So the fix requires:
// 1. carveShaft does NOT overwrite the corridor (or is carved before the corridor).
// 2. carveShaft does NOT overwrite room1's ceiling at the shaft column.
// Both are achieved by: carveShaft only carves the column empty where currently
// Wall, and does NOT write side walls.
// Let me verify: with this fix, (14,23) is empty (corridor, not overwritten by
// shaft side wall). (15,11) is Ceiling (room1 ceiling, not overwritten by shaft).
// (15,22) is... room1's floor is row 22. carveShaft carves the column empty where
// currently Wall. (15,22) is Floor (room1's floor), not Wall. So (15,22) stays
// Floor. The player at (15,23) g=-1 can't rise through (15,22) [Floor, solid].
// Blocked!
// Hmm. So the shaft column needs an opening in room1's floor. The shaft should
// carve an opening in the destination room's floor at the shaft column.
// Let me refine: carveShaft should carve the column empty for all rows EXCEPT
// where it would overwrite room structures. But the destination room's floor
// should have an opening at the shaft column.
// Actually, the shaft's purpose is to connect the corridor to the destination
// room. The corridor is at the source room's center row. The destination room's
// floor is at a different row. The shaft must provide a path from the corridor
// to the destination room's interior.
// The simplest path: the shaft column is empty for all rows (including the
// destination room's floor row). The player walks the corridor to the shaft,
// flips gravity, and rises through the shaft (including through the destination
// room's floor opening) into the destination room.
// For the player to stop in the destination room, the room's ceiling must be
// solid at the shaft column. So carveShaft should NOT overwrite the destination
// room's ceiling.
// Let me implement: carveShaft carves the column empty for all rows, but does
// NOT write side walls. This preserves room ceilings (the column is empty, but
// the ceiling row is still solid... wait, no. If the column is empty for all
// rows, then (15,11) is empty, not Ceiling. The player rising from (15,23)
// passes through (15,11) and keeps rising.
// UNLESS: carveShaft only carves the column empty where currently Wall. Then
// (15,11) is Ceiling (room1 ceiling, not Wall), so it stays solid. The player
// rising from (15,23) stops at (15,12). SUCCESS!
// But (15,22) is Floor (room1 floor, not Wall), so it stays solid. The player
// at (15,23) can't rise through (15,22). Blocked!
// So the shaft needs an opening in room1's floor. The shaft should carve the
// column empty at the destination room's floor row.
// Let me pass the destination room to carveShaft and carve an opening in its
// floor (and ceiling?) at the shaft column.
// Actually, the shaft should carve the column empty for all rows EXCEPT room
// ceilings (so the player can stop at the ceiling). And the destination room's
// floor should have an opening (so the player can rise through it).
// Hmm, but the player needs to stop somewhere in the destination room. If the
// room's ceiling is solid, the player stops there. If the room's floor has an
// opening, the player can rise through it. So:
// - Shaft column: empty for all rows EXCEPT room ceilings (preserve ceilings).
// - Destination room's floor: opening at the shaft column (carve empty).
// Let me implement this.
console.log('refined fix');
