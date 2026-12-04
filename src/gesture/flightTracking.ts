import { hasNeutralTilt, YokeFilter, type Axes } from './yoke';

const zero = { roll: 0, pitch: 0 };

// Wall-clock authority. Only acquisition timestamps from the current camera session enter here.
export class FlightTracking {
  private filter = new YokeFilter();
  private lastSample = -Infinity;
  private lastValid = -Infinity;
  private losing = false;
  private stableSince = Infinity;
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
    this.stableSince = Infinity;
    this.losing = false;
    this.held = zero;
    this.lastRaw = null;
    this.similarSince = Infinity;
    this.lastGood = zero;
    this.filter = new YokeFilter();
  }
  ready(now: number) {
    return (
      !!this.lastRaw &&
      hasNeutralTilt(this.lastRaw) &&
      this.lastSample - this.stableSince >= 300 &&
      now - this.lastSample <= 120 &&
      now >= this.lastSample
    );
  }
  resume(now: number) {
    if (this.active || !this.ready(now)) return false;
    this.takePitchReference();
    this.lastGood = this.lastRaw!;
    this.active = true;
    this.held = zero;
    this.filter.resumeFrom(zero, this.lastSample);
    this.lastValid = this.lastSample;
    return true;
  }
  private lose() {
    if (this.losing) return;
    this.losing = true;
    this.similarSince = Infinity;
    this.filter = new YokeFilter();
    this.stableSince = Infinity;
  }
  sample(raw: Axes | null, stamp: number) {
    if (!Number.isFinite(stamp) || stamp <= this.lastSample) return;
    if (raw && (!Number.isFinite(raw.roll) || !Number.isFinite(raw.pitch))) raw = null;
    if (this.active && (stamp - this.lastValid > 120 || !raw)) this.lose();
    if (stamp - this.lastSample > 120) this.stableSince = Infinity;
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
    if (!raw || !hasNeutralTilt(raw)) this.stableSince = Infinity;
    else this.stableSince = Math.min(this.stableSince, stamp);
    if (!this.active) return;
    const value = this.filter.update(raw, stamp, this.takePitchReference);
    if (!raw || this.filter.state !== 'ENGAGED') return;
    this.held = value;
    this.lastGood = this.lastRaw!;
    this.lastValid = stamp;
    this.losing = false;
  }
  poll(now: number) {
    if (!this.active) return { ...zero, gain: 0, pause: false, state: 'READY', stamp: -Infinity };
    const age = now - this.lastValid;
    // Rendering may run just before the next worker reply. Fade on wall time;
    // decide whether acquisition continuity actually broke when that sample arrives.
    const grace = this.losing || age > 120;
    const pause = age >= 500;
    const gain = pause ? 0 : Math.min(1, Math.max(0, (350 - age) / 230));
    return {
      roll: gain ? this.held.roll * gain : 0,
      pitch: gain ? this.held.pitch * gain : 0,
      gain,
      pause,
      state: pause ? 'TRACKING_PAUSED' : grace ? 'GRACE' : 'ENGAGED',
      stamp: grace ? -Infinity : this.lastValid,
    };
  }
}
