/**
 * GravityQuest browser entry point — a thin bootstrap over the shell.
 *
 * The shell (src/shell/index.ts) is the only adapter between the DOM and the
 * core simulation (src/core): it maps keyboard/pointer events to core input
 * actions, drives the fixed-timestep loop, paints frames with the Canvas
 * renderer, and mirrors seed/pause/restart/flip-history into the page chrome.
 * This file just locates the DOM elements and starts the shell.
 */

import { createShell } from './shell/index';

function el<T extends HTMLElement>(id: string): T | null {
  return document.getElementById(id) as T | null;
}

const canvas = el<HTMLCanvasElement>('game');
if (!canvas) {
  throw new Error('GravityQuest: #game canvas not found');
}

createShell({
  canvas,
  seedEl: el('seed-display'),
  seedInput: el<HTMLInputElement>('seed-input'),
  flipLogEl: el('flip-log'),
  pauseBtn: el('pause-btn'),
  restartBtn: el('restart-btn'),
});

console.log('[gravityquest] shell booted');