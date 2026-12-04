import { median, quantile, type Axes } from './yoke';

export const labels = [
  'neutral',
  'left',
  'right',
  'up',
  'down',
  'combined',
  'release',
  'regrip',
] as const;
export type Label = (typeof labels)[number];
export const instructions: Record<Label, string> = {
  neutral: '左手自然轻握，手腕保持在两条横线之间',
  left: '只向左转动',
  right: '只向右转动',
  up: '只把左手腕抬到上方横线以上',
  down: '只把左手腕放到下方横线以下',
  combined: '向右转动，同时把左手腕抬到上方横线以上',
  release: '左手入镜，张开手指',
  regrip: '在舒服的位置重新轻握，手腕摆回设定时的中立倾角',
};
export interface Reading {
  t: number;
  visible: boolean;
  grip: boolean;
  engaged: boolean;
  axes: Axes | null;
}
export interface Trial {
  label: Label;
  frames: number;
  valid: number;
  durationMs: number;
  observedGrip: boolean;
  falseEngagement: boolean;
  signOK: boolean | null;
  roll: number | null;
  pitch: number | null;
  recoveryMs: number | null;
  covered: boolean;
  travel?: {
    neutralHeightOffset: number | null;
    halfHeightOffset: number | null;
    fullHeightOffset: number | null;
    monotonic: boolean;
  };
  neutralAbs: number[];
  inactiveAbs: number[];
  neutralShift: number | null;
}
const directionLabels: Label[] = ['left', 'right', 'up', 'down', 'combined'];
export function measureTrial(label: Label, readings: Reading[], recoveryMs: number | null): Trial {
  const valid = readings.filter((s) => s.engaged && s.axes);
  const roll = valid.map((s) => s.axes!.roll),
    pitch = valid.map((s) => s.axes!.pitch);
  const r = roll.length ? median(roll) : null,
    p = pitch.length ? median(pitch) : null;
  const durationMs = (readings.at(-1)?.t ?? 0) - (readings[0]?.t ?? 0);
  const covered =
    durationMs >= 700 &&
    readings.length >= 8 &&
    readings.filter((s) => s.visible).length >= 0.8 * readings.length;
  const sufficient = covered && valid.length >= 0.8 * readings.length;
  const expected: Partial<Record<Label, boolean>> = {
    left: sufficient && r !== null && r < -0.08,
    right: sufficient && r !== null && r > 0.08,
    up: sufficient && p !== null && p > 0.08,
    down: sufficient && p !== null && p < -0.08,
    combined: sufficient && r !== null && r > 0.08 && p !== null && p > 0.08,
  };
  const neutral = label === 'neutral';
  return {
    label,
    frames: readings.length,
    valid: valid.length,
    durationMs,
    covered,
    observedGrip: readings.length > 0 && readings.filter((s) => s.grip).length > readings.length / 2,
    falseEngagement: label === 'release' && readings.some((s) => s.engaged),
    signOK: expected[label] ?? null,
    roll: r,
    pitch: p,
    recoveryMs,
    neutralAbs: neutral ? roll.map((v, i) => Math.max(Math.abs(v), Math.abs(pitch[i]!))) : [],
    inactiveAbs:
      label === 'left' || label === 'right'
        ? pitch.map(Math.abs)
        : label === 'up' || label === 'down'
          ? roll.map(Math.abs)
          : [],
    neutralShift:
      neutral && valid.length >= 2
        ? Math.max(Math.abs(roll.at(-1)! - roll[0]!), Math.abs(pitch.at(-1)! - pitch[0]!))
        : null,
  };
}
function ratio(a: number, b: number) {
  return b ? a / b : null;
}
function statistic(values: number[], q: number) {
  return values.length ? quantile(values, q) : null;
}
export function summarize(trials: Trial[]) {
  const counts = Object.fromEntries(labels.map((l) => [l, trials.filter((t) => t.label === l).length]));
  let tp = 0,
    fp = 0,
    tn = 0,
    fn = 0;
  for (const t of trials) {
    if (t.label === 'release') {
      if (t.observedGrip) fp++;
      else tn++;
    } else if (t.observedGrip) tp++;
    else fn++;
  }
  const negative = trials.filter((t) => t.label === 'release');
  const validDirections = trials.filter((t) => directionLabels.includes(t.label));
  const signByLabel = Object.fromEntries(
    directionLabels.map((l) => {
      const group = validDirections.filter((t) => t.label === l);
      return [l, ratio(group.filter((t) => t.signOK).length, group.length)];
    }),
  );
  const neutralP95 = statistic(
    trials.flatMap((t) => t.neutralAbs),
    0.95,
  );
  const inactiveRoll = statistic(
    trials.filter((t) => t.label === 'up' || t.label === 'down').flatMap((t) => t.inactiveAbs),
    0.5,
  );
  const inactivePitch = statistic(
    trials.filter((t) => t.label === 'left' || t.label === 'right').flatMap((t) => t.inactiveAbs),
    0.5,
  );
  const pitchReach = (l: Label) =>
    statistic(
      trials.filter((t) => t.label === l && t.pitch !== null).map((t) => t.pitch!),
      0.5,
    );
  const up = pitchReach('up'),
    down = pitchReach('down');
  const gripAccuracy = ratio(tp + tn, trials.length),
    falseEngagement = ratio(negative.filter((t) => t.falseEngagement).length, negative.length);
  const signAccuracy = ratio(validDirections.filter((t) => t.signOK).length, validDirections.length);
  const complete = labels.every((l) => (counts[l] ?? 0) >= 10);
  const measurable = trials.every(
    (t) =>
      t.covered &&
      (t.label === 'release' || t.valid >= 0.8 * t.frames) &&
      (t.label !== 'regrip' || t.recoveryMs !== null),
  );
  const verticalTrials = trials.filter((t) => t.label === 'up' || t.label === 'down');
  const monotonicTrials = verticalTrials.filter((t) => t.travel?.monotonic).length;
  const passes =
    measurable &&
    gripAccuracy !== null &&
    gripAccuracy >= 0.95 &&
    falseEngagement !== null &&
    falseEngagement <= 0.05 &&
    signAccuracy !== null &&
    signAccuracy >= 0.95 &&
    neutralP95 !== null &&
    neutralP95 <= 0.1 &&
    inactiveRoll !== null &&
    inactiveRoll <= 0.15 &&
    inactivePitch !== null &&
    inactivePitch <= 0.15 &&
    up !== null &&
    up >= 0.7 &&
    down !== null &&
    down <= -0.7;
  return {
    monotonicHeight: { ordered: monotonicTrials, total: verticalTrials.length },
    sessionThresholds: complete ? (passes ? 'PASS' : 'FAIL') : 'INCOMPLETE',
    counts,
    grip: {
      tp,
      fp,
      tn,
      fn,
      accuracy: gripAccuracy,
      gripPrecision: ratio(tp, tp + fp),
      gripRecall: ratio(tp, tp + fn),
      releasePrecision: ratio(tn, tn + fn),
      releaseRecall: ratio(tn, tn + fp),
      falseEngagement,
    },
    signAccuracy,
    signByLabel,
    neutralP95,
    inactiveRollMedian: inactiveRoll,
    inactivePitchMedian: inactivePitch,
    pitchMedian: { up, down },
    maxNeutralShift: statistic(
      trials.flatMap((t) => (t.neutralShift === null ? [] : [t.neutralShift])),
      1,
    ),
    recoveryMedianMs: statistic(
      trials.flatMap((t) => (t.recoveryMs === null ? [] : [t.recoveryMs])),
      0.5,
    ),
    measurable,
  };
}
