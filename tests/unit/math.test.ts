import { describe, expect, it } from 'vitest';
import { headingRad, IDENTITY, integrateBodyRate, NORTH, RIGHT, rotate, unitQuat, vec } from '../../src/core/math';
import { degrees, feet, feetPerMinute, knots, radians } from '../../src/core/units';

describe('T07 coordinate and display conventions', () => {
  it.each([
    [0, -1, 0], [1, 0, 90], [0, 1, 180], [-1, 0, 270], [-1, -1, 315],
  ])('maps x=%s z=%s to heading %s°', (x, z, expected) => {
    expect(degrees(headingRad(vec(x, 0, z)))).toBeCloseTo(expected);
  });

  it.each([-1, 1])('preserves the signs of pitch, bank and heading for sign %s', sign => {
    const angle = radians(30) * sign;
    const pitch = integrateBodyRate(IDENTITY, vec(angle, 0, 0), 1);
    const roll = integrateBodyRate(IDENTITY, vec(0, 0, -angle), 1);
    const yaw = integrateBodyRate(IDENTITY, vec(0, -angle, 0), 1);
    expect(rotate(pitch, NORTH).y).toBeCloseTo(sign * 0.5);
    expect(rotate(roll, RIGHT).y).toBeCloseTo(-sign * 0.5);
    expect(degrees(headingRad(rotate(yaw, NORTH)))).toBeCloseTo(sign === 1 ? 30 : 330);
  });

  it('composes pitch around a turned aircraft’s local right wing', () => {
    const east = integrateBodyRate(IDENTITY, vec(0, -Math.PI / 2, 0), 1);
    const pitched = rotate(integrateBodyRate(east, vec(radians(30), 0, 0), 1), NORTH);
    expect(pitched.y).toBeCloseTo(0.5);
    expect(pitched.x).toBeCloseTo(Math.cos(radians(30)));
  });

  it('uses exact nautical and imperial unit definitions', () => {
    expect(knots(1852 / 3600)).toBe(1);
    expect(feet(30.48)).toBe(100);
    expect(feetPerMinute(-0.3048)).toBe(-60);
  });

  it('rejects invalid vectors and quaternions', () => {
    expect(() => vec(0, Infinity, 0)).toThrow();
    expect(() => unitQuat(0, 0, 0, 0)).toThrow();
    expect(() => unitQuat(NaN, 0, 0, 1)).toThrow();
  });
});
