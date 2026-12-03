import { UP, type Vec3 } from '../core/math';

export interface RunwayDefinition {
  readonly id: string;
  readonly center: Vec3;
  readonly headingRad: number;
  readonly lengthM: number;
  readonly widthM: number;
}

export interface AirportDefinition {
  readonly id: string;
  readonly center: Vec3;
  readonly runways: readonly RunwayDefinition[];
}

export interface SurfaceSample {
  readonly heightM: number;
  readonly normal: Vec3;
  readonly kind: 'runway' | 'airportGround' | 'terrain' | 'water';
  readonly airportId?: string;
  readonly runwayId?: string;
}

export interface WorldQuery {
  readonly seed: number;
  sampleSurface(x: number, z: number): SurfaceSample;
  getAirport(id: string): AirportDefinition | undefined;
}

// Flat fixture for isolated kinematics and invalid-surface tests. Free flight uses createWorld().
const plane: SurfaceSample = Object.freeze({ heightM: 0, normal: UP, kind: 'terrain' });
export const referenceWorld: WorldQuery = Object.freeze({
  seed: 1,
  sampleSurface: () => plane,
  getAirport: () => undefined,
});
