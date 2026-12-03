export const TICKS_PER_SECOND = 60;
export const STEP_SECONDS = 1 / TICKS_PER_SECOND;
export const radians = (degrees: number) => degrees * Math.PI / 180;
export const degrees = (radians: number) => radians * 180 / Math.PI;
export const MPS_PER_KNOT = 1852 / 3600;
export const METRES_PER_FOOT = 0.3048;
export const knots = (mps: number) => mps / MPS_PER_KNOT;
export const feet = (metres: number) => metres / METRES_PER_FOOT;
export const feetPerMinute = (mps: number) => feet(mps) * 60;
