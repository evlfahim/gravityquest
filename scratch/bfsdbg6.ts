import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const lv = generateLevel(1);
// The corridor at row 23 is blocked at x=14 (solid). The shaft is at x=15.
// The corridor connects room0 center (ax=6) to room1 center (bx=15) at row ay=23.
// But x=14 is solid — the corridor doesn't reach the shaft!
// Check: carveLine(ax=6, bx=15, ay=23) should carve x=6..15 at row 23.
// But x=14 is solid. Why?
// Room 1 = [11-19]x[12-21]. Room 1's floor is at row 22 (y1+1 = 21+1 = 22).
// Room 1's ceiling is at row 11 (y0-1 = 12-1 = 11).
// The corridor at row 23 passes UNDER room 1's floor (row 22).
// But room 1's floor is carved as Tile.Floor at row 22 for x=11..19.
// The corridor carveLine sets row 23 to Empty, row 24 to Floor, row 22 to Ceiling.
// Wait — carveLine sets grid[idx(x, y+1)] = Floor and grid[idx(x, y-1)] = Ceiling.
// So at row 23: Empty, row 24: Floor, row 22: Ceiling.
// But room 1's floor at row 22 was already carved as Floor. The corridor's
// Ceiling at row 22 OVERWRITES it? No — carveRoom runs first, then connectRooms.
// carveRoom sets row 22 to Floor for x=11..19. Then carveLine sets row 22 to
// Ceiling for x=6..15. So x=11..15 at row 22 becomes Ceiling (overwriting Floor).
// That's fine — Ceiling is solid too.
// The issue: x=14 at row 23 is solid. Let me check what's at (14,23):
console.log('(14,23) tile:', lv.grid[23 * lv.width + 14]);
console.log('(14,22) tile:', lv.grid[22 * lv.width + 14]);
console.log('(14,24) tile:', lv.grid[24 * lv.width + 14]);
// Room 1 x0=11, x1=19. Room 2 x0=21. The shaft for room1->room2 is at bx of room2.
// Room 2 = [21-28]x[6-15]. Center x = floor((21+28)/2) = 24. Shaft at x=24.
// The corridor from room1 (ax=15) to room2 (bx=24) at row ay=16 (room1 center y).
// Room 1 center y = floor((12+21)/2) = 16.
// carveLine(15, 24, 16): row 16 Empty, row 17 Floor, row 15 Ceiling for x=15..24.
// Then carveShaft(24): column 24 Empty, col 23 Floor, col 25 Ceiling for all y.
// Check (14,23): this is between room1 (x1=19) and the shaft (x=15).
// Actually x=14 is INSIDE room 1's x range [11-19]. Room 1 interior is rows 12-21.
// Row 23 is BELOW room 1. What's there? Room 1's floor is row 22. Row 23 is
// below the floor — it should be Wall (solid) unless a corridor carved it.
// The corridor from room0 to room1 is at row 23 (ay=23). It carves x=6..15.
// But x=14 is solid at row 23. Let me check if room 1's floor extends to x=14:
// Room 1 x0=11, x1=19. Floor at row 22 for x=11..19. Row 23 is below the floor.
// The corridor carveLine(6, 15, 23) should carve x=6..15 at row 23 to Empty.
// But x=14 is solid. Let me check the actual grid value:
console.log('grid[23*64+14] =', lv.grid[23 * 64 + 14]);
console.log('grid[23*64+13] =', lv.grid[23 * 64 + 13]);
console.log('grid[23*64+15] =', lv.grid[23 * 64 + 15]);
