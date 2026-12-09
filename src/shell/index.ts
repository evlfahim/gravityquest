/**
 * GravityQuest browser shell — a thin adapter over the core API.
 *
 * The shell owns NO simulation logic. It maps DOM events (keyboard, pointer)
 * to core `applyInput` actions, drives `stepRun` on a fixed timestep, paints
 * each frame with the Canvas renderer, and mirrors run state into DOM chrome:
 *
 *  - seed display (and an optional seed input for restarting on a chosen seed)
 *  - pause / resume (P or Escape, or the pause button)
 *  - restart (R, or the restart button)
 *  - a flip-history replay panel listing every committed gravity flip
 *
 * Everything is created through `createShell(options)` so it can be driven
 * headlessly in jsdom tests (see tests/shell-smoke.test.ts) as well as in the
 * browser. No module-level DOM access happens at import time.
 */

import {
  createRun,
  applyInput,
  stepRun,
  FIXED_DT,
  type RunState,
  type GravitySign,
} from '../core/index';
import {
  createRendererState,
  renderFrame,
  type RendererState,
} from '../render/index';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/** One committed gravity flip, recorded for the replay panel. */
export interface FlipRecord {
  /** Run tick at which the flip was committed. */
  tick: number;
  /** Gravity sign after the flip. */
  gravity: GravitySign;
  /** Floor the flip happened on. */
  floor: number;
  /** Total committed flips so far in the run. */
  flipCount: number;
}

/** Injectable DOM + timing surface so the shell is testable in jsdom. */
export interface ShellOptions {
  /** Document the shell attaches listeners to (defaults to globalThis.document). */
  doc?: Document;
  /** Game canvas. */
  canvas: HTMLCanvasElement;
  /** Element that displays the current seed (optional). */
  seedEl?: HTMLElement | null;
  /** Optional seed input used when restarting via the R key / button. */
  seedInput?: HTMLInputElement | null;
  /** Flip-history replay panel (optional). */
  flipLogEl?: HTMLElement | null;
  /** Pause/resume button (optional). */
  pauseBtn?: HTMLElement | null;
  /** Restart button (optional). */
  restartBtn?: HTMLElement | null;
  /** 2D context override (tests pass a mock; jsdom has none). */
  ctx?: CanvasRenderingContext2D | null;
  /** Injectable clock (ms). Defaults to Date.now. */
  now?: () => number;
  /** Injectable frame scheduler. Defaults to requestAnimationFrame. */
  requestFrame?: (cb: (t: number) => void) => number;
  /** Injectable frame canceller. Defaults to cancelAnimationFrame. */
  cancelFrame?: (id: number) => void;
  /** Initial run seed. Defaults to a time-derived seed. */
  initialSeed?: number;
}

/** Handle returned by createShell: the shell's public surface. */
export interface ShellHandle {
  /** The live run state (read-only from the shell's perspective). */
  readonly run: RunState;
  /** Whether the simulation is currently paused. */
  readonly paused: boolean;
  /** Committed flip history, oldest first. */
  readonly flipHistory: FlipRecord[];
  /** Toggle pause/resume. */
  togglePause(): void;
  /** Explicitly set the paused state. */
  setPaused(paused: boolean): void;
  /** Restart the run. `seed` overrides the seed input / random seed. */
  restart(seed?: number): void;
  /**
   * Advance exactly one fixed simulation tick (plus UI/render updates).
   * Used by tests and available for a manual "step" debug mode.
   */
  stepOnce(dtMs?: number): void;
  /** Remove all listeners and stop the frame loop. */
  destroy(): void;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Fixed simulation step in milliseconds (FIXED_DT seconds). */
const STEP_MS = FIXED_DT * 1000;

/** Maximum flip-history entries kept in the DOM panel. */
const MAX_LOG_ROWS = 60;

/** Keys that map to core input actions. */
const KEY_LEFT = new Set(['ArrowLeft', 'a', 'A']);
const KEY_RIGHT = new Set(['ArrowRight', 'd', 'D']);
const KEY_FLIP = new Set([' ', 'Spacebar', 'f', 'F']);
const KEY_PAUSE = new Set(['p', 'P', 'Escape']);
const KEY_RESTART = new Set(['r', 'R']);

// ---------------------------------------------------------------------------
// Shell factory
// ---------------------------------------------------------------------------

/** Create and wire the browser shell. Returns a handle for tests/debugging. */
export function createShell(options: ShellOptions): ShellHandle {
  const doc: Document =
    options.doc ??
    (typeof document !== 'undefined'
      ? document
      : (() => {
          throw new Error('createShell requires a Document (none available)');
        })());
  const canvas = options.canvas;
  const ctx =
    options.ctx !== undefined
      ? options.ctx
      : canvas.getContext('2d');
  const now = options.now ?? (() => Date.now());
  const requestFrame =
    options.requestFrame ??
    ((cb: (t: number) => void): number =>
      typeof requestAnimationFrame !== 'undefined'
        ? requestAnimationFrame(cb)
        : (setTimeout(() => cb(now()), 16) as unknown as number));
  const cancelFrame =
    options.cancelFrame ??
    ((id: number): void => {
      if (typeof cancelAnimationFrame !== 'undefined') {
        cancelAnimationFrame(id);
      } else {
        clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
      }
    });

  // --- Run + renderer state ---
  let run: RunState = createRun(options.initialSeed ?? (Date.now() % 1_000_000));
  let renderer: RendererState = createRendererState(run);
  let paused = false;
  let destroyed = false;

  // --- Flip history (replay panel data) ---
  const flipHistory: FlipRecord[] = [];
  let prevGravity: GravitySign = run.physics.gravity;

  // --- Input tracking ---
  let flipHeld = false;
  let moveDir: -1 | 0 | 1 = 0;

  // --- Frame loop bookkeeping ---
  let frameId = 0;
  let lastFrameMs = now();
  let accumulator = 0;

  // ---------------------------------------------------------------------------
  // UI mirroring
  // ---------------------------------------------------------------------------

  function updateSeedDisplay(): void {
    if (options.seedEl) {
      options.seedEl.textContent = `SEED ${run.seed}`;
    }
  }

  function updatePauseButton(): void {
    if (options.pauseBtn) {
      options.pauseBtn.textContent = paused ? 'Resume (P)' : 'Pause (P)';
    }
  }

  function renderFlipLog(): void {
    const el = options.flipLogEl;
    if (!el) return;
    el.textContent = '';
    const start = Math.max(0, flipHistory.length - MAX_LOG_ROWS);
    for (let i = start; i < flipHistory.length; i += 1) {
      const rec = flipHistory[i];
      const row = doc.createElement('div');
      row.className = 'flip-row';
      row.textContent = `#${rec.flipCount}  tick ${rec.tick}  F${rec.floor}  g→${rec.gravity === 1 ? 'down' : 'up'}`;
      el.appendChild(row);
    }
    el.scrollTop = el.scrollHeight;
  }

  function updateUI(): void {
    updateSeedDisplay();
    updatePauseButton();
  }

  // ---------------------------------------------------------------------------
  // Simulation tick
  // ---------------------------------------------------------------------------

  /** Detect a committed gravity flip and record it. */
  function detectFlip(): void {
    const g = run.physics.gravity;
    if (g !== prevGravity) {
      flipHistory.push({
        tick: run.tick,
        gravity: g,
        floor: run.floor,
        flipCount: run.inertia.flips,
      });
      prevGravity = g;
      renderFlipLog();
    }
  }

  /** Advance exactly one fixed simulation tick (plus flip hold + UI). */
  function fixedTick(dtMs: number): void {
    if (paused || run.status !== 'running') return;
    // While the flip key is held, feed the hold duration to the core so
    // Inertia charge accumulates (sustained-input flip rule).
    if (flipHeld) {
      applyInput(run, 'flip', dtMs);
    }
    stepRun(run);
    detectFlip();
  }

  /** One full frame: fixed steps + render. */
  function frame(dtMs: number): void {
    accumulator += dtMs;
    // Clamp to avoid spiral-of-death after tab switches.
    if (accumulator > 250) accumulator = 250;
    while (accumulator >= STEP_MS) {
      fixedTick(STEP_MS);
      accumulator -= STEP_MS;
    }
    render();
  }

  function render(): void {
    if (!ctx) return;
    renderFrame(ctx, run, renderer, now());
    if (paused) {
      // Pause overlay (shell chrome, not core state).
      ctx.fillStyle = 'rgba(0,0,0,0.5)';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = '#e6e6f0';
      ctx.font = 'bold 22px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('PAUSED', canvas.width / 2, canvas.height / 2);
      ctx.textAlign = 'start';
    }
  }

  function loop(t: number): void {
    if (destroyed) return;
    const dt = Math.max(0, t - lastFrameMs);
    lastFrameMs = t;
    frame(dt);
    frameId = requestFrame(loop);
  }

  // ---------------------------------------------------------------------------
  // Input handlers
  // ---------------------------------------------------------------------------

  function startFlipHold(): void {
    if (flipHeld || paused || run.status !== 'running') return;
    flipHeld = true;
  }

  function endFlipHold(): void {
    if (!flipHeld) return;
    flipHeld = false;
    // Release with heldMs = 0: the core commits a flip only if the hold was
    // long enough and charged (a tap never flips).
    applyInput(run, 'flip', 0);
  }

  function setMoveDir(dir: -1 | 0 | 1): void {
    if (moveDir === dir) return;
    moveDir = dir;
    if (dir === -1) applyInput(run, 'moveLeft');
    else if (dir === 1) applyInput(run, 'moveRight');
    else applyInput(run, 'moveStop');
  }

  function onKeyDown(ev: Event): void {
    const key = (ev as KeyboardEvent).key ?? '';
    if (KEY_FLIP.has(key)) {
      ev.preventDefault?.();
      startFlipHold();
      return;
    }
    if (KEY_LEFT.has(key)) {
      ev.preventDefault?.();
      setMoveDir(-1);
      return;
    }
    if (KEY_RIGHT.has(key)) {
      ev.preventDefault?.();
      setMoveDir(1);
      return;
    }
    if (KEY_PAUSE.has(key)) {
      ev.preventDefault?.();
      togglePause();
      return;
    }
    if (KEY_RESTART.has(key)) {
      ev.preventDefault?.();
      restartFromInput();
    }
  }

  function onKeyUp(ev: Event): void {
    const key = (ev as KeyboardEvent).key ?? '';
    if (KEY_FLIP.has(key)) {
      endFlipHold();
    } else if (KEY_LEFT.has(key) && moveDir === -1) {
      setMoveDir(0);
    } else if (KEY_RIGHT.has(key) && moveDir === 1) {
      setMoveDir(0);
    }
  }

  function onPointerDown(): void {
    startFlipHold();
  }

  function onPointerUp(): void {
    endFlipHold();
  }

  function restartFromInput(): void {
    let seed: number | undefined;
    const input = options.seedInput;
    if (input && input.value.trim() !== '') {
      const parsed = Number.parseInt(input.value.trim(), 10);
      if (Number.isInteger(parsed)) seed = parsed;
    }
    restart(seed);
  }

  // ---------------------------------------------------------------------------
  // Public handle
  // ---------------------------------------------------------------------------

  function togglePause(): void {
    setPaused(!paused);
  }

  function setPaused(value: boolean): void {
    if (paused === value) return;
    paused = value;
    if (paused) {
      // Releasing a held flip on pause avoids a surprise commit on resume.
      flipHeld = false;
      applyInput(run, 'flip', 0);
    }
    updatePauseButton();
  }

  function restart(seed?: number): void {
    const nextSeed =
      seed ??
      (options.seedInput && options.seedInput.value.trim() !== ''
        ? Number.parseInt(options.seedInput.value.trim(), 10)
        : Date.now() % 1_000_000);
    run = createRun(Number.isInteger(nextSeed) ? nextSeed : Date.now() % 1_000_000);
    renderer = createRendererState(run);
    flipHistory.length = 0;
    prevGravity = run.physics.gravity;
    flipHeld = false;
    moveDir = 0;
    paused = false;
    accumulator = 0;
    lastFrameMs = now();
    renderFlipLog();
    updateUI();
  }

  function stepOnce(dtMs: number = STEP_MS): void {
    fixedTick(dtMs);
    render();
  }

  function destroy(): void {
    if (destroyed) return;
    destroyed = true;
    cancelFrame(frameId);
    doc.removeEventListener('keydown', onKeyDown);
    doc.removeEventListener('keyup', onKeyUp);
    canvas.removeEventListener('pointerdown', onPointerDown);
    canvas.removeEventListener('pointerup', onPointerUp);
    canvas.removeEventListener('pointercancel', onPointerUp);
    options.pauseBtn?.removeEventListener('click', togglePause);
    options.restartBtn?.removeEventListener('click', restartFromInput);
  }

  // ---------------------------------------------------------------------------
  // Wiring
  // ---------------------------------------------------------------------------

  doc.addEventListener('keydown', onKeyDown);
  doc.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerUp);
  options.pauseBtn?.addEventListener('click', togglePause);
  options.restartBtn?.addEventListener('click', restartFromInput);

  updateUI();
  renderFlipLog();
  frameId = requestFrame(loop);

  return {
    get run() {
      return run;
    },
    get paused() {
      return paused;
    },
    get flipHistory() {
      return flipHistory;
    },
    togglePause,
    setPaused,
    restart,
    stepOnce,
    destroy,
  };
}