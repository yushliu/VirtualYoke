// Fixed-size histograms of non-camera timings, in tenths of a millisecond.
class Distribution {
  private bins = new Uint32Array(10001);
  count = 0;
  max = 0;
  add(ms: number) {
    if (!Number.isFinite(ms) || ms < 0) return;
    this.bins[Math.min(10000, Math.round(ms * 10))]!++;
    this.count++;
    this.max = Math.max(this.max, ms);
  }
  percentile(q: number) {
    if (!this.count) return null;
    const rank = Math.ceil(this.count * q);
    let n = 0;
    for (const [i, count] of this.bins.entries()) {
      n += count;
      if (n >= rank) return i === 10000 ? this.max : i / 10;
    }
    return null;
  }
}
export interface Resources {
  chunks: number;
  tiles: number;
  geometries: number;
  textures: number;
  audioNodes: number;
  workers: number;
  tracks: number;
  inFlight: number;
}
interface FlightSample {
  running: boolean;
  airborne: boolean;
  ai: boolean;
  tracking: boolean;
  steps: number;
  debt: number;
  dropped: number;
  stale: number;
}
export class FlightPerformance {
  private frameTimes = new Distribution();
  private latency = new Distribution();
  private accepted = new Uint16Array(900);
  private trackingMs = new Float64Array(900);
  private actions: { elapsedS: number; action: string }[] = [];
  private prev = 0;
  private lastResources: Resources | undefined;
  private peak: Resources | undefined;
  private minutes: { second: number; resources: Resources }[] = [];
  private lastStamp = -Infinity;
  private runningMs = 0;
  private trackedMs = 0;
  private airborneMs = 0;
  private aiMs = 0;
  private steps = 0;
  private debt = 0;
  private invalid = 0;
  private dropped = 0;
  private stale = 0;
  private valid = 0;
  private stalls = 0;
  private latest = 0;
  readonly started: number;
  constructor(now: number) {
    this.started = now;
  }
  get measuredMs() {
    return Math.max(0, this.latest - this.started - 30000);
  }
  event(now: number, action: string) {
    if (this.actions.length < 1000) this.actions.push({ elapsedS: (now - this.started) / 1000, action });
  }
  pause() {
    this.prev = 0;
  }
  sample(valid: boolean, now: number, engaged: boolean) {
    if (now < this.started + 30000) return;
    if (valid) {
      this.valid++;
      const index = Math.floor((now - this.started - 30000) / 1000);
      if (engaged && index < this.accepted.length) this.accepted[index]!++;
    } else this.invalid++;
  }
  applied(stamp: number, now: number) {
    if (
      now >= this.started + 30000 &&
      Number.isFinite(stamp) &&
      stamp > this.lastStamp &&
      stamp >= this.started + 30000
    ) {
      this.latency.add(now - stamp);
      this.lastStamp = stamp;
    }
  }
  frame(now: number, state: FlightSample, resources: Resources) {
    const { running, airborne, ai, tracking, steps, debt, dropped, stale } = state;
    this.latest = now;
    if (now < this.started + 30000) return;
    const dt = this.prev ? now - this.prev : 0;
    if (running && dt > 0) {
      this.frameTimes.add(dt);
      if (dt > 100) this.stalls++;
      this.runningMs += dt;
      if (airborne) this.airborneMs += dt;
      if (ai) this.aiMs += dt;
      if (tracking) {
        this.trackedMs += dt;
        const start = this.prev - this.started - 30000,
          end = now - this.started - 30000;
        for (let i = Math.floor(start / 1000); i <= Math.floor(end / 1000) && i < this.trackingMs.length; i++)
          this.trackingMs[i]! += Math.min(end, (i + 1) * 1000) - Math.max(start, i * 1000);
      }
    }
    this.prev = running ? now : 0;
    this.steps += steps;
    this.debt += debt;
    this.dropped += dropped;
    this.stale += stale;
    const second = Math.floor(this.measuredMs / 1000);
    this.lastResources = resources;
    this.peak ??= { ...resources };
    for (const k of Object.keys(resources) as (keyof Resources)[])
      this.peak[k] = Math.max(this.peak[k], resources[k]);
    if (this.minutes.length <= Math.floor(second / 60)) this.minutes.push({ second, resources });
  }
  report() {
    const rates = Array.from(this.trackingMs)
      .flatMap((ms, i) => (ms >= 500 ? [(this.accepted[i]! * 1000) / ms] : []))
      .sort((a, b) => a - b);
    const median = this.frameTimes.percentile(0.5),
      slow = this.frameTimes.percentile(0.99);
    return {
      warmupS: 30,
      wallMeasuredS: this.measuredMs / 1000,
      activeSimS: this.runningMs / 1000,
      airborneS: this.airborneMs / 1000,
      aiFlightS: this.aiMs / 1000,
      trackingS: this.trackedMs / 1000,
      frames: this.frameTimes.count,
      medianFps: median ? 1000 / median : null,
      onePercentLowFps: slow ? 1000 / slow : null,
      maxFrameMs: this.frameTimes.max,
      framesAbove100ms: this.stalls,
      physicsTicks: this.steps,
      simulatedS: this.steps / 60,
      droppedDebtMs: this.debt,
      valid: this.valid,
      invalid: this.invalid,
      dropped: this.dropped,
      stale: this.stale,
      events: this.actions,
      rateWindowsAtLeastHalfTracked: rates.length,
      invalidFraction: this.valid + this.invalid ? this.invalid / (this.valid + this.invalid) : null,
      trackingCoverage: this.aiMs ? this.trackedMs / this.aiMs : null,
      freshHzMedian: rates.length
        ? (rates[Math.floor((rates.length - 1) / 2)]! + rates[Math.floor(rates.length / 2)]!) / 2
        : null,
      acquisitionToPhysicsMs: {
        count: this.latency.count,
        p50: this.latency.percentile(0.5),
        p95: this.latency.percentile(0.95),
      },
      resources: { peak: this.peak, last: this.lastResources, minutes: this.minutes },
    };
  }
}
