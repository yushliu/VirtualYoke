import { setText } from '../language';
import { mapProjection, runwayCorners, runwayPoint, terrainHeight, WORLD, GF01 } from '../world/terrain';
import { limit } from '../simulation/aerodynamics';
import { degrees } from '../core/units';
import type { StepResult } from '../simulation/flight';
import type { WorldQuery } from '../world/query';
import type { Settings } from '../storage/repository';

const span = WORLD.extent * 2;
export const mapScale = (width: number, height: number, zoom: number) =>
  (Math.min(width, height) * 2 ** zoom) / span;
const boundCenter = (n: number, pixels: number, scale: number) => {
  const extent = Math.max(0, WORLD.extent - pixels / (2 * scale));
  return limit(n, -extent, extent);
};
export function zoomAt(
  cx: number,
  cz: number,
  w: number,
  h: number,
  before: number,
  after: number,
  px: number,
  py: number,
) {
  const point = mapProjection(cx, cz, w, h, before).unproject(px, py);
  return {
    x: boundCenter(point.x - (px - w / 2) / after, w, after),
    z: boundCenter(point.z - (py - h / 2) / after, h, after),
  };
}

// Each tile covers exactly one cell in the seeded quadtree. Sample at pixel centres.
function terrainTile(seed: number, level: number, col: number, row: number) {
  const tile = document.createElement('canvas'),
    n = 64;
  tile.width = tile.height = n;
  const ctx = tile.getContext('2d')!,
    pixels = ctx.createImageData(n, n);
  const size = span / 2 ** level,
    step = size / n;
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (col + (i + 0.5) / n) * size - WORLD.extent,
        z = (row + (j + 0.5) / n) * size - WORLD.extent;
      const height = terrainHeight(seed, x, z);
      const tone = limit(height / 2100, 0, 1),
        light = limit(((height - terrainHeight(seed, x - step, z - step)) / step) * 42, -20, 20);
      const c =
        height <= WORLD.seaLevel
          ? [62, 112, 129]
          : [106 + tone * 77 + light, 140 + tone * 22 + light, 109 + tone * 32 + light];
      pixels.data.set([...c, 255], (j * n + i) * 4);
    }
  ctx.putImageData(pixels, 0, 0);
  return tile;
}
export function mountMap(
  world: WorldQuery,
  settings: Settings,
  changed: () => void,
  wake: () => void,
  signal: AbortSignal,
) {
  const box = document.getElementById('map')!,
    canvas = document.getElementById('map-base') as HTMLCanvasElement;
  const marker = document.getElementById('marker')!,
    follow = document.getElementById('follow')!;
  const open = document.getElementById('expand-map')!,
    compact = document.getElementById('compact-map')!;
  const options = { signal };
  let expanded = false,
    cx = settings.mapEast,
    cz = settings.mapSouth,
    centered = false,
    lastTime = 0,
    lastTick = -1,
    dirty = true;
  let drag: { id: number; x: number; y: number } | undefined;
  const tiles = new Map<string, HTMLCanvasElement>();
  const runway = world.getAirport(GF01.id)!.runways[0]!,
    corners = runwayCorners(runway);
  const ctx = canvas.getContext('2d')!;
  function layout() {
    box.hidden = !expanded && !settings.compactMap;
    box.classList.toggle('expanded', expanded);
    open.setAttribute('aria-expanded', String(expanded));
    setText(open, expanded ? '返回视野 M' : '展开地图 M');
    compact.setAttribute('aria-pressed', String(settings.compactMap));
    setText(compact, settings.compactMap ? '收起小图' : '显示小图');
    compact.hidden = expanded;
    follow.setAttribute('aria-pressed', String(settings.follow));
    dirty = true;
    wake();
  }
  function rememberCenter() {
    settings.mapEast = boundCenter(cx, canvas.clientWidth, scale());
    settings.mapSouth = boundCenter(cz, canvas.clientHeight, scale());
    changed();
  }
  function toggle() {
    expanded = !expanded;
    layout();
  }
  open.addEventListener('click', toggle, options);
  compact.addEventListener(
    'click',
    () => {
      settings.compactMap = !settings.compactMap;
      changed();
      layout();
    },
    options,
  );
  follow.addEventListener(
    'click',
    () => {
      settings.follow = !settings.follow;
      centered = false;
      rememberCenter();
      layout();
    },
    options,
  );
  const scale = () => mapScale(canvas.clientWidth, canvas.clientHeight, settings.zoom);
  function zoom(by: number, px = canvas.clientWidth / 2, py = canvas.clientHeight / 2, anchor = false) {
    const old = scale(),
      next = limit(settings.zoom + by, 0, 9);
    if (next === settings.zoom) return;
    settings.zoom = next;
    if (anchor) settings.follow = false;
    const c = zoomAt(cx, cz, canvas.clientWidth, canvas.clientHeight, old, scale(), px, py);
    cx = c.x;
    cz = c.z;
    rememberCenter();
    layout();
  }
  document.getElementById('zoom-in')!.addEventListener('click', () => zoom(1), options);
  document.getElementById('zoom-out')!.addEventListener('click', () => zoom(-1), options);
  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      const b = canvas.getBoundingClientRect();
      zoom(e.deltaY < 0 ? 1 : -1, e.clientX - b.left, e.clientY - b.top, true);
    },
    { signal, passive: false },
  );
  canvas.addEventListener(
    'pointerdown',
    (e) => {
      if (e.button !== 0) return;
      canvas.setPointerCapture(e.pointerId);
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    },
    options,
  );
  canvas.addEventListener(
    'pointermove',
    (e) => {
      if (!drag || drag.id !== e.pointerId) return;
      if (settings.follow) {
        settings.follow = false;
        layout();
      }
      cx -= (e.clientX - drag.x) / scale();
      cz -= (e.clientY - drag.y) / scale();
      drag.x = e.clientX;
      drag.y = e.clientY;
      dirty = true;
      wake();
    },
    options,
  );
  canvas.addEventListener(
    'lostpointercapture',
    () => {
      if (drag && !settings.follow) rememberCenter();
      drag = undefined;
    },
    options,
  );
  const observer = new ResizeObserver(() => {
    dirty = true;
    wake();
  });
  observer.observe(canvas);
  signal.addEventListener('abort', () => observer.disconnect(), { once: true });
  function draw(s: StepResult, now: number, paused: boolean) {
    if (box.hidden) return;
    if (!dirty && (paused ? s.state.tick === lastTick : now - lastTime < 65)) return;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    const k = scale(),
      pos = s.state.position,
      dpr = Math.min(devicePixelRatio, 2);
    if (settings.follow && (!centered || s.state.tick !== lastTick)) {
      const mix = centered ? 1 - Math.exp(-Math.max(0, now - lastTime) / 130) : 1;
      cx += (pos.x - cx) * mix;
      cz += (pos.z - cz) * mix;
      centered = true;
    }
    cx = boundCenter(cx, w, k);
    cz = boundCenter(cz, h, k);
    const proj = mapProjection(cx, cz, w, h, k),
      point = proj.project(pos.x, pos.z);
    // Keep the marker as a vector above the raster terrain at every zoom.
    marker.style.transform = `translate(${point.x}px,${point.y}px) rotate(${degrees(s.readout.headingRad)}deg)`;
    marker.dataset.east = String(pos.x);
    marker.dataset.south = String(pos.z);
    const width = Math.round(w * dpr),
      height = Math.round(h * dpr);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#263f42';
    ctx.fillRect(0, 0, w, h);
    const level = Math.min(12, Math.max(0, Math.ceil(Math.log2((span * k) / 200)))),
      count = 2 ** level,
      tileSize = span / count;
    const nw = proj.unproject(0, 0),
      se = proj.unproject(w, h);
    let newTiles = 0,
      missingTiles = false;
    for (
      let j = Math.max(0, Math.floor((nw.z + WORLD.extent) / tileSize));
      j <= Math.min(count - 1, Math.floor((se.z + WORLD.extent) / tileSize));
      j++
    ) {
      for (
        let i = Math.max(0, Math.floor((nw.x + WORLD.extent) / tileSize));
        i <= Math.min(count - 1, Math.floor((se.x + WORLD.extent) / tileSize));
        i++
      ) {
        const id = level + '/' + i + '/' + j;
        let tile = tiles.get(id);
        if (!tile) {
          if (newTiles === 4) {
            missingTiles = true;
            continue;
          }
          newTiles++;
          tile = terrainTile(world.seed, level, i, j);
          tiles.set(id, tile);
          if (tiles.size > 96) tiles.delete(tiles.keys().next().value!);
        }
        const p = proj.project(i * tileSize - WORLD.extent, j * tileSize - WORLD.extent);
        ctx.drawImage(tile, p.x, p.y, tileSize * k + 0.4, tileSize * k + 0.4);
      }
    }
    ctx.beginPath();
    corners.forEach((v, i) => {
      const p = proj.project(v.x, v.z);
      if (i) ctx.lineTo(p.x, p.y);
      else ctx.moveTo(p.x, p.y);
    });
    ctx.closePath();
    ctx.fillStyle = '#293d3e';
    ctx.fill();
    ctx.strokeStyle = '#efecce';
    ctx.lineWidth = 1;
    ctx.stroke();
    const field = proj.project(runway.center.x, runway.center.z);
    ctx.font = 'bold 11px system-ui';
    ctx.fillStyle = '#10292c';
    ctx.textAlign = 'center';
    ctx.fillText('GF01', field.x, field.y - 9);
    if (runway.lengthM * k < 10) {
      ctx.beginPath();
      ctx.arc(field.x, field.y, 4, 0, 2 * Math.PI);
      ctx.stroke();
    } else if (expanded) {
      for (const sign of [-1, 1]) {
        const end = runwayPoint(runway, (sign * runway.lengthM) / 2, 0),
          p = proj.project(end.x, end.z);
        ctx.fillText(sign < 0 ? '09' : '27', p.x, p.y + 16);
      }
    }
    const rough = Math.min(100, w / 3) / k,
      pow = 10 ** Math.floor(Math.log10(rough));
    const metres = ([5, 2, 1].find((v) => v * pow <= rough) ?? 1) * pow;
    ctx.fillStyle = '#182b2ddd';
    ctx.fillRect(6, h - 30, metres * k + 14, 24);
    ctx.fillStyle = '#f3f2df';
    ctx.textAlign = 'left';
    ctx.font = '10px system-ui';
    ctx.fillText(metres >= 1000 ? metres / 1000 + ' km' : metres + ' m', 12, h - 15);
    ctx.fillRect(12, h - 12, metres * k, 1.5);
    lastTime = now;
    lastTick = s.state.tick;
    dirty = missingTiles;
    if (missingTiles) wake();
  }
  layout();
  return {
    draw,
    get tileCount() { return tiles.size; },
    toggle,
    reset() {
      cx = settings.mapEast;
      cz = settings.mapSouth;
      centered = false;
      expanded = false;
      layout();
    },
  };
}
