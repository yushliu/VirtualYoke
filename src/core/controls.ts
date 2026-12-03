import { finite } from './math';

export type ControlMode = 'keyboard' | 'ai';
export type Direction = Readonly<{ pitch: number; roll: number; yaw: number; steering: number }>;
export const NEUTRAL: Direction = Object.freeze({ pitch: 0, roll: 0, yaw: 0, steering: 0 });

export interface ControlFrame {
  readonly tick: number;
  readonly direction: Direction;
  readonly throttle: number;
  readonly brake: number;
  readonly engineToggle: boolean;
  readonly mode: ControlMode;
}

export function clampControl(value: number, min = 0): number {
  return Math.max(min, Math.min(1, finite(value)));
}

export function normalizedDirection(d: Direction): Direction {
  return Object.freeze({
    pitch: clampControl(d.pitch, -1), roll: clampControl(d.roll, -1),
    yaw: clampControl(d.yaw, -1), steering: clampControl(d.steering, -1),
  });
}
