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

const lv = generateLevel(1);
// Remove ALL shaft side walls (x=14 Floor, x=16 Ceiling) for all y.
for (let y = 1; y < lv.height - 1; y += 1) {
  if (lv.grid[y * lv.width + 14] === 2) lv.grid[y * lv.width + 14] = 0;
  if (lv.grid[y * lv.width + 16] === 3) lv.grid[y * lv.width + 16] = 0;
}
lv.grid[22 * lv.width + 12] = 0;
lv.grid[23 * lv.width + 14] = 0;
lv.grid[22 * lv.width + 15] = 0;
lv.grid[11 * lv.width + 15] = 3;
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
// Room1 right part x=17..19 (x=15 shaft, x=16 now empty). Can the player reach it?
// From room1 left part (x=11..13), walk right to x=14 (now empty), x=15 (shaft),
// x=16 (now empty), x=17..19 (room1 right part).
// But the player needs a surface to stand on. Room1 floor row 22 spans x=11..19.
// (14,22) — was Floor (shaft wall), now empty (patched). (15,22) — patched empty.
// (16,22) — was Ceiling (shaft wall), now empty (patched). (17,22) — Floor (room1 floor).
// So the player at (13,21) g=1 (room1 left part, floor) can walk right to (14,21).
// (14,21) is empty (patched). Grounded: (14,22) — empty (patched). NOT grounded.
// The player falls. With g=1, the player falls to the first solid below.
// Column 14: y=22 empty (patched), y=23 empty (corridor), y=24 Floor (corridor floor).
// So the player falls to (14,23), standing on (14,24) [Floor].
// From (14,23) g=1, walk right to (15,23) [shaft, empty]. Grounded: (15,24) —
// corridor floor row 24 spans x=6..15. (15,24) is Floor. Yes, grounded.
// Walk to (16,23)? (16,23) — was Ceiling (shaft wall), now empty (patched).
// Grounded: (16,24) — corridor floor only spans x=6..15. (16,24) is Wall (border).
// Solid. Yes, grounded.
// Walk to (17,23)? (17,23) — room1 interior? Room1 = [11-19]x[12-21]. Row 23 is
// below room1. (17,23) is Wall (border). SOLID. Blocked.
// So the player can reach (16,23) but not (17,23).
// Hmm. The player is in the corridor/shaft area at row 23, but can't enter room1's
// right part (rows 12..21) because room1's floor (row 22) blocks access.
// The player needs to rise from row 23 into room1 (rows 12..21). Room1's floor
// row 22 spans x=11..19. At x=17, (17,22) is Floor (solid). Blocked.
// The player can only enter room1 through openings in room1's floor.
// We patched (15,22) and (12,22) to empty. Can the player rise through (15,22)?
// From (15,23) g=1, flip to g=-1. Player rises. First solid above (15,23)?
// Column 15: y=22 empty (patched), y=21..12 empty (room1 interior + shaft),
// y=11 Ceiling (patched). So first solid above is y=11. ny = 11 - (-1) = 12.
// State (15,12,-1). The player is in room1!
// Let me check if (15,12,-1) is in the reachable set.
console.log('(15,12) g=-1:', seen.has('15,12,-1'));
console.log('(15,23) g=1:', seen.has('15,23,1'));
console.log('(16,23) g=1:', seen.has('16,23,1'));
// From (15,12,-1), walk right to (16,12)? (16,12) — was Ceiling (shaft wall),
// now empty (patched). Grounded: (16,11) — room1 ceiling row 11 spans x=11..19.
// (16,11) is Ceiling. Yes, grounded.
// Walk to (17,12)? (17,12) is empty (room1 interior). Grounded: (17,11) is Ceiling.
// Yes. Walk to (18,12), (19,12). Room1 right part reachable!
// Then from room1, the player can progress to room2 via the corridor room1->room2.
// Room1 center y = floor((12+21)/2) = 16. Corridor row 16 from x=15..24.
// Shaft at x=24 (room2 center). Room2 = [21-28]x[6-15].
// The player at (15,12,-1) can walk to (15,16)? No — the player is at row 12.
// To reach row 16, the player must flip gravity. From (15,12,-1), flip to g=1.
// Player falls. First solid below (15,12)? Column 15: y=13..21 empty (room1
// interior), y=22 empty (patched), y=23 empty (corridor), y=24 Floor (corridor floor).
// So the player falls to (15,23), standing on (15,24).
// From (15,23) g=1, the player is back in the corridor. Not helpful.
// The player needs to reach the corridor row 16 (room1->room2). From (15,12,-1),
// the player can walk on the ceiling (row 12) to x=19. Then flip to g=1 and fall.
// But falling from row 12 goes to row 23 (corridor row 23), not row 16.
// The player can't reach row 16 by falling. The player must walk to row 16.
// But the player is a point mass — they can only walk on surfaces (floor or ceiling).
// To reach row 16, the player must be on a surface at row 16.
// Room1's floor is row 22, ceiling is row 11. The player can stand on row 21 (g=1,
// on floor row 22) or row 12 (g=-1, on ceiling row 11).
// To reach row 16, the player must... there's no surface at row 16.
// The corridor room1->room2 is at row 16. The player must enter the corridor at
// row 16. But the player can't stand at row 16 (no surface).
// UNLESS: the corridor has its own floor and ceiling. carveLine(15,24,16) sets
// row 16 Empty, row 17 Floor, row 15 Ceiling for x=15..24. So the corridor has
// a floor at row 17 and ceiling at row 15.
// The player at (15,16) g=1 stands on (15,17) [Floor]. But how does the player
// get to (15,16)? The player must fall from above or rise from below.
// From (15,12,-1) [room1 ceiling], flip to g=1. Player falls. First solid below
// (15,12)? Column 15: y=13..15 empty (room1 interior + corridor ceiling row 15),
// y=16 empty (corridor), y=17 Floor (corridor floor). So the player falls to
// (15,16), standing on (15,17) [Floor]. The player is in the corridor!
// Wait, (15,15) is Ceiling (corridor ceiling). Is it solid? Yes. So the player
// falling from (15,12) hits (15,15) and stops at (15,14)? No — the player falls
// from y=12. y=13, 14, then (15,15) is Ceiling (solid). Player stops at (15,14).
// Hmm, but (15,15) is the corridor ceiling. The player stops at (15,14), standing
// on (15,15) [Ceiling]. g=1.
// From (15,14) g=1, the player is between room1's interior and the corridor.
// Walk right to (16,14)? (16,14) — was Ceiling (shaft wall), now empty (patched).
// Grounded: (16,15) — corridor ceiling row 15 spans x=15..24. (16,15) is Ceiling.
// Yes, grounded.
// Walk to (17,14)? (17,14) is empty (room2 interior? Room2 = [21-28]x[6-15].
// x=17 is outside room2. (17,14) is Wall (border). SOLID. Blocked.
// Hmm. The corridor row 16 spans x=15..24. But the player is at row 14, not 16.
// The player can't reach row 16 by walking (no surface at row 16).
// This is getting complicated. Let me just patch the generator properly and test.
console.log('patching generator');
