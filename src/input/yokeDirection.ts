import { clampControl, type Direction } from '../core/controls';
import type { StepResult } from '../simulation/flight';
import { TRAINER } from '../simulation/trainer';

export function yokeDirection(frame: StepResult, pitch: number, roll: number, gain: number): Direction {
  const { airBlend } = frame.state;
  const { rollRad, airspeedMps, sideslipRad, turnRateRadS } = frame.readout;
  const bank = Math.max(-1, Math.min(1, rollRad));
  const target = (TRAINER.gravity * Math.tan(bank)) / Math.max(20, airspeedMps);
  const coordinated = clampControl(
    (target - 0.35 * turnRateRadS + 0.5 * sideslipRad) / TRAINER.rudderRate,
    -1,
  );
  return {
    pitch,
    roll: roll * airBlend,
    steering: roll * (1 - airBlend),
    yaw: (1 - airBlend) * roll * 0.45 + airBlend * coordinated * gain,
  };
}
