/**
 * GravityQuest Canvas renderer.
 *
 * Pure rendering layer: takes a RunState snapshot and paints it onto a
 * Canvas 2D context. No core-simulation logic lives here — the renderer only
 * reads state and draws.
 *
 * Features:
 *  - Camera that follows the player with smooth interpolation
 *  - Tilemap rendering (walls, floors, ceilings, ledges)
 *  - Entity rendering (player, enemies, loot, exit portal)
 *  - Gravity-flip screen roll animation (camera rotates 180° on flip)
 *  - HUD: Inertia charge meter + live Flux readout
 */

import type { RunState } from '../core/index';
import {
  activeZoneFlux,
  FLUX_THRESHOLD,
  INERTIA_MAX,
  INERTIA_FLIP_COST,
  INERTIA_MIN_HOLD_MS,
} from '../core/index';
import { Tile } from '../core/level';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Tile size in pixels. */
export const TILE_SIZE = 20;

/** Canvas viewport width in pixels. */
export const VIEW_W = 640;

/** Canvas viewport height in pixels. */
export const VIEW_H = 360;

/** Camera smoothing factor (0 = instant, 1 = never moves). */
const CAM_SMOOTH = 0.12;

/** Duration of the gravity-flip screen roll animation in ms. */
export const FLIP_ROLL_MS = 320;

// ---------------------------------------------------------------------------
// Color palette
// ---------------------------------------------------------------------------

const COLORS = {
  bg: '#0b0b12',
  wall: '#2a2a3a',
  floor: '#3d3d52',
  ceiling: '#3d3d52',
  ledge: '#4a4a64',
  player: '#44ddff',
  playerCharging: '#ffdd44',
  enemy: '#ff4466',
  enemyChasing: '#ff8844',
  loot: '#ffcc22',
  exit: '#aa66ff',
  hudBg: 'rgba(11,11,18,0.85)',
  hudText: '#e6e6f0',
  chargeBar: '#44ddff',
  chargeBarBg: '#1a1a2e',
  fluxActive: '#ff66aa',
  fluxInactive: '#666688',
  rollOverlay: 'rgba(68,221,255,0.15)',
} as const;

// ---------------------------------------------------------------------------
// Camera
// ---------------------------------------------------------------------------

export interface Camera {
  x: number;
  y: number;
  /** Current roll angle in radians (0 or π, animated during flip). */
  roll: number;
  /** Target roll angle. */
  rollTarget: number;
  /** Timestamp of the last flip (for animation timing). */
  lastFlipTime: number;
}

/** Create a camera centered on the player. */
export function createCamera(run: RunState): Camera {
  const px = run.physics.player.x * TILE_SIZE;
  const py = run.physics.player.y * TILE_SIZE;
  return {
    x: px - VIEW_W / 2,
    y: py - VIEW_H / 2,
    roll: 0,
    rollTarget: 0,
    lastFlipTime: 0,
  };
}

/** Update camera position and roll animation. */
export function updateCamera(cam: Camera, run: RunState, nowMs: number): void {
  // Follow player with smooth interpolation.
  const targetX = run.physics.player.x * TILE_SIZE - VIEW_W / 2;
  const targetY = run.physics.player.y * TILE_SIZE - VIEW_H / 2;
  cam.x += (targetX - cam.x) * CAM_SMOOTH;
  cam.y += (targetY - cam.y) * CAM_SMOOTH;

  // Detect gravity flip for roll animation.
  const newTarget = run.physics.gravity === 1 ? 0 : Math.PI;
  if (newTarget !== cam.rollTarget) {
    cam.rollTarget = newTarget;
    cam.lastFlipTime = nowMs;
  }

  // Animate roll.
  const elapsed = nowMs - cam.lastFlipTime;
  if (elapsed < FLIP_ROLL_MS) {
    const t = elapsed / FLIP_ROLL_MS;
    // Ease in-out cubic.
    const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const from = cam.rollTarget === Math.PI ? 0 : Math.PI;
    cam.roll = from + (cam.rollTarget - from) * eased;
  } else {
    cam.roll = cam.rollTarget;
  }
}

// ---------------------------------------------------------------------------
// Renderer state
// ---------------------------------------------------------------------------

export interface RendererState {
  camera: Camera;
}

/** Create a fresh renderer state for a run. */
export function createRendererState(run: RunState): RendererState {
  return { camera: createCamera(run) };
}

// ---------------------------------------------------------------------------
// Drawing helpers
// ---------------------------------------------------------------------------

function drawTile(
  ctx: CanvasRenderingContext2D,
  tile: number,
  sx: number,
  sy: number,
): void {
  let color: string;
  switch (tile) {
    case Tile.Wall:
      color = COLORS.wall;
      break;
    case Tile.Floor:
      color = COLORS.floor;
      break;
    case Tile.Ceiling:
      color = COLORS.ceiling;
      break;
    default:
      return; // Empty — nothing to draw
  }
  ctx.fillStyle = color;
  ctx.fillRect(sx, sy, TILE_SIZE, TILE_SIZE);
}

function drawLedges(
  ctx: CanvasRenderingContext2D,
  run: RunState,
  cam: Camera,
): void {
  ctx.fillStyle = COLORS.ledge;
  for (const ledge of run.level.ledges) {
    const sx = ledge.x * TILE_SIZE - cam.x;
    const sy = ledge.y * TILE_SIZE - cam.y;
    // Skip if off-screen.
    if (sx + ledge.width * TILE_SIZE < 0 || sx > VIEW_W) continue;
    if (sy + TILE_SIZE < 0 || sy > VIEW_H) continue;
    ctx.fillRect(sx, sy, ledge.width * TILE_SIZE, TILE_SIZE);
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  run: RunState,
  cam: Camera,
): void {
  const px = run.physics.player.x * TILE_SIZE - cam.x;
  const py = run.physics.player.y * TILE_SIZE - cam.y;
  const r = TILE_SIZE * 0.4;

  // Color changes when charging.
  const charging = run.inertia.holdMs > 0;
  ctx.fillStyle = charging ? COLORS.playerCharging : COLORS.player;
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.fill();

  // Draw a small direction indicator (gravity arrow).
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.lineTo(px, py + run.physics.gravity * r * 0.7);
  ctx.stroke();
}

function drawEnemies(
  ctx: CanvasRenderingContext2D,
  run: RunState,
  cam: Camera,
): void {
  const r = TILE_SIZE * 0.35;
  for (const enemy of run.enemies.enemies) {
    const ex = enemy.x * TILE_SIZE - cam.x;
    const ey = enemy.y * TILE_SIZE - cam.y;
    if (ex < -r * 2 || ex > VIEW_W + r * 2 || ey < -r * 2 || ey > VIEW_H + r * 2) continue;

    ctx.fillStyle = enemy.mode === 'chase' ? COLORS.enemyChasing : COLORS.enemy;
    ctx.beginPath();
    ctx.arc(ex, ey, r, 0, Math.PI * 2);
    ctx.fill();

    // HP bar above enemy.
    const hpFrac = enemy.hp / 30; // ENEMY_MAX_HP = 30
    if (hpFrac < 1) {
      const barW = TILE_SIZE * 0.7;
      const barH = 3;
      ctx.fillStyle = '#333';
      ctx.fillRect(ex - barW / 2, ey - r - 6, barW, barH);
      ctx.fillStyle = '#ff4466';
      ctx.fillRect(ex - barW / 2, ey - r - 6, barW * hpFrac, barH);
    }
  }
}

function drawLoot(
  ctx: CanvasRenderingContext2D,
  run: RunState,
  cam: Camera,
): void {
  const r = TILE_SIZE * 0.25;
  ctx.fillStyle = COLORS.loot;
  for (const item of run.loot.items) {
    const lx = item.x * TILE_SIZE - cam.x;
    const ly = item.y * TILE_SIZE - cam.y;
    if (lx < -r * 2 || lx > VIEW_W + r * 2 || ly < -r * 2 || ly > VIEW_H + r * 2) continue;
    ctx.beginPath();
    ctx.arc(lx, ly, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawExitPortal(
  ctx: CanvasRenderingContext2D,
  run: RunState,
  cam: Camera,
): void {
  const ex = (run.level.exit.x + 0.5) * TILE_SIZE - cam.x;
  const ey = (run.level.exit.y + 0.5) * TILE_SIZE - cam.y;
  const r = TILE_SIZE * 0.6;

  // Pulsing glow.
  const pulse = 0.7 + 0.3 * Math.sin(Date.now() * 0.005);
  ctx.fillStyle = COLORS.exit;
  ctx.globalAlpha = pulse;
  ctx.beginPath();
  ctx.arc(ex, ey, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  // Inner ring.
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(ex, ey, r * 0.5, 0, Math.PI * 2);
  ctx.stroke();
}

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------

function drawHUD(
  ctx: CanvasRenderingContext2D,
  run: RunState,
): void {
  const pad = 8;
  const barW = 160;
  const barH = 14;
  const hudY = VIEW_H - 48;

  // Background panel.
  ctx.fillStyle = COLORS.hudBg;
  ctx.fillRect(0, hudY - pad, VIEW_W, 48 + pad);

  // --- Inertia charge meter ---
  const chargeFrac = run.inertia.charge / INERTIA_MAX;
  const canFlip = run.inertia.charge >= INERTIA_FLIP_COST;

  ctx.fillStyle = COLORS.chargeBarBg;
  ctx.fillRect(pad, hudY, barW, barH);
  ctx.fillStyle = canFlip ? COLORS.chargeBar : '#226688';
  ctx.fillRect(pad, hudY, barW * chargeFrac, barH);

  // Flip cost marker.
  const costX = pad + barW * (INERTIA_FLIP_COST / INERTIA_MAX);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(costX, hudY);
  ctx.lineTo(costX, hudY + barH);
  ctx.stroke();

  // Label.
  ctx.fillStyle = COLORS.hudText;
  ctx.font = '11px monospace';
  ctx.fillText(`INERTIA ${Math.round(run.inertia.charge)}/${INERTIA_MAX}`, pad, hudY - 4);

  // Hold indicator.
  if (run.inertia.holdMs > 0) {
    const holdFrac = Math.min(run.inertia.holdMs / INERTIA_MIN_HOLD_MS, 1);
    ctx.fillStyle = holdFrac >= 1 ? '#44ff88' : '#888844';
    ctx.fillRect(pad, hudY + barH + 2, barW * holdFrac, 4);
  }

  // --- Flux readout ---
  const fluxX = pad + barW + 24;
  const flux = activeZoneFlux(run.physics);
  const fluxActive = flux >= FLUX_THRESHOLD;

  ctx.fillStyle = COLORS.hudText;
  ctx.fillText('FLUX', fluxX, hudY - 4);

  // Flux bar.
  const fluxBarW = 100;
  const fluxFrac = Math.min(flux / 200, 1); // 200 = max reasonable flux
  ctx.fillStyle = COLORS.chargeBarBg;
  ctx.fillRect(fluxX, hudY, fluxBarW, barH);
  ctx.fillStyle = fluxActive ? COLORS.fluxActive : COLORS.fluxInactive;
  ctx.fillRect(fluxX, hudY, fluxBarW * fluxFrac, barH);

  // Threshold marker.
  const threshX = fluxX + fluxBarW * (FLUX_THRESHOLD / 200);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(threshX, hudY);
  ctx.lineTo(threshX, hudY + barH);
  ctx.stroke();

  ctx.fillStyle = COLORS.hudText;
  ctx.fillText(flux.toFixed(1), fluxX + fluxBarW + 4, hudY + barH - 2);

  // --- Score / multiplier ---
  const scoreX = fluxX + fluxBarW + 60;
  ctx.fillText(`SCORE ${run.score.score}`, scoreX, hudY - 4);
  ctx.fillText(`x${run.score.multiplier}`, scoreX, hudY + barH - 2);

  // --- Floor / HP ---
  const infoX = scoreX + 100;
  ctx.fillText(`F${run.floor}`, infoX, hudY - 4);
  ctx.fillText(`HP ${run.health.hp}/${run.health.maxHp}`, infoX, hudY + barH - 2);
}

// ---------------------------------------------------------------------------
// Main render function
// ---------------------------------------------------------------------------

/**
 * Render one frame of the game onto the provided canvas context.
 *
 * @param ctx - The 2D rendering context to draw on.
 * @param run - Current run state (read-only).
 * @param renderer - Mutable renderer state (camera, animation).
 * @param nowMs - Current timestamp in ms (for animation timing).
 */
export function renderFrame(
  ctx: CanvasRenderingContext2D,
  run: RunState,
  renderer: RendererState,
  nowMs: number,
): void {
  const cam = renderer.camera;

  // Update camera.
  updateCamera(cam, run, nowMs);

  // Clear.
  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);

  // Apply camera roll transform for gravity-flip animation.
  ctx.save();
  if (cam.roll !== 0) {
    // Rotate around the center of the viewport.
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.rotate(cam.roll);
    ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
  }

  // --- Tilemap ---
  const startCol = Math.max(0, Math.floor(cam.x / TILE_SIZE));
  const endCol = Math.min(run.level.width - 1, Math.ceil((cam.x + VIEW_W) / TILE_SIZE));
  const startRow = Math.max(0, Math.floor(cam.y / TILE_SIZE));
  const endRow = Math.min(run.level.height - 1, Math.ceil((cam.y + VIEW_H) / TILE_SIZE));

  for (let row = startRow; row <= endRow; row += 1) {
    for (let col = startCol; col <= endCol; col += 1) {
      const tile = run.level.grid[row * run.level.width + col];
      if (tile === Tile.Empty) continue;
      const sx = col * TILE_SIZE - cam.x;
      const sy = row * TILE_SIZE - cam.y;
      drawTile(ctx, tile, sx, sy);
    }
  }

  // Ledges.
  drawLedges(ctx, run, cam);

  // --- Entities ---
  drawExitPortal(ctx, run, cam);
  drawLoot(ctx, run, cam);
  drawEnemies(ctx, run, cam);
  drawPlayer(ctx, run, cam);

  ctx.restore();

  // --- HUD (drawn without roll transform) ---
  drawHUD(ctx, run);

  // --- Flip roll overlay tint ---
  if (cam.roll !== 0 && cam.roll !== Math.PI) {
    // Mid-animation: subtle tint.
    ctx.fillStyle = COLORS.rollOverlay;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }

  // --- Run end overlay ---
  if (run.status !== 'running') {
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = COLORS.hudText;
    ctx.font = 'bold 24px monospace';
    const msg = run.status === 'won' ? 'ESCAPED!' : 'DEAD';
    ctx.textAlign = 'center';
    ctx.fillText(msg, VIEW_W / 2, VIEW_H / 2 - 10);
    ctx.font = '14px monospace';
    ctx.fillText(`Score: ${run.score.score}  Floors: ${run.floorsCleared}`, VIEW_W / 2, VIEW_H / 2 + 20);
    ctx.textAlign = 'start';
  }
}

// ---------------------------------------------------------------------------
// Utility re-exports (kept from original render/index.ts)
// ---------------------------------------------------------------------------

/** Linear interpolation, used by camera and animation code. */
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Clamp a value into [min, max]. */
export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}