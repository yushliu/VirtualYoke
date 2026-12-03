import { clampControl, type ControlFrame } from '../core/controls';
import { STEP_SECONDS } from '../core/units';

export interface PhysicalSample {
  readonly keyboardPitch: number;
  readonly keyboardRoll: number;
  readonly keyboardYaw: number;
  readonly throttleRate: -1 | 0 | 1;
  readonly brake: number;
}

export type PhysicalCommand = { type: 'setThrottle'; value: number } | { type: 'toggleEngine' };

const released: PhysicalSample = Object.freeze({
  keyboardPitch: 0, keyboardRoll: 0, keyboardYaw: 0, throttleRate: 0, brake: 0,
});
const THROTTLE_RATE_PER_SECOND = 0.35;

// Held channels are sampled once per tick. Preserve distinct ignition presses
// across ticks, and coalesce absolute slider updates to their latest setpoint.
export class PhysicalInput {
  private held = released;
  private pendingToggles = 0;
  private pendingThrottle: number | undefined;

  hold(sample: PhysicalSample): void {
    if (![-1, 0, 1].includes(sample.throttleRate)) throw new RangeError('Expected throttle rate -1, 0 or 1');
    this.held = {
      keyboardPitch: clampControl(sample.keyboardPitch, -1),
      keyboardRoll: clampControl(sample.keyboardRoll, -1),
      keyboardYaw: clampControl(sample.keyboardYaw, -1),
      brake: clampControl(sample.brake), throttleRate: sample.throttleRate,
    };
  }

  enqueue(command: PhysicalCommand): void {
    if (command.type === 'setThrottle') this.pendingThrottle = clampControl(command.value);
    else this.pendingToggles++;
  }

  clearTransient(): void {
    this.held = released;
    this.pendingToggles = 0;
    this.pendingThrottle = undefined;
  }

  next(tick: number, previousThrottle: number): ControlFrame {
    const { keyboardPitch: pitch, keyboardRoll: roll, keyboardYaw: yaw, brake, throttleRate } = this.held;
    const throttle = clampControl((this.pendingThrottle ?? previousThrottle) +
      throttleRate * THROTTLE_RATE_PER_SECOND * STEP_SECONDS);
    const engineToggle = this.pendingToggles > 0;
    if (engineToggle) this.pendingToggles--;
    this.pendingThrottle = undefined;
    return {
      tick, direction: { pitch, roll, yaw, steering: yaw || roll },
      mode: 'keyboard', brake, throttle, engineToggle,
    };
  }
}
