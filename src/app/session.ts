import type { Direction } from '../core/controls';
import { PhysicalInput } from '../input/controls';
import { FlightSimulation, type AircraftState, type Pose } from '../simulation/flight';
import type { WorldQuery } from '../world/query';
import { FixedStepClock } from './clock';
import { EventQueue } from './events';

export type PauseReason = 'manual' | 'hidden' | 'overload' | 'context' | 'fault' | 'crash';

export class SimulationSession {
  readonly input = new PhysicalInput();
  readonly events = new EventQueue();
  private readonly simulation: FlightSimulation;
  private readonly clock = new FixedStepClock();
  private readonly reasons = new Set<PauseReason>(['manual']);
  previous: ReturnType<FlightSimulation['snapshot']>;
  alpha = 1;
  droppedMs = 0;
  fault = '';

  constructor(world: WorldQuery, initial?: Pose) {
    this.simulation = new FlightSimulation(world, initial);
    this.previous = this.current;
  }

  get current() { return this.simulation.snapshot(); }
  get paused() { return this.reasons.size > 0; }
  hasReason(reason: PauseReason) { return this.reasons.has(reason); }

  pause(reason: PauseReason): void {
    this.reasons.add(reason);
    this.reasons.add('manual'); // Clearing an external cause still requires explicit resume.
    this.clock.clear();
    this.input.clearTransient();
    this.previous = this.current;
    this.alpha = 1;
  }

  clearExternal(reason: 'hidden' | 'context'): void { this.reasons.delete(reason); }

  resume(): void {
    if (this.hasReason('hidden') || this.hasReason('context') || this.hasReason('fault') || this.hasReason('crash')) return;
    this.reasons.delete('manual');
    this.reasons.delete('overload');
  }

  reset(): void {
    this.simulation.reset();
    this.reasons.delete('crash');
    this.reasons.delete('fault');
    this.reasons.delete('overload');
    this.fault = '';
    this.droppedMs = 0;
    this.events.drain();
    this.pause('manual');
  }

  restore(state: AircraftState): void {
    this.reset();
    this.simulation.restore(state);
    this.previous = this.current;
  }

  frame(nowMs: number, aiDirection?: (snapshot: ReturnType<FlightSimulation['snapshot']>) => Direction): void {
    if (this.paused) return;
    try {
      const timing = this.clock.frame(nowMs, () => {
        if (this.paused) return;
        const before = this.current;
        const control = this.input.next(before.state.tick + 1, before.state.throttle);
        const next = this.simulation.step(aiDirection ? { ...control, mode: 'ai', direction: aiDirection(before) } : control);
        this.previous = before;
        this.events.append(next.events);
        if (next.state.crashed) this.pause('crash');
      });
      this.alpha = this.paused ? 1 : timing.alpha;
      this.droppedMs += timing.droppedMs;
      if (timing.overloaded) this.pause('overload');
    } catch (error) {
      this.fault = error instanceof Error ? error.message : String(error);
      this.pause('fault');
    }
  }
}
