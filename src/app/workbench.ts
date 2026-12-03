import { flightPanel } from '../gesture/flightPanel';
import { yokeDirection } from '../input/yokeDirection';
import { FlightPerformance } from './flightPerformance';
import { degrees, feet, knots } from '../core/units';
import { createScene } from '../rendering/scene';
import type { Quality } from '../rendering/terrain';
import { createWorld, WORLD } from '../world/terrain';
import type { SimEvent } from '../simulation/flight';
import { FlightAudio } from '../audio/sound';
import { mountPanel } from '../instruments/panel';
import { mountMap } from '../map/chart';
import { SaveRepository, defaults } from '../storage/repository';
import { flightLog } from './flightLog';
import { SimulationSession } from './session';

export function mountWorkbench(): () => void {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const canvas = el<HTMLCanvasElement>('scene'),
    toggle = el<HTMLButtonElement>('toggle'),
    reset = el<HTMLButtonElement>('reset');
  const home = canvas.closest('main')!;
  const engine = el<HTMLButtonElement>('engine'),
    brake = el<HTMLButtonElement>('brake'),
    slider = el<HTMLInputElement>('throttle');
  const less = el<HTMLButtonElement>('less'),
    more = el<HTMLButtonElement>('more');
  const repository = new SaveRepository(() => window.localStorage);
  let settings = { ...defaults },
    saved: ReturnType<SaveRepository['loadFlight']>;
  function notice(message: string) {
    const node = el('notice');
    node.textContent = message;
    node.hidden = !message;
  }
  try {
    settings = repository.loadSettings();
  } catch {
    notice('设置读取失败，已使用默认设置。');
  }
  try {
    saved = repository.loadFlight();
  } catch {
    notice('存档无法读取，可能已损坏、版本不兼容或存储受限。可开始新飞行。');
  }
  let world = saved?.world ?? createWorld(),
    session = new SimulationSession(world),
    scene = createScene(canvas, world.seed);
  const panel = mountPanel(el('six-pack'));
  const audio = new FlightAudio((blocked) => {
    el('enable-audio').hidden = !blocked;
  });
  let flightStarted = false,
    nextSave = 600;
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
  const buildFile =
    document.querySelector<HTMLScriptElement>('script[type="module"][src]')?.getAttribute('src') ?? 'dev';
  const log = flightLog(listeners.signal, buildFile);
  const quality = el<HTMLSelectElement>('quality'),
    prefQuality = el<HTMLSelectElement>('pref-quality');
  const volume = el<HTMLInputElement>('volume'),
    mute = el<HTMLInputElement>('mute');
  const preferences = el<HTMLDialogElement>('preferences');
  function storeSettings() {
    try {
      repository.saveSettings(settings);
    } catch {
      notice('设置无法写入本地存储。本次飞行仍可使用所选设置。');
    }
  }
  let meter: FlightPerformance | undefined,
    lastDropped = 0,
    lastStale = 0;
  let modeChanges = 0,
    resets = 0;
  const yoke = flightPanel(listeners.signal, {
    pause(reason) {
      session.pause('manual');
      meter?.pause();
      meter?.event(performance.now(), reason);
      notice(reason);
      log.mark(reason);
    },
    wake,
    sample(valid, t, engaged) {
      meter?.sample(valid, t, engaged);
    },
    mark: log.mark,
    complete() {
      notice('双手设定完成，请回到中立位后开始或继续飞行。');
      log.mark('双手校准完成');
    },
  });
  function switchMode(ai: boolean) {
    directionDown.clear();
    session.pause('manual');
    meter?.pause();
    if (ai) yoke.enable();
    else {
      yoke.off();
      notice('键盘飞行已就绪，请手动继续。');
    }
    if (meter) {
      modeChanges++;
      meter.event(performance.now(), ai ? 'AI ON' : 'AI OFF');
    }
    settings.preferredMode = ai ? 'ai' : 'keyboard';
    storeSettings();
    log.mark(ai ? '方向控制切换为双手 AI' : '方向控制切换为键盘');
    refresh();
    wake();
  }
  el('yoke-enable').addEventListener('click', () => switchMode(true), options);
  el('yoke-off').addEventListener('click', () => switchMode(false), options);
  const perfButton = el('perf-toggle'),
    perfOutput = el<HTMLTextAreaElement>('perf-output');
  let cameraFormat = yoke.format;
  function finishMeasurement() {
    if (!meter) return;
    perfOutput.value = JSON.stringify(
      {
        version: '0.1.0',
        build: buildFile,
        date: new Date().toISOString(),
        seed: world.seed,
        quality: settings.quality,
        viewport: [innerWidth, innerHeight],
        browser: navigator.userAgent,
        camera: cameraFormat,
        modeChanges,
        resets,
        ...meter.report(),
      },
      null,
      2,
    );
    perfOutput.hidden = false;
    meter = undefined;
    perfButton.textContent = '开始性能测量';
    show('perf-status', '报告已生成');
  }
  perfButton.addEventListener(
    'click',
    () => {
      if (meter) {
        finishMeasurement();
        return;
      }
      meter = new FlightPerformance(performance.now());
      lastDropped = yoke.camera.stats.dropped;
      lastStale = yoke.camera.stats.stale;
      modeChanges = resets = 0;
      cameraFormat = yoke.format;
      perfOutput.hidden = true;
      perfButton.textContent = '结束并生成报告';
      wake();
    },
    options,
  );
  let mapEvents = new AbortController();
  let map = mountMap(world, settings, storeSettings, wake, mapEvents.signal);
  function applySettings() {
    quality.value = prefQuality.value = settings.quality;
    volume.value = String(Math.round(settings.volume * 100));
    mute.checked = settings.mute;
    scene.setQuality(settings.quality);
    el('seed').textContent = String(world.seed);
  }
  applySettings();
  function save(manual = false) {
    if (!flightStarted || session.hasReason('fault') || session.current.state.crashed) return false;
    try {
      if (!repository.saveFlight(world.seed, session.current.state, scene.view)) return false;
      if (manual) {
        notice('飞行已保存。重新打开后可读取并手动继续。');
        log.mark('手动保存');
      }
      return true;
    } catch {
      notice('飞行未能保存，请检查浏览器存储权限或可用空间。');
      return false;
    }
  }
  function resetFlight(seed: number) {
    if (meter) {
      resets++;
      meter.event(performance.now(), 'reset');
      meter.pause();
    }
    yoke.interrupt('航班重置，请重新启用摄像头并校准');
    directionDown.clear();
    log.reset();
    notice('');
    if (seed !== world.seed) {
      world = createWorld(seed);
      session = new SimulationSession(world);
      scene.dispose();
      scene = createScene(canvas, seed);
      mapEvents.abort();
      mapEvents = new AbortController();
      map = mountMap(world, settings, storeSettings, wake, mapEvents.signal);
    } else {
      session.reset();
      scene.reset();
      map.reset();
    }
    flightStarted = false;
    nextSave = 600;
    lastEvent = 'GF01 · 09';
    // Keep the previous valid flight available until the operator starts or saves another.
    try {
      saved = repository.loadFlight();
    } catch {
      saved = undefined;
    }
    applySettings();
    refresh();
    wake();
  }
  el('continue').addEventListener(
    'click',
    () => {
      if (!saved) return;
      const flight = saved;
      resetFlight(flight.world.seed);
      session.restore(flight.state);
      scene.setView(flight.camera);
      flightStarted = true;
      nextSave = flight.state.tick + 600;
      lastEvent = '已读取存档';
      notice('已读取存档。松开方向键，点击继续仿真。');
      refresh();
      wake();
    },
    options,
  );
  el('save').addEventListener('click', () => save(true), options);
  window.addEventListener(
    'pagehide',
    () => {
      save();
      yoke.interrupt('离开页面，摄像头已关闭');
    },
    options,
  );
  el('settings').addEventListener(
    'click',
    () => {
      if (!session.paused) {
        session.pause('manual');
        yoke.tracking.paused();
        log.mark('打开设置，暂停');
      }
      refresh();
      preferences.showModal();
    },
    options,
  );
  el('close-settings').addEventListener('click', () => preferences.close(), options);
  el('new-world').addEventListener(
    'click',
    () => {
      if (!window.confirm('生成新种子并回到 GF01 跑道？')) return;
      const seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
      preferences.close();
      resetFlight(seed === world.seed ? (seed + 1) >>> 0 : seed);
      flightStarted = true;
      if (save()) notice('已生成新世界，飞行已暂停。');
      refresh();
    },
    options,
  );
  function changeQuality(value: string) {
    settings.quality = value as Quality;
    applySettings();
    storeSettings();
    log.mark('地形 ' + value);
    meter?.event(performance.now(), 'LOD ' + value);
    wake();
  }
  prefQuality.addEventListener('change', () => changeQuality(prefQuality.value), options);
  volume.addEventListener(
    'input',
    () => {
      settings.volume = Number(volume.value) / 100;
      storeSettings();
      refresh();
    },
    options,
  );
  mute.addEventListener(
    'change',
    () => {
      settings.mute = mute.checked;
      storeSettings();
      refresh();
    },
    options,
  );
  el('enable-audio').addEventListener(
    'click',
    () => {
      void audio.enable();
      wake();
    },
    options,
  );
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
    log.event(event, session.current);
    if (!labels[event.type]) return;
    const hit = event.impact;
    lastEvent = labels[event.type] + ' · ' + (event.tick / 60).toFixed(1) + ' s';
    if (hit) lastEvent += ' · ' + (hit.runwayId ?? hit.surface) + ' · ' + hit.velocity.y.toFixed(2) + ' m/s';
    if (hit?.reason) lastEvent += ' · ' + reasons[hit.reason];
  }
  function refresh() {
    const { state: s, readout: r } = session.current;
    home.classList.toggle('flight-started', flightStarted);
    el('six-pack').hidden = scene.view === 'chase';
    if (scene.view === 'cockpit') panel(session.current);
    for (const [id, value] of [
      ['aileron', s.applied.roll],
      ['elevator', s.applied.pitch],
      ['rudder', s.applied.yaw],
    ] as const)
      show(id, Math.round(value * 100) + '%');
    el('continue').hidden = flightStarted || !saved;
    el('save').hidden = !flightStarted || !session.paused || s.crashed;
    audio.update(session.current, session.paused, settings.volume, settings.mute);
    log.update(session.current, world.seed, settings.quality, yoke.selected);
    show('flight-mode', yoke.selected ? '双手 AI' : '键盘飞行');
    show(
      'mode-hint',
      yoke.selected
        ? '方向由双手控制 · R/F 油门 · G 点火 · B 刹车'
        : settings.preferredMode === 'ai'
          ? '首选双手。也可直接开始键盘飞行。'
          : '方向由键盘控制',
    );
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
      session.hasReason('hidden') ||
      session.hasReason('context') ||
      session.hasReason('fault') ||
      s.crashed ||
      (session.paused && yoke.selected && !yoke.tracking.ready(performance.now()));
    reset.disabled = false;
    for (const b of [brake, slider, less, more, engine]) b.disabled = session.paused;
    show(
      'toggle',
      session.paused ? (!flightStarted ? (saved ? '新建飞行' : '开始仿真') : '继续仿真') : '暂停',
    );
    let message = !flightStarted && s.tick === 0 ? '场景就绪' : '已暂停';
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
    const wall = performance.now();
    const input = yoke.enforce(wall);
    const before = session.current.state.tick,
      debtBefore = session.droppedMs;
    session.frame(
      now,
      yoke.selected
        ? (snap) => {
            meter?.applied(input.stamp, performance.now());
            return yokeDirection(snap, input.pitch, input.roll, input.gain);
          }
        : undefined,
    );
    if (session.paused && yoke.tracking.active) yoke.tracking.paused();
    for (const event of session.events.drain()) record(event);
    if (!session.paused && session.current.state.tick >= nextSave) {
      save();
      nextSave = session.current.state.tick + 600;
    }
    if (!yoke.settingUp) {
      map.draw(session.current, now, session.paused);
      if (!session.hasReason('context'))
        scene.draw(session.previous.state, session.current.state, session.alpha, now, yoke.selected);
    }
    refresh();
    if (meter) {
      const stats = scene.stats(),
        camera = yoke.camera.stats;
      cameraFormat = yoke.format ?? cameraFormat;
      meter.frame(
        wall,
        {
          running: !session.paused,
          airborne: !session.current.state.onGround,
          ai: yoke.selected,
          tracking: input.state === 'ENGAGED',
          steps: session.current.state.tick - before,
          debt: session.droppedMs - debtBefore,
          dropped: camera.dropped >= lastDropped ? camera.dropped - lastDropped : camera.dropped,
          stale: camera.stale >= lastStale ? camera.stale - lastStale : camera.stale,
        },
        {
          chunks: stats.meshes,
          tiles: map.tileCount,
          geometries: stats.gpu,
          textures: stats.textures,
          audioNodes: audio.nodeCount,
          ...yoke.camera.resources,
        },
      );
      lastDropped = camera.dropped;
      lastStale = camera.stale;
      show(
        'perf-status',
        wall < meter.started + 30000 ? '预热中' : '已测 ' + Math.floor(meter.measuredMs / 1000) + ' 秒',
      );
      if (meter.measuredMs >= 900000) finishMeasurement();
    }
    if (
      !document.hidden &&
      !session.hasReason('context') &&
      (meter || !session.paused || (!yoke.settingUp && (scene.stats().queued || scene.lookOffset > 0)))
    )
      wake();
  }
  function wake() {
    if (!frameId) frameId = requestAnimationFrame(frame);
  }
  function pauseOrResume() {
    if (session.paused) {
      if (!yoke.selected && directionDown.size) {
        notice('请先松开方向键再继续。');
        return;
      }
      if (yoke.selected && !yoke.tracking.resume(performance.now())) {
        notice('请校准后回到水平中立握持。');
        return;
      }
      session.resume();
      if (!session.paused) {
        flightStarted = true;
        notice('');
        if (!yoke.selected && settings.preferredMode !== 'keyboard') {
          settings.preferredMode = 'keyboard';
          storeSettings();
        }
        void audio.enable();
        meter?.event(performance.now(), 'resume');
        log.mark('开始 / 继续');
      }
    } else {
      session.pause('manual');
      yoke.tracking.paused();
      meter?.pause();
      meter?.event(performance.now(), 'manual pause');
      log.mark('手动暂停');
    }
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
      resetFlight(world.seed);
    },
    options,
  );
  engine.addEventListener(
    'click',
    () => {
      physical();
      session.input.enqueue({ type: 'toggleEngine' });
    },
    options,
  );
  slider.addEventListener(
    'input',
    () => {
      physical();
      session.input.enqueue({ type: 'setThrottle', value: Number(slider.value) / 100 });
    },
    options,
  );
  function physical() {
    yoke.tracking.physical(performance.now());
  }
  function hold(button: HTMLButtonElement, apply: (down: boolean) => void) {
    button.addEventListener(
      'pointerdown',
      (e) => {
        if (e.button === 0) {
          button.setPointerCapture(e.pointerId);
          physical();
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
          physical();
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
      changeQuality((e.target as HTMLSelectElement).value);
    },
    options,
  );
  const held = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyF', 'KeyB']);
  const directions = new Set(['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE']),
    directionDown = new Set<string>();
  window.addEventListener(
    'keydown',
    (e) => {
      if (
        preferences.open ||
        e.defaultPrevented ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        (e.target instanceof HTMLElement &&
          (e.target.isContentEditable || e.target.matches('input,textarea,select')))
      )
        return;
      if (yoke.settingUp) {
        if (!e.repeat && (e.code === 'Escape' || e.code === 'KeyV')) {
          e.preventDefault();
          switchMode(false);
        }
        return;
      }
      if (held.has(e.code)) {
        e.preventDefault();
        if (directions.has(e.code)) {
          if (yoke.selected) return;
          directionDown.add(e.code);
        } else if (!e.repeat && !session.paused) physical();
        if (!session.paused && !e.repeat) session.input.key(e.code, true);
        return;
      }
      if (e.repeat) return;
      if (e.code === 'KeyG' && !session.paused) {
        physical();
        session.input.enqueue({ type: 'toggleEngine' });
      } else if (e.code === 'KeyV') switchMode(!yoke.selected);
      else if (e.code === 'Digit1' || e.code === 'Digit2') setView(e.code === 'Digit1' ? 'cockpit' : 'chase');
      else if (e.code === 'KeyM') {
        map.toggle();
        log.mark('切换实时地图');
      } else if (e.code === 'KeyP' || e.code === 'Escape') pauseOrResume();
      else return;
      e.preventDefault();
    },
    options,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      directionDown.delete(e.code);
      if (held.has(e.code)) session.input.key(e.code, false);
    },
    options,
  );
  window.addEventListener(
    'blur',
    () => {
      directionDown.clear();
      session.input.clearTransient();
      if (yoke.tracking.active) {
        session.pause('manual');
        yoke.tracking.paused();
        meter?.pause();
        log.mark('窗口失焦，暂停');
        wake();
      }
    },
    options,
  );
  canvas.addEventListener('pointermove', wake, options);
  const resize = new ResizeObserver(wake);
  resize.observe(canvas);
  function visibilityChanged() {
    if (document.hidden) {
      directionDown.clear();
      session.pause('hidden');
      meter?.pause();
      yoke.interrupt('页面隐藏，摄像头已关闭');
      log.mark('页面隐藏，暂停');
    } else session.clearExternal('hidden');
    refresh();
    wake();
  }
  document.addEventListener('visibilitychange', visibilityChanged, options);
  canvas.addEventListener(
    'webglcontextlost',
    (event) => {
      event.preventDefault();
      session.pause('context');
      yoke.tracking.paused();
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
    yoke.off();
    listeners.abort();
    resize.disconnect();
    cancelAnimationFrame(frameId);
    mapEvents.abort();
    audio.dispose();
    scene.dispose();
  };
}
