import { STEP_SECONDS as dt } from '../core/units';
import { TRAINER } from './trainer';

export type EnginePhase = 'off' | 'starting' | 'running' | 'stopping';
export interface EngineState {
  engine: EnginePhase;
  engineElapsedS: number;
  rpmNormalized: number;
}
export function advanceEngine(before: EngineState, toggle: boolean, throttle: number): EngineState {
  let engine = before.engine,
    elapsed = before.engineElapsedS + dt;
  if (toggle && (engine === 'off' || engine === 'running')) {
    engine = engine === 'off' ? 'starting' : 'stopping';
    elapsed = dt;
  }
  if (engine === 'starting' && elapsed + 1e-9 >= TRAINER.startS) {
    engine = 'running';
    elapsed = 0;
  }
  if (engine === 'stopping' && elapsed + 1e-9 >= TRAINER.stopS) {
    engine = 'off';
    elapsed = 0;
  }
  const target = engine === 'running' ? 0.18 + 0.82 * throttle : engine === 'starting' ? 0.12 : 0;
  const rpm = target + (before.rpmNormalized - target) * Math.exp(-dt / TRAINER.rpmLag);
  return { engine, engineElapsedS: elapsed, rpmNormalized: engine === 'off' ? 0 : rpm };
}
export function effectivePower(engine: EngineState) {
  if (engine.engine === 'off' || engine.engine === 'starting') return 0;
  const power = Math.max(0, (engine.rpmNormalized - 0.18) / 0.82);
  return engine.engine === 'stopping'
    ? power * Math.max(0, 1 - engine.engineElapsedS / TRAINER.stopS)
    : power;
}
