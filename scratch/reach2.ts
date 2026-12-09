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
const lv = generateLevel(seed);
console.log(`seed=${seed} spawn=(${lv.spawn.x},${lv.spawn.y}) exit=(${lv.exit.x},${lv.exit.y})`);
console.log(' rooms:', lv.rooms.map(r => `[${r.x0}-${r.x1}]x[${r.y0}-${r.y1}]`).join(' '));
const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
// Which rooms are reachable (any cell inside room bounds)?
for (const r of lv.rooms) {
  let count = 0;
  for (let y = r.y0; y <= r.y1; y += 1) {
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`)) count += 1;
    }
  }
  console.log(` room ${r.id} [${r.x0}-${r.x1}]x[${r.y0}-${r.y1}]: ${count} reachable cells`);
}
// exit cells
for (const dx of [-1, 0, 1]) {
  for (const g of [1, -1]) {
    console.log(` exit+(${dx}) g=${g}: ${seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},${g}`)}`);
  }
}
// print map with reachable cells marked
const lines: string[] = [];
for (let y = 0; y < lv.height; y += 1) {
  let row = '';
  for (let x = 0; x < lv.width; x += 1) {
    const t = lv.grid[y * lv.width + x];
    if (t !== 0) {
      row += t === 1 ? '#' : t === 2 ? '=' : '^';
    } else {
      row += seen.has(`${x},${y},1`) || seen.has(`${x},${y},-1`) ? 'o' : ' ';
    }
  }
  lines.push(row);
}
console.log(lines.join('\n'));