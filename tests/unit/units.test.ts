import { expect, it } from 'vitest';
import { radians } from '../../src/core/units';

it('converts a half-turn to radians', () => {
  expect(radians(180)).toBe(Math.PI);
});
