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
  shoulderOffset: number; // Left shoulder y minus left palm-base y, in full-frame units.
  shape: number;
  confidence: number;
}
export type ObservedPose = Omit<Pose, 'shoulderOffset'> & { shoulderOffset: number | null };
export interface Axes {
  roll: number;
  pitch: number;
}
const holdMs = 120;
const fadeEndMs = 350;

export const steps = ['neutral', 'up', 'down', 'left', 'right'] as const;
type Step = (typeof steps)[number];
export interface Profile {
  version: 4;
  neutral: Pose;
  heightDeadband?: number;
  rollDeadband?: number;
  heightNoise?: number;
  rollNoise?: number;
  up: number;
  down: number;
  left: number;
  right: number;
}

const clamp = (x: number) => Math.min(1, Math.max(-1, x));
const angleDelta = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const heightDelta = (n: Pose, p: Pose) => p.shoulderOffset - n.shoulderOffset;

function relative(n: Pose, p: ObservedPose) {
  return {
    angle: angleDelta(p.theta, n.theta),
    quality: Math.max(0, 1 - Math.abs(Math.log(p.shape / n.shape)) / 0.45),
  };
}
function normalizedAxis(value: number, range: number, deadband: number) {
  if (Math.abs(value) <= deadband || range <= deadband) return 0;
  return clamp((Math.sign(value) * (Math.abs(value) - deadband)) / (range - deadband));
}
// Fractions of the full camera frame. Full pitch is reachable before the wrist reaches the edge.
export const shoulderDeadband = 0.06;
const fullPitchOffset = 0.20;
export const rollSteps = 3, pitchSteps = 2;
// Measured in fractions of a step. Between the two switching thresholds, keep the existing level.
const levelHysteresis = 0.12;
export const pitchEntryOffset = shoulderDeadband + (fullPitchOffset - shoulderDeadband) * (0.5 + levelHysteresis) / pitchSteps;
export function shoulderPitch(offset: number) {
  return normalizedAxis(offset, fullPitchOffset, shoulderDeadband);
}
function selectLevel(input: number, previous: number, stepsPerSide: number) {
  const distance = clamp(input) * stepsPerSide - previous;
  // A move of half a step plus the margin crosses the first boundary; each further whole step crosses another.
  const crossed = Math.floor(Math.abs(distance) + 0.5 - levelHysteresis);
  return previous + Math.sign(distance) * crossed;
}
function mappedAxes(profile: Profile, angle: number, shoulderOffset: number | null) {
  const rollRange = Math.abs(angle > 0 ? profile.left : profile.right);
  return {
    roll: normalizedAxis(-angle, rollRange, profile.rollDeadband ?? 0),
    pitch: shoulderOffset === null ? 0 : shoulderPitch(shoulderOffset),
  };
}

export function axes(profile: Profile, p: ObservedPose) {
  const { angle, quality } = relative(profile.neutral, p);
  if (!(quality > 0)) return null;
  return { ...mappedAxes(profile, angle, p.shoulderOffset), quality, verticalTravel: p.shoulderOffset };
}

// Estimate motion in camera units, before a short calibration range can amplify and clip it.
export class YokeSignal {
  private samples: { t: number; vertical: number | null; angle: number }[] = [];
  private profile: Profile | undefined;
  private last = -Infinity;
  private vertical = 0;
  private angle = 0;

  update(profile: Profile | undefined, pose: ObservedPose | null, t: number) {
    if (!Number.isFinite(t) || t <= this.last) return null;
    const dt = Math.min(120, t - this.last);
    const measurement = profile && pose ? relative(profile.neutral, pose) : null;
    if (profile !== this.profile || t - this.last >= fadeEndMs || !measurement || !(measurement.quality > 0)) {
      this.samples = [];
      this.vertical = this.angle = 0;
    }
    this.last = t;
    this.profile = profile;
    if (!profile || !pose || !measurement || !(measurement.quality > 0)) return null;
    this.samples.push({ t, vertical: pose.shoulderOffset, angle: measurement.angle });
    while (this.samples[0]!.t < t - 700) this.samples.shift();
    const estimate = (values: number[], held: number, floor: number, noiseAtRest: number) => {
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
    // Only pair measurements from the same frame. Keep roll history if the shoulder leaves view.
    const heights: number[] = [];
    for (const sample of this.samples) {
      if (sample.vertical === null) heights.length = 0;
      else heights.push(sample.vertical);
    }
    this.vertical = heights.length ? estimate(heights, this.vertical, 0.003, profile.heightNoise ?? 0) : 0;
    this.angle = estimate(this.samples.map(s => s.angle), this.angle, 0.006, profile.rollNoise ?? 0);
    const offset = pose.shoulderOffset === null ? null : this.vertical;
    return { ...mappedAxes(profile, this.angle, offset), quality: measurement.quality, rollRadians: -this.angle, verticalTravel: offset };
  }
}

export class Calibration {
  private samples: { pose: Pose; t: number }[] = [];
  private last = -Infinity;
  private lastValid = -Infinity;
  private neutral: Pose | undefined;
  private heightDeadband = 0.01;
  private heightNoise = 0;
  private rollNoise = 0;
  private minHeightChange = 0.02;
  private rollDeadband = Math.PI / 120;
  private minTurnDegrees = 7;
  private limits = { up: 0, down: 0, left: 0, right: 0 };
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
        version: 4,
        neutral: this.neutral!,
        heightDeadband: this.heightDeadband,
        rollDeadband: this.rollDeadband,
        heightNoise: this.heightNoise,
        rollNoise: this.rollNoise,
        ...this.limits,
      };
  }

  timeout(reason = this.detail || '请让左手入镜并保持动作后重试') {
    this.finish(reason);
  }

  add(observed: ObservedPose | null, t: number, missingHint = '请让左手入镜并轻轻握住') {
    const step = this.step;
    if (!this.collecting || !step || !Number.isFinite(t) || t <= this.last) return;
    this.last = t;
    // Keep brief misses, but never join two holds separated by a long loss.
    if (t - this.lastValid > 500) {
      this.samples = [];
      this.value = 0;
      this.detail = '';
    }
    if (!observed || observed.shoulderOffset === null) {
      this.detail = observed ? '请让左肩和左手掌根同时入镜' : missingHint;
      this.message = this.detail;
      return;
    }
    const p: Pose = { ...observed, shoulderOffset: observed.shoulderOffset };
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
    const reference = this.neutral?.theta ?? this.samples[0]!.pose.theta;
    const column = (k: keyof Pose) => this.samples.map(({ pose }) =>
      k === 'theta' ? reference + angleDelta(pose.theta, reference) : pose[k]);
    const verticalStep = step === 'up' || step === 'down';
    const percentage = Math.round(this.minHeightChange * 100);
    let travel = '';
    if (verticalStep) {
      const n = this.neutral!;
      const offset = center(this.samples.map(({ pose }) => heightDelta(n, pose)));
      const progress = 100 * offset * (step === 'up' ? 1 : -1);
      travel = (step === 'up' ? '抬高' : '放低') + ' ' + progress.toFixed(1) + '% 画面高度，目标 ' + percentage + '%';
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
    for (const key of ['shoulderOffset', 'theta'] as const) {
      if (key === 'shoulderOffset' && !isNeutral && !verticalStep) continue;
      const values = column(key);
      const width = (quantile(values, 0.85) - quantile(values, 0.15));
      const shift = Math.abs(center(values.slice(0, half)) - center(values.slice(half)));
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
      if (!reason) {
        this.neutral = aggregate;
        const deviations = this.samples.map(({ pose }) => Math.abs(heightDelta(aggregate, pose)));
        this.heightNoise = quantile(deviations, 0.9);
        this.heightDeadband = Math.max(0.01, 0.30 * this.heightNoise);
        this.minHeightChange = Math.max(2, Math.ceil(100 * 1.6 * this.heightDeadband)) / 100;
        const tilt = this.samples.map(({ pose }) => Math.abs(angleDelta(pose.theta, aggregate.theta)));
        this.rollNoise = quantile(tilt, 0.9);
        this.rollDeadband = Math.max(Math.PI / 120, 0.30 * this.rollNoise);
        this.minTurnDegrees = Math.max(7, Math.ceil((1.6 * this.rollDeadband * 180) / Math.PI));
      }
    } else {
      const n = this.neutral!;
      const { angle, quality } = relative(n, aggregate);
      const offset = heightDelta(n, aggregate);
      this.value = verticalStep ? offset : angle;
      if (!quality) reason = '请让左手掌保持与中立时相近的朝向';
      else if (verticalStep) {
        const sign = step === 'up' ? 1 : -1;
        const offsets = this.samples.map(({ pose }) => heightDelta(n, pose));
        const early = sign * center(offsets.slice(0, half)), late = sign * center(offsets.slice(half));
        const target = this.minHeightChange;
        if (Math.abs(angle) > 0.42) reason = '上下移动时保持左手的中立倾角';
        else if (sign * offset + 1e-9 < this.minHeightChange)
          reason = step === 'up' ? '请把左手再抬高一点' : '请把左手再放低一点';
        else if (Math.min(early, late) < target * 0.65 || sign * center(offsets) <= this.heightDeadband)
          reason = '左手移到目标位置后稍停，让采样中心稳定';
        else if (!reason) this.limits[step] = center(offsets);
      } else if (((step === 'left' ? angle : -angle) * 180) / Math.PI + 1e-8 < this.minTurnDegrees)
        reason = '轻轻向' + (step === 'left' ? '左' : '右') + '转一点';
      if (!reason && !verticalStep) this.limits[step] = angle;
    }
    if (reason) {
      this.detail = [travel, reason].filter(Boolean).join(' · ');
      this.message = this.detail;
    } else this.finish('');
  }
}

// Every valid pose is a new control target, including centered and opposite poses.
export class YokeFilter {
  private lastSample = -Infinity;
  private lastValid = -Infinity;
  private rollLevel = 0;
  private pitchLevel = 0;
  private held: Axes = { roll: 0, pitch: 0 };

  poll(now: number) {
    const age = this.lastValid === -Infinity ? Infinity : now - this.lastValid;
    const gain = Math.max(0, Math.min(1, (fadeEndMs - age) / (fadeEndMs - holdMs)));
    const state = this.lastValid === -Infinity ? 'AWAITING_FIRST_HAND'
      : gain === 0 ? 'WAITING_FOR_HAND'
      : this.lastSample > this.lastValid || age > holdMs ? 'GRACE' : 'ENGAGED';
    return {
      roll: gain ? this.held.roll * gain : 0,
      pitch: gain ? this.held.pitch * gain : 0,
      rollLevel: gain ? this.rollLevel : 0,
      pitchLevel: gain ? this.pitchLevel : 0,
      gain,
      state,
      stamp: state === 'ENGAGED' ? this.lastValid : -Infinity,
    };
  }

  update(input: Axes | null, stamp: number) {
    if (!Number.isFinite(stamp) || stamp <= this.lastSample) return this.poll(this.lastSample);
    const previous = this.poll(stamp);
    this.lastSample = stamp;
    if (!input || !Number.isFinite(input.roll) || !Number.isFinite(input.pitch)) return this.poll(stamp);
    this.rollLevel = selectLevel(normalizedAxis(input.roll, 1, 0.08), previous.rollLevel, rollSteps);
    this.pitchLevel = selectLevel(input.pitch, previous.pitchLevel, pitchSteps);
    if (Number.isFinite(this.lastValid)) {
      const elapsed = stamp - this.lastValid;
      // Resume from the command actually reaching the simulator. After a full fade,
      // limit the first correction to one nominal frame even if the camera was gone for seconds.
      const dt = (elapsed >= fadeEndMs ? 1000 / 30 : Math.min(elapsed, holdMs)) / 1000;
      const smooth = (target: number, applied: number) => {
        const change = (target - applied) * (1 - Math.exp(-dt / 0.1));
        return applied + Math.max(-4 * dt, Math.min(4 * dt, change));
      };
      this.held = {
        roll: smooth(this.rollLevel / rollSteps, previous.roll),
        pitch: smooth(this.pitchLevel / pitchSteps, previous.pitch),
      };
    }
    this.lastValid = stamp;
    return this.poll(stamp);
  }
}
