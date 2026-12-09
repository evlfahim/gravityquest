/**
 * Browser shell entry point (thin adapter over src/core).
 * Full input/render wiring lands in step 11; this keeps `npm run dev` and
 * `npm run build` valid from the scaffold onward.
 */
import { createRun, CORE_VERSION } from './core/index';

const canvas = document.getElementById('game') as HTMLCanvasElement | null;
const ctx = canvas?.getContext('2d') ?? null;

const run = createRun(Date.now() % 1_000_000);

function draw(): void {
  if (!ctx || !canvas) return;
  ctx.fillStyle = '#0b0b12';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#e6e6f0';
  ctx.font = '16px monospace';
  ctx.fillText(`GravityQuest v${CORE_VERSION} — seed ${run.seed}`, 16, 32);
  ctx.fillText('Renderer lands in step 10.', 16, 56);
}

draw();
console.log(`[gravityquest] shell booted, core v${CORE_VERSION}, seed ${run.seed}`);