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
  keyboardPitch: 0,
  keyboardRoll: 0,
  keyboardYaw: 0,
  throttleRate: 0,
  brake: 0,
});
const THROTTLE_RATE_PER_SECOND = 0.35;

// Held channels are sampled once per tick. Preserve distinct ignition presses
// across ticks, and coalesce absolute slider updates to their latest setpoint.
export class PhysicalInput {
  private held = released;
  private readonly keys = new Set<string>();
  private pitch = 0;
  private roll = 0;
  private yaw = 0;
  private pointerBrake = false;
  private fromKeys = false;

  key(code: string, down: boolean) {
    this.fromKeys = true;
    if (down) this.keys.add(code);
    else this.keys.delete(code);
  }
  brakeButton(down: boolean) {
    this.fromKeys = true;
    this.pointerBrake = down;
  }
  private sampleKeyboard(): PhysicalSample {
    const axis = (pos: string, neg: string) => Number(this.keys.has(pos)) - Number(this.keys.has(neg));
    const approach = (value: number, target: number) =>
      value + Math.max(-0.09, Math.min(0.09, target - value));
    this.pitch = approach(this.pitch, axis('KeyS', 'KeyW'));
    this.roll = approach(this.roll, axis('KeyD', 'KeyA'));
    this.yaw = approach(this.yaw, axis('KeyE', 'KeyQ'));
    return {
      keyboardPitch: this.pitch,
      keyboardRoll: this.roll,
      keyboardYaw: this.yaw,
      throttleRate: Math.sign(axis('KeyR', 'KeyF') + axis('ThrottleUpButton', 'ThrottleDownButton')) as
        | -1
        | 0
        | 1,
      brake: Number(this.pointerBrake || this.keys.has('KeyB')),
    };
  }
  private pendingToggles = 0;
  private pendingThrottle: number | undefined;

  hold(sample: PhysicalSample): void {
    if (![-1, 0, 1].includes(sample.throttleRate)) throw new RangeError('Expected throttle rate -1, 0 or 1');
    this.fromKeys = false;
    this.held = {
      keyboardPitch: clampControl(sample.keyboardPitch, -1),
      keyboardRoll: clampControl(sample.keyboardRoll, -1),
      keyboardYaw: clampControl(sample.keyboardYaw, -1),
      brake: clampControl(sample.brake),
      throttleRate: sample.throttleRate,
    };
  }

  enqueue(command: PhysicalCommand): void {
    if (command.type === 'setThrottle') this.pendingThrottle = clampControl(command.value);
    else this.pendingToggles++;
  }

  clearTransient(): void {
    this.held = released;
    this.keys.clear();
    this.pitch = 0;
    this.roll = 0;
    this.yaw = 0;
    this.pointerBrake = false;
    this.fromKeys = false;
    this.pendingToggles = 0;
    this.pendingThrottle = undefined;
  }

  next(tick: number, previousThrottle: number): ControlFrame {
    const {
      keyboardPitch: pitch,
      keyboardRoll: roll,
      keyboardYaw: yaw,
      brake,
      throttleRate,
    } = this.fromKeys ? this.sampleKeyboard() : this.held;
    const throttle = clampControl(
      (this.pendingThrottle ?? previousThrottle) + throttleRate * THROTTLE_RATE_PER_SECOND * STEP_SECONDS,
    );
    const engineToggle = this.pendingToggles > 0;
    if (engineToggle) this.pendingToggles--;
    this.pendingThrottle = undefined;
    return {
      tick,
      direction: { pitch, roll, yaw, steering: yaw || roll },
      mode: 'keyboard',
      brake,
      throttle,
      engineToggle,
    };
  }
}
