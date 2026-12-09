import { generateLevel } from '../src/core/level';
const lv = generateLevel(1);
// The shaft at x=15: col 14 = Floor (left wall), col 16 = Ceiling (right wall).
// Room1 interior x=11..19 rows 12..21. The shaft wall at x=14 splits room1 into
// left (x=11..13) and right (x=15..19, but x=15 is shaft, x=16 is ceiling wall,
// so right part is x=17..19).
// The shaft column x=15 is empty for y=1..30. Can the player walk INTO the shaft
// from room1's left part? At x=14, all rows are Floor (solid). Blocked.
// From room1's right part (x=17..19)? x=16 is Ceiling (solid). Blocked.
// So the shaft is completely sealed. The corridor row 23 is also sealed at x=14.
// THE BUG: carveShaft writes Floor at col bx-1 and Ceiling at col bx+1 for ALL y,
// overwriting room interiors and sealing corridors. The shaft should only carve
// the column itself, not the side walls — or the side walls should not overwrite
// existing empty cells.
// Actually the intent: the shaft is a walkable column. The side walls (Floor/Ceiling)
// are meant to give the player surfaces to stand on INSIDE the shaft. But they
// overwrite room interiors and corridor cells, sealing everything.
// FIX: carveShaft should only set the column to Empty, and only add Floor/Ceiling
// side walls where the cell is currently Wall (solid border), not where it's Empty.
// OR: carve the shaft column empty, and don't touch side columns at all — the player
// can stand on any solid tile below/above in the column. But the column is empty
// top to bottom, so the player would fall to the bottom border. The side walls give
// surfaces... no wait, the player stands on tiles in the SAME column (gravity is
// vertical). Side walls don't help the player stand.
// Re-read stepPhysics: grounded = isSolid(level, floor(x), floor(y) + gravity).
// The player stands on the tile BELOW (g=1) or ABOVE (g=-1) in the same column.
// So for the shaft to be walkable vertically, the player needs to be able to move
// horizontally into the shaft at some row, then flip gravity to "fall" up or down
// the shaft. But the shaft column is empty for its full height — the player would
// fall to the bottom (y=30, standing on border y=31) with g=1, or fly to the top
// (y=1, standing on border y=0) with g=-1.
// To move horizontally within the shaft, the player needs empty cells at their row.
// The shaft column is empty, so the player CAN walk left/right within the shaft
// at any row — but only if they can get in. The side walls (col 14 Floor, col 16
// Ceiling) block horizontal entry from adjacent rooms.
// THE REAL FIX: the shaft should be carved as empty column WITHOUT side walls,
// and the corridor should connect to it. The player enters the shaft from the
// corridor (row 23, x=13 empty, x=14 should be empty too), then flips gravity
// to travel up/down the shaft, then exits into the next room at the shaft's row.
// But without side walls, the player in the shaft at row y has nothing to stand on
// (column empty) — they'd fall through. Unless they're standing on a floor tile
// from a room they're adjacent to.
// Hmm. Let me think about what makes the shaft walkable:
// - Player in shaft column x=15 at row y, g=1. Grounded check: is (15, y+1) solid?
//   Column 15 is empty for y=1..30, so (15,31) is the only solid. Player falls to y=30.
// - So the player can't "stand" in the shaft at mid-height with g=1. They fall to the bottom.
// - With g=-1, they fly to the top (y=1, standing on border y=0).
// - To travel up the shaft: flip gravity to -1, player rises to the top. Then walk
//   horizontally at the top row into... the top is border wall. Dead end.
// - To travel down: g=1, player falls to bottom. Walk horizontally at bottom row.
// So the shaft as a full-height empty column is NOT walkable for vertical travel.
// The player can only reach the shaft's bottom (y=30) or top (y=1).
// THE ACTUAL INTENT (from the comment): "the player can always walk the shaft in
// either gravity direction" — meaning the shaft has floor AND ceiling surfaces at
// every row, so the player can stand on the shaft floor (g=1) or ceiling (g=-1)
// at any height. But that requires the shaft column to have solid tiles at every
// row alternating... no. Re-read: "carved as a full-height shaft (floor + ceiling
// rows on both sides)". The side walls ARE the surfaces: col 14 = Floor (solid),
// col 16 = Ceiling (solid). But the player stands on tiles in their OWN column,
// not side columns. So side walls don't help.
// WAIT. Maybe the intent is different: the shaft column x=15 is empty, and the
// player walks horizontally along the shaft at a given row, standing on... nothing.
// Unless the "floor + ceiling rows on both sides" means the shaft has its own
// floor and ceiling ROWS (horizontal), not side columns. Let me re-read carveShaft:
//   for y in 1..height-2: grid[x,y]=Empty; grid[x-1,y]=Floor; grid[x+1,y]=Ceiling.
// This sets the column empty and the side columns solid. The side columns being
// solid means the shaft is a corridor with walls on both sides — the player walks
// horizontally through it. But vertically, the player falls through (column empty).
// So the shaft is a horizontal corridor, not a vertical one. The player can walk
// left/right through the shaft at any row (if they can get in), but can't travel
// up/down it.
// Hmm, but the comment says "walk the shaft in either gravity direction". Maybe
// the intent is: the player enters the shaft from a room, walks horizontally
// through the shaft (which spans the full height), and exits into another room
// at a different row. The "either gravity direction" means the player can walk
// on the shaft's floor (g=1, standing on... the bottom border?) or ceiling (g=-1,
// standing on the top border?). That doesn't make sense for mid-height travel.
// Let me look at what the generator ACTUALLY produces and whether the level is
// solvable by walking + flipping. The key question: can the player get from room0
// to room1?
// Room0 = [1-12]x[20-27], Room1 = [11-19]x[12-21]. They overlap at x=11..12,
// rows 20..21. Both rooms carve these cells empty. So there IS a direct connection
// between room0 and room1 at x=11..12, rows 20..21!
// From room0 at (12,21) g=1 (standing on room0 floor row 28... wait, room0 floor
// is row 28? Room0 y1=27, floor at y1+1=28. But the reachable set showed states
// at (12,27) g=1, meaning the player stands at row 27 (on top of floor row 28).
// From (12,27) g=1, the player can walk to (12,21)? No — the player is a point mass
// that falls with gravity. To move from row 27 to row 21, the player must flip
// gravity and "fall" upward.
// Flip at (12,27): g becomes -1. Player rises. First solid above (12,27) is...
// room0 ceiling row 19? Or room1 floor row 22? Room1 floor row 22 spans x=11..19.
// At x=12, (12,22) is Floor (room1's floor). So the player rising from (12,27) with
// g=-1 hits (12,22) and stops at (12,23)? No — the player stops when the cell they
// move into is solid. Rising from y=27, the player moves to y=26, 25, ..., 23, then
// tries y=22 which is solid. So the player stops at y=23, standing on (12,22).
// Wait, but the corridor carveLine(6,15,23) set row 22 to Ceiling for x=6..15.
// So (12,22) is Ceiling (solid). Player at (12,23) g=-1 stands on ceiling (12,22).
// From (12,23) g=-1, walk right to (13,23)? (13,23) is empty (corridor). Player
// moves to (13,23), grounded check: is (13,22) solid? Row 22 x=13 is Ceiling (solid).
// Yes! So the player walks along row 23 (corridor) with g=-1, standing on the
// ceiling row 22.
// Continue right: (14,23) is Floor (shaft wall) — SOLID. Blocked!
// So the corridor is sealed at x=14 by the shaft's left wall.
// BUT: the player can also go from (12,23) g=-1 up into room1? Room1 interior
// rows 12..21. From (12,23) g=-1, the player is standing on ceiling (12,22).
// To enter room1, the player must get above row 22. But (12,22) is solid (room1
// floor / corridor ceiling). The player can't pass through.
// Hmm wait — room1's floor row 22 and the corridor's ceiling row 22 are the same
// row. The corridor carveLine set row 22 to Ceiling for x=6..15, overwriting
// room1's Floor. So (12,22) is Ceiling. Solid either way.
// So from room0, the player can reach the corridor row 23 (x=6..13) but NOT
// room1 (blocked by row 22) and NOT the shaft (blocked by x=14).
// The overlap region x=11..12 rows 20..21: can the player reach it? From (12,23)
// g=-1, the player would need to flip to g=1 to "fall" down... no, they're already
// at row 23. To get to rows 20..21, they'd need to move up, but row 22 is solid.
// From (12,27) g=1 (room0 floor), flip to g=-1: player rises to (12,23) (blocked
// by row 22). Can't reach rows 20..21.
// What about from room0's ceiling? Room0 ceiling row 19. Player at (12,20) g=-1
// stands on ceiling (12,19). How does the player get to (12,20) g=-1? They'd need
// to flip while at row 27 and rise past row 22 — blocked.
// So room0 and room1 are NOT connected. The level is UNSOLVABLE.
// THE FIX: the shaft's side walls must not seal the corridor. Options:
// 1. carveShaft should not write side walls at all (just carve the column empty).
//    Then the corridor row 23 connects to the shaft at x=14 (empty). But the shaft
//    column is empty top to bottom — the player falls through it. Still, the player
//    can walk horizontally through the shaft at row 23 (corridor floor row 24 is
//    solid, so with g=1 the player stands on row 24 at row 23). Wait, the corridor
//    carveLine set row 24 to Floor for x=6..15. So (14,24) is Floor. The player at
//    (14,23) g=1 stands on (14,24). The corridor is walkable!
//    But then the shaft column x=15: (15,23) is empty, (15,24) is... carveShaft
//    doesn't set row 24. The corridor carveLine set row 24 to Floor for x=6..15,
//    so (15,24) is Floor. The player can walk from (14,23) to (15,23) g=1.
//    Continue to (16,23)? (16,24) — is it Floor? The corridor only goes to x=15.
//    (16,24) is whatever was there before (Wall). So the player stops at x=15.
//    From (15,23) g=1, the player is in the shaft. To go up the shaft, flip to
//    g=-1: player rises. First solid above (15,23)? Column 15 is empty for y=1..30.
//    So the player rises to y=1 (top border y=0). Dead end — can't exit into room1.
//    Hmm. So even without side walls, the shaft doesn't help vertical travel.
// 2. The real fix: the corridor should connect to the shaft, AND the shaft should
//    have surfaces for the player to stand on at every row. But the player stands
//    on tiles in their own column. For the shaft to be vertically walkable, the
//    shaft column needs solid tiles at every row (alternating floor/ceiling).
//    That's not what a "shaft" means.
// 3. Re-think: maybe the shaft doesn't need to be vertically walkable. The rooms
//    are connected by corridors at the source room's center row. The destination
//    room's center column is the shaft. The player walks the corridor to the shaft,
//    then... the shaft is at the destination room's center column. The destination
//    room's interior spans the shaft column. So the player enters the destination
//    room by walking through the shaft column at the corridor's row.
//    For room0->room1: corridor row 23 (room0 center), shaft at x=15 (room1 center).
//    The player walks the corridor from x=6 to x=15 at row 23. But room1's floor
//    row 22 blocks the player from entering room1 (rows 12..21) from row 23.
//    The player is at row 23, which is BELOW room1's floor. To enter room1, the
//    player must get above row 22. The shaft column x=15 is empty for y=1..30,
//    so at x=15, rows 12..21 are empty (room1 interior + shaft). The player at
//    (15,23) g=1 can flip to g=-1 and rise to... the first solid above (15,23).
//    Column 15: y=1..30 empty. But wait — room1's interior rows 12..21 at x=15
//    were carved by carveRoom (empty), then carveShaft set them empty again.
//    Room1's ceiling row 11 at x=15: carveRoom set it to Ceiling. carveShaft
//    set y=1..30 empty, so (15,11) is empty (overwritten). Hmm, carveShaft sets
//    y=1..height-2 = 1..30. Row 11 is in that range, so (15,11) is empty.
//    So column 15 is empty for y=1..30. The player rising from (15,23) reaches
//    y=1 (top border). Dead end.
//    BUT: the player can walk horizontally at row 23 from x=15 to... x=16? (16,23)
//    is Ceiling (shaft right wall) — solid. Blocked.
//    So the shaft is a dead end. The player can't reach room1's interior.
// THE CORE ISSUE: the corridor connects room0's center row to room1's center
// COLUMN, but room1's floor (row 22) blocks access to room1's interior (rows
// 12..21) from the corridor (row 23). The shaft doesn't help because it's a
// dead-end column.
// THE FIX: the corridor should connect to the destination room's interior, not
// just its center column. The simplest fix: carve the corridor as a horizontal
// line at the source room's center row, AND carve a vertical opening in the
// destination room's floor/ceiling at the destination room's center column, so
// the player can enter the destination room from the corridor.
// Actually, the simplest fix that matches the "shaft" concept: the shaft should
// be an opening in the destination room's floor AND ceiling at the center column,
// so the player can walk from the corridor into the shaft and then into the room.
// But the player is a point mass with vertical gravity. To enter room1 from the
// corridor (row 23), the player must pass through room1's floor (row 22) at the
// shaft column. If (15,22) is empty (opening), the player at (15,23) g=1 can
// flip to g=-1 and rise through (15,22) into room1. Then at (15,21) g=-1, the
// player stands on... (15,22) is empty, so the player keeps rising. Hmm.
// OK let me think about this differently. The player needs a surface to stand on
// at every row they traverse. The shaft concept: the shaft column is empty, and
// the player travels up/down it by flipping gravity. But without surfaces in the
// shaft column, the player falls to the top or bottom.
// ALTERNATIVE: make the shaft a series of platforms (ledges) at regular intervals,
// so the player can stand on them. But that's complex.
// SIMPLEST FIX: don't use a shaft at all. Instead, carve the corridor as an
// L-shaped path: horizontal leg at the source room's center row, then vertical
// leg at the destination room's center column. The vertical leg should be a
// corridor with floor and ceiling (like the horizontal leg), so the player can
// walk vertically... but the player can't walk vertically — gravity is vertical.
// THE REAL INSIGHT: the player moves horizontally by walking, and vertically by
// flipping gravity (falling up or down). To travel from room0 to room1:
// 1. Walk to the corridor entrance (room0 center row).
// 2. Walk along the corridor to the destination room's center column.
// 3. At the destination room's center column, flip gravity to rise/fall into
//    the destination room.
// For step 3 to work, the destination room's floor (or ceiling) must have an
// opening at the center column, AND the player must have a surface to stand on
// after entering the room.
// Actually, the player doesn't need a surface — they just need to reach the exit
// portal, which is on the last room's floor. The player can be mid-air and still
// touch the portal (EXIT_RADIUS check). So the player doesn't need to "stand"
// anywhere — they just need to reach the portal's location.
// So the fix is: ensure the corridor connects to the destination room's interior.
// The simplest way: carve the vertical leg as a corridor with floor and ceiling
// (like the horizontal leg), so the player can walk up/down... no, the player
// can't walk vertically.
// OK, the actual fix: the vertical leg should be an opening in the destination
// room's floor and ceiling at the center column. The player walks the horizontal
// corridor to the center column, then flips gravity to rise through the opening
// into the destination room. Once in the room, the player can walk on the room's
// floor or ceiling.
// But wait — the player rising through the opening will keep rising until they hit
// a solid tile. If the destination room's ceiling is solid, the player stops there.
// Then the player is in the room, standing on the ceiling (g=-1) or floor (g=1).
// Let me just implement the fix: carve the vertical leg as a full-height opening
// (empty column) WITHOUT side walls, and ensure the horizontal corridor connects
// to it. The player walks the corridor to the shaft, flips gravity, and rises/falls
// to the destination room's row. Then walks horizontally into the room.
// But the problem remains: the shaft column is empty top to bottom, so the player
// falls to the top or bottom, not to the destination room's row.
// UNLESS: the destination room's floor or ceiling provides a surface. If the
// destination room's floor is at row 22 and the shaft column x=15 has (15,22) as
// an opening (empty), the player rising from (15,23) passes through (15,22) and
// continues rising. But if (15,21) is empty (room1 interior) and (15,20) is empty,
// the player keeps rising to the top.
// Hmm. What if the shaft column has the destination room's floor as a surface?
// I.e., (15,22) is Floor (not an opening). Then the player rising from (15,23)
// stops at (15,23) (blocked by (15,22) Floor). The player is at row 23, below
// room1's floor. Still can't enter room1.
// What if the shaft column has an opening at the destination room's floor row,
// AND the player can stand on the room's floor after entering? The player rises
// through (15,22) [opening], continues to (15,21) [room1 interior, empty], then
// (15,20), etc. The player keeps rising. No surface.
// UNLESS the player flips gravity mid-rise. But the bot can't do that mid-fall
// (well, it can, but the charge system makes it expensive).
// I think the cleanest fix is: the vertical leg should be a corridor with BOTH
// floor and ceiling at every row (like the horizontal leg), so the player can
// stand on the floor (g=1) or ceiling (g=-1) at any row. But the player stands
// on tiles in their own column, not side columns. So the vertical leg needs to
// be a column with solid tiles at every row... that's just a wall.
// WAIT. I've been confusing myself. Let me re-read stepPhysics:
//   grounded = isSolid(level, floor(x), floor(y) + gravity)
// The player stands on the tile in the SAME column, one step in the gravity
// direction. So for the player to stand at (15, y) with g=1, (15, y+1) must be
// solid. For g=-1, (15, y-1) must be solid.
// For the shaft to be walkable at every row, the shaft column needs solid tiles
// at every row. That's impossible (the column would be solid).
// SO: the shaft is NOT meant to be walked vertically. The shaft is a horizontal
// corridor that spans the full height, allowing the player to walk horizontally
// at any row. The player enters the shaft from a room, walks horizontally through
// it, and exits into another room.
// But the player can only walk horizontally at rows where they have a surface
// to stand on. In the shaft column (empty), the player has no surface — they fall.
// UNLESS the player is standing on a surface from an adjacent room. E.g., the
// player at (14, y) g=1 stands on (14, y+1) [shaft left wall, Floor]. The player
// can walk right to (15, y) [shaft, empty]. Grounded check: (15, y+1) — empty
// (shaft column). So the player is NOT grounded at (15, y). But the player can
// still move horizontally (vx is applied regardless of grounded). The player
// moves to (15, y) and then falls (gravity pulls down). Next tick, the player
// is at (15, y+something).
// Hmm, but the player's horizontal movement is applied before gravity in
// stepPhysics. So the player moves to (15, y), then gravity pulls them down.
// The player falls through the shaft.
// OK I think the fundamental issue is that the level generator's "shaft" concept
// doesn't work with the physics model. The player can't travel vertically through
// an empty column. The fix must ensure that rooms are connected by corridors that
// the player can actually walk through.
// SIMPLEST CORRECT FIX: connect rooms with L-shaped corridors where BOTH legs
// have floor and ceiling (like the horizontal leg). The vertical leg is a column
// with floor and ceiling at every row — but that's a solid column. No.
// ALTERNATIVE: connect rooms by carving a horizontal corridor at the source room's
// center row, and then carving an opening in the destination room's floor (or
// ceiling) at the destination room's center column. The player walks the corridor
// to the opening, flips gravity, and rises/falls through the opening into the
// destination room.
// For this to work:
// 1. The corridor must reach the destination room's center column (not be blocked
//    by the shaft's side walls).
// 2. The destination room's floor must have an opening at the center column.
// 3. The player must be able to reach the destination room's interior after rising
//    through the opening.
// For point 3: the player rises through the opening and continues rising until
// hitting a solid tile. If the destination room's ceiling is solid, the player
// stops there. The player is then in the room, standing on the ceiling (g=-1).
// The player can walk horizontally on the ceiling into the room's interior.
// Let me implement this fix:
// - carveShaft: carve the column empty, and carve an opening in the destination
//   room's floor and ceiling at the center column. Don't write side walls.
// - Actually, the side walls are fine for the corridor (they give the corridor
//   structure). The problem is the side walls overwrite room interiors and seal
//   corridors.
// Let me just fix carveShaft to not overwrite existing empty cells:
//   - Only set Floor/Ceiling on side columns where the cell is currently Wall.
//   - This preserves room interiors and corridor cells.
// And fix the corridor to connect to the shaft:
//   - The corridor carveLine already carves x=ax..bx at row ay. The shaft is at
//     x=bx. So the corridor reaches the shaft. But the shaft's left wall (x=bx-1)
//     overwrites the corridor's last cell. With the fix above, the shaft's left
//     wall won't overwrite the corridor cell (it's empty, not Wall).
// Let me also ensure the destination room's floor has an opening at the shaft
// column. The destination room's floor is at row y1+1. The shaft column is x=bx.
// If (bx, y1+1) is Floor (room's floor), the player can't rise through it.
// The shaft should carve an opening: (bx, y1+1) = Empty.
// But wait — the player needs to stand on something after rising. If the room's
// floor has an opening, the player rises through it and keeps rising. The player
// stops at the room's ceiling. Then the player is at the ceiling, standing on it
// (g=-1). The player can walk horizontally on the ceiling.
// But the exit portal is on the room's FLOOR. The player needs to get to the floor.
// The player can flip gravity to fall to the floor. But flipping costs charge.
// Alternatively, the player can walk on the ceiling to above the portal, then flip
// to fall onto the portal. Or the player can just touch the portal mid-air.
// Actually, the EXIT_RADIUS check is a point distance. The player just needs to
// come within 1.5 tiles of the portal. The portal is at (exit.x, exit.y) where
// exit.y = last.y1 + 1 (the floor row). The portal's center is (exit.x + 0.5,
// exit.y + 0.5). The player needs to be within 1.5 tiles of that point.
// If the player is on the room's ceiling (row y0) and the portal is on the floor
// (row y1+1), the distance is (y1+1) - y0 = h+1 tiles. For h=6..10, that's 7..11
// tiles. Too far. The player must get to the floor.
// So the player needs to flip gravity to fall to the floor. That's fine — the
// charge system allows it (the player accumulates charge by walking).
// OK let me just implement the fix and test it.
console.log('done thinking');
