import { it, expect } from 'vitest';
import { yokeDirection } from '../../src/input/yokeDirection';
import { FlightSimulation } from '../../src/simulation/flight';
import { createWorld } from '../../src/world/terrain';
import { limit } from '../../src/simulation/aerodynamics';
import { degrees, knots, radians } from '../../src/core/units';
import { TRAINER as t } from '../../src/simulation/trainer';

// Test pilot only. No module in src imports this feedback controller.
it.each(['keyboard','ai'] as const)('%s router flies a continuous left circuit from a cold start to an eastbound runway landing and stop', (mode) => {
  const sim = new FlightSimulation(createWorld());
  let s = sim.snapshot(),
    leg = 0,
    air = false,
    landed = false,
    maxY = 0,
    takeoff = 0;
  const legs = [
    [900, 0],
    [900, -1250],
    [-2900, -1250],
    [-2900, 0],
    [-1850, 0],
  ] as const;
  let impact,
    stopTicks = 0;
  for (let tick = 1; tick <= 24000; tick++) {
    const { position: p } = s.state,
      r = s.readout;
    let pitch = 0,
      roll = 0,
      throttle = 1,
      brake = 0;
    if (!air) pitch = r.airspeedMps > 28 ? 0.9 : 0;
    else if (landed) {
      throttle = 0;
      brake = 1;
    } else {
      const final = leg >= legs.length;
      const target = legs[leg];
      const heading = target ? Math.atan2(target[0] - p.x, p.z - target[1]) : Math.atan2(320, p.z);
      const error = heading - r.headingRad,
        bank = limit(Math.atan2(Math.sin(error), Math.cos(error)) * 1.6, -0.5, 0.5);
      roll = limit(2.0 * (bank - r.rollRad), -1, 1);
      const targetY = final ? 51.35 + Math.max(0, -360 - p.x) * 0.043 : 167;
      const desiredVz = limit((targetY - p.y) * 0.21 + (final ? -1.4 : 0), final ? -3.1 : -2.0, 4.0);
      const accel = limit((desiredVz - r.verticalSpeedMps) * 0.8, -2.5, 3.0);
      const cl =
        (t.mass * (t.gravity + accel)) /
        (0.5 * t.rho * t.area * r.airspeedMps ** 2 * Math.max(0.75, Math.cos(r.rollRad)));
      const alpha = (cl - t.cl0) / t.slope;
      pitch = limit((alpha - t.trimAlpha) / t.elevatorRange, -0.62, 0.68);
      throttle = limit((final ? 0.32 : 0.75) + ((final ? 33 : 40) - r.airspeedMps) * 0.14, 0, 1);
      if (target && Math.hypot(target[0] - p.x, target[1] - p.z) < 220) leg++;
    }
    s = sim.step({
      tick,
      mode,
      engineToggle: tick === 1,
      direction: mode === 'ai' ? yokeDirection(s,pitch,roll,1) : { pitch, roll, yaw: 0, steering: 0 },
      throttle,
      brake,
    });
    if (!air && !s.state.onGround) {
      air = true;
      takeoff = s.state.position.x + 550;
    }
    const touchdown = s.events.find((e) => e.type === 'Touchdown');
    if (touchdown) {
      impact = touchdown.impact;
      landed = true;
    }
    maxY = Math.max(maxY, s.state.position.y);
    if (landed && s.readout.groundSpeedMps < 0.5144) stopTicks++;
    if (stopTicks >= 120 || s.state.crashed) break;
  }
  console.info(
    'Circuit',
    JSON.stringify({
      mode,
      leg,
      takeoff,
      maxY,
      impact,
      stop: s.state.position,
      tick: s.state.tick,
      contact: s.state.contact,
      speed: knots(s.readout.airspeedMps),
      bank: degrees(s.readout.rollRad),
      pitch: degrees(s.readout.pitchRad),
      events: s.events,
    }),
  );
  expect(leg).toBe(legs.length);
  expect(maxY).toBeGreaterThan(150);
  expect(s.state.crashed).toBe(false);
  expect(impact?.runwayId).toBe('GF01:09/27');
  expect(stopTicks).toBeGreaterThanOrEqual(120);
  expect(s.state.position.x).toBeLessThan(600);
  expect(Math.abs(impact!.headingRad - radians(90))).toBeLessThan(radians(15));
  expect(Math.abs(impact!.position.z)).toBeLessThan(15);
  expect(impact!.velocity.y).toBeGreaterThan(-3);
});
