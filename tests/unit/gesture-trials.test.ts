import { expect, it } from 'vitest';
import { measureTrial, summarize, labels, type Label } from '../../src/gesture/trials';

function interval(label: Label, roll: number, pitch: number) {
  const grip = label !== 'release';
  const readings = Array.from({ length: 31 }, (_, i) => ({
    t: i * 33,
    visible: true,
    grip,
    engaged: grip,
    axes: grip ? { roll, pitch } : null,
  }));
  const trial = measureTrial(label, readings, label === 'regrip' ? 320 : null);
  if (label === 'pull' || label === 'push') {
    const sign = label === 'pull' ? -1 : 1;
    trial.travel = {
      neutralLogScale: 0,
      halfLogScale: 0.1 * sign,
      fullLogScale: 0.2 * sign,
      monotonic: true,
    };
  }
  return trial;
}
const rounds = () =>
  Array.from({ length: 10 }, () =>
    labels.map((l) =>
      interval(
        l,
        l === 'left' ? -0.92 : l === 'right' || l === 'combined' ? 0.91 : 0.03,
        l === 'pull' || l === 'combined' ? 0.86 : l === 'push' ? -0.85 : 0,
      ),
    ),
  ).flat();
it('T42 uses independent labeled trials and reports signed held reach, leakage, precision and recall', () => {
  const data = rounds(),
    s = summarize(data);
  expect(s.counts.neutral).toBe(10);
  expect(s.grip).toMatchObject({ tp: 70, tn: 10, fp: 0, fn: 0, accuracy: 1, falseEngagement: 0 });
  expect(s.signAccuracy).toBe(1);
  expect(s.pitchMedian).toEqual({ pull: 0.86, push: -0.85 });
  expect(s.inactiveRollMedian).toBe(0.03);
  expect(s.neutralP95).toBe(0.03);
  expect(s.recoveryMedianMs).toBe(320);
  expect(s.sessionThresholds).toBe('PASS');
  expect(summarize(data.slice(1)).sessionThresholds).toBe('INCOMPLETE');
});
it('does not award an absent hand as a measured release or drop failed directions from the denominator', () => {
  const data = rounds().map((t) =>
    t.label === 'release'
      ? measureTrial('release', [], null)
      : t.label === 'left'
        ? interval('left', 0.9, 0)
        : t,
  );
  const s = summarize(data);
  expect(s.measurable).toBe(false);
  expect(s.signByLabel.left).toBe(0);
  expect(s.signAccuracy).toBe(0.8);
  expect(s.sessionThresholds).toBe('FAIL');
});
it('fails pitch range, leakage, and false-engagement regressions independently', () => {
  for (const [label, trial] of [
    ['pull', interval('pull', 0.02, 0.5)],
    ['push', interval('push', 0.7, -0.9)],
    ['release', { ...interval('release', 0, 0), falseEngagement: true }],
  ] as const)
    expect(summarize(rounds().map((t) => (t.label === label ? trial : t))).sessionThresholds).toBe(
      'FAIL',
    );
});
