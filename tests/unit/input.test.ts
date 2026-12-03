import { expect, it } from 'vitest';
import { EventQueue } from '../../src/app/events';
import { PhysicalInput } from '../../src/input/controls';
import type { SimEvent } from '../../src/simulation/flight';

it('samples throttle and held axes at tick boundaries and consumes each physical ignition edge once', () => {
  const input = new PhysicalInput();
  input.hold({ keyboardPitch: 2, keyboardRoll: -2, keyboardYaw: 0.3, brake: 2, throttleRate: 1 });
  input.enqueue({ type: 'toggleEngine' });
  input.enqueue({ type: 'setThrottle', value: 0.8 });
  input.enqueue({ type: 'setThrottle', value: 0.4 });
  input.enqueue({ type: 'toggleEngine' });
  const first = input.next(1, 0);
  expect(first.direction).toEqual({ pitch: 1, roll: -1, yaw: 0.3, steering: 0.3 });
  expect(first.brake).toBe(1);
  expect(first.throttle).toBeCloseTo(0.4 + 0.35 / 60);
  expect([first.engineToggle, input.next(2, first.throttle).engineToggle, input.next(3, 0).engineToggle])
    .toEqual([true, true, false]);
  input.enqueue({ type: 'toggleEngine' });
  input.clearTransient();
  expect(input.next(4, 0.6)).toMatchObject({ throttle: 0.6, brake: 0, engineToggle: false, direction: { pitch: 0 } });
});

it('rejects non-finite setpoints and keeps the latest valid input', () => {
  const input = new PhysicalInput();
  input.enqueue({ type: 'setThrottle', value: 2 });
  expect(() => input.enqueue({ type: 'setThrottle', value: NaN })).toThrow();
  expect(() => input.hold({
    keyboardPitch: 0, keyboardRoll: 0, keyboardYaw: 0, brake: 0, throttleRate: NaN as 0,
  })).toThrow();
  expect(input.next(1, 0).throttle).toBe(1);
});

it('preserves FIFO order, rejects overflow atomically and drains each event once', () => {
  const queue = new EventQueue(2);
  const events: SimEvent[] = [1, 2].map(tick => ({ type: 'EngineToggleRequested', tick, id: tick + ':0' }));
  queue.append(events);
  expect(() => queue.append(events)).toThrow();
  expect(queue.drain()).toEqual(events);
  expect(queue.drain()).toEqual([]);
});
