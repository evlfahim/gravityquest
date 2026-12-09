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

// Test: if we swap the order (shaft first, then corridor), does the corridor
// overwrite the shaft's side walls and connect the rooms?
// Simulate by manually carving: shaft first, then corridor.
const lv = generateLevel(1);
// Can't easily re-carve, so let me just check: if (14,23) were empty, would the
// player reach room1?
// From (13,23) g=-1, walk to (14,23) [empty], then (15,23) [shaft, empty].
// At (15,23) g=-1, grounded check: (15,22) — carveShaft set it empty. Not grounded.
// But the player can still move horizontally. The player moves to (15,23) and
// falls (g=-1 means gravity pulls up, so the player rises).
// Wait, g=-1 means gravity pulls toward -y (up). The player rises.
// From (15,23) g=-1, the player rises. First solid above (15,23)?
// Column 15: y=1..30 empty (shaft). So the player rises to y=1 (top border y=0).
// Dead end. The player can't stop in the shaft.
// UNLESS: the destination room's ceiling provides a surface. Room1 ceiling row 11.
// (15,11) — carveShaft set y=1..30 empty, so (15,11) is empty. No surface.
// So even with the corridor connected to the shaft, the player can't stop in the
// shaft. The player rises to the top and is stuck.
// THE REAL FIX: the shaft should NOT be a full-height empty column. The shaft
// should be a corridor with floor and ceiling at every row, so the player can
// stand on the floor (g=1) or ceiling (g=-1) at any row.
// But the player stands on tiles in their OWN column. For the shaft column to have
// surfaces at every row, the column needs solid tiles at every row. That's a wall.
// ALTERNATIVE: the shaft is a corridor with floor and ceiling ROWS (horizontal),
// not side columns. I.e., the shaft has a floor row and a ceiling row at every
// height. But that's the same as side columns.
// WAIT. I think I've been misreading the shaft concept. Let me re-read the comment:
// "The vertical leg is carved as a full-height shaft (floor + ceiling rows on both
// sides), so the player can always walk the shaft in either gravity direction and
// reach the next room from any row."
// "floor + ceiling rows on both sides" — the shaft has floor and ceiling rows on
// both sides (left and right). So the shaft is a corridor with walls on both sides.
// The player walks horizontally through the shaft.
// "walk the shaft in either gravity direction" — the player can walk on the shaft's
// floor (g=1) or ceiling (g=-1). But the shaft's floor and ceiling are the side
// columns (col 14 Floor, col 16 Ceiling). The player stands on tiles in their own
// column, not side columns. So the player can't stand on the side columns.
// UNLESS: the "floor + ceiling rows" means the shaft has its own floor and ceiling
// ROWS (horizontal rows at the top and bottom of the shaft). But the shaft is
// full-height, so the top and bottom are the border walls.
// I think the comment is misleading. The shaft as implemented doesn't work with
// the physics model. The fix must be different.
// Let me think about what DOES work:
// The player moves horizontally by walking, and vertically by flipping gravity
// (falling up or down). To travel from room0 to room1:
// 1. The player walks to a position where they can flip gravity and rise/fall into
//    room1.
// 2. The player must have a surface to stand on after entering room1.
// For point 2: room1's floor (row 22) or ceiling (row 11) provides surfaces.
// For point 1: the player must be able to rise/fall through an opening in room1's
// floor or ceiling.
// The overlap region (x=11..12, rows 20..21) is between room0's ceiling and
// room1's floor. If the player can reach this region, they can walk on room1's
// floor (g=1, standing on row 22) or room0's ceiling (g=-1, standing on row 19).
// But the player can't reach the overlap from room0 (blocked by row 22).
// THE FIX: carve an opening in room1's floor at the overlap region. I.e., make
// (11,22) and (12,22) empty. Then the player at (12,27) g=1 can flip to g=-1 and
// rise through (12,22) into the overlap region (rows 20..21). Then the player is
// in room1's left part (x=11..13), standing on... nothing (the overlap region is
// empty). The player keeps rising to room1's ceiling (row 11). Then the player is
// at (12,12) g=-1, standing on (12,11) [Ceiling]. The player can walk horizontally
// on the ceiling.
// But the exit portal is on room1's floor (row 22). The player must get to the
// floor. The player can flip gravity to fall to the floor. But flipping costs
// charge. Alternatively, the player can walk on the ceiling to above the portal,
// then flip to fall onto the portal.
// Actually, for the bot to reach the exit, it just needs to touch the portal.
// The portal is at (exit.x, exit.y) where exit.y = last.y1 + 1 (the floor row).
// The player can touch the portal mid-air (within EXIT_RADIUS). So the player
// doesn't need to stand on the floor.
// OK so the fix is: ensure the player can rise from room0 into room1. The simplest
// way: carve an opening in room1's floor at the shaft column (or at the overlap
// region). The shaft already carves an opening at (15,22) [shaft column]. But the
// shaft's left wall (x=14) blocks the corridor.
// Let me just fix the shaft to not overwrite the corridor, and ensure the corridor
// connects to the shaft. Then the player can walk the corridor to the shaft, flip
// gravity, and rise through the shaft into room1.
// But the shaft column is empty top to bottom, so the player rises to the top.
// The player can't stop in the shaft. The player must rise into room1 and stop at
// room1's ceiling.
// From (15,23) g=-1, the player rises. Column 15 is empty for y=1..30. The player
// rises to y=1 (top border). Dead end.
// UNLESS: room1's ceiling (row 11) at x=15 is solid. But carveShaft set (15,11)
// to empty. So no surface.
// THE FIX: carveShaft should NOT overwrite room1's ceiling at the shaft column.
// I.e., carveShaft should only carve the column empty where it's currently Wall,
// not where it's Ceiling or Floor (room structures).
// Let me implement: carveShaft only sets the column to Empty if the cell is
// currently Wall. And only sets side walls if the cell is currently Wall.
// Actually, the simplest fix: carveShaft should only carve the column empty, and
// NOT write side walls at all. The side walls are not needed (the player can't
// stand on them). The column being empty allows the player to rise/fall through it.
// But the player still rises to the top (no surface in the column).
// Hmm. Let me think about this differently. The player needs to travel from room0
// to room1. The rooms overlap at x=11..12, rows 20..21. If the player can reach
// the overlap, they can walk on room1's floor or room0's ceiling.
// The player can't reach the overlap from room0 (blocked by row 22).
// THE FIX: carve an opening in room1's floor at the overlap region (x=11..12).
// Then the player can rise from room0 through the opening into the overlap.
// Let me implement this in the generator: after carving rooms and corridors,
// carve openings in room floors/ceilings where rooms overlap.
// Actually, the rooms are placed left-to-right with jitter. They may or may not
// overlap. The corridor is meant to connect them. The corridor should connect
// room0's center row to room1's center column. But room1's floor blocks access
// to room1's interior from the corridor.
// THE REAL FIX: the corridor should connect to room1's interior, not just its
// center column. The simplest way: carve the corridor as a horizontal line at
// room0's center row, AND carve a vertical opening in room1's floor at room1's
// center column. The player walks the corridor to the opening, flips gravity,
// and rises through the opening into room1.
// But the player rising through the opening keeps rising (no surface in the
// opening). The player must stop at room1's ceiling.
// From (15,23) g=-1 [opening in room1's floor], the player rises. Column 15 is
// empty for y=1..30 (shaft). The player rises to y=1. Dead end.
// UNLESS: room1's ceiling (row 11) at x=15 is solid. If carveShaft doesn't
// overwrite room1's ceiling, then (15,11) is Ceiling (solid). The player rising
// from (15,23) stops at (15,12), standing on (15,11) [Ceiling]. The player is in
// room1, standing on the ceiling. The player can walk horizontally on the ceiling.
// So the fix is: carveShaft should NOT overwrite room structures (Floor/Ceiling).
// It should only carve the column empty where it's currently Wall.
// Let me implement this.
console.log('implementing fix');
