export function quantile(values: number[], q: number) {
  if (!values.length) return NaN;
  const sorted = [...values].sort((a, b) => a - b),
    index = q * (sorted.length - 1),
    i = Math.floor(index);
  return sorted[i]! + (sorted[Math.ceil(index)]! - sorted[i]!) * (index - i);
}
export const median = (values: number[]) => quantile(values, 0.5);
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
    Math.abs(l - r) / 0.22,
    Math.abs(Math.log(p.distance / n.distance) - z) / 0.27,
    Math.abs(Math.log(p.shapeL / n.shapeL)) / 0.35,
    Math.abs(Math.log(p.shapeR / n.shapeR)) / 0.35,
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
export function axes(profile: Profile, p: Pose) {
  const { angle, z, sharedDepth, quality } = relative(profile.neutral, p);
  if (!(quality > 0)) return null;
  const deadband = profile.depthDeadband ?? 0;
  const range = Math.abs(z > 0 ? profile.push : profile.pull);
  const pitch = (-Math.sign(z) * Math.max(0, Math.abs(sharedDepth) - deadband)) / (range - deadband);
  return {
    roll: clamp(-angle / (angle > 0 ? profile.left : -profile.right)) || 0,
    pitch: clamp(pitch) || 0,
    quality,
    zProxy: z,
  };
}

export class Calibration {
  private samples: { pose: Pose; t: number }[] = [];
  private last = -Infinity;
  private lastValid = -Infinity;
  private neutral: Pose | undefined;
  private depthDeadband = 0.01;
  private minDepthChange = 0.04;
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
        ...this.limits,
      };
  }

  timeout(reason = this.detail || '请让双手入镜并保持动作，再点采集') {
    this.finish(reason);
  }

  add(p: Pose | null, t: number, missingHint = '请让双手入镜并轻轻握住') {
    const step = this.step;
    if (!this.collecting || !step || !Number.isFinite(t) || t <= this.last) return;
    this.last = t;
    // Keep brief misses, but never join two holds separated by a long loss.
    if (t - this.lastValid > 250) {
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
    const duration = isNeutral ? 2000 : 600;
    // A rolling window lets the pilot settle or correct direction during the same attempt.
    const cutoff = t - (isNeutral ? 3000 : 900);
    while (this.samples[0]!.t < cutoff) this.samples.shift();
    const elapsed = t - this.samples[0]!.t;
    const column = (k: keyof Pose) => this.samples.map((s) => s.pose[k]);
    const depth = step === 'pull' || step === 'push';
    const percentage = Math.round(this.minDepthChange * 100);
    let travel = '';
    if (depth) {
      const n = this.neutral!;
      const z = median(this.samples.map(({ pose }) => meanLogScale(n, pose)));
      const progress = 100 * Math.expm1(z) * (step === 'pull' ? -1 : 1);
      travel = (step === 'pull' ? '后拉' : '前推') + ' ' + progress.toFixed(1) + '%，目标 ' + percentage + '%';
    }
    if (elapsed < duration || this.samples.length < (isNeutral ? 30 : 7)) {
      const progress = Math.min(100, Math.round((100 * elapsed) / duration));
      this.message = [travel, '稳定采样 ' + progress + '%'].filter(Boolean).join(' · ');
      return;
    }
    const aggregate = { ...p };
    for (const k of Object.keys(p) as (keyof Pose)[]) aggregate[k] = median(column(k));
    const spread = (k: keyof Pose) => quantile(column(k), 0.9) - quantile(column(k), 0.1);
    let reason = '';
    if (
      spread('theta') > (isNeutral ? 0.10 : 0.18) ||
      spread('scaleL') > (isNeutral ? 0.09 : 0.13) * aggregate.scaleL ||
      spread('scaleR') > (isNeutral ? 0.09 : 0.13) * aggregate.scaleR ||
      spread('distance') > (isNeutral ? 0.10 : 0.15) * aggregate.distance
    ) reason = '到舒服的位置后停一下';
    if (isNeutral) {
      if (Math.abs(aggregate.theta) > 0.25) reason = '中立时请保持双手水平';
      if (!reason) {
        this.neutral = aggregate;
        const deviations = this.samples.map(({ pose }) => Math.abs(meanLogScale(aggregate, pose)));
        const jitter = quantile(deviations, 0.9);
        this.depthDeadband = Math.max(0.01, jitter);
        this.minDepthChange = Math.max(4, Math.ceil(100 * Math.expm1(2.5 * jitter))) / 100;
      }
    } else {
      const n = this.neutral!;
      const { z, sharedDepth, angle, quality } = relative(n, aggregate);
      this.value = depth ? z : angle;
      if (!quality) reason = '让双掌朝向相近，两手一起移动';
      else if (depth) {
        const sign = step === 'pull' ? -1 : 1;
        const weakerHand = Math.min(
          sign * (aggregate.scaleL / n.scaleL - 1),
          sign * (aggregate.scaleR / n.scaleR - 1),
        );
        if (Math.abs(angle) > 0.28) reason = '推拉时把双手放平一些';
        else if (sign * Math.expm1(z) + 1e-9 < this.minDepthChange)
          reason = step === 'pull' ? '请把双手再往胸前收一点，远离镜头' : '请把双手再往镜头推一点';
        else if (weakerHand < this.minDepthChange / 3) reason = '请让两只手都一起前后移动';
      } else if (Math.abs(z) > 0.12 || (step === 'left' ? angle : -angle) < Math.PI / 12)
        reason = '保持前后位置，向指定方向转动至少 15°';
      if (!reason) this.limits[step] = depth ? sharedDepth : angle;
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
