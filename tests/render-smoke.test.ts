/**
 * jsdom smoke test for the Canvas renderer (step 16).
 *
 * Verifies that renderFrame can be called with a real Canvas 2D context
 * (provided by jsdom + node-canvas or a mock) without throwing, and that
 * the camera/HUD logic produces sane values.
 */

import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import { JSDOM } from 'jsdom';
import {
  createRendererState,
  renderFrame,
  createCamera,
  updateCamera,
  VIEW_W,
  VIEW_H,
  TILE_SIZE,
  FLIP_ROLL_MS,
  lerp,
  clamp,
} from '../src/render/index';
import { createRun, stepRun, applyInput, activeZoneFlux } from '../src/core/index';

describe('render-smoke', () => {
  let dom: JSDOM;
  let ctx: CanvasRenderingContext2D;

  beforeEach(() => {
    dom = new JSDOM('<!DOCTYPE html><html><body><canvas id="c" width="640" height="360"></canvas></body></html>');
    // jsdom doesn't provide a real 2D context; we create a minimal mock.
    ctx = createMockContext();
  });

  afterEach(() => {
    dom.window.close();
  });

  it('creates renderer state from a run', () => {
    const run = createRun(42);
    const renderer = createRendererState(run);
    expect(renderer.camera).toBeDefined();
    expect(renderer.camera.roll).toBe(0);
    expect(renderer.camera.rollTarget).toBe(0);
  });

  it('renders a frame without throwing', () => {
    const run = createRun(7);
    const renderer = createRendererState(run);
    // Should not throw.
    renderFrame(ctx as unknown as CanvasRenderingContext2D, run, renderer, 0);
  });

  it('renders multiple frames with stepping', () => {
    const run = createRun(123);
    const renderer = createRendererState(run);
    for (let i = 0; i < 60; i += 1) {
      stepRun(run);
      renderFrame(ctx as unknown as CanvasRenderingContext2D, run, renderer, i * 16.67);
    }
    // No assertion needed — just verifying no crash.
  });

  it('camera follows the player', () => {
    const run = createRun(99);
    const cam = createCamera(run);
    // After a few updates, camera should be near the player.
    for (let i = 0; i < 100; i += 1) {
      updateCamera(cam, run, i * 16.67);
    }
    const playerPx = run.physics.player.x * TILE_SIZE;
    const playerPy = run.physics.player.y * TILE_SIZE;
    // Camera center should be close to player.
    const camCenterX = cam.x + VIEW_W / 2;
    const camCenterY = cam.y + VIEW_H / 2;
    expect(Math.abs(camCenterX - playerPx)).toBeLessThan(5);
    expect(Math.abs(camCenterY - playerPy)).toBeLessThan(5);
  });

  it('camera roll animates on gravity flip', () => {
    const run = createRun(55);
    const cam = createCamera(run);
    // Initially roll is 0 (gravity +1).
    expect(cam.roll).toBe(0);

    // Commit a flip manually.
    run.physics.gravity = -1;
    run.physics.lastFlipTick = run.tick;

    // Update camera at flip time.
    updateCamera(cam, run, 1000);
    // Roll target should now be π.
    expect(cam.rollTarget).toBe(Math.PI);

    // Mid-animation: roll should be between 0 and π.
    updateCamera(cam, run, 1000 + FLIP_ROLL_MS / 2);
    expect(cam.roll).toBeGreaterThan(0);
    expect(cam.roll).toBeLessThan(Math.PI);

    // After animation completes: roll should be π.
    updateCamera(cam, run, 1000 + FLIP_ROLL_MS + 10);
    expect(cam.roll).toBe(Math.PI);
  });

  it('HUD reads inertia and flux from run state', () => {
    const run = createRun(77);
    const renderer = createRendererState(run);
    // Render — should not throw, and HUD should read from run state.
    renderFrame(ctx as unknown as CanvasRenderingContext2D, run, renderer, 0);
    // Verify the run state has expected initial values.
    expect(run.inertia.charge).toBe(0);
    expect(activeZoneFlux(run.physics)).toBe(0);
  });

  it('renders after a flip with flux active', () => {
    const run = createRun(88);
    const renderer = createRendererState(run);
    // Simulate a flip by holding and releasing (need >= 400ms to charge 40+).
    applyInput(run, 'flip', 400); // hold 400ms -> charge = 48
    applyInput(run, 'flip', 0);   // release -> commits flip
    stepRun(run);
    // Flux should be active.
    expect(activeZoneFlux(run.physics)).toBeGreaterThan(0);
    // Render should not throw.
    renderFrame(ctx as unknown as CanvasRenderingContext2D, run, renderer, 100);
  });

  it('utility functions work', () => {
    expect(lerp(0, 10, 0.5)).toBe(5);
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-1, 0, 10)).toBe(0);
    expect(clamp(15, 0, 10)).toBe(10);
  });
});

// ---------------------------------------------------------------------------
// Minimal Canvas 2D context mock for jsdom (no node-canvas dependency)
// ---------------------------------------------------------------------------

function createMockContext(): CanvasRenderingContext2D {
  const noop = (): void => {};
  const mock: Record<string, unknown> = {};

  // Properties that are set/read.
  let _fillStyle = '';
  let _strokeStyle = '';
  let _lineWidth = 1;
  let _globalAlpha = 1;
  let _font = '';
  let _textAlign = 'start';

  Object.defineProperty(mock, 'fillStyle', {
    get: () => _fillStyle,
    set: (v: string) => { _fillStyle = v; },
  });
  Object.defineProperty(mock, 'strokeStyle', {
    get: () => _strokeStyle,
    set: (v: string) => { _strokeStyle = v; },
  });
  Object.defineProperty(mock, 'lineWidth', {
    get: () => _lineWidth,
    set: (v: number) => { _lineWidth = v; },
  });
  Object.defineProperty(mock, 'globalAlpha', {
    get: () => _globalAlpha,
    set: (v: number) => { _globalAlpha = v; },
  });
  Object.defineProperty(mock, 'font', {
    get: () => _font,
    set: (v: string) => { _font = v; },
  });
  Object.defineProperty(mock, 'textAlign', {
    get: () => _textAlign,
    set: (v: string) => { _textAlign = v; },
  });

  // Methods.
  mock.fillRect = noop;
  mock.clearRect = noop;
  mock.strokeRect = noop;
  mock.beginPath = noop;
  mock.closePath = noop;
  mock.moveTo = noop;
  mock.lineTo = noop;
  mock.arc = noop;
  mock.fill = noop;
  mock.stroke = noop;
  mock.fillText = noop;
  mock.strokeText = noop;
  mock.save = noop;
  mock.restore = noop;
  mock.translate = noop;
  mock.rotate = noop;
  mock.scale = noop;
  mock.setTransform = noop;
  mock.resetTransform = noop;
  mock.createLinearGradient = () => ({ addColorStop: noop });
  mock.createRadialGradient = () => ({ addColorStop: noop });
  mock.drawImage = noop;
  mock.measureText = () => ({ width: 0 });

  return mock as unknown as CanvasRenderingContext2D;
}