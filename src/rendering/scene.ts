import {
  BackSide,
  Color,
  DirectionalLight,
  Euler,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Mesh,
  PerspectiveCamera,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
  type BufferGeometry,
} from 'three';
import type { AircraftState } from '../simulation/flight';
import { TRAINER } from '../simulation/trainer';
import { PRESETS } from '../world/chunks';
import { aircraftModel, airportModel, cloudLayer } from './models';
import { TerrainView, type Quality } from './terrain';

export function createScene(canvas: HTMLCanvasElement, seed: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  const scene = new Scene(),
    fog = new Fog(0xd3e0dc, 3200, 20000);
  scene.fog = fog;
  scene.background = fog.color;
  const sky = new Mesh(
    new SphereGeometry(38000, 24, 12),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      uniforms: { horizon: { value: fog.color }, zenith: { value: new Color(0x4e91bf) } },
      vertexShader:
        'varying vec3 dir; void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform vec3 horizon;uniform vec3 zenith;varying vec3 dir;
    void main(){float h=clamp(normalize(dir).y*1.8,0.,1.);gl_FragColor=vec4(mix(horizon,zenith,sqrt(h)),1.);
    #include <colorspace_fragment>
    }`,
    }),
  );
  sky.renderOrder = -1;
  scene.add(sky, new HemisphereLight(0xfff5df, 0x9bada3, 1.85));
  const sun = new DirectionalLight(0xffe5bb, 1.65);
  sun.position.set(-80, 120, -90);
  scene.add(sun);
  const plane = aircraftModel(),
    terrain = new TerrainView(seed),
    clouds = cloudLayer(seed);
  scene.add(airportModel(seed), plane.root, terrain, clouds);
  const camera = new PerspectiveCamera(69, 1, 0.12, 41000);
  const target = new Vector3(),
    eye = new Vector3().copy(TRAINER.eye),
    orientation = new Quaternion(),
    look = new Euler(0, 0, 0, 'YXZ');
  const chasePosition = new Vector3(),
    chaseRotation = new Quaternion();
  let view: 'cockpit' | 'chase' = 'cockpit',
    snap = true,
    previousTime = 0,
    previousSim = 0,
    lookAtMs = 0,
    pointer: number | undefined;
  const listeners = new AbortController(),
    options = { signal: listeners.signal };
  let yaw = 0,
    pitch = 0,
    lastX = 0,
    lastY = 0;
  function setView(v: typeof view) {
    view = v;
    snap = true;
    yaw = 0;
    pitch = 0;
    canvas.dataset.view = v;
    plane.body.visible = v === 'chase';
    plane.cockpit.visible = v === 'cockpit';
  }
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      pointer = e.pointerId;
      lastX = e.clientX;
      lastY = e.clientY;
      canvas.setPointerCapture(e.pointerId);
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerId !== pointer) return;
      yaw = Math.max(-1.48, Math.min(1.48, yaw - (e.clientX - lastX) * 0.005));
      pitch = Math.max(-0.9, Math.min(0.9, pitch - (e.clientY - lastY) * 0.005));
      lastX = e.clientX;
      lastY = e.clientY;
      lookAtMs = performance.now();
    },
    options,
  );
  canvas.addEventListener(
    'lostpointercapture',
    () => {
      pointer = undefined;
    },
    options,
  );
  function resize() {
    const w = Math.max(1, canvas.clientWidth),
      h = Math.max(1, canvas.clientHeight);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  setView('cockpit');
  return {
    setView,
    setQuality(q: Quality) {
      terrain.setQuality(q);
      fog.far = PRESETS[q].draw;
      fog.near = fog.far * 0.28;
    },
    reset() {
      terrain.reset();
      setView('cockpit');
      previousSim = 0;
    },
    draw(previous: AircraftState, current: AircraftState, alpha: number, now: number, ai = false) {
      const elapsed = Math.min(0.12, Math.max(0, (now - previousTime) / 1000));
      previousTime = now;
      const simTime = previous.simTimeS + (current.simTimeS - previous.simTimeS) * alpha;
      plane.animate(current, Math.max(0, simTime - previousSim), ai);
      previousSim = simTime;
      const aircraft = plane.root;
      aircraft.position.copy(previous.position).lerp(current.position, alpha);
      aircraft.quaternion.copy(previous.attitude).slerp(orientation.copy(current.attitude), alpha);
      terrain.update(aircraft.position.x, aircraft.position.z);
      if (now - lookAtMs > 3000) {
        const factor = Math.exp(-elapsed * 6);
        yaw *= factor;
        pitch *= factor;
        if (Math.abs(yaw) + Math.abs(pitch) < 0.0001) {
          yaw = 0;
          pitch = 0;
        }
      }
      if (view === 'cockpit') {
        camera.position.copy(eye).applyQuaternion(aircraft.quaternion).add(aircraft.position);
        camera.quaternion.copy(aircraft.quaternion);
      } else {
        target.set(0, 4.0, 14.8).applyQuaternion(aircraft.quaternion).add(aircraft.position);
        target.y = Math.max(target.y, current.position.y + 1.4);
        orientation
          .copy(aircraft.quaternion)
          .multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -0.17));
        if (snap) {
          chasePosition.copy(target);
          chaseRotation.copy(orientation);
        }
        const response = 1 - Math.exp(-elapsed * 8);
        chasePosition.lerp(target, response);
        chaseRotation.slerp(orientation, response);
        camera.position.copy(chasePosition);
        camera.quaternion.copy(chaseRotation);
      }
      snap = false;
      camera.quaternion.multiply(orientation.setFromEuler(look.set(pitch, yaw, 0, 'YXZ')));
      sky.position.copy(camera.position);
      clouds.position.set(
        Math.round(camera.position.x / 52000) * 52000,
        0,
        Math.round(camera.position.z / 52000) * 52000,
      );
      renderer.render(scene, camera);
    },
    stats() {
      return { ...terrain.stats, gpu: renderer.info.memory.geometries, textures: renderer.info.memory.textures };
    },
    get view() {
      return view;
    },
    get lookOffset() {
      return Math.hypot(yaw, pitch);
    },
    dispose() {
      listeners.abort();
      observer.disconnect();
      terrain.dispose();
      const buffers = new Set<BufferGeometry>(),
        materials = new Set<Material>();
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          buffers.add(o.geometry);
          for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m);
        }
        if (o instanceof InstancedMesh) o.dispose();
      });
      for (const g of buffers) g.dispose();
      for (const m of materials) m.dispose();
      renderer.dispose();
    },
  };
}
