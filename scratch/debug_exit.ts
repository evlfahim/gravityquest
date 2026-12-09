import { generateLevel, Tile } from '../src/core/level';
import { isSolid } from '../src/core/physics';

for (let seed = 1; seed <= 5; seed++) {
  const level = generateLevel(seed);
  const last = level.rooms[level.rooms.length - 1];
  console.log(`Seed ${seed}: exit at (${level.exit.x},${level.exit.y}), last room floor row = ${last.y1 + 1}`);
  console.log(`  Exit tile value: ${level.grid[level.exit.y * level.width + level.exit.x]}`);
  console.log(`  Exit solid? ${isSolid(level, level.exit.x, level.exit.y)}`);
  // The exit is on the floor row (y1+1) which is Tile.Floor = solid
  // The player needs to be AT the exit position, but the exit is inside a solid tile
  // The exit check uses distance, so the player just needs to be within EXIT_RADIUS
  // But the player can't stand inside a solid tile...
  // The exit should be at y1 (the last empty row inside the room), not y1+1 (the floor)
  console.log(`  Row above exit (y-1) solid? ${isSolid(level, level.exit.x, level.exit.y - 1)}`);
}
