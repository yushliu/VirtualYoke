import { finite } from '../core/math';
import { TICKS_PER_SECOND } from '../core/units';

export const STEP_MS = 1000 / TICKS_PER_SECOND;
export const MAX_STEPS_PER_FRAME = 5;
const MAX_FRAME_MS = 250;
export const OVERLOAD_BUDGET_MS = 1000;
const ROUNDING_MS = 1e-8;

export interface FrameTiming {
  readonly steps: number;
  readonly alpha: number;
  readonly droppedMs: number;
  readonly overloaded: boolean;
}

export class FixedStepClock {
  private lastMs: number | undefined;
  private remainderMs = 0;
  private consecutiveDebtMs = 0;

  clear(): void {
    this.lastMs = undefined;
    this.remainderMs = 0;
    this.consecutiveDebtMs = 0;
  }

  frame(nowMs: number, step: () => void): FrameTiming {
    finite(nowMs);
    const elapsed = nowMs - (this.lastMs ?? nowMs);
    if (elapsed < 0) throw new RangeError('Clock moved backwards');
    this.lastMs = nowMs;
    const available = this.remainderMs + Math.min(elapsed, MAX_FRAME_MS);
    const wholeSteps = Math.floor((available + ROUNDING_MS) / STEP_MS);
    const steps = Math.min(wholeSteps, MAX_STEPS_PER_FRAME);
    const droppedMs = Math.max(0, elapsed - MAX_FRAME_MS) + (wholeSteps - steps) * STEP_MS;
    this.consecutiveDebtMs = droppedMs > 0 ? this.consecutiveDebtMs + droppedMs : 0;
    if (this.consecutiveDebtMs >= OVERLOAD_BUDGET_MS) {
      const discarded = elapsed + this.remainderMs;
      this.clear();
      return { steps: 0, alpha: 1, droppedMs: discarded, overloaded: true };
    }
    this.remainderMs = Math.max(0, available - wholeSteps * STEP_MS);
    for (let i = 0; i < steps; i++) step();
    return { steps, alpha: this.remainderMs / STEP_MS, droppedMs, overloaded: false };
  }
}
