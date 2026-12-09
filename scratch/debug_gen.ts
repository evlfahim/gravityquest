import { generateLevel, Tile } from '../src/core/level';
import { isSolid } from '../src/core/physics';

const level = generateLevel(1);
console.log('Level size:', level.width, 'x', level.height);
console.log('Rooms:', level.rooms.map(r => `(${r.x0},${r.y0})-(${r.x1},${r.y1})`).join(' '));
console.log('Spawn:', level.spawn);
console.log('Exit:', level.exit);

// Print a slice of the grid around the first room and gap
const r0 = level.rooms[0];
const r1 = level.rooms[1];
console.log('\nRoom 0:', r0);
console.log('Room 1:', r1);

// Check if spawn is solid
console.log('\nSpawn solid?', isSolid(level, level.spawn.x, level.spawn.y));
console.log('Exit solid?', isSolid(level, level.exit.x, level.exit.y));

// BFS from spawn, show how far we get
const visited = new Set<string>();
const queue: [number, number][] = [[level.spawn.x, level.spawn.y]];
visited.add(`${level.spawn.x},${level.spawn.y}`);
let maxDist = 0;
while (queue.length > 0) {
  const [x, y] = queue.shift()!;
  for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const nx = x + dx, ny = y + dy;
    if (nx < 0 || ny < 0 || nx >= level.width || ny >= level.height) continue;
    if (visited.has(`${nx},${ny}`)) continue;
    if (isSolid(level, nx, ny)) continue;
    visited.add(`${nx},${ny}`);
    queue.push([nx, ny]);
    const dist = Math.abs(nx - level.spawn.x) + Math.abs(ny - level.spawn.y);
    if (dist > maxDist) maxDist = dist;
  }
}
console.log('\nReachable cells from spawn:', visited.size);
console.log('Max Manhattan distance from spawn:', maxDist);
console.log('Exit reachable?', visited.has(`${level.exit.x},${level.exit.y}`));

// Show which rooms are reachable
for (const room of level.rooms) {
  let roomReachable = false;
  for (let x = room.x0; x <= room.x1; x++) {
    for (let y = room.y0; y <= room.y1; y++) {
      if (visited.has(`${x},${y}`)) { roomReachable = true; break; }
    }
    if (roomReachable) break;
  }
  console.log(`Room ${room.id} (${room.x0},${room.y0})-(${room.x1},${room.y1}): ${roomReachable ? 'REACHABLE' : 'unreachable'}`);
}
