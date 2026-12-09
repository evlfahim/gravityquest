import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// Let me check: is the corridor row 23 actually walkable? The corridor carveLine
// set row 23 Empty, row 24 Floor, row 22 Ceiling for x=6..15.
// But carveShaft(15) overwrote col 14 (Floor) and col 16 (Ceiling) for all y.
// So (14,23) is Floor (shaft left wall), blocking the corridor.
// (14,24) is Floor (shaft left wall, overwriting corridor floor).
// (14,22) is Floor (shaft left wall, overwriting corridor ceiling).
// The corridor is sealed at x=14.
// Now, the rooms overlap: room0 [1-12]x[20-27], room1 [11-19]x[12-21].
// Overlap: x=11..12, rows 20..21. Both rooms carve these empty.
// Can the player reach the overlap from room0?
// Room0 interior rows 20..27, x=1..12. Player spawns at (6,27) g=1.
// Player walks to (12,27). Flip to g=-1: player rises. First solid above (12,27)?
// Column 12: rows 20..27 empty (room0), row 19 Ceiling (room0 ceiling), row 22
// Floor (room1 floor, x=11..19). Wait, room1 floor row 22 spans x=11..19.
// At x=12, (12,22) is Floor. But the corridor carveLine(6,15,23) set row 22 to
// Ceiling for x=6..15. So (12,22) is Ceiling (solid).
// Player rising from (12,27): y=26, 25, 24, 23, then (12,22) is solid. Player
// stops at (12,23), standing on (12,22) [Ceiling, solid]. g=-1.
// From (12,23) g=-1, walk right to (13,23)? (13,23) is empty (corridor).
// Grounded: (13,22) is Ceiling (solid). Yes, grounded.
// Walk to (14,23)? (14,23) is Floor (shaft wall) — SOLID. Blocked.
// So the player can reach (13,23) but not (14,23).
// Can the player reach the overlap region (x=11..12, rows 20..21)?
// From (12,23) g=-1, the player would need to move up to row 21. But (12,22) is
// solid. Blocked.
// From (12,27) g=1 (room0 floor), the player can walk to (12,21)? No — the player
// is at row 27. To reach row 21, the player must flip and rise. But rising is
// blocked by (12,22).
// What about from room0's ceiling? Room0 ceiling row 19. Player at (12,20) g=-1
// stands on (12,19) [Ceiling]. How does the player get to (12,20) g=-1?
// The player must flip while at row 27 and rise past row 22 — blocked.
// So the overlap region is unreachable from room0.
// What about from room1? Room1 interior rows 12..21, x=11..19. But the shaft wall
// at x=14 splits room1 into left (x=11..13) and right (x=15..19).
// Room1 left part: x=11..13, rows 12..21. Can the player reach it?
// From room0, the player can reach (12,23) g=-1 (corridor). To enter room1's left
// part, the player must get above row 22. But row 22 is solid (room1 floor /
// corridor ceiling). Blocked.
// So room1 is unreachable from room0. The level is UNSOLVABLE.
// THE FIX: the corridor must connect to the destination room's interior.
// Option A: carve an opening in the destination room's floor at the shaft column.
// Option B: don't carve the shaft's side walls over room interiors.
// Option C: connect rooms directly (they overlap, so just ensure the overlap is
//   walkable).
// Let me check: do rooms actually overlap? Room0 [1-12]x[20-27], room1 [11-19]x[12-21].
// Overlap: x=11..12, rows 20..21. Yes. But the overlap is at rows 20..21, which is
// ABOVE room0's floor (row 28) and BELOW room1's floor (row 22).
// Wait, room0's floor is row 28 (y1+1 = 27+1 = 28). Room0 interior rows 20..27.
// Room1's floor is row 22 (y1+1 = 21+1 = 22). Room1 interior rows 12..21.
// The overlap rows 20..21 are in BOTH rooms' interiors. So the cells are empty.
// But room0's ceiling is row 19, and room1's floor is row 22. The overlap region
// rows 20..21 is between room0's ceiling and room1's floor.
// From room0 at (12,27) g=1, the player can walk to (12,21)? No — the player is
// a point mass that falls. To reach row 21, the player must flip and rise.
// Rising from (12,27): blocked by (12,22) [room1 floor / corridor ceiling].
// So the player can't reach the overlap.
// UNLESS: the corridor carveLine set row 22 to Ceiling for x=6..15. But room1's
// floor is also row 22. The corridor's Ceiling overwrites room1's Floor. Both are
// solid. So (12,22) is solid either way.
// THE FIX: the corridor should NOT overwrite the destination room's floor. Or the
// destination room's floor should have an opening at the shaft column.
// Actually, the simplest fix: the corridor's vertical leg should be an opening in
// the destination room's floor AND ceiling at the shaft column. This allows the
// player to rise through the floor into the room.
// Let me implement: carveShaft should carve an opening in the destination room's
// floor and ceiling at the shaft column. But carveShaft doesn't know which room
// is the destination. Let me pass the destination room to carveShaft.
// Actually, the shaft is at the destination room's center column (bx). The
// destination room's floor is at row by1+1 (where by1 is the room's y1).
// Wait, the shaft is carved for ALL y (1..height-2). So the shaft column is empty
// for all rows. The destination room's floor (row y1+1) at the shaft column is
// overwritten by carveShaft (empty). So the shaft column HAS an opening in the
// destination room's floor!
// Let me check: room1 = [11-19]x[12-21]. Floor row 22. Shaft at x=15.
// carveShaft(15) sets (15,22) to Empty. So (15,22) is empty (opening in room1's floor).
// But (14,22) is Floor (shaft left wall). And (16,22) is Ceiling (shaft right wall).
// The player at (13,23) g=-1 (corridor) can walk right to (14,23)? (14,23) is
// Floor (shaft left wall) — SOLID. Blocked.
// So the opening at (15,22) is unreachable because the shaft's left wall (x=14)
// blocks the corridor.
// THE FIX: the shaft's side walls should not overwrite the corridor. Or the
// corridor should extend past the shaft's left wall.
// Actually, the corridor carveLine(ax, bx, ay) carves x=ax..bx at row ay.
// For room0->room1: ax=6, bx=15, ay=23. So the corridor carves x=6..15 at row 23.
// But carveShaft(15) overwrites (14,23) to Floor. So the corridor is sealed at x=14.
// THE FIX: carveShaft should not overwrite the corridor. Or carveShaft should be
// called BEFORE carveLine, so the corridor overwrites the shaft's side walls.
// Let me check the order in connectRooms:
//   carveLine(ax, bx, ay);  // horizontal corridor
//   carveShaft(bx);         // vertical shaft
// The shaft is carved AFTER the corridor, so the shaft's side walls overwrite the
// corridor. If we swap the order (shaft first, then corridor), the corridor would
// overwrite the shaft's side walls at row ay.
// But the shaft's side walls are needed for other rows (the player needs surfaces
// to stand on in the shaft). Hmm, but the player can't stand in the shaft anyway
// (the column is empty).
// Let me just swap the order and see if it fixes the connectivity.
console.log('swapping order');
