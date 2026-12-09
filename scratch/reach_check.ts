import { generateLevel } from '../src/core/level';
import { isSolid } from '../src/core/physics';

function canReach(level: ReturnType<typeof generateLevel>): boolean {
  const { width, height, spawn, exit } = level;
  const visited = new Set<string>();
  const queue: [number, number][] = [[spawn.x, spawn.y]];
  visited.add(`${spawn.x},${spawn.y}`);
  
  while (queue.length > 0) {
    const [x, y] = queue.shift()!;
    if (x === exit.x && y === exit.y) return true;
    
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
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
  if (canReach(level)) reachable++;
}
console.log(`Reachable: ${reachable}/${total}`);
