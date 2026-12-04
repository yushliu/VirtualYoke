import { steps } from './yoke';

export const guideSteps = ['identify', ...steps] as const;
export type GuideStep = (typeof guideSteps)[number];

export const guideCopy: Record<GuideStep, [string, string]> = {
  identify: ['举起左手', '让左肩入镜，举起自己的左手。右手也可以入镜，或留在键盘上。'],
  neutral: ['左手自然轻握', '把左手掌根举到与左肩白点同高，手腕自然，指根朝上。轻轻弯曲手指，停约 1 秒。'],
  up: ['抬高左手', '让左手掌根高过左肩的上方虚线，保持就会持续抬机头。'],
  down: ['放低左手', '让左手掌根低过左肩的下方虚线，保持就会持续压机头。'],
  left: ['左手向左倾', '在舒服的位置轻轻转动左手，让指根向自己的左边倾斜。'],
  right: ['左手向右倾', '在舒服的位置转动左手，让指根向自己的右边倾斜。'],
};

// The guide uses the same mirrored front view as the live preview.
export function motionGuide(canvas: HTMLCanvasElement, signal: AbortSignal) {
  const ctx = canvas.getContext('2d')!;
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const mint = '#9fe5cc', gold = '#f1c488', jacket = '#426367', outline = '#9dbcb5';
  let step: GuideStep | null = null, start = 0, frame = 0;

  function path(d: string, fill: string, stroke = '', width = 2) {
    const shape = new Path2D(d);
    if (fill) { ctx.fillStyle = fill; ctx.fill(shape); }
    if (stroke) { ctx.lineWidth = width; ctx.strokeStyle = stroke; ctx.stroke(shape); }
  }
  function line(x: number, y: number, u: number, v: number, color: string, width: number) {
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(u, v);
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke();
  }
  function oval(x: number, y: number, rx: number, ry: number, fill: string) {
    ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI); ctx.fillStyle = fill; ctx.fill();
  }
  function arrow(x: number, y: number, u: number, v: number) {
    line(x, y, u, v, gold, 3);
    const a = Math.atan2(v - y, u - x);
    for (const t of [-0.55, 0.55]) line(u, v, u - 10 * Math.cos(a + t), v - 10 * Math.sin(a + t), gold, 3);
  }
  function arm(sx: number, sy: number, ex: number, ey: number, x: number, y: number, highlight: boolean) {
    const colour = highlight ? mint : gold;
    line(sx, sy, ex, ey, colour, 22); line(ex, ey, x, y, colour, 19);
    line(sx, sy, ex, ey, jacket, 18); line(ex, ey, x, y, jacket, 15);
    oval(x, y, 10, 11, colour);
    line(x - 4, y - 2, x + 4, y - 3, jacket, 1.6);
    line(x - 4, y + 2, x + 4, y + 1, jacket, 1.6);
  }
  // Draw both grips around the same illustrated yoke, with thumbs facing inward.
  function grip(x: number, y: number, side: number, tilt: number, color: string) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(side, 1);
    path('M-8 6 Q-13 1 -12 -9 L-12 -18 Q-11 -23 -7 -22 Q-5 -26 -1 -24 Q3 -27 6 -23 Q11 -23 12 -17 L12 -8 Q17 -18 20 -13 Q21 -8 16 -3 L9 5 Z', color, jacket, 2);
    line(-8, -16, 6, -17, jacket, 1.6);
    line(-7, -11, 6, -12, jacket, 1.6);
    ctx.restore();
  }
  function front(p: number) {
    path('M117 234 Q124 151 142 134 Q153 124 177 122 L200 139 L223 122 Q249 125 258 134 Q278 157 283 234 Z', jacket, outline);
    path('M184 111 L183 126 Q200 145 217 126 L215 108', '#829f98', outline);
    path('M172 83 Q166 46 199 44 Q231 44 229 83 L225 99 Q217 118 200 119 Q181 117 175 99 Z', '#adc3b8');
    path('M171 84 Q163 42 196 41 Q231 38 232 70 L226 85 L221 65 Q199 75 179 66 L176 86 Z', '#395356');
    line(188, 86, 192, 86, jacket, 2); line(207, 86, 211, 86, jacket, 2);
    if (step === 'identify') {
      arm(146, 143, 112, 175 - 26 * p, 112 - 3 * p, 145 - 63 * p, true);
      // An open palm distinguishes left-hand identification from the relaxed grip steps.
      for (let i = 0; i < 4; i++) {
        const x = 102 - 3 * p + 4 * i, y = 142 - 63 * p;
        line(x, y, x - 2 + i, y - 13 - Math.sin(i) * 4, mint, 3.5);
      }
      arm(254, 142, 276, 194, 253, 178, false);
      grip(253, 178, -1, 0, gold);
      arrow(77, 134, 77, 91);
      return;
    }
    const a = (step === 'left' ? -1 : step === 'right' ? 1 : 0) * p * 0.45;
    const lift = step === 'up' ? -48 * p : step === 'down' ? 41 * p : 0;
    const y = 140 + lift + (step === 'neutral' ? 14 * (1 - p) : 0);
    ctx.save(); ctx.translate(200, y); ctx.rotate(a);
    path('M-54 -5 L-53 11 Q-51 20 -41 20 L-17 20 Q0 28 17 20 L41 20 Q51 20 53 11 L54 -5', '', outline, 6);
    ctx.restore();
    for (const side of [-1, 1]) {
      const x = 200 + side * 54 * Math.cos(a), wristY = y + side * 54 * Math.sin(a);
      arm(200 + side * 54, 143, 200 + side * 74, 196 + lift * 0.55 + side * 10 * Math.sin(a), x, wristY + 3, side === -1);
      grip(x, wristY + 3, -side, a, side === -1 ? mint : gold);
    }
    ctx.save(); ctx.setLineDash([5, 5]);
    for (const boundary of [129, 157]) line(100, boundary, 168, boundary, '#e6f1ed', 1);
    ctx.restore(); oval(151, 143, 3, 3, '#fff');
    if (step === 'up' || step === 'down') arrow(96, 151, 96, step === 'up' ? 108 : 192);
    if (step === 'left' || step === 'right') arrow(200, y - 43, 200 + (step === 'left' ? -32 : 32), y - 43);
  }
  function draw(time: number) {
    frame = 0;
    if (!step) return;
    // Fixed drawing coordinates keep camera and guide resizing independent.
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight);
    const dpr = Math.min(devicePixelRatio || 1, 2);
    const cw = Math.round(w * dpr), ch = Math.round(h * dpr);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cw, ch);
    const s = w < 250 ? Math.min(cw / 320, ch / 230) : Math.min(cw / 400, ch / 260);
    ctx.setTransform(s, 0, 0, s, (cw - 400 * s) / 2, (ch - 260 * s) / 2);
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.save(); ctx.globalAlpha = 0.27;
    for (let x = 24; x < 400; x += 24) for (let y = 20; y < 256; y += 24) oval(x, y, 1, 1, outline);
    ctx.restore();
    const phase = ((time - start) % 3100) / 3100;
    const t = motion.matches ? 1 : Math.min(1, Math.max(0, Math.min((phase - 0.08) / 0.36, (1 - phase) / 0.22)));
    const p = t * t * (3 - 2 * t);
    front(p);
    if (!motion.matches) frame = requestAnimationFrame(draw);
  }
  function render() {
    cancelAnimationFrame(frame);
    if (step) draw(performance.now());
  }
  const resize = new ResizeObserver(render);
  resize.observe(canvas);
  motion.addEventListener('change', render, { signal });
  signal.addEventListener('abort', () => { step = null; cancelAnimationFrame(frame); resize.disconnect(); }, { once: true });
  return (next: GuideStep | null) => {
    if (next === step) return;
    step = next; start = performance.now(); render();
  };
}
