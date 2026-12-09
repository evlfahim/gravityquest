import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';
import { EXIT_RADIUS } from '../src/core/index';

function canReachExit(level: ReturnType<typeof generateLevel>): boolean {
  const { width, height, spawn, exit } = level;
  const exitCX = exit.x + 0.5;
  const exitCY = exit.y + 0.5;
  
  const visited = new Set<string>();
  const queue: [number, number][] = [[spawn.x, spawn.y]];
  visited.add(`${spawn.x},${spawn.y}`);
  
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    // Check if this cell is within EXIT_RADIUS of the exit center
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

let reachable = 0;
const total = 40;
for (let seed = 1; seed <= total; seed++) {
  const level = generateLevel(seed);
  if (canReachExit(level)) reachable++;
}
console.log(`Reachable exit: ${reachable}/${total}`);

// Also check seeds 1-5 specifically
for (let seed = 1; seed <= 5; seed++) {
  const level = generateLevel(seed);
  console.log(`Seed ${seed}: ${canReachExit(level) ? 'REACHABLE' : 'unreachable'}`);
}
