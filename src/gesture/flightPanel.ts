import { HandPair } from './hands';
import { Calibration, axes } from './yoke';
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
    retry = btn('yoke-capture'),
    enable = btn('yoke-enable'),
    off = btn('yoke-off');
  const animate = motionGuide(element('guide-motion') as HTMLCanvasElement, signal);
  const progress = Array.from(panel.querySelectorAll('.setup-steps li'));
  const tracking = new FlightTracking();
  let selected = false, setup = false, online = false, readyModel = false;
  let step: GuideStep | null = null, prepareUntil = 0, deadline = 0;
  let leftSince = 0, lastLeft = -Infinity, leftLabel = '';
  let pair = new HandPair(), cal = new Calibration(), format = '', previousState = '';
  function status(text: string) {
    if (message.textContent !== text) message.textContent = text;
  }
  function phase(text: string) {
    if (stage.textContent !== text) stage.textContent = text;
  }
  function clear() {
    tracking.paused();
    pair = new HandPair();
    cal = new Calibration();
    prepareUntil = deadline = leftSince = 0;
    lastLeft = -Infinity;
    leftLabel = format = previousState = '';
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }
  function display() {
    home.classList.toggle('in-yoke-setup', setup);
    panel.hidden = !selected;
    enable.textContent = selected ? '重新设定双手' : '双手设定 · 启用摄像头';
    off.textContent = setup ? '取消设定，返回' : '关闭摄像头，切到键盘';
    retry.hidden = !setup || (online && (!readyModel || step === 'identify' || prepareUntil > 0 || cal.collecting));
    retry.textContent = online ? '重试这一步' : '重试摄像头';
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
    element('guide-view').textContent = next === 'pull' || next === 'push' ? '侧面' : '镜像正面';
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
    prepareUntil = now + 1600;
    deadline = 0;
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
    if (cal.collecting && now >= deadline) {
      cal.timeout();
      deadline = 0;
      phase('等待重试');
      status(cal.message);
      display();
    }
    const out = tracking.poll(now);
    if (tracking.active && out.state !== previousState) {
      previousState = out.state;
      const names: Record<string, string> = {
        ENGAGED: '双手控制中', GRACE: '追踪中断，方向回中',
        ADJUSTING: '单手调节物理控制', TRACKING_PAUSED: '追踪暂停',
      };
      phase('双手操纵盘');
      status(names[out.state] ?? out.state);
      hooks.mark(message.textContent!);
    }
    if (out.pause) {
      suspend('追踪丢失，回中稳定后手动继续');
      status('追踪丢失，回中稳定后手动继续');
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
    status(readyModel ? '只举左手并稍作停留，识别后会自动进入下一步。' : text);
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
    drawHands(ctx, s.hands, width, height);
    if (setup && step === 'identify') {
      if (pair.identifyLeft(s.hands)) {
        const label = s.hands[0]!.label;
        if (label !== leftLabel || s.timestamp - lastLeft > 250) leftSince = s.timestamp;
        leftLabel = label;
        lastLeft = s.timestamp;
        if (s.timestamp - leftSince >= 450) prepare('neutral', now);
      } else {
        leftLabel = '';
        status(s.hands.length > 1 ? '镜头里有两只手。请先把右手放到画面外。' : '请把左手举到画面中，手掌朝向镜头。');
      }
    } else if (setup && prepareUntil && s.timestamp >= prepareUntil) {
      prepareUntil = 0;
      deadline = now + 10000;
      cal.begin();
      phase('正在采集');
    }
    const obs = pair.observe(s.hands, width, height, s.timestamp);
    if (cal.collecting) {
      cal.add(obs.pose, s.timestamp, obs.reason);
      status(cal.message);
      if (!cal.collecting) {
        if (cal.step) prepare(cal.step, now);
        else {
          setup = false; step = null; deadline = 0;
          phase('双手设定完成');
          display();
          enable.focus({ preventScroll: true });
          hooks.complete();
        }
      }
    }
    const raw = cal.profile && obs.pose ? axes(cal.profile, obs.pose) : null;
    tracking.sample(raw, Number(!!obs.left) + Number(!!obs.right), s.timestamp);
    hooks.sample(!!raw, now, tracking.active && tracking.poll(now).state === 'ENGAGED');
    if (cal.profile && !tracking.active)
      status(tracking.ready(now) ? '双手就绪，点击开始或继续。' : '请双手回到水平中立位，保持至少 0.3 秒。');
    hooks.wake();
  }
  function openSetup() {
    selected = setup = true;
    clear();
    display();
    guide('identify');
    window.scrollTo(0, 0);
    title.focus({ preventScroll: true });
    suspend('双手设定中，飞行已暂停');
    void camera.start();
  }
  retry.addEventListener('click', () => {
    if (!setup) return;
    if (!online) openSetup();
    else if (step && readyModel) prepare(step, performance.now());
  }, { signal });
  display();
  return {
    tracking, camera, enforce,
    get selected() { return selected; },
    get settingUp() { return setup; },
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
