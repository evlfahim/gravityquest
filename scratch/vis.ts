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

const seed = Number(process.argv[2] ?? 1);
const level = generateLevel(seed);
const seen = reachableSet(level, level.spawn.x, level.spawn.y, 1);

// Print the grid with reachability overlay.
const chars = ['.', '#', 'F', 'C'];
let out = '';
for (let y = 0; y < level.height; y += 1) {
  let row = '';
  for (let x = 0; x < level.width; x += 1) {
    const t = level.grid[y * level.width + x];
    let ch = chars[t];
    // Mark reachable standing positions.
    if (seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`)) {
      ch = ch === '.' ? 'o' : ch;
    }
    row += ch;
  }
  out += row + '\n';
}
console.log(out);
console.log('spawn', level.spawn, 'exit', level.exit);
console.log('rooms', JSON.stringify(level.rooms));