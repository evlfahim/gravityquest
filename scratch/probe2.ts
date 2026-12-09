import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
const lv = generateLevel(1);
// Room0 = [1-12]x[20-27], center y = floor((20+27)/2) = 23. Corridor carveLine(6,15,23).
// Shaft at bx=15: column 15 empty, col 14 Floor, col 16 Ceiling for all y.
// So (14,23) is Floor because carveShaft overwrote it AFTER carveLine!
// carveShaft(15) sets grid[idx(14, y)] = Floor for all y — including y=23.
// That's the bug: the shaft's left wall (Floor) seals the corridor entrance.
// Check: does the corridor row 23 connect to the shaft?
console.log('(13,23):', lv.grid[23*64+13], '(14,23):', lv.grid[23*64+14], '(15,23):', lv.grid[23*64+15]);
// Also check room1: [11-19]x[12-21]. Its floor row 22. The corridor row 23 is BELOW room1's floor.
// So even if (14,23) were empty, the player at row 23 can't get INTO room 1 (floor row 22 is solid).
// The shaft at x=15 goes full height, so the player can walk up the shaft... but the shaft column
// x=15 is empty, col 14 = Floor, col 16 = Ceiling. Player in shaft at (15, y) with g=1 stands on
// first solid below in column 15. Column 15 is empty from y=1..30, so first solid below is y=31 (border).
// Wait, carveShaft sets y=1..height-2 = 1..30. So (15,31) is border wall. Player stands at (15,30).
// To leave the shaft at the top, the player needs an opening in column 15 or to walk into a room.
// Room 1 interior rows 12-21, x 11-19. (15,12..21) — are those carved by carveShaft (empty) or room?
for (let y = 10; y <= 24; y += 1) {
  console.log(`y=${y}: x14=${lv.grid[y*64+14]} x15=${lv.grid[y*64+15]} x16=${lv.grid[y*64+16]}`);
}
