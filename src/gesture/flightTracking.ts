import { YokeFilter, type Axes } from './yoke';

const zero = { roll: 0, pitch: 0 };
const magnitude = (value: Axes) => Math.max(Math.abs(value.roll), Math.abs(value.pitch));

// Wall-clock authority. Only acquisition timestamps from the current camera session enter here.
export class FlightTracking {
  private filter = new YokeFilter();
  private lastSample = -Infinity;
  private lastDual = -Infinity;
  private count = 0;
  private adjusting = false;
  private losing = false;
  private stableSince = Infinity;
  private held: Axes = zero;
  private lastGood: Axes = zero;
  private similarSince = Infinity;
  private physicalAt = -Infinity;
  private lastRaw: Axes | null = null;
  active = false;

  paused() {
    this.active = false;
    this.lastDual = this.lastSample = -Infinity;
    this.count = 0;
    this.stableSince = Infinity;
    this.losing = this.adjusting = false;
    this.held = zero;
    this.lastRaw = null;
    this.similarSince = Infinity;
    this.physicalAt = -Infinity;
    this.lastGood = zero;
    this.filter = new YokeFilter();
  }
  ready(now: number) {
    return (
      !!this.lastRaw &&
      magnitude(this.lastRaw) <= 0.12 &&
      this.lastSample - this.stableSince >= 300 &&
      now - this.lastSample <= 120 &&
      now >= this.lastSample
    );
  }
  resume(now: number) {
    if (!this.ready(now)) return false;
    this.active = true;
    this.held = zero;
    this.filter.resumeFrom(zero, this.lastSample);
    this.lastDual = this.lastSample;
    return true;
  }
  private lose() {
    if (this.losing) return;
    this.losing = true;
    this.similarSince = Infinity;
    this.filter = new YokeFilter();
    this.stableSince = Infinity;
  }
  sample(raw: Axes | null, hands: number, stamp: number) {
    if (!Number.isFinite(stamp) || stamp <= this.lastSample) return;
    if (this.active && (stamp - this.lastDual > 120 || !raw)) this.lose();
    if (stamp - this.lastSample > 120) this.stableSince = Infinity;
    this.count = hands;
    if (hands !== 1 && !raw) {
      this.adjusting = false;
      this.physicalAt = -Infinity;
    }
    if (this.losing && hands === 1 && this.physicalAt >= this.lastDual && stamp - this.lastDual < 500)
      this.adjusting = true;
    // Brief occlusion at a known pose can rejoin without moving the yoke back to center.
    const age = stamp - this.lastDual;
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
    if (!raw || magnitude(raw) > 0.12) this.stableSince = Infinity;
    else this.stableSince = Math.min(this.stableSince, stamp);
    const value = this.filter.update(raw, stamp);
    if (!raw || this.filter.state !== 'ENGAGED') return;
    this.held = value;
    this.lastGood = raw;
    this.lastDual = stamp;
    this.losing = this.adjusting = false;
  }
  physical(now: number) {
    if (this.active) this.physicalAt = now;
    if (
      this.active &&
      this.losing &&
      this.count === 1 &&
      now - this.lastSample <= 120 &&
      now - this.lastDual < 500
    )
      this.adjusting = true;
  }
  poll(now: number) {
    if (!this.active) return { ...zero, gain: 0, pause: false, state: 'READY', stamp: -Infinity };
    const age = now - this.lastDual;
    // Rendering may run just before the next worker reply. Fade on wall time;
    // decide whether acquisition continuity actually broke when that sample arrives.
    const grace = this.losing || age > 120;
    const adjustment = this.adjusting && now - this.lastSample <= 120 && (this.count === 1 || !!this.lastRaw);
    const pause = age >= (adjustment ? 3000 : 500);
    const gain = pause ? 0 : Math.min(1, Math.max(0, (350 - age) / 230));
    return {
      roll: gain ? this.held.roll * gain : 0,
      pitch: gain ? this.held.pitch * gain : 0,
      gain,
      pause,
      state: pause ? 'TRACKING_PAUSED' : adjustment ? 'ADJUSTING' : grace ? 'GRACE' : 'ENGAGED',
      stamp: grace ? -Infinity : this.lastDual,
    };
  }
}
