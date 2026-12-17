import {
  degreesLat,
  degreesLong,
  eciToGeodetic,
  gstime,
  propagate,
} from 'satellite.js';
import type { Category, OrbitSample, PropagatedState, ScenePoint, TrackedObject } from '../types';

export const EARTH_RADIUS_KM = 6371;
export const EARTH_SCENE_RADIUS = 5;

export const CATEGORY_COLORS: Record<Category, string> = {
  station: '#ffd800',
  satellite: '#55e6c1',
  debris: '#ff6b57',
};

export const CATEGORY_LABELS: Record<Category, string> = {
  station: 'Space station',
  satellite: 'Active satellite',
  debris: 'Space debris',
};

export function sceneRadiusForAltitude(altitude: number): number {
  const safeAltitude = Math.max(0, altitude);
  const compression = Math.log1p(42_000 / 420);
  return EARTH_SCENE_RADIUS + 7.5 * (Math.log1p(safeAltitude / 420) / compression);
}

export function geodeticToScene(latitude: number, longitude: number, altitude: number): ScenePoint {
  const radius = sceneRadiusForAltitude(altitude);
  const phi = (90 - latitude) * (Math.PI / 180);
  const theta = (longitude + 180) * (Math.PI / 180);

  return {
    x: -radius * Math.sin(phi) * Math.cos(theta),
    y: radius * Math.cos(phi),
    z: radius * Math.sin(phi) * Math.sin(theta),
  };
}

export function propagateObject(object: TrackedObject, date: Date): PropagatedState | null {
  try {
    const result = propagate(object.satrec, date);
    if (typeof result.position === 'boolean' || typeof result.velocity === 'boolean') return null;

    const geodetic = eciToGeodetic(result.position, gstime(date));
    const latitude = degreesLat(geodetic.latitude);
    const longitude = degreesLong(geodetic.longitude);
    const altitude = geodetic.height;
    const position = geodeticToScene(latitude, longitude, altitude);
    const velocity = Math.hypot(result.velocity.x, result.velocity.y, result.velocity.z);

    if (![latitude, longitude, altitude, velocity, position.x, position.y, position.z].every(Number.isFinite)) {
      return null;
    }

    return {
      position,
      eci: { x: result.position.x, y: result.position.y, z: result.position.z },
      latitude,
      longitude,
      altitude,
      velocity,
    };
  } catch {
    return null;
  }
}

export function getOrbitSamples(object: TrackedObject, date: Date, count = 128): OrbitSample[] {
  const periodMs = object.periodMinutes * 60_000;
  const start = date.getTime() - periodMs / 2;
  const samples: OrbitSample[] = [];

  for (let index = 0; index <= count; index += 1) {
    const time = start + (periodMs * index) / count;
    const state = propagateObject(object, new Date(time));
    if (state) samples.push({ ...state, time });
  }

  return samples;
}

export function getSunDirection(date: Date): ScenePoint {
  const julianDate = date.getTime() / 86_400_000 + 2_440_587.5;
  const daysSinceJ2000 = julianDate - 2_451_545.0;
  const meanLongitude = (280.46 + 0.9856474 * daysSinceJ2000) % 360;
  const meanAnomaly = ((357.528 + 0.9856003 * daysSinceJ2000) % 360) * (Math.PI / 180);
  const eclipticLongitude = (meanLongitude + 1.915 * Math.sin(meanAnomaly) + 0.02 * Math.sin(2 * meanAnomaly)) * (Math.PI / 180);
  const obliquity = (23.439 - 0.0000004 * daysSinceJ2000) * (Math.PI / 180);
  const rightAscension = Math.atan2(
    Math.cos(obliquity) * Math.sin(eclipticLongitude),
    Math.cos(eclipticLongitude),
  );
  const declination = Math.asin(Math.sin(obliquity) * Math.sin(eclipticLongitude));
  const unwrappedLongitude = rightAscension - gstime(date);
  const longitudeRadians = Math.atan2(Math.sin(unwrappedLongitude), Math.cos(unwrappedLongitude));
  const longitude = degreesLong(longitudeRadians);
  const latitude = degreesLat(declination);
  const direction = geodeticToScene(latitude, longitude, 0);
  const length = Math.hypot(direction.x, direction.y, direction.z) || 1;

  return { x: direction.x / length, y: direction.y / length, z: direction.z / length };
}

export function groundTrackPath(samples: OrbitSample[], width = 280, height = 132): string {
  let path = '';
  let previousLongitude: number | null = null;

  for (const sample of samples) {
    const x = ((sample.longitude + 180) / 360) * width;
    const y = ((90 - sample.latitude) / 180) * height;
    const crossesDateline = previousLongitude !== null && Math.abs(sample.longitude - previousLongitude) > 180;
    path += `${path && !crossesDateline ? ' L' : ' M'}${x.toFixed(2)},${y.toFixed(2)}`;
    previousLongitude = sample.longitude;
  }

  return path.trim();
}
