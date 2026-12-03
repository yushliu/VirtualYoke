import './style.css';
import { createScene } from './rendering/scene';

const canvas = document.querySelector<HTMLCanvasElement>('#scene')!;
const status = document.querySelector<HTMLElement>('#status')!;
try {
  const scene = createScene(canvas);
  status.textContent = '场景就绪';
  import.meta.hot?.dispose(() => scene.dispose());
} catch {
  status.textContent = '无法初始化 WebGL 2，请检查浏览器图形加速并刷新。';
}
