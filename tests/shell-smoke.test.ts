/**
 * jsdom smoke test for the browser shell (step 17).
 *
 * Verifies the shell is a thin adapter over the core API: keyboard/pointer
 * input reaches the core, pause freezes the simulation, restart resets it,
 * the seed is displayed, and committed flips land in the replay panel.
 */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';
import { createShell, type ShellHandle } from '../src/shell/index';
import {
  INERTIA_MIN_HOLD_MS,
  INERTIA_FLIP_COST,
  INERTIA_CHARGE_RATE,
} from '../src/core/index';

/** Hold long enough to both clear the minimum hold and bank flip cost. */
const COMMIT_HOLD_MS =
  Math.ceil((INERTIA_FLIP_COST / INERTIA_CHARGE_RATE) * 1000) +
  INERTIA_MIN_HOLD_MS +
  50;

describe('shell-smoke', () => {
  let dom: JSDOM;
  let shell: ShellHandle;
  let clock: number;

  beforeEach(() => {
    dom = new JSDOM(
      `<!DOCTYPE html><html><body>
        <canvas id="game" width="640" height="360"></canvas>
        <span id="seed-display"></span>
        <input id="seed-input" type="text" />
        <div id="flip-log"></div>
        <button id="pause-btn"></button>
        <button id="restart-btn"></button>
      </body></html>`,
    );
    clock = 0;
    shell = createShell({
      doc: dom.window.document,
      canvas: dom.window.document.getElementById('game') as HTMLCanvasElement,
      seedEl: dom.window.document.getElementById('seed-display'),
      seedInput: dom.window.document.getElementById('seed-input') as HTMLInputElement,
      flipLogEl: dom.window.document.getElementById('flip-log'),
      pauseBtn: dom.window.document.getElementById('pause-btn'),
      restartBtn: dom.window.document.getElementById('restart-btn'),
      ctx: null, // no 2D context in jsdom — render() is a no-op
      now: () => clock,
      // Synchronous-ish frame scheduler we drive manually via stepOnce.
      requestFrame: () => 0,
      cancelFrame: () => {},
      initialSeed: 42,
    });
  });

  afterEach(() => {
    shell.destroy();
    dom.window.close();
  });

  function key(type: 'keydown' | 'keyup', key: string): void {
    dom.window.document.dispatchEvent(
      new dom.window.KeyboardEvent(type, { key, bubbles: true }),
    );
  }

  it('boots with the initial seed displayed', () => {
    expect(shell.run.seed).toBe(42);
    const seedEl = dom.window.document.getElementById('seed-display')!;
    expect(seedEl.textContent).toContain('42');
  });

  it('keyboard movement reaches the core', () => {
    key('keydown', 'ArrowRight');
    expect(shell.run.moveDir).toBe(1);
    key('keyup', 'ArrowRight');
    expect(shell.run.moveDir).toBe(0);
    key('keydown', 'a');
    expect(shell.run.moveDir).toBe(-1);
    key('keyup', 'a');
    expect(shell.run.moveDir).toBe(0);
  });

  it('a tap never flips, but a sustained hold commits one and logs it', () => {
    const gravityBefore = shell.run.physics.gravity;

    // Tap: press and release immediately (hold shorter than the minimum).
    key('keydown', ' ');
    shell.stepOnce(16);
    key('keyup', ' ');
    expect(shell.run.physics.gravity).toBe(gravityBefore);
    expect(shell.run.inertia.flips).toBe(0);

    // Sustained hold: hold well past INERTIA_MIN_HOLD_MS, then release.
    key('keydown', ' ');
    const holdMs = COMMIT_HOLD_MS;
    shell.stepOnce(holdMs);
    key('keyup', ' ');
    // The release commits the flip (core flips gravity); the shell's next
    // tick detects the gravity change and records it in the replay panel.
    expect(shell.run.physics.gravity).toBe(-gravityBefore);
    expect(shell.run.inertia.flips).toBe(1);
    shell.stepOnce(16);

    // The replay panel recorded the flip.
    expect(shell.flipHistory.length).toBe(1);
    expect(shell.flipHistory[0].gravity).toBe(-gravityBefore);
    expect(shell.flipHistory[0].flipCount).toBe(1);
    const logEl = dom.window.document.getElementById('flip-log')!;
    expect(logEl.children.length).toBe(1);
    expect(logEl.textContent).toContain('tick');
  });

  it('pointer press-and-hold on the canvas charges a flip', () => {
    const canvas = dom.window.document.getElementById('game')!;
    const gravityBefore = shell.run.physics.gravity;

    canvas.dispatchEvent(new dom.window.Event('pointerdown', { bubbles: true }));
    const holdMs = COMMIT_HOLD_MS;
    shell.stepOnce(holdMs);
    canvas.dispatchEvent(new dom.window.Event('pointerup', { bubbles: true }));

    expect(shell.run.physics.gravity).toBe(-gravityBefore);
    shell.stepOnce(16); // next tick detects the flip for the replay panel
    expect(shell.flipHistory.length).toBe(1);
  });

  it('pause freezes the simulation and toggles back', () => {
    key('keydown', 'p');
    expect(shell.paused).toBe(true);
    const tickBefore = shell.run.tick;
    shell.stepOnce(16);
    expect(shell.run.tick).toBe(tickBefore); // frozen while paused

    const pauseBtn = dom.window.document.getElementById('pause-btn')!;
    expect(pauseBtn.textContent).toContain('Resume');

    key('keydown', 'Escape');
    expect(shell.paused).toBe(false);
    expect(pauseBtn.textContent).toContain('Pause');
    shell.stepOnce(16);
    expect(shell.run.tick).toBe(tickBefore + 1); // running again
  });

  it('restart resets the run and clears the flip history', () => {
    // Commit a flip first so history is non-empty.
    key('keydown', ' ');
    shell.stepOnce(COMMIT_HOLD_MS);
    key('keyup', ' ');
    shell.stepOnce(16); // detect the flip for the replay panel
    expect(shell.flipHistory.length).toBe(1);

    shell.restart(7);
    expect(shell.run.seed).toBe(7);
    expect(shell.run.tick).toBe(0);
    expect(shell.run.inertia.flips).toBe(0);
    expect(shell.flipHistory.length).toBe(0);
    expect(shell.paused).toBe(false);
    const seedEl = dom.window.document.getElementById('seed-display')!;
    expect(seedEl.textContent).toContain('7');
  });

  it('restart via the R key uses the seed input when provided', () => {
    const seedInput = dom.window.document.getElementById('seed-input') as HTMLInputElement;
    seedInput.value = '123';
    key('keydown', 'r');
    expect(shell.run.seed).toBe(123);
  });

  it('restart button click restarts the run', () => {
    const restartBtn = dom.window.document.getElementById('restart-btn')!;
    restartBtn.click();
    expect(shell.run.tick).toBe(0);
    expect(shell.run.seed).not.toBe(42); // random seed by default
  });

  it('destroy stops input handling', () => {
    shell.destroy();
    key('keydown', 'ArrowRight');
    expect(shell.run.moveDir).toBe(0); // listener removed, input ignored
  });
});