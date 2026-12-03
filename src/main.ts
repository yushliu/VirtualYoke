import './style.css';
import { mountWorkbench } from './app/workbench';

try {
  const dispose = mountWorkbench();
  import.meta.hot?.dispose(dispose);
} catch {
  document.getElementById('status')!.textContent = '无法初始化 WebGL 2，请检查浏览器图形加速并刷新。';
}
