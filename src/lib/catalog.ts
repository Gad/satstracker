import { twoline2satrec } from 'satellite.js';
import type { CatalogResponse, TrackedObject } from '../types';

export async function loadCatalog(signal?: AbortSignal): Promise<CatalogResponse> {
  const response = await fetch('/api/tle', { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as { error?: string } | null;
    throw new Error(body?.error ?? `Catalog request failed with status ${response.status}`);
  }
  return response.json() as Promise<CatalogResponse>;
}

export function parseCatalog(catalog: CatalogResponse): TrackedObject[] {
  const objects = new Map<string, TrackedObject>();

  for (const group of catalog.groups) {
    for (const record of group.records) {
      if (objects.has(record.noradId)) continue;
      try {
        const satrec = twoline2satrec(record.line1, record.line2);
        const periodMinutes = (2 * Math.PI) / satrec.no;
        const epoch = (satrec.jdsatepoch - 2_440_587.5) * 86_400_000;
        if (!Number.isFinite(periodMinutes) || periodMinutes <= 0 || !Number.isFinite(epoch)) continue;

        objects.set(record.noradId, {
          id: record.noradId,
          name: record.name,
          noradId: record.noradId,
          category: group.category,
          groupId: group.id,
          groupLabel: group.label,
          line1: record.line1,
          line2: record.line2,
          satrec,
          inclination: satrec.inclo * (180 / Math.PI),
          periodMinutes,
          epoch,
        });
      } catch {
        continue;
      }
    }
  }

  return [...objects.values()];
}
