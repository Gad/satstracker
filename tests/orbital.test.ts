import { describe, expect, it } from 'vitest';
import { parseCatalog } from '../src/lib/catalog';
import {
  EARTH_SCENE_RADIUS,
  geodeticToScene,
  getOrbitSamples,
  getSunDirection,
  groundTrackPath,
  propagateObject,
  sceneRadiusForAltitude,
} from '../src/lib/orbital';
import { CATALOG_FIXTURE } from './fixtures';

const object = parseCatalog(CATALOG_FIXTURE)[0];

describe('SGP4 orbital propagation', () => {
  it('produces finite real-time telemetry at the TLE epoch', () => {
    const state = propagateObject(object, new Date(object.epoch));
    expect(state).not.toBeNull();
    expect(state!.altitude).toBeGreaterThan(300);
    expect(state!.altitude).toBeLessThan(500);
    expect(state!.velocity).toBeGreaterThan(7);
    expect(state!.velocity).toBeLessThan(8);
    expect(Math.abs(state!.latitude)).toBeLessThanOrEqual(90);
    expect(Math.abs(state!.longitude)).toBeLessThanOrEqual(180);
  });

  it('samples a complete orbit and builds a ground-track path', () => {
    const samples = getOrbitSamples(object, new Date(object.epoch), 96);
    expect(samples).toHaveLength(97);
    expect(samples[0].time).toBeLessThan(samples.at(-1)!.time);
    const path = groundTrackPath(samples);
    expect(path.startsWith('M')).toBe(true);
    expect(path).toContain('L');
  });

  it('compresses altitude while preserving ordering and the Earth surface', () => {
    expect(sceneRadiusForAltitude(0)).toBe(EARTH_SCENE_RADIUS);
    expect(sceneRadiusForAltitude(420)).toBeGreaterThan(sceneRadiusForAltitude(0));
    expect(sceneRadiusForAltitude(36_000)).toBeGreaterThan(sceneRadiusForAltitude(420));
    expect(sceneRadiusForAltitude(36_000)).toBeLessThan(13);
  });

  it('maps geodetic coordinates to finite scene coordinates', () => {
    const point = geodeticToScene(51.63, 113.39, 420);
    expect(Object.values(point).every(Number.isFinite)).toBe(true);
    expect(Math.hypot(point.x, point.y, point.z)).toBeCloseTo(sceneRadiusForAltitude(420), 8);
  });

  it('computes a normalized date-driven solar direction', () => {
    const direction = getSunDirection(new Date(object.epoch));
    expect(Math.hypot(direction.x, direction.y, direction.z)).toBeCloseTo(1, 8);
  });
});
