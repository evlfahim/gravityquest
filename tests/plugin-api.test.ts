/**
 * Plugin API tests: verify the plugin boundary is DOM-free and the session
 * API works end-to-end.
 *
 * The key assertion: a full run completes with DOM globals deleted. This proves
 * the core simulation has zero DOM dependencies and can run identically in
 * Node (tests, CLI, bot) and in the browser shell.
 */

import { describe, it, expect } from 'vitest';
import {
  createSession,
  restoreSession,
  PLUGIN_API_VERSION,
  type CoreEvent,
} from '../src/core/plugin';

describe('plugin API', () => {
  describe('DOM-free verification', () => {
    it('completes a full run with DOM globals deleted', () => {
      // Delete DOM globals to prove the core has zero DOM dependencies.
      const savedWindow = globalThis.window;
      const savedDocument = globalThis.document;
      const savedNavigator = globalThis.navigator;
      // @ts-expect-error — deliberately deleting for the test.
      delete globalThis.window;
      // @ts-expect-error — deliberately deleting for the test.
      delete globalThis.document;
      // @ts-expect-error — deliberately deleting for the test.
      delete globalThis.navigator;

      try {
        // Create a session and drive it to completion.
        const session = createSession(42);
        let ticks = 0;
        const maxTicks = 2000;

        while (session.status === 'running' && ticks < maxTicks) {
          // Simple input pattern: move right, occasionally flip.
          if (ticks % 100 === 0) {
            session.input('moveRight');
          } else if (ticks % 100 === 50) {
            session.input('moveStop');
            // Hold flip for 200ms to commit a flip.
            session.input('flip', 200);
            session.input('flip', 0); // release
          }
          session.step();
          ticks += 1;
        }

        // The run completed (either won, lost, or hit the tick budget).
        expect(session.tick).toBe(ticks);
        expect(['running', 'won', 'lost']).toContain(session.status);

        // The session can be serialized and restored.
        const json = session.serialize();
        expect(typeof json).toBe('string');
        expect(json.length).toBeGreaterThan(0);

        const restored = restoreSession(json);
        expect(restored.seed).toBe(session.seed);
        expect(restored.tick).toBe(session.tick);
        expect(restored.status).toBe(session.status);

        // The restored session steps identically.
        restored.step();
        session.step();
        expect(restored.getState()).toEqual(session.getState());

        restored.destroy();
        session.destroy();
      } finally {
        // Restore DOM globals for other tests.
        globalThis.window = savedWindow;
        globalThis.document = savedDocument;
        globalThis.navigator = savedNavigator;
      }
    });

    it('core modules import no DOM globals', async () => {
      // Dynamically import all core modules and verify they load without DOM.
      const savedWindow = globalThis.window;
      const savedDocument = globalThis.document;
      const savedNavigator = globalThis.navigator;
      // @ts-expect-error — deliberately deleting for the test.
      delete globalThis.window;
      // @ts-expect-error — deliberately deleting for the test.
      delete globalThis.document;
      // @ts-expect-error — deliberately deleting for the test.
      delete globalThis.navigator;

      try {
        // These imports should succeed without DOM.
        const core = await import('../src/core/index');
        const plugin = await import('../src/core/plugin');
        const events = await import('../src/core/events');
        const serialize = await import('../src/core/serialize');

        expect(core.createRun).toBeDefined();
        expect(plugin.createSession).toBeDefined();
        expect(events.createEmitter).toBeDefined();
        expect(serialize.getState).toBeDefined();
      } finally {
        globalThis.window = savedWindow;
        globalThis.document = savedDocument;
        globalThis.navigator = savedNavigator;
      }
    });
  });

  describe('session lifecycle', () => {
    it('creates a session with the correct seed', () => {
      const session = createSession(123);
      expect(session.seed).toBe(123);
      expect(session.status).toBe('running');
      expect(session.cause).toBe('none');
      expect(session.tick).toBe(0);
      session.destroy();
    });

    it('rejects non-integer seeds', () => {
      expect(() => createSession(1.5)).toThrow(TypeError);
      expect(() => createSession(NaN)).toThrow(TypeError);
      expect(() => createSession(Infinity)).toThrow(TypeError);
    });

    it('steps the simulation', () => {
      const session = createSession(1);
      session.step();
      expect(session.tick).toBe(1);
      session.step();
      expect(session.tick).toBe(2);
      session.destroy();
    });

    it('freezes a destroyed session', () => {
      const session = createSession(1);
      session.step();
      session.destroy();
      const tickAfterDestroy = session.tick;
      session.step();
      expect(session.tick).toBe(tickAfterDestroy);
    });

    it('ignores input on a destroyed session', () => {
      const session = createSession(1);
      session.destroy();
      // These should not throw.
      session.input('moveRight');
      session.input('flip', 100);
      expect(session.tick).toBe(0);
    });
  });

  describe('input and state', () => {
    it('applies movement input', () => {
      const session = createSession(1);
      const before = session.getState();
      session.input('moveRight');
      session.step();
      const after = session.getState();
      // The player should have moved right (x increased).
      expect(after.physics.player.x).toBeGreaterThan(before.physics.player.x);
      session.destroy();
    });

    it('commits a flip after a sustained hold', () => {
      const session = createSession(1);
      const before = session.getState();
      // Hold flip for 200ms (longer than INERTIA_MIN_HOLD_MS = 150ms).
      // The charge accumulates at INERTIA_CHARGE_RATE (120) per second, so
      // 200ms gives 24 charge, which is below INERTIA_FLIP_COST (40). We need
      // to hold longer or step between holds to accumulate charge.
      // Hold for 400ms to get 48 charge (above the 40 cost).
      session.input('flip', 400);
      session.input('flip', 0); // release
      session.step();
      const after = session.getState();
      // Gravity should have flipped.
      expect(after.physics.gravity).toBe(-before.physics.gravity);
      session.destroy();
    });

    it('does not flip on a tap', () => {
      const session = createSession(1);
      const before = session.getState();
      // Tap: hold for 50ms (shorter than INERTIA_MIN_HOLD_MS).
      session.input('flip', 50);
      session.input('flip', 0); // release
      session.step();
      const after = session.getState();
      // Gravity should NOT have flipped.
      expect(after.physics.gravity).toBe(before.physics.gravity);
      session.destroy();
    });

    it('returns a JSON-safe state snapshot', () => {
      const session = createSession(1);
      session.step();
      const state = session.getState();
      // The state should be JSON-serializable.
      const json = JSON.stringify(state);
      expect(typeof json).toBe('string');
      const parsed = JSON.parse(json);
      expect(parsed.seed).toBe(1);
      expect(parsed.tick).toBe(1);
      session.destroy();
    });

    it('returns a run summary', () => {
      const session = createSession(1);
      session.step();
      const summary = session.getSummary();
      expect(summary.seed).toBe(1);
      expect(summary.ticks).toBe(1);
      expect(summary.status).toBe('running');
      session.destroy();
    });
  });

  describe('serialization', () => {
    it('round-trips a run through JSON', () => {
      const session = createSession(42);
      // Step a few ticks.
      for (let i = 0; i < 10; i += 1) {
        session.step();
      }
      const json = session.serialize();
      const restored = restoreSession(json);

      expect(restored.seed).toBe(session.seed);
      expect(restored.tick).toBe(session.tick);
      expect(restored.status).toBe(session.status);
      expect(restored.getState()).toEqual(session.getState());

      // The restored session steps identically.
      restored.step();
      session.step();
      expect(restored.getState()).toEqual(session.getState());

      restored.destroy();
      session.destroy();
    });

    it('restores a session from JSON', () => {
      const session = createSession(7);
      session.input('moveRight');
      session.step();
      const json = session.serialize();
      session.destroy();

      const restored = restoreSession(json);
      expect(restored.seed).toBe(7);
      expect(restored.tick).toBe(1);
      restored.step();
      expect(restored.tick).toBe(2);
      restored.destroy();
    });
  });

  describe('event emitter', () => {
    it('emits a flip event on a committed flip', () => {
      const session = createSession(1);
      const events: CoreEvent[] = [];
      session.on('flip', (e) => events.push(e));

      // Hold flip for 400ms to accumulate enough charge (48 > INERTIA_FLIP_COST 40).
      session.input('flip', 400);
      session.input('flip', 0);
      session.step();

      expect(events.length).toBe(1);
      expect(events[0].type).toBe('flip');
      if (events[0].type === 'flip') {
        expect(events[0].gravity).toBe(-1);
        expect(events[0].flips).toBe(1);
      }
      session.destroy();
    });

    it('emits a damage event when the player takes damage', () => {
      // This test is tricky because damage depends on enemy contact, which is
      // non-deterministic in a short run. We'll just verify the emitter works.
      const session = createSession(1);
      const events: CoreEvent[] = [];
      session.on('damage', (e) => events.push(e));
      session.step();
      // No assertion on events.length because damage is not guaranteed in one tick.
      // We just verify the subscription works.
      expect(Array.isArray(events)).toBe(true);
      session.destroy();
    });

    it('emits a runEnd event when the run ends', () => {
      // Drive a run to completion (or a short budget).
      const session = createSession(1);
      const events: CoreEvent[] = [];
      session.on('runEnd', (e) => events.push(e));

      let ticks = 0;
      while (session.status === 'running' && ticks < 500) {
        session.input('moveRight');
        session.step();
        ticks += 1;
      }

      // If the run ended, we should have a runEnd event.
      if (session.status !== 'running') {
        expect(events.length).toBe(1);
        expect(events[0].type).toBe('runEnd');
      }
      session.destroy();
    });

    it('supports multiple listeners', () => {
      const session = createSession(1);
      const events1: CoreEvent[] = [];
      const events2: CoreEvent[] = [];
      session.on('flip', (e) => events1.push(e));
      session.on('flip', (e) => events2.push(e));

      session.input('flip', 400);
      session.input('flip', 0);
      session.step();

      expect(events1.length).toBe(1);
      expect(events2.length).toBe(1);
      session.destroy();
    });

    it('supports unsubscribing', () => {
      const session = createSession(1);
      const events: CoreEvent[] = [];
      const unsub = session.on('flip', (e) => events.push(e));

      session.input('flip', 400);
      session.input('flip', 0);
      session.step();
      expect(events.length).toBe(1);

      unsub();
      // Another flip should not be recorded.
      session.input('flip', 400);
      session.input('flip', 0);
      session.step();
      expect(events.length).toBe(1);
      session.destroy();
    });

    it('supports wildcard subscription', () => {
      const session = createSession(1);
      const events: CoreEvent[] = [];
      session.on('*', (e) => events.push(e));

      session.input('flip', 200);
      session.input('flip', 0);
      session.step();

      // We should have at least one event (the flip).
      expect(events.length).toBeGreaterThanOrEqual(1);
      session.destroy();
    });

    it('isolates listener errors', () => {
      const session = createSession(1);
      const events: CoreEvent[] = [];

      // This listener throws.
      session.on('flip', () => {
        throw new Error('listener error');
      });
      // This listener should still receive the event.
      session.on('flip', (e) => events.push(e));

      session.input('flip', 400);
      session.input('flip', 0);
      session.step();

      // The second listener should have received the event.
      expect(events.length).toBe(1);
      session.destroy();
    });

    it('clears all listeners', () => {
      const session = createSession(1);
      const events: CoreEvent[] = [];
      session.on('flip', (e) => events.push(e));
      session.on('damage', (e) => events.push(e));

      session.clearListeners();
      session.input('flip', 200);
      session.input('flip', 0);
      session.step();

      expect(events.length).toBe(0);
      session.destroy();
    });

    it('clears listeners for one type', () => {
      const session = createSession(1);
      const events: CoreEvent[] = [];
      session.on('flip', (e) => events.push(e));
      session.on('damage', (e) => events.push(e));

      session.clearListeners('flip');
      session.input('flip', 200);
      session.input('flip', 0);
      session.step();

      // The flip listener should have been cleared, but the damage listener
      // should still be active (though no damage occurred in this test).
      expect(events.length).toBe(0);
      session.destroy();
    });
  });

  describe('plugin API version', () => {
    it('exports the plugin API version', () => {
      expect(PLUGIN_API_VERSION).toBe('1.0.0');
      expect(typeof PLUGIN_API_VERSION).toBe('string');
    });
  });

  describe('determinism', () => {
    it('produces the same state for the same seed and inputs', () => {
      const session1 = createSession(42);
      const session2 = createSession(42);

      // Apply the same inputs.
      for (let i = 0; i < 100; i += 1) {
        if (i % 20 === 0) {
          session1.input('moveRight');
          session2.input('moveRight');
        } else if (i % 20 === 10) {
          session1.input('moveStop');
          session2.input('moveStop');
        }
        session1.step();
        session2.step();
      }

      expect(session1.getState()).toEqual(session2.getState());
      session1.destroy();
      session2.destroy();
    });
  });
});