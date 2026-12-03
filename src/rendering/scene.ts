import {
  AxesHelper, Color, Fog, GridHelper, PerspectiveCamera, Quaternion, Scene, WebGLRenderer,
} from 'three';
import type { Pose } from '../simulation/flight';

export function createScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  const scene = new Scene();
  scene.background = new Color(0x243943);
  scene.fog = new Fog(0x243943, 16, 42);
  const grid = new GridHelper(60, 60, 0x698c94, 0x405c65);
  const axes = new AxesHelper(2);
  axes.setColors(0xf2a366, 0x72cfac, 0x70a7df);
  scene.add(grid, axes);
  const camera = new PerspectiveCamera(40, 1, 0.1, 100);
  const nextAttitude = new Quaternion();
  camera.position.set(7, 5, 9);
  camera.lookAt(0, 0, 0);

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return {
    draw(previous: Pose, current: Pose, alpha: number) {
      axes.position.copy(previous.position).lerp(current.position, alpha);
      axes.quaternion.copy(previous.attitude).slerp(nextAttitude.copy(current.attitude), alpha);
      renderer.render(scene, camera);
    },
    dispose() {
      observer.disconnect();
      grid.dispose();
      axes.dispose();
      renderer.dispose();
    },
  };
}
