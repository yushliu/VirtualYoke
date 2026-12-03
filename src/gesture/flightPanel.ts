import { HandPair } from './hands';
import { Calibration, axes } from './yoke';
import { drawHands } from './preview';
import { FlightTracking } from './flightTracking';
import { Camera, type Sample } from '../vision/camera';

const labels = {
  neutral: '水平中立',
  pull: '向身体后拉',
  push: '向摄像头前推',
  left: '向左转',
  right: '向右转',
};
interface Hooks {
  pause(reason: string): void;
  wake(): void;
  sample(valid: boolean, t: number, engaged: boolean): void;
  mark(message: string): void;
}
export function flightPanel(signal: AbortSignal, hooks: Hooks) {
  const element = (id: string) => document.getElementById(id)!;
  const btn = (id: string) => element(id) as HTMLButtonElement;
  const video = element('yoke-video') as HTMLVideoElement,
    overlay = element('yoke-hands') as HTMLCanvasElement;
  const ctx = overlay.getContext('2d')!,
    panel = element('yoke-panel'),
    message = element('yoke-message'),
    capture = btn('yoke-capture');
  const tracking = new FlightTracking();
  let selected = false,
    online = false,
    identified = false,
    collectingAt = 0,
    deadline = 0,
    previousState = '';
  let pair = new HandPair(),
    cal = new Calibration(),
    format = '';
  function fresh() {
    tracking.paused();
    pair = new HandPair();
    cal = new Calibration();
    identified = false;
    collectingAt = deadline = 0;
    format = '';
    previousState = '';
    ctx.clearRect(0, 0, overlay.width, overlay.height);
  }
  function controls() {
    panel.hidden = !selected;
    btn('yoke-enable').hidden = selected && online;
    btn('yoke-enable').textContent = selected ? '重试摄像头' : '启用双手飞行 · 摄像头';
    btn('yoke-off').hidden = !selected;
    capture.hidden = !online || !!cal.profile;
    capture.disabled = !readyModel || collectingAt !== 0 || cal.collecting;
    capture.textContent = !identified ? '识别左手' : cal.step ? '采集 · ' + labels[cal.step] : '校准完成';
  }
  function suspend(reason: string) {
    hooks.pause(reason);
    tracking.paused();
    hooks.wake();
  }
  function enforce(now: number) {
    if (cal.collecting && now >= deadline) {
      cal.timeout();
      message.textContent = cal.message;
      controls();
    }
    const out = tracking.poll(now);
    if (tracking.active && out.state !== previousState) {
      previousState = out.state;
      const names = {
        ENGAGED: '双手控制中',
        GRACE: '追踪中断，方向回中',
        ADJUSTING: '单手调节物理控制',
        TRACKING_PAUSED: '追踪暂停',
      } as Record<string, string>;
      message.textContent = names[out.state] ?? out.state;
      hooks.mark(message.textContent);
    }
    if (out.pause) {
      suspend('追踪丢失，回中稳定后手动继续');
      message.textContent = '追踪丢失，回中稳定后手动继续';
    }
    return out;
  }
  let readyModel = false;
  const camera = new Camera(video, sample, (text, active) => {
    online = active;
    readyModel = text === '识别就绪';
    message.textContent = readyModel ? '只举起自己的左手，点击识别左手。' : text;
    if (!active && selected) {
      fresh();
      suspend(text);
    }
    controls();
    hooks.wake();
  });
  function sample(s: Sample) {
    if (!selected || !readyModel) return;
    const now = performance.now();
    enforce(now); // Check the old deadline before accepting a potentially late regrip.
    const width = video.videoWidth,
      height = video.videoHeight,
      currentFormat = width + 'x' + height;
    if (format && currentFormat !== format) {
      camera.stop('分辨率改变，请重新启动并校准');
      return;
    }
    format = currentFormat;
    if (overlay.width !== width || overlay.height !== height) {
      overlay.width = width;
      overlay.height = height;
    }
    drawHands(ctx, s.hands, width, height);
    if (collectingAt && s.timestamp >= collectingAt) {
      collectingAt = 0;
      if (!identified) {
        identified = pair.identifyLeft(s.hands);
        message.textContent = identified
          ? '左手已确认。双手松握，点击采集后有 2 秒就位。'
          : '请只举左手后重试。';
      } else {
        cal.begin();
        deadline = now + 10000;
      }
    }
    const obs = pair.observe(s.hands, width, height, s.timestamp);
    if (cal.collecting) {
      cal.add(obs.pose, s.timestamp, obs.reason);
      message.textContent = cal.message + (cal.profile ? '，请回到水平中立位。' : '');
    }
    const raw = cal.profile && obs.pose ? axes(cal.profile, obs.pose) : null;
    tracking.sample(raw, Number(!!obs.left) + Number(!!obs.right), s.timestamp);
    hooks.sample(!!raw, now, tracking.active && tracking.poll(now).state === 'ENGAGED');
    if (cal.profile && !tracking.active)
      message.textContent = tracking.ready(now)
        ? '双手就绪，点击开始或继续。'
        : '请双手水平中立握持至少 0.3 秒。';
    controls();
    hooks.wake();
  }
  capture.addEventListener(
    'click',
    () => {
      collectingAt = performance.now() + 2000;
      message.textContent =
        identified && cal.step ? '请' + labels[cal.step] + '并保持。2 秒后采集。' : '请只举左手，保持 2 秒。';
      controls();
    },
    { signal },
  );
  controls();
  return {
    tracking,
    camera,
    enforce,
    get selected() {
      return selected;
    },
    get format() {
      const t = (video.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings();
      return t
        ? { width: t.width, height: t.height, frameRate: t.frameRate, delegate: 'CPU', worker: true }
        : null;
    },
    enable() {
      selected = true;
      fresh();
      suspend('切换双手飞行，等待授权与校准');
      void camera.start();
      controls();
    },
    off() {
      selected = false;
      camera.stop();
      fresh();
      controls();
    },
    interrupt(reason: string) {
      if (selected) camera.stop(reason);
    },
  };
}
