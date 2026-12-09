import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Room1 interior x=14 is ALL Floor (tile 2) for rows 12..21 — the shaft's left wall
// (col bx-1 = 14) overwrote room1's interior. Room1 is split in half by a solid wall
// at x=14 except the shaft column x=15.
// Room1 x range [11-19]: left part x=11..13, right part x=15..19 (shaft at 15).
// Can the player get from room0 into room1 at all?
// Room0 = [1-12]x[20-27]. Corridor row 23 from x=6..15. But (14,23) is Floor (shaft wall).
// So the corridor is sealed at x=14. The shaft column x=15 is empty but unreachable
// from room0 (blocked by (14,23) Floor).
// Wait — can the player reach the shaft from ABOVE? The shaft is full height y=1..30.
// Room0 ceiling is row 19. Room0 interior rows 20..27. The shaft at x=15 spans y=1..30.
// Is there any opening between room0 and the shaft? Room0 x1=12. Shaft x=15. Gap x=13,14.
// (13,23) is empty (corridor), (14,23) is Floor. Blocked.
// What about room1's left part (x=11..13)? Room1 interior rows 12..21, x=11..13.
// Room0 interior rows 20..27, x=1..12. Overlap: x=11..12, rows 20..21.
// (11,20),(12,20),(11,21),(12,21) — room0 interior AND room1 interior overlap!
for (let y = 19; y <= 22; y += 1) {
  let row = '';
  for (let x = 10; x <= 16; x += 1) {
    const t = lv.grid[y*64+x];
    row += t === 0 ? '.' : t === 1 ? '#' : t === 2 ? '=' : '^';
  }
  console.log(`y=${y}: ${row}`);
}
