import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import type { Level } from '../src/core/level';

function firstSolidInColumn(level: Level, tx: number, ty: number, dir: 1 | -1): number {
  let y = ty + dir;
  while (y >= 0 && y < level.height && !isSolid(level, tx, y)) y += dir;
  return y;
}

const lv = generateLevel(1);
// (14,23) is Tile.Floor (2). The corridor carveLine(6,15,23) should have
// carved x=6..15 at row 23 to Empty. But x=14 is Floor.
// Room 1 = [11-19]x[12-21]. Room 1's floor is at row 22 (y1+1).
// But wait — room 1's floor is carved at row y1+1 = 22. Row 23 is BELOW the floor.
// The corridor carveLine sets row 23 to Empty, row 24 to Floor, row 22 to Ceiling.
// So row 22 at x=14 should be Ceiling (3), not Floor (2).
// Let me check: carveRoom runs first for all rooms, then connectRooms.
// carveRoom(room1) sets row 22 (y1+1=22) to Floor for x=11..19.
// Then connectRooms(room0, room1) runs carveLine(6, 15, 23):
//   row 23: Empty for x=6..15
//   row 24: Floor for x=6..15
//   row 22: Ceiling for x=6..15
// So row 22 at x=14 should be Ceiling (3). But we saw it's Floor (2).
// Wait — the order of operations: carveRoom for ALL rooms first, then
// connectRooms for all pairs. Let me re-read the code...
// Actually in generateLevel:
//   for (const room of rooms) carveRoom(grid, width, room);
//   for (let i = 1; i < rooms.length; i++) connectRooms(grid, width, height, rooms[i-1], rooms[i]);
// So all rooms are carved first, then corridors. The corridor at row 22
// (Ceiling) should overwrite room 1's Floor at row 22 for x=6..15.
// But we see (14,22) = 2 (Floor). That means the corridor didn't carve row 22.
// Let me check: carveLine(ax, bx, ay) with ax=6, bx=15, ay=23.
// It sets grid[idx(x, y)] = Empty, grid[idx(x, y+1)] = Floor, grid[idx(x, y-1)] = Ceiling.
// y=23: row 23 Empty, row 24 Floor, row 22 Ceiling.
// So (14,22) should be Ceiling (3). But it's Floor (2).
// Unless... room 2's floor overwrites it? Room 2 = [21-28]x[6-15]. Floor at row 16.
// No, room 2's floor is at row 16, not 22.
// Let me check if the corridor from room1 to room2 overwrites row 22:
// connectRooms(room1, room2): ax=15, ay=16, bx=24, by=10.
// carveLine(15, 24, 16): row 16 Empty, row 17 Floor, row 15 Ceiling for x=15..24.
// That doesn't touch row 22.
// Hmm, let me just print the actual grid around (14,22):
for (let y = 20; y <= 26; y += 1) {
  let row = '';
  for (let x = 10; x <= 20; x += 1) {
    const t = lv.grid[y * lv.width + x];
    row += t === 0 ? '.' : t === 1 ? '#' : t === 2 ? '=' : '^';
  }
  console.log(`y=${y}: ${row}`);
}
