import { YokeFilter, type Axes } from './yoke';

const zero = { roll: 0, pitch: 0 };

// Wall-clock authority. Only acquisition timestamps from the current camera session enter here.
export class FlightTracking {
  private filter = new YokeFilter();
  private lastSample = -Infinity;
  private lastValid = -Infinity;
  private losing = false;
  private held: Axes = zero;
  private lastGood: Axes = zero;
  private similarSince = Infinity;
  private lastRaw: Axes | null = null;
  active = false;

  constructor(private readonly centerPitch?: () => void) {}

  private readonly takePitchReference = () => {
    this.centerPitch?.();
    if (this.lastRaw) this.lastRaw = { roll: this.lastRaw.roll, pitch: 0 };
  };

  paused() {
    this.active = false;
    this.lastValid = this.lastSample = -Infinity;
    this.losing = false;
    this.held = zero;
    this.lastRaw = null;
    this.similarSince = Infinity;
    this.lastGood = zero;
    this.filter = new YokeFilter();
  }
  resume(now: number) {
    if (this.active) return;
    this.active = true;
    // Only a frame captured after the pilot starts can establish the new pitch reference.
    this.lastSample = now;
  }
  private lose() {
    if (this.losing) return;
    this.losing = true;
    this.similarSince = Infinity;
    this.filter = new YokeFilter();
  }
  sample(raw: Axes | null, stamp: number) {
    if (!Number.isFinite(stamp) || stamp <= this.lastSample) return;
    if (raw && (!Number.isFinite(raw.roll) || !Number.isFinite(raw.pitch))) raw = null;
    if (!this.active) return;
    if (this.lastValid === -Infinity) {
      this.lastSample = stamp;
      this.lastRaw = raw;
      if (raw) {
        this.takePitchReference();
        this.lastGood = this.lastRaw!;
        this.lastValid = stamp;
        this.filter.resumeFrom(zero, stamp);
      }
      return;
    }
    if (stamp - this.lastValid > 120 || !raw) this.lose();
    // Brief occlusion at a known pose can rejoin without moving the yoke back to center.
    const age = stamp - this.lastValid;
    if (stamp - this.lastSample > 120) this.similarSince = Infinity;
    if (
      this.losing &&
      raw &&
      age < 500 &&
      (age < 350 || this.similarSince !== Infinity) &&
      Math.max(Math.abs(raw.roll - this.lastGood.roll), Math.abs(raw.pitch - this.lastGood.pitch)) <= 0.18
    ) {
      this.similarSince = Math.min(this.similarSince, stamp);
      if (stamp - this.similarSince >= 100) {
        const gain = Math.min(1, Math.max(0, (350 - age) / 230));
        this.filter.resumeFrom(
          { roll: this.held.roll * gain, pitch: this.held.pitch * gain },
          this.lastSample,
        );
      }
    } else this.similarSince = Infinity;
    this.lastRaw = raw;
    this.lastSample = stamp;
    const value = this.filter.update(raw, stamp, this.takePitchReference);
    if (!raw || this.filter.state !== 'ENGAGED') return;
    this.held = value;
    this.lastGood = this.lastRaw!;
    this.lastValid = stamp;
    this.losing = false;
  }
  poll(now: number) {
    if (!this.active) return { ...zero, gain: 0, state: 'READY', stamp: -Infinity };
    if (this.lastValid === -Infinity) return { ...zero, gain: 0, state: 'AWAITING_FIRST_HAND', stamp: -Infinity };
    const age = now - this.lastValid;
    // Rendering may run just before the next worker reply. Fade on wall time;
    // decide whether acquisition continuity actually broke when that sample arrives.
    const grace = this.losing || age > 120;
    const gain = Math.min(1, Math.max(0, (350 - age) / 230));
    return {
      roll: gain ? this.held.roll * gain : 0,
      pitch: gain ? this.held.pitch * gain : 0,
      gain,
      state: gain === 0 ? 'WAITING_FOR_HAND' : grace ? 'GRACE' : 'ENGAGED',
      stamp: grace ? -Infinity : this.lastValid,
    };
  }
}
