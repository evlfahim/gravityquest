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

// The manual patching is getting messy. Let me just patch the generator directly
// with a cleaner approach and test.
// The core insight: the shaft concept doesn't work with the physics model.
// The player can't travel vertically through an empty column.
// NEW APPROACH: connect rooms with L-shaped corridors where BOTH legs have floor
// and ceiling. The vertical leg is a column with floor and ceiling at every row —
// but that's a solid column. No.
// BETTER APPROACH: the player travels vertically by flipping gravity and falling
// up or down. To travel from room0 to room1, the player needs:
// 1. A horizontal corridor from room0 to a position where they can rise/fall into
//    room1.
// 2. An opening in room1's floor (or ceiling) at that position.
// 3. A surface in room1 for the player to stand on after entering.
// The simplest fix: carve the corridor as a horizontal line at the source room's
// center row, AND carve an opening in the destination room's floor at the
// destination room's center column. The player walks the corridor to the opening,
// flips gravity, and rises through the opening into the destination room.
// For the player to stop in the destination room, the room's ceiling must be solid.
// So the opening should only be in the floor, not the ceiling.
// Let me implement this in the generator:
// - carveLine: horizontal corridor with floor and ceiling (as before).
// - carveShaft: carve an opening in the destination room's floor at the shaft
//   column. Don't write side walls. Don't carve the full column.
// Actually, the shaft should be a vertical corridor with floor and ceiling, so the
// player can walk vertically... but the player can't walk vertically.
// OK, let me think about what the player CAN do:
// - Walk horizontally on a surface (floor with g=1, ceiling with g=-1).
// - Flip gravity to rise or fall to the next surface.
// To travel from room0 to room1:
// 1. Walk to the corridor entrance (room0 center row).
// 2. Walk along the corridor to the destination room's center column.
// 3. At the destination room's center column, flip gravity to rise/fall into
//    the destination room.
// For step 3: the destination room's floor must have an opening at the center
// column. The player rises through the opening.
// For the player to stop: the destination room's ceiling must be solid. The player
// stops at the ceiling.
// Then the player can walk on the ceiling into the room's interior.
// Let me implement: carveShaft carves an opening in the destination room's floor
// at the shaft column. The shaft column itself is NOT carved (it's the room's
// interior, already empty).
// Wait, the shaft column is the destination room's center column. The room's
// interior is already empty. The room's floor is at row y1+1. The shaft should
// carve an opening in the floor at the center column: (bx, y1+1) = Empty.
// But the corridor is at the source room's center row (ay), not the destination
// room's floor row. The player walks the corridor to (bx, ay). To rise into the
// destination room, the player must be at a position where rising leads to the
// room.
// Hmm. The corridor is at row ay (source room center). The destination room's
// floor is at row by1+1. If ay > by1+1, the corridor is below the destination
// room's floor. The player at (bx, ay) can rise through the floor opening into
// the room.
// If ay < by1+1, the corridor is above the destination room's floor. The player
// at (bx, ay) can fall through the floor opening... no, the floor is below.
// This is getting complicated. Let me just implement the simplest fix and test:
// carveShaft carves the column empty for all rows (as before), but does NOT write
// side walls. This preserves room structures (ceilings, floors) except where the
// column passes through them.
// Wait, if the column is carved empty for all rows, it overwrites room floors and
// ceilings at the column. That's the problem.
// Let me carve the column empty ONLY where currently Wall. This preserves room
// structures. But then the column is not fully empty — room floors and ceilings
// at the column are solid.
// The player needs the column to be empty at the corridor row (to walk through)
// and at the destination room's floor row (to rise through).
// Let me just carve the column empty at the corridor row and the destination
// room's floor row. And preserve everything else.
// Actually, let me just implement the fix and test empirically. I'll patch the
// generator and run the reachability test.
console.log('patching generator now');
