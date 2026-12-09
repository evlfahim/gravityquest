import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import { EXIT_RADIUS } from '../src/core/index';

function analyzeReachability(level: ReturnType<typeof generateLevel>) {
  const { width, height, spawn, exit } = level;
  const exitCX = exit.x + 0.5;
  const exitCY = exit.y + 0.5;
  
  const visited = new Set<string>();
  const queue: [number, number][] = [[spawn.x, spawn.y]];
  visited.add(`${spawn.x},${spawn.y}`);
  
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    const dx = (x + 0.5) - exitCX;
    const dy = (y + 0.5) - exitCY;
    if (dx * dx + dy * dy <= EXIT_RADIUS * EXIT_RADIUS) return true;
    
    for (const [ddx, ddy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + ddx, ny = y + ddy;
      if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
      if (visited.has(`${nx},${ny}`)) continue;
      if (isSolid(level, nx, ny)) continue;
      visited.add(`${nx},${ny}`);
      queue.push([nx, ny]);
    }
  }
  return false;
}

// Analyze seed 1 (failing)
const level = generateLevel(1);
console.log('Seed 1 rooms:');
for (const r of level.rooms) {
  console.log(`  Room ${r.id}: (${r.x0},${r.y0})-(${r.x1},${r.y1})`);
}
console.log('Spawn:', level.spawn);
console.log('Exit:', level.exit);

// Check connectivity between consecutive rooms
for (let i = 0; i < level.rooms.length - 1; i++) {
  const a = level.rooms[i];
  const b = level.rooms[i + 1];
  console.log(`\nConnection ${i}->${i+1}:`);
  console.log(`  Room A: (${a.x0},${a.y0})-(${a.x1},${a.y1}), floor row = ${a.y1}`);
  console.log(`  Room B: (${b.x0},${b.y0})-(${b.x1},${b.y1}), floor row = ${b.y1}`);
  
  // Check if there's a path from room A to room B
  const gapX = a.x1 < b.x0 ? a.x1 + 1 : b.x1 + 1;
  console.log(`  Gap column: ${gapX}`);
  
  // Check shaft cells
  const sy0 = Math.min(a.y1, b.y1);
  const sy1 = Math.max(a.y1, b.y1);
  console.log(`  Shaft rows: ${sy0} to ${sy1}`);
  
  for (let y = sy0; y <= sy1; y++) {
    const solid = isSolid(level, gapX, y);
    if (!solid) {
      // Check if this shaft cell connects to room A or B
      const leftSolid = isSolid(level, gapX - 1, y);
      const rightSolid = isSolid(level, gapX + 1, y);
      console.log(`    Shaft (${gapX},${y}): open, left=${leftSolid ? 'solid' : 'open'}, right=${rightSolid ? 'solid' : 'open'}`);
    }
  }
}

// Check which rooms are reachable from spawn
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

console.log('\nRoom reachability from spawn:');
for (const room of level.rooms) {
  let reachable = false;
  for (let x = room.x0; x <= room.x1; x++) {
    for (let y = room.y0; y <= room.y1; y++) {
      if (visited.has(`${x},${y}`)) { reachable = true; break; }
    }
    if (reachable) break;
  }
  console.log(`  Room ${room.id}: ${reachable ? 'REACHABLE' : 'unreachable'}`);
}

// Check exit proximity
console.log('\nExit analysis:');
console.log(`  Exit at (${level.exit.x},${level.exit.y})`);
console.log(`  Exit center: (${level.exit.x + 0.5},${level.exit.y + 0.5})`);
const lastRoom = level.rooms[level.rooms.length - 1];
console.log(`  Last room: (${lastRoom.x0},${lastRoom.y0})-(${lastRoom.x1},${lastRoom.y1})`);
console.log(`  Exit is in last room? ${level.exit.x >= lastRoom.x0 && level.exit.x <= lastRoom.x1 && level.exit.y >= lastRoom.y0 && level.exit.y <= lastRoom.y1}`);

// Check cells near exit
for (let dy = -2; dy <= 2; dy++) {
  for (let dx = -2; dx <= 2; dx++) {
    const x = level.exit.x + dx;
    const y = level.exit.y + dy;
    if (x < 0 || y < 0 || x >= level.width || y >= level.height) continue;
    const solid = isSolid(level, x, y);
    const visitedCell = visited.has(`${x},${y}`);
    const dist = Math.sqrt((x + 0.5 - level.exit.x - 0.5) ** 2 + (y + 0.5 - level.exit.y - 0.5) ** 2);
    if (dist <= EXIT_RADIUS + 0.5) {
      console.log(`    (${x},${y}): solid=${solid}, visited=${visitedCell}, dist=${dist.toFixed(2)}`);
    }
  }
}
