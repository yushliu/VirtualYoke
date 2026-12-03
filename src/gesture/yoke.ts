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
  pull: number;
  push: number;
  left: number;
  right: number;
}

const clamp = (x: number) => Math.min(1, Math.max(-1, x));
function relative(n: Pose, p: Pose) {
  const l = Math.log(p.scaleL / n.scaleL),
    r = Math.log(p.scaleR / n.scaleR),
    z = (l + r) / 2;
  const mismatch = Math.max(
    Math.abs(l - r) / 0.16,
    Math.abs(Math.log(p.distance / n.distance) - z) / 0.2,
    Math.abs(Math.log(p.shapeL / n.shapeL)) / 0.25,
    Math.abs(Math.log(p.shapeR / n.shapeR)) / 0.25,
  );
  const angle = p.theta - n.theta;
  return { z, angle: Math.atan2(Math.sin(angle), Math.cos(angle)), quality: Math.max(0, 1 - mismatch) };
}
export function axes(profile: Profile, p: Pose) {
  const { angle, z, quality } = relative(profile.neutral, p);
  if (!(quality > 0)) return null;
  return {
    roll: clamp(-angle / (angle > 0 ? profile.left : -profile.right)) || 0,
    pitch: clamp(-z / (z > 0 ? profile.push : -profile.pull)) || 0,
    quality,
    zProxy: z,
  };
}

export class Calibration {
  private samples: Pose[] = [];
  private start = 0;
  private last = -Infinity;
  private neutral: Pose | undefined;
  private limits = { pull: 0, push: 0, left: 0, right: 0 };
  private index = 0;
  profile: Profile | undefined;
  attempts: { step: Step; accepted: boolean; value: number; frames: number; reason: string }[] = [];
  collecting = false;
  message = '';
  get step() {
    return steps[this.index];
  }
  begin() {
    this.samples = [];
    this.last = -Infinity;
    this.collecting = !!this.step;
    this.message = '请保持动作';
  }

  timeout(reason = '10 秒内未取得连续有效双手样本') {
    if (!this.collecting || !this.step) return;
    this.attempts.push({
      step: this.step,
      accepted: false,
      value: 0,
      frames: this.samples.length,
      reason,
    });
    if (this.attempts.length > 100) this.attempts.shift();
    this.samples = [];
    this.collecting = false;
    this.message = reason;
  }

  add(p: Pose | null, t: number) {
    const step = this.step;
    if (!this.collecting || !step || !Number.isFinite(t) || t <= this.last) return;
    if (!p || t - this.last > 180) this.samples = [];
    this.last = t;
    if (!p) {
      this.message = '双手无效，重新计时';
      return;
    }
    if (!this.samples.length) this.start = t;
    this.samples.push(p);
    const elapsed = t - this.start;
    const duration = step === 'neutral' ? 2000 : 800;
    this.message = '稳定采样 ' + Math.min(100, Math.round((100 * elapsed) / duration)) + '%';
    if (elapsed < duration || this.samples.length < (step === 'neutral' ? 30 : 12)) return;
    const column = (k: keyof Pose) => this.samples.map((s) => s[k]);
    const aggregate = { ...p };
    for (const k of Object.keys(p) as (keyof Pose)[]) aggregate[k] = median(column(k));
    const spread = (k: keyof Pose) => quantile(column(k), 0.9) - quantile(column(k), 0.1);
    let reason = '',
      value = 0;
    if (
      spread('theta') > 0.1 ||
      spread('scaleL') > 0.09 * aggregate.scaleL ||
      spread('scaleR') > 0.09 * aggregate.scaleR ||
      spread('distance') > 0.1 * aggregate.distance
    )
      reason = '动作尚未稳定';
    if (step === 'neutral') {
      if (Math.abs(aggregate.theta) > 0.25) reason = '中立时请保持双手水平';
      if (!reason) this.neutral = aggregate;
    } else {
      const { z, angle, quality } = relative(this.neutral!, aggregate);
      const depth = step === 'pull' || step === 'push';
      value = depth ? z : angle;
      if (!quality) reason = '两掌大小、朝向或握距不一致';
      else if (depth && Math.abs(angle) > 0.14) reason = '测量推拉时请保持双手水平';
      else if ((step === 'pull' && Math.exp(z) > 0.85) || (step === 'push' && Math.exp(z) < 1.15))
        reason = '推拉方向错误或投影行程不足 15%';
      else if (!depth && (Math.abs(z) > 0.09 || (step === 'left' ? angle : -angle) < Math.PI / 12))
        reason = '保持前后位置，向指定方向转动至少 15°';
      if (!reason) this.limits[step] = value;
    }
    this.attempts.push({ step, accepted: !reason, value, frames: this.samples.length, reason });
    if (this.attempts.length > 100) this.attempts.shift();
    this.samples = [];
    this.collecting = false;
    this.message = reason || '已采集';
    if (reason) return;
    this.index++;
    if (!this.step) this.profile = { version: 1, neutral: this.neutral!, ...this.limits };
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
