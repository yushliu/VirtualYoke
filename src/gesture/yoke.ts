export function quantile(values: number[], q: number) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b),
    index = q * (sorted.length - 1),
    i = Math.floor(index);
  return sorted[i]! + (sorted[Math.ceil(index)]! - sorted[i]!) * (index - i);
}
export const median = (values: number[]) => quantile(values, 0.5);
// Blend the winsorized mean and central span midpoint to suppress outliers and uneven sampling of wobble.
function center(values: number[]) {
  const low = quantile(values, 0.2), high = quantile(values, 0.8);
  const mean = values.reduce((sum, v) => sum + Math.min(high, Math.max(low, v)), 0) / values.length;
  return (2 * mean + low + high) / 4;
}
export interface Pose {
  theta: number;
  distance: number;
  scaleL: number;
  scaleR: number;
  shapeL: number;
  shapeR: number;
  confidence: number;
}
export interface Axes {
  roll: number;
  pitch: number;
}
export const steps = ['neutral', 'pull', 'push', 'left', 'right'] as const;
type Step = (typeof steps)[number];
export interface Profile {
  version: 1;
  neutral: Pose;
  depthDeadband?: number;
  rollDeadband?: number;
  depthNoise?: number;
  rollNoise?: number;
  pull: number;
  push: number;
  left: number;
  right: number;
}

const clamp = (x: number) => Math.min(1, Math.max(-1, x));
function meanLogScale(n: Pose, p: Pose) {
  return (Math.log(p.scaleL / n.scaleL) + Math.log(p.scaleR / n.scaleR)) / 2;
}
function relative(n: Pose, p: Pose) {
  const l = Math.log(p.scaleL / n.scaleL),
    r = Math.log(p.scaleR / n.scaleR),
    z = (l + r) / 2;
  const mismatch = Math.max(
    Math.abs(l - r) / 0.28,
    Math.abs(Math.log(p.distance / n.distance) - z) / 0.32,
    Math.abs(Math.log(p.shapeL / n.shapeL)) / 0.45,
    Math.abs(Math.log(p.shapeR / n.shapeR)) / 0.45,
  );
  const angle = p.theta - n.theta;
  // A single changing palm can look like a full pitch command on a short calibration range.
  const sign = Math.sign(z);
  const sharedDepth = sign * Math.min(Math.abs(z), 3 * Math.max(0, Math.min(sign * l, sign * r)));
  return {
    z,
    sharedDepth,
    angle: Math.atan2(Math.sin(angle), Math.cos(angle)),
    quality: Math.max(0, 1 - mismatch),
  };
}
function normalizedAxis(value: number, range: number, deadband: number) {
  if (Math.abs(value) <= deadband || range <= deadband) return 0;
  return clamp((-Math.sign(value) * (Math.abs(value) - deadband)) / (range - deadband));
}
function mappedAxes(profile: Profile, angle: number, sharedDepth: number) {
  const pitchRange = Math.abs(sharedDepth > 0 ? profile.push : profile.pull);
  const rollRange = Math.abs(angle > 0 ? profile.left : profile.right);
  return {
    roll: normalizedAxis(angle, rollRange, profile.rollDeadband ?? 0),
    pitch: normalizedAxis(sharedDepth, pitchRange, profile.depthDeadband ?? 0),
  };
}

export function axes(profile: Profile, p: Pose) {
  const { angle, z, sharedDepth, quality } = relative(profile.neutral, p);
  if (!(quality > 0)) return null;
  return { ...mappedAxes(profile, angle, sharedDepth), quality, zProxy: z };
}

// Estimate motion in camera units, before a short calibration range can amplify and clip it.
export class YokeSignal {
  private samples: { t: number; depth: number; angle: number }[] = [];
  private profile: Profile | undefined;
  private last = -Infinity;
  private depth = 0;
  private angle = 0;

  update(profile: Profile | undefined, pose: Pose | null, t: number) {
    if (!Number.isFinite(t) || t <= this.last) return null;
    const dt = Math.min(120, t - this.last);
    const measurement = profile && pose ? relative(profile.neutral, pose) : null;
    if (profile !== this.profile || t - this.last > 120 || !measurement || !(measurement.quality > 0)) {
      this.samples = [];
      this.depth = this.angle = 0;
    }
    this.last = t;
    this.profile = profile;
    if (!profile || !measurement || !(measurement.quality > 0)) return null;
    this.samples.push({ t, depth: measurement.sharedDepth, angle: measurement.angle });
    while (this.samples[0]!.t < t - 700) this.samples.shift();
    const estimate = (key: 'angle' | 'depth', held: number, floor: number, noiseAtRest: number) => {
      const values = this.samples.map((s) => s[key]);
      const recent = values.slice(-3), fast = center(recent);
      if (values.length < 3) return fast;
      const differences = values.slice(1).map((v, i) => Math.abs(v - values[i]!));
      const radius = (quantile(values, 0.9) - quantile(values, 0.1)) / 2;
      const noise = Math.max(floor, noiseAtRest, Math.min(radius, 1.4 * median(differences)));
      const sign = Math.sign(fast - held);
      const settled = Math.max(...recent) - Math.min(...recent) <= floor;
      const clearMove = recent.every((v) => sign * (v - held) > 1.4 * noise);
      if (settled) return fast;
      // Alternating errors can cancel within each pair even when individual frames are far apart.
      if (values.length >= 6) {
        const tail = values.slice(-6);
        const pairs = [0, 2, 4].map((i) => (tail[i]! + tail[i + 1]!) / 2);
        const direction = Math.sign(tail[0]! - tail[1]!);
        const alternates = [0, 2, 4].every((i) => direction * (tail[i]! - tail[i + 1]!) > noise);
        if (alternates && Math.max(...pairs) - Math.min(...pairs) <= Math.max(floor, noise * 0.16)) {
          const level = center(pairs);
          if (Math.abs(level) <= 0.40 * noise) return 0;
          if (Math.abs(level - held) > Math.max(floor, 0.3 * noise)) return level;
          return held;
        }
      }
      if (clearMove) return fast - sign * 0.45 * noise;
      const position = (quantile(values, 0.1) + quantile(values, 0.9)) / 2;
      if (Math.abs(position) <= 0.65 * noise && Math.abs(held) <= floor) return 0;
      if (Math.abs(position) <= 0.35 * noise && Math.abs(held) <= 0.40 * noise) return 0;
      const older = values.slice(0, -3);
      const consistent = older.length >= 3 &&
        Math.min(sign * (center(older) - held), sign * (fast - held)) > 0.65 * noise;
      const error = position - held;
      if (Math.abs(error) <= Math.max(floor, 0.20 * noise)) return held;
      // Ambiguous variation refines the held estimate slowly. Consistent displacement above takes the fast path.
      return held + error * (1 - Math.exp(-dt / (consistent ? 110 : 380)));
    };
    this.depth = estimate('depth', this.depth, 0.003, profile.depthNoise ?? 0);
    this.angle = estimate('angle', this.angle, 0.006, profile.rollNoise ?? 0);
    return { ...mappedAxes(profile, this.angle, this.depth), quality: measurement.quality, zProxy: this.depth };
  }
}

export class Calibration {
  private samples: { pose: Pose; t: number }[] = [];
  private last = -Infinity;
  private lastValid = -Infinity;
  private neutral: Pose | undefined;
  private depthDeadband = 0.01;
  private depthNoise = 0;
  private rollNoise = 0;
  private minDepthChange = 0.02;
  private rollDeadband = Math.PI / 120;
  private minTurnDegrees = 7;
  private limits = { pull: 0, push: 0, left: 0, right: 0 };
  private index = 0;
  private detail = '';
  private value = 0;
  profile: Profile | undefined;
  attempts: { step: Step; accepted: boolean; value: number; frames: number; reason: string }[] = [];
  collecting = false;
  message = '';
  get step() {
    return steps[this.index];
  }
  begin() {
    this.samples = [];
    this.last = this.lastValid = -Infinity;
    this.value = 0;
    this.detail = '';
    this.collecting = !!this.step;
    this.message = '请保持动作';
  }

  private finish(reason: string) {
    const step = this.step;
    if (!step || !this.collecting) return;
    this.attempts.push({ step, accepted: !reason, value: this.value, frames: this.samples.length, reason });
    if (this.attempts.length > 100) this.attempts.shift();
    this.samples = [];
    this.collecting = false;
    this.message = reason || '已采集';
    if (reason) return;
    this.index++;
    if (!this.step)
      this.profile = {
        version: 1,
        neutral: this.neutral!,
        depthDeadband: this.depthDeadband,
        rollDeadband: this.rollDeadband,
        depthNoise: this.depthNoise,
        rollNoise: this.rollNoise,
        ...this.limits,
      };
  }

  timeout(reason = this.detail || '请让双手入镜并保持动作后重试') {
    this.finish(reason);
  }

  add(p: Pose | null, t: number, missingHint = '请让双手入镜并轻轻握住') {
    const step = this.step;
    if (!this.collecting || !step || !Number.isFinite(t) || t <= this.last) return;
    this.last = t;
    // Keep brief misses, but never join two holds separated by a long loss.
    if (t - this.lastValid > 500) {
      this.samples = [];
      this.value = 0;
      this.detail = '';
    }
    if (!p) {
      this.detail = missingHint;
      this.message = missingHint;
      return;
    }
    this.lastValid = t;
    this.samples.push({ pose: p, t });
    const isNeutral = step === 'neutral';
    const duration = isNeutral ? 800 : 300;
    const minFrames = isNeutral ? 8 : 4;
    // A rolling window lets the pilot settle or correct direction during the same attempt.
    const cutoff = t - (isNeutral ? 2000 : 1400);
    // Sparse detections may need more wall time to collect the ten samples used for noisy holds.
    while (this.samples.length > 10 && this.samples[0]!.t < cutoff) this.samples.shift();
    const elapsed = t - this.samples[0]!.t;
    const column = (k: keyof Pose) => this.samples.map((s) => s.pose[k]);
    const depth = step === 'pull' || step === 'push';
    const percentage = Math.round(this.minDepthChange * 100);
    let travel = '';
    if (depth) {
      const n = this.neutral!;
      const z = center(this.samples.map(({ pose }) => meanLogScale(n, pose)));
      const progress = 100 * Math.expm1(z) * (step === 'pull' ? -1 : 1);
      travel = (step === 'pull' ? '后拉' : '前推') + ' ' + progress.toFixed(1) + '%，目标 ' + percentage + '%';
    }
    if (step === 'left' || step === 'right') {
      const degrees = ((center(column('theta')) - this.neutral!.theta) * 180) / Math.PI;
      travel = (step === 'left' ? '左转 ' : '右转 ') + (step === 'left' ? degrees : -degrees).toFixed(0) +
        '°，目标 ' + this.minTurnDegrees + '°';
    }
    if (elapsed < duration || this.samples.length < minFrames) {
      const fraction = Math.min(elapsed / duration, this.samples.length / minFrames);
      const progress = Math.round(100 * fraction);
      this.message = [travel, '稳定采样 ' + progress + '%'].filter(Boolean).join(' · ');
      return;
    }
    const aggregate = { ...p };
    for (const k of Object.keys(p) as (keyof Pose)[]) aggregate[k] = center(column(k));
    const half = Math.floor(this.samples.length / 2);
    let noisy = false, drifting = false;
    for (const key of ['scaleL', 'scaleR', 'distance', 'theta'] as const) {
      const values = column(key), unit = key === 'theta' ? 1 : aggregate[key];
      const width = (quantile(values, 0.85) - quantile(values, 0.15)) / unit;
      const shift = Math.abs(center(values.slice(0, half)) - center(values.slice(half))) / unit;
      noisy ||= width > 0.075;
      drifting ||= width > 0.32 || shift > (key === 'theta' ? 0.09 : 0.065);
    }
    // With a noisy camera, wait for evidence on both sides of the held position.
    if (noisy && (this.samples.length < 10 || elapsed < (isNeutral ? 1100 : 700))) {
      this.message = [travel, '正在平滑抖动，保持当前姿势即可'].filter(Boolean).join(' · ');
      return;
    }
    let reason = drifting ? '动作中心还在移动，请在当前位置稍停' : '';
    if (isNeutral) {
      if (Math.abs(aggregate.theta) > Math.PI / 7) reason = '中立时请保持双手水平';
      if (!reason) {
        this.neutral = aggregate;
        const deviations = this.samples.map(({ pose }) => Math.abs(meanLogScale(aggregate, pose)));
        this.depthNoise = quantile(deviations, 0.9);
        this.depthDeadband = Math.max(0.01, 0.30 * this.depthNoise);
        this.minDepthChange = Math.max(2, Math.ceil(100 * Math.expm1(1.6 * this.depthDeadband))) / 100;
        const tilt = this.samples.map(({ pose }) => Math.abs(pose.theta - aggregate.theta));
        this.rollNoise = quantile(tilt, 0.9);
        this.rollDeadband = Math.max(Math.PI / 120, 0.30 * this.rollNoise);
        this.minTurnDegrees = Math.max(7, Math.ceil((1.6 * this.rollDeadband * 180) / Math.PI));
      }
    } else {
      const n = this.neutral!;
      const { z, angle, quality } = relative(n, aggregate);
      this.value = depth ? z : angle;
      if (!quality) reason = '让双掌朝向相近，两手一起移动';
      else if (depth) {
        const sign = step === 'pull' ? -1 : 1;
        // Estimate simultaneous motion per frame first. Independent one-hand excursions have zero shared depth.
        const paired = this.samples.map(({ pose }) => relative(n, pose).sharedDepth);
        const early = sign * center(paired.slice(0, half)), late = sign * center(paired.slice(half));
        const target = Math.log1p(sign * this.minDepthChange) * sign;
        if (Math.abs(angle) > 0.42) reason = '推拉时把双手放平一些';
        else if (sign * Math.expm1(z) + 1e-9 < this.minDepthChange)
          reason = step === 'pull' ? '请把双手再往胸前收一点，远离镜头' : '请把双手再往镜头推一点';
        else if (Math.min(early, late) < target * 0.65 || sign * center(paired) <= this.depthDeadband)
          reason = '请双手一起移动后稍停，让采样中心稳定';
        else if (!reason) this.limits[step] = center(paired);
      } else if (Math.abs(z) > 0.20 || ((step === 'left' ? angle : -angle) * 180) / Math.PI + 1e-8 < this.minTurnDegrees)
        reason = '保持前后位置，轻轻向' + (step === 'left' ? '左' : '右') + '转一点';
      if (!reason && !depth) this.limits[step] = angle;
    }
    if (reason) {
      this.detail = [travel, reason].filter(Boolean).join(' · ');
      this.message = this.detail;
    } else this.finish('');
  }
}

export class YokeFilter {
  private last = -Infinity;
  private stableSince: number | undefined;
  private lastValid = -Infinity;
  value: Axes = { roll: 0, pitch: 0 };
  state: 'ENGAGED' | 'REACQUIRE' | 'GRACE' = 'REACQUIRE';
  resumeFrom(value: Axes, timestamp: number) {
    this.value = { ...value };
    this.last = this.lastValid = timestamp;
    this.state = 'ENGAGED';
  }
  update(input: Axes | null, t: number): Axes {
    if (!Number.isFinite(t) || t <= this.last) return this.value;
    const dt = (t - this.last) / 1000;
    this.last = t;
    if (t - this.lastValid > 120) {
      this.state = 'REACQUIRE';
      this.stableSince = undefined;
      this.value = { roll: 0, pitch: 0 };
    }
    if (!input || !Number.isFinite(input.roll) || !Number.isFinite(input.pitch)) {
      this.stableSince = undefined;
      if (this.state === 'ENGAGED') this.state = 'GRACE';
      return this.value;
    }
    this.lastValid = t;
    if (this.state === 'REACQUIRE') {
      if (Math.max(Math.abs(input.pitch), Math.abs(input.roll)) > 0.12) this.stableSince = undefined;
      else this.stableSince ??= t;
      if (this.stableSince === undefined || t - this.stableSince < 300) return this.value;
    }
    this.state = 'ENGAGED';
    const smooth = (raw: number, previous: number) => {
      const target = Math.sign(raw) * Math.max(0, (Math.abs(clamp(raw)) - 0.08) / 0.92);
      const change = (target - previous) * (1 - Math.exp(-dt / 0.1));
      return previous + Math.max(-4 * dt, Math.min(4 * dt, change));
    };
    this.value = {
      roll: smooth(input.roll, this.value.roll),
      pitch: smooth(input.pitch, this.value.pitch),
    };
    return this.value;
  }
}
