import type { Detection, Shoulder } from './hands';
import { shoulderDeadband } from './yoke';

export function drawHands(ctx: CanvasRenderingContext2D, hands: Detection[], width: number, height: number, shoulder: Shoulder | null) {
  ctx.clearRect(0, 0, width, height);
  if (shoulder) {
    ctx.save();
    ctx.lineWidth = Math.max(2, height / 190);
    ctx.strokeStyle = '#ffffff';
    ctx.shadowColor = '#172023';
    ctx.shadowBlur = 2;
    ctx.beginPath();
    ctx.arc(shoulder.x * width, shoulder.y * height, Math.max(6, height / 55), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([width / 42, width / 70]);
    ctx.beginPath();
    for (const y of [shoulder.y - shoulderDeadband, shoulder.y + shoulderDeadband]) {
      ctx.moveTo(0, y * height);
      ctx.lineTo(width, y * height);
    }
    ctx.stroke();
    ctx.restore();
  }
  ctx.lineWidth = 2;
  for (const h of hands) {
    if (h.points.length !== 21 || !h.points.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))) continue;
    const left = h.label === 'Left';
    ctx.strokeStyle = left ? '#7cf5d8' : '#ffd078';
    ctx.fillStyle = left ? 'rgba(124,245,216,0.18)' : 'rgba(255,208,120,0.18)';
    ctx.beginPath();
    for (const id of [0, 5, 9, 13, 17]) {
      const p = h.points[id]!;
      if (id === 0) ctx.moveTo(p.x * width, p.y * height);
      else ctx.lineTo(p.x * width, p.y * height);
    }
    ctx.closePath();
    ctx.fill();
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
    ctx.fillStyle = ctx.strokeStyle;
    ctx.beginPath();
    for (const p of h.points) {
      ctx.moveTo(p.x * width + 2, p.y * height);
      ctx.arc(p.x * width, p.y * height, 2, 0, 2 * Math.PI);
    }
    ctx.fill();
    if (left) {
      const wrist = h.points[0]!;
      ctx.beginPath();
      ctx.arc(wrist.x * width, wrist.y * height, Math.max(5, height / 64), 0, 2 * Math.PI);
      ctx.stroke();
    }
  }
}
