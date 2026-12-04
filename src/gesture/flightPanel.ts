import { LeftHandTracker } from './hands';
import { Calibration, pitchEntryOffset, pitchSteps, rollSteps, YokeSignal } from './yoke';
import { drawHands } from './preview';
import { guideCopy, guideSteps, motionGuide, type GuideStep } from './motionGuide';
import { FlightTracking } from './flightTracking';
import { Camera, type Sample } from '../vision/camera';

interface Hooks {
  pause(reason: string): void;
  wake(): void;
  sample(valid: boolean, t: number, engaged: boolean): void;
  mark(message: string): void;
  complete(): void;
}

function setText(el: HTMLElement, value: string) {
  if (el.textContent !== value) el.textContent = value;
}
function signedReading(value: number, unit: string) {
  const n = Math.round(value);
  return (n > 0 ? '+' : '') + n + unit;
}
function levelLabel(level: number, max: number, negative: string, neutral: string, positive: string) {
  if (!level) return neutral;
  return (level < 0 ? negative : positive) + ' ' + Math.abs(level) + '/' + max + ' 档';
}

export function flightPanel(signal: AbortSignal, hooks: Hooks) {
  const element = (id: string) => document.getElementById(id)!;
  const btn = (id: string) => element(id) as HTMLButtonElement;
  const video = element('yoke-video') as HTMLVideoElement,
    overlay = element('yoke-hands') as HTMLCanvasElement;
  const ctx = overlay.getContext('2d')!,
    panel = element('yoke-panel'),
    home = panel.closest('main')!,
    title = element('guide-title'),
    message = element('yoke-message'),
    stage = element('yoke-stage'),
    zone = element('yoke-pitch-zone'),
    readouts = element('yoke-axes'),
    angle = element('yoke-angle'), heightReading = element('yoke-height'),
    turn = element('yoke-turn'), pitchReading = element('yoke-pitch'),
    retry = btn('yoke-capture'),
    enable = btn('yoke-enable'),
    off = btn('yoke-off');
  const animate = motionGuide(element('guide-motion') as HTMLCanvasElement, signal);
  const progress = Array.from(panel.querySelectorAll('.setup-steps li'));
  const handInput = new YokeSignal();
  const tracking = new FlightTracking();
  let measured: ReturnType<YokeSignal['update']> = null;
  let selected = false, setup = false, online = false, readyModel = false;
  let step: GuideStep | null = null, prepareUntil = 0, retryAt = 0;
  let tracker = new LeftHandTracker(), cal = new Calibration(), format = '', previousState = '';
  function status(text: string) {
    setText(message, text);
  }
  function phase(text: string) {
    setText(stage, text);
  }
  function clear() {
    tracking.paused();
    measured = null;
    readouts.hidden = true;
    zone.hidden = false;
    zone.textContent = '等待左肩和左手入镜';
    tracker = new LeftHandTracker();
    cal = new Calibration();
    prepareUntil = retryAt = 0;
    format = previousState = '';
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }
  function display() {
    home.classList.toggle('in-yoke-setup', setup);
    panel.hidden = !selected;
    enable.textContent = selected ? '重新设定左手' : '左手设定 · 启用摄像头';
    off.textContent = setup ? '取消设定，返回' : '关闭摄像头，切到键盘';
    retry.hidden = !setup || (online && (!readyModel || step === 'identify' || prepareUntil > 0 || retryAt > 0));
    retry.textContent = online ? '重采这一步' : '重试摄像头';
    if (!setup) {
      delete panel.dataset.step;
      animate(null);
    }
  }
  function guide(next: GuideStep) {
    step = next;
    const i = guideSteps.indexOf(next);
    const [heading, instruction] = guideCopy[next];
    element('guide-number').textContent = '步骤 ' + (i + 1) + ' / ' + guideSteps.length;
    title.textContent = heading;
    element('guide-instruction').textContent = instruction;
    panel.dataset.step = next;
    progress.forEach((item, n) => {
      item.classList.toggle('done', n < i);
      if (n === i) item.setAttribute('aria-current', 'step');
      else item.removeAttribute('aria-current');
    });
    animate(next);
  }
  function prepare(next: GuideStep, now: number) {
    guide(next);
    prepareUntil = now + 800;
    retryAt = 0;
    phase('准备动作');
    status('请跟着右侧示范就位，随后自动采集。');
    display();
  }
  function suspend(reason: string) {
    hooks.pause(reason);
    tracking.paused();
    hooks.wake();
  }
  function enforce(now: number) {
    if (cal.collecting && retryAt && now >= retryAt) {
      retryAt = 0;
      phase('继续采集');
      display();
    }
    const out = tracking.poll(now);
    readouts.hidden = !tracking.active;
    zone.hidden = tracking.active;
    if (tracking.active) {
      const current = out.gain > 0 ? measured : null;
      setText(angle, current ? signedReading(current.rollRadians * 180 / Math.PI, '°') : '—');
      let heightText = current ? '左肩未入镜' : '—';
      if (current?.verticalTravel != null) heightText = signedReading(current.verticalTravel * 100, '% 画面高');
      setText(heightReading, heightText);
      setText(turn, levelLabel(out.rollLevel, rollSteps, '左转', '转向回正', '右转'));
      setText(pitchReading, levelLabel(out.pitchLevel, pitchSteps, '压头', '俯仰回中', '抬头'));
    }
    if (!tracking.active) {
      previousState = '';
      if (cal.profile) {
        phase('左手设定完成');
        status('点击开始或继续，也可以按 P。');
      }
    } else {
      // A short gap already fades the axes. Keep the status steady between slower camera frames.
      const state = out.state === 'GRACE' ? 'ENGAGED' : out.state;
      if (state === previousState) return out;
      previousState = state;
      const names: Record<string, string> = {
        AWAITING_FIRST_HAND: '飞行已开始。左手入镜即可操纵。',
        ENGAGED: '左手控制中',
        WAITING_FOR_HAND: '飞行继续，方向已回中。左手入镜并轻握，即可接着操纵。',
      };
      phase('左手操纵盘');
      status(names[state] ?? state);
      hooks.mark(message.textContent!);
    }
    return out;
  }
  const camera = new Camera(video, sample, (text, active) => {
    online = active;
    readyModel = text === '识别就绪';
    if (!active && selected) {
      clear();
      suspend(text);
    }
    phase(readyModel ? '正在识别' : active ? '准备摄像头' : '摄像头已关闭');
    status(readyModel ? '请举起左手并稍作停留。右手入镜时也会显示。' : text);
    display();
    hooks.wake();
  });
  function sample(s: Sample) {
    if (!selected || !readyModel) return;
    const now = performance.now();
    enforce(now);
    const width = video.videoWidth, height = video.videoHeight;
    const currentFormat = width + 'x' + height;
    if (format && currentFormat !== format) {
      camera.stop('分辨率改变，请重新启动并校准');
      return;
    }
    format = currentFormat;
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width; overlay.height = height;
    }
    if (setup && step === 'identify') {
      if (tracker.identifyLeft(s.hands, s.timestamp)) prepare('neutral', now);
      else status('请举起左手，手掌朝向镜头，稍作停留。');
    } else if (setup && prepareUntil && s.timestamp >= prepareUntil) {
      prepareUntil = 0;
      retryAt = now + 10000;
      cal.begin();
      phase('正在采集');
    }
    const obs = tracker.observe(s.hands, width, height, s.timestamp, s.leftShoulder);
    drawHands(ctx, s.hands, width, height, s.leftShoulder);
    if (cal.collecting) {
      cal.add(obs.pose, s.timestamp, obs.reason);
      status(cal.message);
      if (!cal.collecting) {
        if (cal.step) prepare(cal.step, now);
        else {
          setup = false; step = null; retryAt = 0;
          phase('左手设定完成');
          display();
          hooks.complete();
        }
      }
    }
    const raw = handInput.update(cal.profile, obs.pose, s.timestamp);
    measured = raw;
    const offset = raw?.verticalTravel ?? obs.pose?.shoulderOffset;
    const label = !s.leftShoulder ? '请让左肩入镜 · 俯仰回中' : offset == null ? '等待有效左手' : offset >= pitchEntryOffset ? '高于左肩 · 抬机头' : offset <= -pitchEntryOffset ? '低于左肩 · 压机头' : '左肩附近 · 俯仰中立';
    if (zone.textContent !== label) zone.textContent = label;
    tracking.sample(raw, s.timestamp);
    hooks.sample(!!raw, now, tracking.active && tracking.poll(now).state === 'ENGAGED');
    hooks.wake();
  }
  function openSetup() {
    selected = setup = true;
    clear();
    display();
    guide('identify');
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
    suspend('左手设定中，飞行已暂停');
    void camera.start();
  }
  retry.addEventListener('click', () => {
    if (!setup) return;
    if (!online) openSetup();
    else if (step && readyModel) {
      cal.timeout('手动重采当前动作');
      prepare(step, performance.now());
    }
  }, { signal });
  display();
  return {
    tracking, camera, enforce,
    get selected() { return selected; },
    get settingUp() { return setup; },
    get calibrated() { return readyModel && !!cal.profile && !setup; },
    get format() {
      const t = (video.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings();
      return t ? { width: t.width, height: t.height, frameRate: t.frameRate, delegate: 'CPU', worker: true } : null;
    },
    enable: openSetup,
    off() {
      const wasSetup = setup;
      selected = setup = false;
      step = null;
      camera.stop();
      clear();
      display();
      if (wasSetup) enable.focus({ preventScroll: true });
    },
    interrupt(reason: string) {
      if (selected) camera.stop(reason);
    },
  };
}
