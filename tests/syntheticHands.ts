import type { Page } from '@playwright/test';
export async function installSyntheticHands(page: Page, keepRealInference = false) {
  await page.addInitScript((keepWorker) => {
    let frameIntervalMs = 33, heightOffset = 0, leftSize = 1, leftXOffset = 0,
      angleCenter = 0,
      heightJitter = 0, angleJitter = 0, frame = 0,
      single = true, leftVisible = true, rightOffset = 0, rightAngle = 0;
    let shoulderY: number | null = 0.5;
    const shoulder = () => shoulderY === null ? null : { x: 0.69, y: shoulderY };
    Object.assign(window, {
      setShoulderY: (y: number | null) => { shoulderY = y; },
      setFrameInterval: (ms: number) => { frameIntervalMs = ms; },
      setLeftVisible: (visible: boolean) => { leftVisible = visible; },
      setRightPose: (offset: number, angle: number) => { rightOffset = offset; rightAngle = angle; },
      setLeftXOffset: (x: number) => { leftXOffset = x; },
      setLeftSize: (scale: number) => { leftSize = scale; },
      setPose: (offset: number, a: number, one: boolean) => {
        heightOffset = offset;
        angleCenter = a;
        single = one;
        leftVisible = true;
      },
    });
    Object.assign(window, { setJitter: (height: number, angle: number) => {
      heightJitter = height; angleJitter = angle;
    } });
    const hand = (side: number, offset: number, angle: number, scale = 1) => {
      // Rotate each landmark in pilot-view pixels, then project to the unmirrored camera.
      const cx = 320 + side * 120 + (side < 0 ? leftXOffset * 640 : 0), cy = 240 + 480 * offset;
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
      const offset = heightOffset + heightJitter * noise, angle = angleCenter + angleJitter * noise;
      return [...(single ? [] : [hand(1, rightOffset, rightAngle)]), ...(leftVisible ? [hand(-1, offset, angle, leftSize)] : [])];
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
              data.leftShoulder = shoulder();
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
                leftShoulder: shoulder(),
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
      return window.setTimeout(() => cb(performance.now(), {} as VideoFrameCallbackMetadata), frameIntervalMs);
    };
    HTMLVideoElement.prototype.cancelVideoFrameCallback = clearTimeout;
  }, keepRealInference);
}
