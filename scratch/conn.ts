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

// For each seed, find which room boundary fails to connect.
for (let seed = 1; seed <= 5; seed += 1) {
  const lv = generateLevel(seed);
  const seen = reachableSet(lv, lv.spawn.x, lv.spawn.y, 1);
  console.log(`seed=${seed} rooms=${lv.rooms.map(r => `[${r.x0}-${r.x1}] y[${r.y0}-${r.y1}]`).join(' ')}`);
  // Check reachability of each room's floor row.
  for (let i = 0; i < lv.rooms.length; i += 1) {
    const r = lv.rooms[i];
    let reach = false;
    for (let x = r.x0; x <= r.x1; x += 1) {
      if (seen.has(`${x},${r.y1},1`) || seen.has(`${x},${r.y1},-1`)) { reach = true; break; }
    }
    console.log(`  room ${i} [${r.x0}-${r.x1}] y[${r.y0}-${r.y1}] floor=${r.y1} reachable=${reach}`);
  }
  // Exit reachability: exit is at (exit.x, exit.y) where exit.y = last.y1+1 (floor tile).
  // Player stands at exit.y - 1.
  let ok = false;
  for (const dx of [-1, 0, 1]) {
    if (seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},1`) || seen.has(`${lv.exit.x + dx},${lv.exit.y - 1},-1`)) ok = true;
  }
  console.log(`  exit=(${lv.exit.x},${lv.exit.y}) reachable=${ok}`);
}