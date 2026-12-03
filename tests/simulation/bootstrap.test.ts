import { expect, it } from 'vitest';
import { STEP_SECONDS } from '../../src/core/units';

it('loads the fixed step in a headless Node process', () => {
  expect(typeof window).toBe('undefined');
  expect(60 * STEP_SECONDS).toBe(1);
});
