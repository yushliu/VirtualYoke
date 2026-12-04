import { localizeMarkup, setText } from '../language';
import type { FlightReadout, StepResult } from '../simulation/flight';
import { degrees, feet, feetPerMinute, knots } from '../core/units';
import { limit } from '../simulation/aerodynamics';

export function instrumentValues(r: FlightReadout) {
  const vertical = feetPerMinute(r.verticalSpeedMps);
  return {
    speed: knots(r.airspeedMps),
    altitude: feet(r.altitudeMslM),
    heading: ((degrees(r.headingRad) % 360) + 360) % 360,
    pitch: degrees(r.pitchRad),
    bank: degrees(r.rollRad),
    turn: limit(degrees(r.turnRateRadS) / 3, -2, 2),
    slip: limit(degrees(r.sideslipRad) / 12, -1, 1),
    vertical,
    vsi: limit(vertical, -2000, 2000),
  };
}

const dialNames = ['空速', '姿态', '高度', '转弯协调', '航向', '升降率'];
const hand = (id: string, length = 33, color = '#f8d194') =>
  `<path id="${id}" d="M -2 5 L 0 -${length} L 2 5 Z" fill="${color}"/>`;
const line = (x: number, y: number, endX: number, endY: number) =>
  `<path d="M${x} ${y}L${endX} ${endY}" fill="none" stroke="currentColor" stroke-width="1.5"/>`;
function scale(start: number, sweep: number, steps: number, major: number, label: (n: number) => string) {
  let drawing = '';
  for (let i = 0; i <= steps; i++) {
    const angle = start + (sweep * i) / steps,
      rad = (angle * Math.PI) / 180,
      big = i % major === 0;
    drawing += `<g transform="rotate(${angle})">${line(0, -40, 0, big ? -34 : -37)}</g>`;
    if (big) drawing += `<text x="${Math.sin(rad) * 27}" y="${-Math.cos(rad) * 27 + 2.6}">${label(i)}</text>`;
  }
  return drawing;
}
const plane = '<path d="M-25 0H-9L-5 4H5L9 0H25M0 -4V4" fill="none" stroke="#ffd38a" stroke-width="2.6"/>';
export function mountPanel(root: HTMLElement) {
  const faces = [
    scale(-140, 280, 40, 5, (i) => String(i * 5)) + hand('ias-hand'),
    `<defs><clipPath id="horizon-clip"><circle r="39"/></clipPath></defs><g clip-path="url(#horizon-clip)"><g id="horizon">
      <rect x="-100" y="-150" width="200" height="150" fill="#5c9eb6"/>
      <rect x="-100" y="0" width="200" height="150" fill="#946d48"/>
      ${line(-100, 0, 100, 0)}${[-20, -10, 10, 20].map((v) => line(-8, v, 8, v)).join('')}</g></g>${plane}`,
    scale(0, 352.8, 49, 5, (i) => String(i / 5)) + hand('alt-short', 19, '#e19a5e') + hand('alt-long', 35),
    `<path d="M-31 10Q0 30 31 10" fill="none" stroke="#718784" stroke-width="6"/>
      ${line(-6, 16, -6, 23)}${line(6, 16, 6, 23)}<circle id="slip-ball" cy="19" r="4" fill="#ffcf89"/>
      <g id="turn-plane">${plane}</g><text x="-24" y="-13">L</text><text x="24" y="-13">R</text>`,
    `<g id="rose">${scale(0, 350, 35, 3, (i) => ({ 0: 'N', 9: 'E', 18: 'S', 27: 'W' })[i] ?? String(i))}</g>
      <path d="M0 -40l-3 -6h6z M0 -18l3 13 13 8v3l-14 -4v9l4 4h-12l4 -4v-9l-14 4v-3l13 -8z" fill="#f8d194"/>`,
    scale(-140, 280, 40, 5, (i) => String((i - 20) / 10)) +
      '<text x="0" y="18">×1000</text>' +
      hand('vsi-hand'),
  ];
  root.innerHTML = faces
    .map(
      (drawing, i) => `<figure><svg viewBox="-47 -47 94 94" aria-hidden="true">
    <circle r="45" fill="#152426" stroke="#627371" stroke-width="1.5"/><circle r="42" fill="#101c1e" stroke="#384b4b"/>
    ${drawing}${[0, 2, 5].includes(i) ? '<circle r="3.2" fill="#d9b176"/>' : ''}</svg>
    <figcaption>${dialNames[i]} <b></b></figcaption></figure>`,
    )
    .join('');
  localizeMarkup(root);
  const ids = ['ias-hand', 'horizon', 'alt-short', 'alt-long', 'turn-plane', 'slip-ball', 'rose', 'vsi-hand'];
  const nodes = ids.map((id) => root.querySelector('#' + id)!);
  const captions = [...root.querySelectorAll('figcaption b')];
  const rot = (v: number) => `rotate(${v.toFixed(2)})`;
  return (snapshot: StepResult) => {
    const d = instrumentValues(snapshot.readout);
    const transforms = [
      rot(-140 + limit(d.speed, 0, 200) * 1.4),
      rot(-d.bank) + ` translate(0 ${limit(d.pitch, -90, 90)})`,
      rot(d.altitude * 0.036),
      rot(d.altitude * 0.36),
      rot(d.turn * 15),
      `translate(${d.slip * 22} ${-Math.abs(d.slip) * 4})`,
      rot(-d.heading),
      rot(d.vsi * 0.07),
    ];
    const values = [
      Math.round(d.speed) + ' kt',
      Math.round(d.pitch) + '° / ' + Math.round(d.bank) + '°',
      Math.round(d.altitude) + ' ft',
      degrees(snapshot.readout.turnRateRadS).toFixed(1) + '°/s',
      String(Math.round(d.heading) % 360).padStart(3, '0') + '°',
      Math.round(d.vertical) + ' fpm' + (Math.abs(d.vertical) > 2000 ? ' 超量程' : ''),
    ];
    nodes.forEach((node, i) => {
      if (node.getAttribute('transform') !== transforms[i]) node.setAttribute('transform', transforms[i]!);
    });
    captions.forEach((node, i) => {
      setText(node, values[i]!);
    });
  };
}
