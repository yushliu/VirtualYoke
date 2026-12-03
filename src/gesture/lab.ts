import { Camera, type Sample } from '../vision/camera';
import { HandPair, type Detection } from './hands';
import { Calibration, YokeFilter, axes, median } from './yoke';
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
const names = { neutral: '中立', pull: '后拉', push: '前推', left: '左转', right: '右转' };
let pair = new HandPair(),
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
  captureDeadline = 0;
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
const isDepth = (i: number) => labels[i] === 'pull' || labels[i] === 'push';
let ticker = 0;
const fmt = (v: number | undefined) => (v === undefined ? '—' : v.toFixed(2));

function buttons() {
  start.disabled = on;
  stop.disabled = !on;
  identify.disabled = !ready || identified || !!identifyAt;
  collect.disabled = !identified || !cal.step || !!collectAt || cal.collecting;
  collect.textContent = cal.step ? '采集' + names[cal.step] + '位（2 秒准备）' : '已完成校准';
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
    identifyAt = collectAt = captureDeadline = 0;
    latest = undefined;
    cancelAnimationFrame(ticker);
    ticker = 0;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    readout.textContent = '摄像头已关闭';
    prompt.textContent = '启用摄像头开始新会话，或生成本次数值报告。';
  }
  if (ready) {
    prompt.textContent = '请只举起自己的左手，确认左右手。';
    tick();
  }
  buttons();
}
function draw(hands: Detection[]) {
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
    (document.querySelector('.preview') as HTMLElement).style.aspectRatio = width + '/' + height;
  }
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 2;
  for (const h of hands) {
    if (h.points.length !== 21) continue;
    ctx.strokeStyle = h.label === 'Left' ? '#ffd078' : '#7cf5d8';
    for (const chain of [
      [0, 1, 2, 3, 4],
      [0, 5, 6, 7, 8],
      [5, 9, 10, 11, 12],
      [9, 13, 14, 15, 16],
      [13, 17, 18, 19, 20],
      [17, 0],
    ]) {
      ctx.beginPath();
      chain.forEach((id, i) => {
        const p = h.points[id]!;
        if (!i) ctx.moveTo(p.x * width, p.y * height);
        else ctx.lineTo(p.x * width, p.y * height);
      });
      ctx.stroke();
    }
  }
}
function nextPrompt() {
  prompt.textContent = cal.step
    ? instructions[cal.step] + '；点击采集后有 2 秒准备。'
    : '校准完成。回到中立握持，然后开始一轮测量。';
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
  draw(s.hands);
  const obs = pair.observe(s.hands, width, height, s.timestamp);
  if (cal.collecting) {
    cal.add(obs.pose, s.timestamp);
    progress.textContent = cal.message;
    if (!cal.collecting && cal.attempts.length) {
      const a = cal.attempts.at(-1)!;
      if (a.step === 'pull' || a.step === 'push')
        progress.textContent += ' · 投影掌幅变化 ' + ((Math.exp(a.value) - 1) * 100).toFixed(1) + '%';
    }
    if (!cal.collecting) {
      captureDeadline = 0;
      nextPrompt();
      buttons();
    }
  }
  const raw = obs.pose && cal.profile ? axes(cal.profile, obs.pose) : null;
  const filtered = filter.update(raw, s.timestamp);
  readout.textContent = [
    '帧 ' + s.seq + ' · ' + s.timestamp.toFixed(0) + ' ms · ' + width + ' × ' + height,
    '握持分数  左 ' + fmt(obs.left?.grip) + '  右 ' + fmt(obs.right?.grip),
    '滚转  原始 ' + fmt(raw?.roll) + '  滤波 ' + fmt(filtered.roll),
    '俯仰  原始 ' + fmt(raw?.pitch) + '  滤波 ' + fmt(filtered.pitch),
    '深度一致性 ' + fmt(raw?.quality) + '  ' + (cal.profile ? filter.state : 'CALIBRATING'),
    obs.reason || (cal.profile && !raw ? '朝向或两手行程不一致' : '双手有效'),
  ].join('\n');
  if (trialStart) {
    const elapsed = s.timestamp - trialStart;
    if (labels[index] === 'regrip') {
      if (elapsed >= 0 && elapsed < prepareMs && obs.left && obs.right && !obs.pose) releaseSeen = true;
      if (releaseSeen && recovery === null && elapsed >= prepareMs && filter.state === 'ENGAGED')
        recovery = elapsed - prepareMs;
    }
    const halfMs = isDepth(index) ? settleMs : 0;
    if (raw && isDepth(index)) {
      const phase = elapsed < prepareMs ? 0 : elapsed < prepareMs + halfMs ? 1 : 2;
      const inWindow =
        phase === 0
          ? elapsed >= prepareMs - 600
          : phase === 1
            ? elapsed >= prepareMs + halfMs - 600
            : elapsed >= prepareMs + halfMs + settleMs;
      if (inWindow && elapsed < trialMs + halfMs) travelSamples[phase]!.push(raw.zProxy);
    }
    if (elapsed >= prepareMs + halfMs + settleMs && elapsed < trialMs + halfMs)
      windowReadings.push({
        t: s.timestamp,
        visible: !!(obs.left && obs.right),
        grip: !!obs.pose,
        engaged: filter.state === 'ENGAGED',
        axes: raw ? filtered : null,
      });
  }
}
const camera = new Camera(video, sample, status);

function tick() {
  if (!ready) return;
  const now = performance.now();
  if (identifyAt && now >= identifyAt) {
    identifyAt = 0;
    identified = !!latest && now - latest.timestamp < 250 && pair.identifyLeft(latest.hands);
    if (identified) nextPrompt();
    else prompt.textContent = '未能确认。只举起自己的左手，照亮手掌后重试。';
    buttons();
  }
  if (collectAt && now >= collectAt) {
    collectAt = 0;
    captureDeadline = now + 10000;
    cal.begin();
    buttons();
  }
  if (captureDeadline && now >= captureDeadline) {
    captureDeadline = 0;
    cal.timeout();
    progress.textContent = cal.message;
    buttons();
  }
  if (latest && now - latest.timestamp > 350) {
    filter.update(null, now);
    readout.textContent = '等待新画面 · 双手信号过期';
    ctx.clearRect(0, 0, width, height);
  }
  if (trialStart) {
    const elapsed = now - trialStart,
      label = labels[index]!;
    const halfMs = isDepth(index) ? settleMs : 0,
      duration = trialMs + halfMs;
    if (elapsed >= duration) {
      const trial = measureTrial(label, windowReadings, recovery);
      if (isDepth(index)) {
        const [a, b, c] = travelSamples.map((s) => (s.length >= 3 ? median(s) : null));
        trial.travel = {
          neutralLogScale: a ?? null,
          halfLogScale: b ?? null,
          fullLogScale: c ?? null,
          monotonic:
            a != null && b != null && c != null && (label === 'pull' ? a > b && b > c : a < b && b < c),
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
          ? '张开双手，准备重新握持'
          : '回到中立握持'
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
  pair = new HandPair();
  cal = new Calibration();
  filter = new YokeFilter();
  identified = false;
  identifyAt = collectAt = captureDeadline = 0;
  trials = [];
  interruptions = [];
  latest = undefined;
  condition.readOnly = false;
  progress.textContent = '';
  prompt.textContent = '举起自己的左手，另一只手放在画面外。';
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
  prompt.textContent = '现在只举自己的左手，保持 2 秒。';
  buttons();
};
collect.onclick = () => {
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
    '俯仰行程（后拉 / 前推） ' +
      score(results.pitchMedian.pull) +
      ' / ' +
      score(results.pitchMedian.push) +
      ' · 推拉分级单调 ' +
      results.monotonicDepth.ordered +
      '/' +
      results.monotonicDepth.total,
  ].join('\n');
  output.value = JSON.stringify(
    {
      protocol: 'GestureFlight Phase 5 v1',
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
