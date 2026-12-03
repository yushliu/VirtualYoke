import { degrees, feet, knots } from '../core/units';
import { createScene } from '../rendering/scene';
import type { Quality } from '../rendering/terrain';
import { createWorld, WORLD } from '../world/terrain';
import type { SimEvent } from '../simulation/flight';
import { SimulationSession } from './session';

export function mountWorkbench(): () => void {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const canvas = el<HTMLCanvasElement>('scene'),
    toggle = el<HTMLButtonElement>('toggle'),
    reset = el<HTMLButtonElement>('reset');
  const engine = el<HTMLButtonElement>('engine'),
    brake = el<HTMLButtonElement>('brake'),
    slider = el<HTMLInputElement>('throttle');
  const less = el<HTMLButtonElement>('less'),
    more = el<HTMLButtonElement>('more');
  const world = createWorld(),
    session = new SimulationSession(world),
    scene = createScene(canvas, world.seed);
  const listeners = new AbortController(),
    options = { signal: listeners.signal };
  const fields = new Map<string, HTMLElement>();
  const show = (id: string, value: string) => {
    let node = fields.get(id);
    if (!node) {
      node = el(id);
      fields.set(id, node);
    }
    if (node.textContent !== value) node.textContent = value;
  };
  let frameId = 0,
    lastEvent = 'GF01 · 09';
  const labels = {
    EngineStarted: '发动机已启动',
    EngineStopped: '发动机已关闭',
    Liftoff: '离地',
    Touchdown: '接地',
    Crash: '撞击',
    StallEntered: '进入失速',
    StallRecovered: '恢复升力',
    BoundaryWarning: '接近世界边界',
    BoundaryContact: '边界接触',
    EngineToggleRequested: '',
  };
  const reasons: Record<string, string> = {
    sink: '下降过快',
    attitude: '接地姿态超限',
    airframe: '机体触地',
    water: '撞水',
    terrain: '撞地',
  };
  function record(event: SimEvent) {
    if (!labels[event.type]) return;
    const hit = event.impact;
    lastEvent = labels[event.type] + ' · ' + (event.tick / 60).toFixed(1) + ' s';
    if (hit) lastEvent += ' · ' + (hit.runwayId ?? hit.surface) + ' · ' + hit.velocity.y.toFixed(2) + ' m/s';
    if (hit?.reason) lastEvent += ' · ' + reasons[hit.reason];
  }
  function refresh() {
    const { state: s, readout: r } = session.current;
    show('tick', String(s.tick));
    show('sim-time', s.simTimeS.toFixed(2));
    show('debt', String(Math.round(session.droppedMs)));
    show('speed', knots(r.airspeedMps).toFixed(0));
    show('altitude', feet(r.altitudeMslM).toFixed(0));
    show('heading', String(Math.round(degrees(r.headingRad)) % 360).padStart(3, '0'));
    show('east', s.position.x.toFixed(1));
    show('south', s.position.z.toFixed(1));
    show('bank', degrees(r.rollRad).toFixed(1));
    show('pitch', degrees(r.pitchRad).toFixed(1));
    show('vertical', r.verticalSpeedMps.toFixed(2));
    const stats = scene.stats();
    show('chunks', [stats.meshes, stats.vertices, stats.queued].join(' / '));
    show(
      'contact',
      { parked: '停稳', groundRoll: '滑跑', airborne: '飞行中', landingRoll: '着陆滑跑' }[s.contact],
    );
    show(
      'warning',
      s.crashed
        ? '已撞击'
        : s.stalled
          ? '失速'
          : s.stallWarning
            ? '接近失速'
            : Math.max(Math.abs(s.position.x), Math.abs(s.position.z)) > WORLD.extent - WORLD.warningMargin
              ? '接近世界边界'
              : '',
    );
    show('event', lastEvent);
    show('rpm', { off: '已关闭', starting: '启动中', running: '运转中', stopping: '关车中' }[s.engine]);
    const power = String(Math.round(s.throttle * 100));
    show('power', power + '%');
    slider.value = power;
    brake.setAttribute('aria-pressed', String(s.appliedBrake > 0));
    engine.firstChild!.textContent = s.engine === 'running' ? '关车 ' : '点火 ';
    toggle.disabled =
      session.hasReason('hidden') || session.hasReason('context') || session.hasReason('fault') || s.crashed;
    reset.disabled = false;
    for (const b of [brake, slider, less, more, engine]) b.disabled = session.paused;
    show('toggle', session.paused ? (s.tick === 0 ? '开始仿真' : '继续仿真') : '暂停');
    let message = s.tick === 0 ? '场景就绪' : '已暂停';
    if (s.crashed) message = '飞行已终止，请重置';
    else if (session.hasReason('fault')) message = '仿真已暂停，请重置。' + session.fault;
    else if (session.hasReason('context')) message = '图形上下文已丢失，恢复后可继续。';
    else if (session.hasReason('hidden')) message = '页面已隐藏，返回后可继续。';
    else if (session.hasReason('overload')) message = '渲染延迟过高，仿真已暂停。';
    else if (!session.paused) message = '仿真运行中';
    show('status', message);
    for (const view of ['cockpit', 'chase'] as const)
      el(view).setAttribute('aria-pressed', String(scene.view === view));
  }
  function frame(now: number) {
    frameId = 0;
    session.frame(now);
    for (const event of session.events.drain()) record(event);
    if (!session.hasReason('context'))
      scene.draw(session.previous.state, session.current.state, session.alpha, now);
    refresh();
    if (
      !document.hidden &&
      !session.hasReason('context') &&
      (!session.paused || scene.stats().queued || scene.lookOffset > 0)
    )
      wake();
  }
  function wake() {
    if (!frameId) frameId = requestAnimationFrame(frame);
  }
  function pauseOrResume() {
    if (session.paused) session.resume();
    else session.pause('manual');
    refresh();
    wake();
  }
  function setView(view: 'cockpit' | 'chase') {
    scene.setView(view);
    refresh();
    wake();
  }
  toggle.addEventListener('click', pauseOrResume, options);
  reset.addEventListener(
    'click',
    () => {
      session.reset();
      scene.reset();
      lastEvent = 'GF01 · 09';
      refresh();
      wake();
    },
    options,
  );
  engine.addEventListener('click', () => session.input.enqueue({ type: 'toggleEngine' }), options);
  slider.addEventListener(
    'input',
    () => session.input.enqueue({ type: 'setThrottle', value: Number(slider.value) / 100 }),
    options,
  );
  function hold(button: HTMLButtonElement, apply: (down: boolean) => void) {
    button.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button === 0) {
          button.setPointerCapture(e.pointerId);
          apply(true);
        }
      },
      options,
    );
    for (const event of ['pointerup', 'pointercancel', 'lostpointercapture'])
      button.addEventListener(event, () => apply(false), options);
    button.addEventListener(
      'keydown',
      (e) => {
        if (e.code === 'Space' || e.code === 'Enter') {
          e.preventDefault();
          apply(true);
        }
      },
      options,
    );
    button.addEventListener(
      'keyup',
      (e) => {
        if (e.code === 'Space' || e.code === 'Enter') apply(false);
      },
      options,
    );
    button.addEventListener('blur', () => apply(false), options);
  }
  hold(brake, (down) => session.input.brakeButton(down));
  hold(less, (down) => session.input.key('ThrottleDownButton', down));
  hold(more, (down) => session.input.key('ThrottleUpButton', down));
  for (const view of ['cockpit', 'chase'] as const)
    el(view).addEventListener('click', () => setView(view), options);
  el<HTMLSelectElement>('quality').addEventListener(
    'change',
    (e) => {
      scene.setQuality((e.target as HTMLSelectElement).value as Quality);
      wake();
    },
    options,
  );
  const held = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyB']);
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.matches('input,textarea,select')))
      )
        return;
      if (held.has(e.code)) {
        e.preventDefault();
        if (!session.paused && !e.repeat) session.input.key(e.code, true);
        return;
      }
      if (e.repeat) return;
      if (e.code === 'KeyG' && !session.paused) session.input.enqueue({ type: 'toggleEngine' });
      else if (e.code === 'Digit1' || e.code === 'Digit2') setView(e.code === 'Digit1' ? 'cockpit' : 'chase');
      else if (e.code === 'KeyP' || e.code === 'Escape') pauseOrResume();
      else return;
      e.preventDefault();
    },
    options,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      if (held.has(e.code)) session.input.key(e.code, false);
    },
    options,
  );
  window.addEventListener('blur', () => session.input.clearTransient(), options);
  canvas.addEventListener('pointermove', wake, options);
  const resize = new ResizeObserver(wake);
  resize.observe(canvas);
  function visibilityChanged() {
    if (document.hidden) session.pause('hidden');
    else session.clearExternal('hidden');
    refresh();
    wake();
  }
  document.addEventListener('visibilitychange', visibilityChanged, options);
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      session.pause('context');
      refresh();
    },
    options,
  );
  canvas.addEventListener(
    'webglcontextrestored',
    () => {
      session.clearExternal('context');
      refresh();
      wake();
    },
    options,
  );
  visibilityChanged();
  return () => {
    listeners.abort();
    resize.disconnect();
    cancelAnimationFrame(frameId);
    scene.dispose();
  };
}
