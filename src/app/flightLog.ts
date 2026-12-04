import { setText, translate } from '../language';
import { degrees, knots } from '../core/units';
import type { SimEvent, StepResult } from '../simulation/flight';
import { GF01, runwayCoords } from '../world/terrain';

// Operator-initiated notebook. A bounded, selectable text record stays in this tab.
export function flightLog(signal: AbortSignal, buildFile:string) {
  const button = document.getElementById('record')!,
    field = document.getElementById('log-text') as HTMLTextAreaElement;
  let recording = false,
    lines: string[] = [],
    nextSample = 0,
    stopSince: number | undefined,
    stopped = false,
    landed = false;
  function withinRunway(x: number, z: number) {
    const strip = GF01.runways[0],
      p = runwayCoords(strip, x, z);
    return Math.abs(p.along) <= strip.lengthM / 2 && Math.abs(p.cross) <= strip.widthM / 2;
  }
  let current: StepResult,
    config = '';
  function renderLog() {
    field.value = lines.map(translate).join('\n');
  }
  document.addEventListener('gestureflight-language', renderLog, { signal });
  function write(entry: string) {
    if (!recording) return;
    lines.push(entry);
    if (lines.length > 1000) lines.splice(1, 1);
    renderLog();
    field.scrollTop = field.scrollHeight;
  }
  function mark(text: string) {
    write(current.state.simTimeS.toFixed(2) + ' s · ' + text);
  }
  button.addEventListener(
    'click',
    () => {
      if (!recording) {
        recording = true;
        lines = [];
        nextSample = 0;
        stopSince = undefined;
        stopped = false;
        landed = false;
        field.hidden = false;
        write(new Date().toISOString() + ' · ' + config + ' · ' + buildFile + ' · ' + navigator.userAgent);
        setText(button, '结束记录');
      } else {
        mark('结束记录');
        recording = false;
        setText(button, '记录下一次飞行');
      }
    },
    { signal },
  );
  return {
    mark,
    update(s: StepResult, seed: number, quality: string, ai: boolean) {
      current = s;
      config = 'GF01 / 09 · seed ' + seed + ' · ' + quality + (ai ? ' · 左手 AI' : ' · 键盘');
      if (!recording) return;
      const a = s.state,
        r = s.readout;
      if (a.tick >= nextSample) {
        mark(
          'E ' +
            a.position.x.toFixed(1) +
            ' m / S ' +
            a.position.z.toFixed(1) +
            ' m / MSL ' +
            a.position.y.toFixed(1) +
            ' m / HDG ' +
            degrees(r.headingRad).toFixed(1) +
            '° / ' +
            knots(r.airspeedMps).toFixed(1) +
            ' kt / ' +
            a.engine,
        );
        nextSample = a.tick + 300;
      }
      if (
        landed &&
        !stopped &&
        a.onGround &&
        r.groundSpeedMps <= 0.5144 &&
        withinRunway(a.position.x, a.position.z)
      ) {
        stopSince ??= a.tick;
        if (a.tick - stopSince >= 120) {
          mark(
            '跑道内 ≤1 kt 持续 ' +
              ((a.tick - stopSince) / 60).toFixed(2) +
              ' s，E ' +
              a.position.x.toFixed(2) +
              ' / S ' +
              a.position.z.toFixed(2) +
              ' m，地速 ' +
              r.groundSpeedMps.toFixed(3) +
              ' m/s',
          );
          stopped = true;
        }
      } else stopSince = undefined;
    },
    event(e: SimEvent, frame: StepResult) {
      if (!recording) return;
      if (e.type === 'Touchdown') {
        landed = true;
        stopped = false;
        stopSince = undefined;
      }
      if (e.type === 'Liftoff') {
        landed = false;
        stopSince = undefined;
      }
      const h = e.impact;
      let detail = '';
      if (e.type === 'Liftoff') {
        const { position, tick } = frame.state;
        const surface = withinRunway(position.x, position.z) ? GF01.runways[0].id : '场外';
        detail = ` ${surface}，帧末第 ${tick} 步：E ${position.x.toFixed(2)} / S ${position.z.toFixed(2)} m，航向 ${degrees(frame.readout.headingRad).toFixed(2)}°，空速 ${knots(frame.readout.airspeedMps).toFixed(2)} kt`;
      }
      if (h) {
        const p = runwayCoords(GF01.runways[0], h.point.x, h.point.z);
        detail = ` ${h.runwayId ?? h.surface} 沿向 ${p.along.toFixed(2)} m / 横向 ${p.cross.toFixed(2)} m / 航向 ${degrees(h.headingRad).toFixed(2)}° / 坡度 ${degrees(h.rollRad).toFixed(2)}° / 俯仰 ${degrees(h.pitchRad).toFixed(2)}° / 垂速 ${h.velocity.y.toFixed(2)} m/s / 空速 ${knots(Math.hypot(h.velocity.x, h.velocity.y, h.velocity.z)).toFixed(2)} kt`;
      }
      write((e.tick / 60).toFixed(2) + ' s · ' + e.type + detail);
    },
    reset() {
      if (recording) {
        mark('航班重置，结束记录');
        recording = false;
        setText(button, '记录下一次飞行');
      }
    },
  };
}
