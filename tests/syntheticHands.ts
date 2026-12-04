import type { Page } from '@playwright/test';
export async function installSyntheticHands(page: Page, keepRealInference = false) {
  await page.addInitScript((keepWorker) => {
    let scaleCenter = 1,
      angleCenter = 0,
      scaleJitter = 0, angleJitter = 0, frame = 0,
      single = true, leftVisible = true, rightScale = 1, rightAngle = 0;
    Object.assign(window, {
      setLeftVisible: (visible: boolean) => { leftVisible = visible; },
      setRightPose: (scale: number, angle: number) => { rightScale = scale; rightAngle = angle; },
      setPose: (s: number, a: number, one: boolean) => {
        scaleCenter = s;
        angleCenter = a;
        single = one;
        leftVisible = true;
      },
    });
    Object.assign(window, { setJitter: (scale: number, angle: number) => {
      scaleJitter = scale; angleJitter = angle;
    } });
    const hand = (side: number, scale: number, angle: number) => {
      // Rotate each landmark in pilot-view pixels, then project to the unmirrored camera.
      const cx = 320 + side * 120, cy = 240;
      const points = Array.from({ length: 21 }, (_, i) => {
        const j = Math.floor((i - 1) / 4), k = (i - 1) % 4;
        const dx = i ? (j - 2.5) * 13 : 0, dy = i ? 43 + 10 * k : 0;
        const x = cx + scale * (dx * Math.cos(angle) - dy * Math.sin(angle));
        const y = cy + scale * (dx * Math.sin(angle) + dy * Math.cos(angle));
        return { x: 1 - x / 640, y: 1 - y / 480, z: 0 };
      });
      const world = points.map((p) => ({ ...p }));
      for (const mcp of [5, 9, 13, 17]) {
        const p = world[mcp]!;
        world[mcp + 1] = { ...p, y: p.y - 0.03 };
        world[mcp + 3] = { ...p, y: p.y + 0.01, z: 0.015 };
      }
      return { label: side < 0 ? 'Left' : 'Right', score: 0.98, points, world };
    };
    const fixtureHands = () => {
      const noise = [1, -1, 0.65, -0.65][frame++ % 4]!;
      const scale = scaleCenter * (1 + scaleJitter * noise), angle = angleCenter + angleJitter * noise;
      return [...(single ? [] : [hand(1, rightScale, rightAngle)]), ...(leftVisible ? [hand(-1, scale, angle)] : [])];
    };
    if (keepWorker) {
      // Preserve the actual WASM workload and original capture timestamps. Only the
      // handedness/landmarks are synthetic, after inference on the test-pattern frame.
      const timing: { seq: number; acquired: number; returned: number }[] = [];
      Object.assign(window, { soakTiming: timing });
      const NativeWorker = window.Worker;
      window.Worker = class extends NativeWorker {
        constructor(url: URL | string, options?: WorkerOptions) {
          super(url, options);
          this.addEventListener('message', ({ data }) => {
            if (data.kind === 'result') {
              data.hands = fixtureHands();
              timing.push({ seq: data.seq, acquired: data.timestamp, returned: performance.now() });
              if (timing.length > 20) timing.shift();
            }
          });
        }
      };
      return;
    }
    class SyntheticWorker {
      onmessage: ((e: { data: object }) => void) | null = null;
      postMessage(d: { kind: string; epoch: number; seq: number; timestamp: number; frame?: ImageBitmap }) {
        d.frame?.close();
        const reply =
          d.kind === 'init'
            ? { kind: 'ready', epoch: d.epoch }
            : {
                kind: 'result',
                epoch: d.epoch,
                seq: d.seq,
                timestamp: d.timestamp,
                hands: fixtureHands(),
              };
        this.onmessage?.({ data: reply });
      }
      terminate() {}
    }
    Object.assign(window, {
      Worker: SyntheticWorker,
      createImageBitmap: async () => ({ close: () => {} }),
    });
    HTMLVideoElement.prototype.requestVideoFrameCallback = function (cb) {
      return window.setTimeout(() => cb(performance.now(), {} as VideoFrameCallbackMetadata), 33);
    };
    HTMLVideoElement.prototype.cancelVideoFrameCallback = clearTimeout;
  }, keepRealInference);
}
