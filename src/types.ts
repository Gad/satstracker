import type { SatRec } from 'satellite.js';

export type Category = 'station' | 'satellite' | 'debris';

export interface TleRecord {
  name: string;
  noradId: string;
  line1: string;
  line2: string;
}

export interface CatalogGroup {
  id: string;
  label: string;
  category: Category;
  records: TleRecord[];
}

export interface CatalogResponse {
  source: string;
  updatedAt: string;
  groups: CatalogGroup[];
  errors: string[];
  stale?: boolean;
  warning?: string;
}

export interface TrackedObject {
  id: string;
  name: string;
  noradId: string;
  category: Category;
  groupId: string;
  groupLabel: string;
  line1: string;
  line2: string;
  satrec: SatRec;
  inclination: number;
  periodMinutes: number;
  epoch: number;
}

export interface ScenePoint {
  x: number;
  y: number;
  z: number;
}

export interface PropagatedState {
  position: ScenePoint;
  eci: ScenePoint;
  latitude: number;
  longitude: number;
  altitude: number;
  velocity: number;
}

export interface OrbitSample extends PropagatedState {
  time: number;
}
