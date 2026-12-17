import { describe, expect, it } from 'vitest';
import { parseCatalog } from '../src/lib/catalog';
import { parseTle } from '../server/catalog.mjs';
import { CATALOG_FIXTURE, CSS, ISS } from './fixtures';

describe('TLE catalog parsing', () => {
  it('parses named three-line element sets', () => {
    const records = parseTle(`${ISS.name}\r\n${ISS.line1}\r\n${ISS.line2}\r\n`);
    expect(records).toEqual([ISS]);
  });

  it('uses the catalog number when a name is missing', () => {
    const records = parseTle(`${ISS.line1}\n${ISS.line2}`);
    expect(records).toHaveLength(1);
    expect(records[0].name).toBe('NORAD 25544');
  });

  it('ignores malformed element sets', () => {
    expect(parseTle('not a tle\n1 invalid\n2 invalid')).toEqual([]);
  });

  it('creates orbital records and deduplicates objects across groups', () => {
    const objects = parseCatalog(CATALOG_FIXTURE);
    expect(objects).toHaveLength(2);
    expect(objects.map((object) => object.id)).toEqual([ISS.noradId, CSS.noradId]);
    expect(objects[0].category).toBe('station');
    expect(objects[0].periodMinutes).toBeCloseTo(92.9, 0);
    expect(objects[0].inclination).toBeCloseTo(51.63, 1);
  });
});
