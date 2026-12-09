import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';

const level = generateLevel(1);
const last = level.rooms[5];
console.log('Last room:', last);

// Check which cells in the last room are visited
const visited = new Set<string>();
const queue: [number, number][] = [[level.spawn.x, level.spawn.y]];
visited.add(`${level.spawn.x},${level.spawn.y}`);
while (queue.length > 0) {
  const [x, y] = queue.shift()!;
  for (const [ddx, ddy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
    const nx = x + ddx, ny = y + ddy;
    if (nx < 0 || ny < 0 || nx >= level.width || ny >= level.height) continue;
    if (visited.has(`${nx},${ny}`)) continue;
    if (isSolid(level, nx, ny)) continue;
    visited.add(`${nx},${ny}`);
    queue.push([nx, ny]);
  }
}

console.log('\nLast room cells:');
for (let y = last.y0; y <= last.y1; y++) {
  let row = '';
  for (let x = last.x0; x <= last.x1; x++) {
    const solid = isSolid(level, x, y);
    const vis = visited.has(`${x},${y}`);
    row += solid ? '#' : (vis ? '.' : ' ');
  }
  console.log(`y=${y}: ${row}`);
}

// Check the shaft connecting room 4 to room 5
const r4 = level.rooms[4];
const r5 = level.rooms[5];
console.log('\nRoom 4:', r4);
console.log('Room 5:', r5);
console.log('Gap column:', r4.x1 < r5.x0 ? r4.x1 + 1 : r5.x1 + 1);

// Check cells around the gap
const gapX = r4.x1 < r5.x0 ? r4.x1 + 1 : r5.x1 + 1;
console.log('\nCells around gap column', gapX, ':');
for (let y = Math.min(r4.y0, r5.y0) - 2; y <= Math.max(r4.y1, r5.y1) + 2; y++) {
  let row = '';
  for (let x = gapX - 3; x <= gapX + 3; x++) {
    if (x < 0 || x >= level.width || y < 0 || y >= level.height) { row += ' '; continue; }
    const solid = isSolid(level, x, y);
    const vis = visited.has(`${x},${y}`);
    row += solid ? '#' : (vis ? '.' : ' ');
  }
  console.log(`y=${y}: ${row}`);
}
