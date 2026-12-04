import { mountLanguage, setText } from './language';
import './style.css';
import { mountWorkbench } from './app/workbench';

mountLanguage();
try {
  const dispose = mountWorkbench();
  import.meta.hot?.dispose(dispose);
} catch {
  setText(document.getElementById('status')!, '无法初始化 WebGL 2，请检查浏览器图形加速并刷新。');
}
