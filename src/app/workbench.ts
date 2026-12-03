import { TICKS_PER_SECOND } from '../core/units';
import { createScene } from '../rendering/scene';
import { referenceWorld } from '../world/query';
import { SimulationSession } from './session';

export function mountWorkbench(): () => void {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
  const status = document.getElementById('status')!;
  const toggle = document.querySelector<HTMLButtonElement>('#toggle')!;
  const reset = document.querySelector<HTMLButtonElement>('#reset')!;
  const tick = document.getElementById('tick')!;
  const time = document.getElementById('sim-time')!;
  const debt = document.getElementById('debt')!;
  document.getElementById('frequency')!.textContent = String(TICKS_PER_SECOND);

  const session = new SimulationSession(referenceWorld);
  const scene = createScene(canvas);
  const listeners = new AbortController();
  const options = { signal: listeners.signal };
  let frameId = 0;

  function refresh() {
    const { state } = session.current;
    tick.textContent = String(state.tick);
    time.textContent = state.simTimeS.toFixed(2);
    debt.textContent = String(Math.round(session.droppedMs));
    toggle.disabled = session.hasReason('hidden') || session.hasReason('context') || session.hasReason('fault');
    reset.disabled = false;
    toggle.textContent = session.paused ? (state.tick === 0 ? '开始仿真' : '继续仿真') : '暂停';
    let message = state.tick === 0 ? '场景就绪' : '已暂停';
    if (session.hasReason('fault')) message = '仿真已暂停，请重置。' + session.fault;
    else if (session.hasReason('context')) message = '图形上下文已丢失，恢复后可继续。';
    else if (session.hasReason('hidden')) message = '页面已隐藏，返回后可继续。';
    else if (session.hasReason('overload')) message = '渲染延迟过高，仿真已暂停。';
    else if (!session.paused) message = '仿真运行中';
    if (status.textContent !== message) status.textContent = message;
  }

  function draw() {
    if (!session.hasReason('context')) scene.draw(session.previous.state, session.current.state, session.alpha);
  }

  function frame(nowMs: number) {
    session.frame(nowMs);
    session.events.drain();
    draw();
    refresh();
    // A paused viewport only needs a redraw on a resize or a lifecycle change.
    frameId = session.paused ? 0 : requestAnimationFrame(frame);
  }

  function sync() {
    cancelAnimationFrame(frameId);
    draw();
    refresh();
    frameId = session.paused ? 0 : requestAnimationFrame(frame);
  }

  toggle.addEventListener('click', () => {
    if (session.paused) session.resume();
    else session.pause('manual');
    sync();
  }, options);
  reset.addEventListener('click', () => { session.reset(); sync(); }, options);
  window.addEventListener('blur', () => session.input.clearTransient(), options);
  function visibilityChanged() {
    if (document.hidden) session.pause('hidden');
    else session.clearExternal('hidden');
    sync();
  }
  document.addEventListener('visibilitychange', visibilityChanged, options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    session.pause('context');
    sync();
  }, options);
  canvas.addEventListener('webglcontextrestored', () => {
    session.clearExternal('context');
    sync();
  }, options);
  visibilityChanged();
  return () => {
    listeners.abort();
    cancelAnimationFrame(frameId);
    scene.dispose();
  };
}
