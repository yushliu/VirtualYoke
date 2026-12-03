import type { SimEvent } from '../simulation/flight';

// Single consumer drains after each frame, including multi-step frames.
export class EventQueue {
  private pending: SimEvent[] = [];
  constructor(private readonly capacity = 64) {}

  append(events: readonly SimEvent[]): void {
    if (this.pending.length + events.length > this.capacity) throw new RangeError('Simulation event queue full');
    this.pending.push(...events);
  }

  drain(): readonly SimEvent[] {
    const batch = this.pending;
    this.pending = [];
    return Object.freeze(batch);
  }
}
