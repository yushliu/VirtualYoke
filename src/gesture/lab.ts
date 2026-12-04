import { drawHands } from './preview';
import { Camera, type Sample } from '../vision/camera';
import { LeftHandTracker, type Detection, type Shoulder } from './hands';
import { Calibration, YokeFilter, YokeSignal, axes, median } from './yoke';
import { instructions, labels, measureTrial, summarize, type Reading, type Trial } from './trials';

function element<T extends HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}
const button = (id: string) => element<HTMLButtonElement>(id);
const start = button('start'),
  stop = button('stop'),
  identify = button('identify'),
  collect = button('collect'),
  reset = button('reset'),
  run = button('run'),
  cancel = button('cancel');
const prompt = element('prompt'),
  progress = element('progress'),
  readout = element('readout');
const video = document.querySelector('video')!,
  canvas = document.querySelector('canvas')!,
  ctx = canvas.getContext('2d')!;
const mirror = element<HTMLInputElement>('mirror'),
  condition = element<HTMLInputElement>('condition');
const output = element<HTMLTextAreaElement>('output');
const names = { neutral: '中立', up: '抬高', down: '放低', left: '左转', right: '右转' };
const handInput = new YokeSignal();
let tracker = new LeftHandTracker(),
  cal = new Calibration(),
  filter = new YokeFilter();
let on = false,
  identified = false,
  ready = false,
  started = '',
  width = 0,
  height = 0,
  frameRate: number | undefined;
let latest: Sample | undefined,
  identifyAt = 0,
  collectAt = 0,
  retryAt = 0;
let trials: Trial[] = [],
  interruptions: string[] = [],
  previous: object[] = [];
let index = 0,
  trialStart = 0,
  windowReadings: Reading[] = [],
  recovery: number | null = null,
  releaseSeen = false;
const prepareMs = 1800,
  settleMs = 1400,
  measureMs = 1100,
  trialMs = prepareMs + settleMs + measureMs;
let travelSamples: number[][] = [[], [], []];
const isVertical = (i: number) => labels[i] === 'up' || labels[i] === 'down';
let ticker = 0;
const fmt = (v: number | undefined) => (v === undefined ? '—' : v.toFixed(2));

function buttons() {
  start.disabled = on;
  stop.disabled = !on;
  identify.disabled = !ready || identified || !!identifyAt;
  collect.disabled = !identified || !cal.step || !!collectAt || (cal.collecting && retryAt > 0);
  collect.textContent = cal.step ? (cal.collecting ? '重采' : '采集') + names[cal.step] + '位（2 秒准备）' : '已完成校准';
  reset.disabled = !ready || !!trialStart;
  run.disabled = !ready || !cal.profile || !!trialStart || trials.length >= 240;
  cancel.disabled = !trialStart;
}
function abortRound(reason: string) {
  if (trialStart) {
    if (interruptions.length === 100) interruptions.shift();
    interruptions.push('第 ' + (trials.length + 1) + ' 项 ' + labels[index] + ' 中止：' + reason);
    trialStart = 0;
    windowReadings = [];
  }
}
function status(s: string, active: boolean) {
  element('status').textContent = s;
  on = active;
  ready = s === '识别就绪';
  if (!on) {
    abortRound(s);
    cal.timeout(s);
    identified = false;
    identifyAt = collectAt = retryAt = 0;
    latest = undefined;
    cancelAnimationFrame(ticker);
    ticker = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    readout.textContent = '摄像头已关闭';
    prompt.textContent = '启用摄像头开始新会话，或生成本次数值报告。';
  }
  if (ready) {
    prompt.textContent = '请举起左手，手掌朝向镜头。';
    tick();
  }
  buttons();
}
function draw(hands: Detection[], shoulder: Shoulder | null) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    (document.querySelector('.preview') as HTMLElement).style.aspectRatio = width + '/' + height;
  }
  drawHands(ctx, hands, width, height, shoulder);
}
function nextPrompt() {
  prompt.textContent = cal.step
    ? instructions[cal.step] + '；点击采集后有 2 秒准备。'
    : '校准完成。左手掌根放在左肩附近，轻握并摆正手腕后开始测量。';
}
function sample(s: Sample) {
  if (cal.profile && (width !== video.videoWidth || height !== video.videoHeight)) {
    camera.stop('摄像头分辨率改变，请重新校准');
    return;
  }
  latest = s;
  width = video.videoWidth;
  height = video.videoHeight;
  frameRate = (video.srcObject as MediaStream)?.getVideoTracks()[0]?.getSettings().frameRate;
  const obs = tracker.observe(s.hands, width, height, s.timestamp, s.leftShoulder);
  draw(s.hands, s.leftShoulder);
  if (cal.collecting) {
    cal.add(obs.pose, s.timestamp, obs.reason);
    progress.textContent = cal.message;
    if (!cal.collecting && cal.attempts.length) {
      const a = cal.attempts.at(-1)!;
      if (a.step === 'up' || a.step === 'down')
        progress.textContent += ' · 相对中立高度 ' + (a.value * 100).toFixed(1) + '%';
    }
    if (!cal.collecting) {
      retryAt = 0;
      nextPrompt();
      buttons();
    }
  }
  const stabilized = handInput.update(cal.profile, obs.pose, s.timestamp);
  const filtered = filter.update(stabilized, s.timestamp);
  const raw = obs.pose && cal.profile ? axes(cal.profile, obs.pose) : null;
  readout.textContent = [
    '帧 ' + s.seq + ' · ' + s.timestamp.toFixed(0) + ' ms · ' + width + ' × ' + height,
    '左手握持分数  ' + fmt(obs.left?.grip),
    '滚转  原始 ' + fmt(raw?.roll) + '  档位 ' + filtered.rollLevel + '  滤波 ' + fmt(filtered.roll),
    '俯仰  原始 ' + fmt(raw?.pitch) + '  档位 ' + filtered.pitchLevel + '  滤波 ' + fmt(filtered.pitch),
    '掌形一致性 ' + fmt(raw?.quality) + '  ' + (cal.profile ? filtered.state : 'CALIBRATING'),
    obs.reason || (!s.leftShoulder ? '请让左肩入镜' : cal.profile && !raw ? '左手掌朝向偏离中立位' : '左手有效'),
  ].join('\n');
  if (trialStart) {
    const elapsed = s.timestamp - trialStart;
    if (labels[index] === 'regrip') {
      if (elapsed >= 0 && elapsed < prepareMs && obs.left && !obs.pose) releaseSeen = true;
      if (releaseSeen && recovery === null && elapsed >= prepareMs && filtered.state === 'ENGAGED')
        recovery = elapsed - prepareMs;
    }
    const halfMs = isVertical(index) ? settleMs : 0;
    if (raw && raw.verticalTravel !== null && isVertical(index)) {
      const phase = elapsed < prepareMs ? 0 : elapsed < prepareMs + halfMs ? 1 : 2;
      const inWindow =
        phase === 0
          ? elapsed >= prepareMs - 600
          : phase === 1
            ? elapsed >= prepareMs + halfMs - 600
            : elapsed >= prepareMs + halfMs + settleMs;
      if (inWindow && elapsed < trialMs + halfMs) travelSamples[phase]!.push(raw.verticalTravel);
    }
    if (elapsed >= prepareMs + halfMs + settleMs && elapsed < trialMs + halfMs)
      windowReadings.push({
        t: s.timestamp,
        visible: !!obs.left,
        grip: !!obs.pose,
        engaged: filtered.state === 'ENGAGED',
        axes: raw && raw.verticalTravel !== null ? filtered : null,
      });
  }
}
const camera = new Camera(video, sample, status, new URL('../gesture-assets/', document.baseURI));

function tick() {
  if (!ready) return;
  const now = performance.now();
  if (identifyAt && now >= identifyAt) {
    identifyAt = 0;
    identified = !!latest && now - latest.timestamp < 250 && tracker.identifyLeft(latest.hands);
    if (identified) nextPrompt();
    else prompt.textContent = '未能确认。请把左手放在镜头内后重试。';
    buttons();
  }
  if (collectAt && now >= collectAt) {
    collectAt = 0;
    retryAt = now + 10000;
    cal.begin();
    buttons();
  }
  if (retryAt && now >= retryAt) {
    retryAt = 0;
    buttons();
  }
  if (latest && now - latest.timestamp > 350) {
    readout.textContent = '等待新画面 · 左手信号过期';
    ctx.clearRect(0, 0, width, height);
  }
  if (trialStart) {
    const elapsed = now - trialStart,
      label = labels[index]!;
    const halfMs = isVertical(index) ? settleMs : 0,
      duration = trialMs + halfMs;
    if (elapsed >= duration) {
      const trial = measureTrial(label, windowReadings, recovery);
      if (isVertical(index)) {
        const [a, b, c] = travelSamples.map((s) => (s.length >= 3 ? median(s) : null));
        trial.travel = {
          neutralHeightOffset: a ?? null,
          halfHeightOffset: b ?? null,
          fullHeightOffset: c ?? null,
          monotonic:
            a != null && b != null && c != null && (label === 'up' ? a < b && b < c : a > b && b > c),
        };
      }
      trials.push(trial);
      index++;
      if (index === labels.length) {
        trialStart = 0;
        nextPrompt();
        progress.textContent = '本轮完成 · 已测 ' + trials.length + ' 项。可生成报告或继续下一轮。';
        buttons();
      } else {
        trialStart = now;
        travelSamples = [[], [], []];
        windowReadings = [];
        recovery = null;
        releaseSeen = false;
      }
    } else {
      const prep = elapsed < prepareMs;
      const text = prep
        ? label === 'regrip'
          ? '张开左手，准备重新握持'
          : '在左肩附近轻握并摆正手腕，准备动作'
        : elapsed < prepareMs + halfMs
          ? instructions[label] + '至一半行程，保持'
          : instructions[label];
      const message = index + 1 + '/8　' + text;
      if (prompt.textContent !== message) prompt.textContent = message;
      progress.textContent =
        (prep
          ? '准备'
          : elapsed < prepareMs + halfMs
            ? '半程保持'
            : elapsed < prepareMs + halfMs + settleMs
              ? '做动作'
              : '保持并测量') +
        ' · ' +
        ((duration - elapsed) / 1000).toFixed(1) +
        ' s';
    }
  }
  ticker = requestAnimationFrame(tick);
}
function summary() {
  return {
    condition: condition.value,
    profile: cal.profile ?? null,
    calibration: cal.attempts,
    thresholds: summarize(trials),
    trials: trials.map(({ neutralAbs, inactiveAbs, ...t }) => ({
      ...t,
      neutralSamples: neutralAbs.length,
      inactiveSamples: inactiveAbs.length,
    })),
    interruptions: [...interruptions],
  };
}
function fresh() {
  tracker = new LeftHandTracker();
  cal = new Calibration();
  filter = new YokeFilter();
  identified = false;
  identifyAt = collectAt = retryAt = 0;
  trials = [];
  interruptions = [];
  latest = undefined;
  condition.readOnly = false;
  progress.textContent = '';
  prompt.textContent = '举起自己的左手，手掌朝向镜头。';
}
start.onclick = () => {
  if (started && !window.confirm('开始新的测量会话？请先复制需要保留的报告。')) return;
  started = new Date().toISOString();
  width = height = 0;
  frameRate = undefined;
  previous = [];
  fresh();
  output.value = '';
  element('scores').textContent = '';
  button('copy').disabled = true;
  void camera.start();
};
stop.onclick = () => camera.stop();
identify.onclick = () => {
  identifyAt = performance.now() + 2000;
  prompt.textContent = '举起左手，手掌朝向镜头，保持 2 秒。';
  buttons();
};
collect.onclick = () => {
  if (cal.collecting) cal.timeout('手动重采当前动作');
  collectAt = performance.now() + 2000;
  progress.textContent = '请就位，2 秒后开始采集';
  buttons();
};
reset.onclick = () => {
  if (previous.length === 10) previous.shift();
  previous.push(summary());
  fresh();
  buttons();
};
run.onclick = () => {
  if (!condition.value.trim()) {
    progress.textContent = '请填写本次测量条件。';
    condition.focus();
    return;
  }
  condition.readOnly = true;
  travelSamples = [[], [], []];
  index = 0;
  trialStart = performance.now();
  windowReadings = [];
  recovery = null;
  releaseSeen = false;
  buttons();
};
cancel.onclick = () => {
  abortRound('操作者中止');
  nextPrompt();
  buttons();
};
mirror.onchange = () => document.querySelector('.image')!.classList.toggle('mirrored', mirror.checked);
button('report').onclick = () => {
  const results = summarize(trials);
  const percent = (n: number | null) => (n === null ? '—' : (100 * n).toFixed(1) + '%');
  const score = (n: number | null) => fmt(n ?? undefined);
  element('scores').textContent = [
    '完成 ' +
      trials.length +
      ' 项 · ' +
      { INCOMPLETE: '采样未满', PASS: '单次会话数值达标', FAIL: '单次会话未达标' }[
        results.sessionThresholds
      ],
    '握持准确率 ' +
      percent(results.grip.accuracy) +
      ' · 错误接管 ' +
      percent(results.grip.falseEngagement) +
      ' · 方向正确 ' +
      percent(results.signAccuracy),
    '中立 P95 ' +
      score(results.neutralP95) +
      ' · 串扰（滚转 / 俯仰） ' +
      score(results.inactiveRollMedian) +
      ' / ' +
      score(results.inactivePitchMedian),
    '俯仰行程（抬高 / 放低） ' +
      score(results.pitchMedian.up) +
      ' / ' +
      score(results.pitchMedian.down) +
      ' · 高度分级单调 ' +
      results.monotonicHeight.ordered +
      '/' +
      results.monotonicHeight.total,
  ].join('\n');
  output.value = JSON.stringify(
    {
      protocol: 'GestureFlight Phase 5 v5 (simultaneous 6-by-4 levels, shoulder-relative pitch)',
      started,
      environment: {
        browser: navigator.userAgent,
        width,
        height,
        frameRate,
        previewMirrored: mirror.checked,
        delegate: 'CPU worker',
        sdk: '0.10.32',
        model: 'FP16 v1',
      },
      frames: { ...camera.stats },
      previousCalibrationRuns: previous,
      ...summary(),
    },
    null,
    2,
  );
  button('copy').disabled = false;
};
button('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText(output.value);
    progress.textContent = '已复制数值报告';
  } catch {
    output.select();
    progress.textContent = '报告已选中，可按系统复制快捷键';
  }
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && on) camera.stop('页面已隐藏，摄像头已关闭');
});
window.addEventListener('pagehide', () => camera.stop());
buttons();
