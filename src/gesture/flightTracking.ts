import { YokeFilter, type Axes } from './yoke';

export class FlightTracking {
  private filter = new YokeFilter();
  private startedAt = Infinity;

  get active() { return this.startedAt !== Infinity; }

  paused() {
    this.startedAt = Infinity;
    this.filter = new YokeFilter();
  }
  resume(now: number) {
    if (!this.active && Number.isFinite(now)) this.startedAt = now;
  }
  sample(raw: Axes | null, stamp: number) {
    if (stamp > this.startedAt) this.filter.update(raw, stamp);
  }
  poll(now: number) {
    if (!this.active) return { roll: 0, pitch: 0, rollLevel: 0, pitchLevel: 0, gain: 0, state: 'READY', stamp: -Infinity };
    return this.filter.poll(now);
  }
}
