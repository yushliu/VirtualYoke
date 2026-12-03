import type { Detection } from './hands';

export function drawHands(ctx: CanvasRenderingContext2D, hands: Detection[], width: number, height: number) {
  ctx.clearRect(0, 0, width, height);
  ctx.lineWidth = 2;
  for (const h of hands) {
    if (h.points.length !== 21) continue;
    ctx.strokeStyle = h.label === 'Left' ? '#ffd078' : '#7cf5d8';
    for (const chain of [
      [0, 1, 2, 3, 4],
      [0, 5, 6, 7, 8],
      [5, 9, 10, 11, 12],
      [9, 13, 14, 15, 16],
      [13, 17, 18, 19, 20],
      [17, 0],
    ]) {
      ctx.beginPath();
      chain.forEach((id, i) => {
        const p = h.points[id]!;
        if (!i) ctx.moveTo(p.x * width, p.y * height);
        else ctx.lineTo(p.x * width, p.y * height);
      });
      ctx.stroke();
    }
  }
}
