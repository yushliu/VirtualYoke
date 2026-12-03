import type { StepResult } from '../simulation/flight';
import { TRAINER } from '../simulation/trainer';
import { limit } from '../simulation/aerodynamics';

export function soundLevels(
  { state: s, readout: r }: StepResult,
  paused: boolean,
  volume: number,
  muted: boolean,
) {
  const crank = s.engine === 'starting';
  const shutdown = Math.max(0, 1 - s.engineElapsedS / TRAINER.stopS);
  const engine = {
    off: 0,
    starting: 0.07 + 0.07 * (1 + Math.sin(s.engineElapsedS * 36)),
    running: 0.09 + 0.12 * s.rpmNormalized + 0.035 * s.throttle,
    stopping: 0.14 * shutdown,
  }[s.engine];
  return {
    master: paused || muted || s.crashed ? 0 : volume * 0.52,
    engine,
    frequency: crank ? 24 + 8 * s.rpmNormalized : 31 + 72 * s.rpmNormalized,
    wind: 0.23 * limit(r.airspeedMps / 65, 0, 1),
    rumble: s.onGround ? 0.32 * limit(r.groundSpeedMps / 35, 0, 1) : 0,
    buzzer: !s.onGround && s.stallWarning && s.simTimeS % 0.55 < 0.28 ? 0.09 : 0,
  };
}

function createGraph(ctx: AudioContext) {
  const master = ctx.createGain();
  const nodes: AudioNode[] = [master];
  master.gain.value = 0;
  master.connect(ctx.destination);
  function voice(source: AudioNode) {
    const gain = ctx.createGain();
    nodes.push(gain);
    gain.gain.value = 0;
    source.connect(gain);
    gain.connect(master);
    return gain.gain;
  }
  const motor = ctx.createOscillator(),
    alarm = ctx.createOscillator();
  motor.type = 'sawtooth';
  alarm.type = 'square';
  alarm.frequency.value = 690;
  function filter(source: AudioNode, cutoff: number) {
    const f = ctx.createBiquadFilter();
    nodes.push(f);
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    source.connect(f);
    return f;
  }
  const noise = ctx.createBufferSource(),
    buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const samples = buffer.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  noise.buffer = buffer;
  noise.loop = true;
  const params = {
    master: master.gain,
    frequency: motor.frequency,
    engine: voice(filter(motor, 490)),
    wind: voice(filter(noise, 1800)),
    rumble: voice(filter(noise, 125)),
    buzzer: voice(alarm),
  };
  nodes.push(motor,alarm,noise);
  motor.start();
  alarm.start();
  noise.start();
  return {
    get nodeCount() { return nodes.length; },
    apply(levels: ReturnType<typeof soundLevels>, previous?: ReturnType<typeof soundLevels>) {
      for (const key of Object.keys(params) as (keyof typeof params)[])
        if (levels[key] !== previous?.[key]) params[key].setTargetAtTime(levels[key], ctx.currentTime, 0.025);
    },
    dispose() {
      motor.stop();
      alarm.stop();
      noise.stop();
      for (const node of nodes) node.disconnect();
      nodes.length = 0;
    },
  };
}
export class FlightAudio {
  private ctx?: AudioContext;
  private graph?: ReturnType<typeof createGraph>;
  private last?: ReturnType<typeof soundLevels>;
  constructor(private readonly blocked: (blocked: boolean) => void) {}
  get nodeCount() { return this.graph?.nodeCount ?? 0; }
  async enable() {
    try {
      if (!this.ctx) {
        this.ctx = new AudioContext();
        this.ctx.onstatechange = () => this.blocked(this.ctx?.state !== 'running');
      }
      this.graph ??= createGraph(this.ctx);
      if (this.ctx.state !== 'running') await this.ctx.resume();
      this.blocked(this.ctx.state !== 'running');
    } catch {
      this.blocked(true);
    }
  }
  update(s: StepResult, paused: boolean, volume: number, muted: boolean) {
    if (!this.graph) return;
    const next = soundLevels(s, paused, volume, muted);
    this.graph.apply(next, this.last);
    this.last = next;
  }
  dispose() {
    this.graph?.dispose();
    if (this.ctx) {
      this.ctx.onstatechange = null;
      void this.ctx.close();
    }
  }
}
