import type { Detection, Shoulder } from '../gesture/hands';

export interface Sample {
  timestamp: number;
  seq: number;
  hands: Detection[];
  leftShoulder: Shoulder | null;
}
type Reply =
  | (Sample & { kind: 'result'; epoch: number })
  | { kind: 'ready'; epoch: number }
  | { kind: 'fault'; epoch: number; message: string };
const cameraErrors: Record<string, string> = {
  NotAllowedError: '摄像头授权被拒绝或取消',
  NotFoundError: '未找到摄像头',
  NotReadableError: '摄像头被占用或无法读取',
  AbortError: '摄像头启动中断',
  OverconstrainedError: '摄像头不支持所请求的格式',
};

export class Camera {
  private epoch = 0;
  private stream: MediaStream | undefined;
  private worker: Worker | undefined;
  private callback = 0;
  private timer = 0;
  private lastSeq = 0;
  private lastTime = -Infinity;
  stats = { sent: 0, received: 0, dropped: 0, stale: 0 };
  constructor(
    private video: HTMLVideoElement,
    private sample: (s: Sample) => void,
    private status: (s: string, active: boolean) => void,
    private assets = new URL('./gesture-assets/', document.baseURI),
  ) {}

  get resources() {
    return {
      workers: Number(!!this.worker),
      tracks: this.stream?.getTracks().filter((t) => t.readyState === 'live').length ?? 0,
      inFlight: this.worker ? Number(this.inFlight) : 0,
    };
  }
  private inFlight = false;
  stop(message = '摄像头已关闭', notify = true) {
    ++this.epoch;
    this.inFlight = false;
    clearTimeout(this.timer);
    if (this.callback) this.video.cancelVideoFrameCallback(this.callback);
    this.callback = 0;
    this.worker?.terminate();
    this.worker = undefined;
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = undefined;
    this.video.pause();
    this.video.srcObject = null;
    if (notify) this.status(message, false);
  }
  async start() {
    this.stop('', false);
    const epoch = this.epoch;
    this.stats = { sent: 0, received: 0, dropped: 0, stale: 0 };
    this.lastSeq = 0;
    this.lastTime = -Infinity;
    this.status('等待摄像头授权…', true);
    try {
      if (
        !isSecureContext ||
        !navigator.mediaDevices?.getUserMedia ||
        !this.video.requestVideoFrameCallback ||
        typeof Worker === 'undefined' ||
        typeof createImageBitmap === 'undefined' ||
        typeof OffscreenCanvas === 'undefined'
      )
        throw new Error('需要支持摄像头和后台推理的桌面浏览器，请使用本机 Chrome');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
          facingMode: { ideal: 'user' },
        },
      });
      if (epoch !== this.epoch) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      this.stream = stream;
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState === 'ended') throw new Error('摄像头轨道已停止');
      track.onended = () => {
        if (epoch === this.epoch) this.stop('摄像头轨道已停止，请重新授权');
      };
      this.video.srcObject = stream;
      await this.video.play();
      if (epoch !== this.epoch) return;
      this.status('正在加载本地手部和左肩识别模型…', true);
      const worker = new Worker(new URL('worker.js', this.assets));
      this.worker = worker;
      const fault = (message: string) => {
        if (epoch === this.epoch) this.stop(message);
      };
      const watchdog = (message: string, ms: number) => {
        clearTimeout(this.timer);
        this.timer = window.setTimeout(() => fault(message), ms);
      };
      worker.onerror = () => fault('推理 Worker 失败，请确认使用 build:local 完整构建及支持 WebGL 的浏览器');
      worker.onmessageerror = () => fault('推理 Worker 消息无效');

      let frameSeq = 0;
      let expectedTime = 0;
      const capture = (timestamp: number) => {
        if (epoch !== this.epoch) return;
        this.callback = this.video.requestVideoFrameCallback(capture);
        // No backlog: sample the newest decoded frame when the worker is free.
        if (this.inFlight) {
          this.stats.dropped++;
          return;
        }
        this.inFlight = true;
        expectedTime = timestamp;
        const seq = ++frameSeq;
        watchdog('后台推理超时，请重新启动', 5000);
        void createImageBitmap(this.video)
          .then((frame) => {
            if (epoch !== this.epoch) {
              frame.close();
              return;
            }
            try {
              worker.postMessage({ kind: 'frame', frame, epoch, seq, timestamp }, [frame]);
              this.stats.sent++;
            } catch (e) {
              frame.close();
              throw e;
            }
          })
          .catch(() => fault('视频帧读取或传输失败'));
      };
      worker.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (epoch !== this.epoch || data.epoch !== epoch) return;
        if (data.kind === 'fault') {
          fault('本地模型或推理失败：' + data.message);
          return;
        }
        if (data.kind === 'ready') {
          watchdog('摄像头未送出新画面', 5000);
          this.status('识别就绪', true);
          this.callback = this.video.requestVideoFrameCallback(capture);
        } else if (
          data.kind === 'result' &&
          this.inFlight &&
          data.seq === frameSeq &&
          data.seq > this.lastSeq &&
          data.timestamp === expectedTime
        ) {
          this.inFlight = false;
          watchdog('摄像头未送出新画面', 5000);
          this.lastSeq = data.seq;
          if (data.timestamp <= this.lastTime || performance.now() - data.timestamp > 350) {
            this.stats.stale++;
            return;
          }
          this.lastTime = data.timestamp;
          this.stats.received++;
          this.sample(data);
        }
      };
      watchdog('本地模型加载超时，请核对模型文件', 30000);
      worker.postMessage({ kind: 'init', epoch });
    } catch (e) {
      if (epoch === this.epoch)
        this.stop((e instanceof Error && (cameraErrors[e.name] ?? e.message)) || '摄像头启动失败');
    }
  }
}
