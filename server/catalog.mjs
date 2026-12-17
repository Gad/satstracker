export const CATALOG_GROUPS = [
  { id: 'stations', label: 'Space stations', category: 'station', limit: 24 },
  { id: 'visual', label: 'Bright satellites', category: 'satellite', limit: 650 },
  { id: 'weather', label: 'Weather satellites', category: 'satellite', limit: 180 },
  { id: 'cosmos-2251-debris', label: 'Cosmos 2251 debris', category: 'debris', limit: 280 },
  { id: 'iridium-33-debris', label: 'Iridium 33 debris', category: 'debris', limit: 280 },
  { id: 'fengyun-1c-debris', label: 'Fengyun 1C debris', category: 'debris', limit: 420 },
];

export function parseTle(text) {
  const lines = text.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim());
  const records = [];

  for (let index = 0; index < lines.length - 1; index += 1) {
    const line1 = lines[index];
    const line2 = lines[index + 1];
    if (!line1.startsWith('1 ') || !line2.startsWith('2 ')) continue;
    if (line1.length < 68 || line2.length < 68) continue;

    const noradId = line1.slice(2, 7).trim();
    const previousLine = lines[index - 1];
    const hasName = previousLine && !previousLine.startsWith('1 ') && !previousLine.startsWith('2 ');
    records.push({
      name: (hasName ? previousLine.trim() : `NORAD ${noradId}`).slice(0, 24).trim(),
      noradId,
      line1,
      line2,
    });
    index += 1;
  }

  return records;
}

async function fetchGroup(group) {
  const url = new URL('https://celestrak.org/NORAD/elements/gp.php');
  url.searchParams.set('GROUP', group.id);
  url.searchParams.set('FORMAT', 'tle');

  const response = await fetch(url, {
    headers: {
      Accept: 'text/plain',
      'User-Agent': 'MistralOrbitalCommand/1.0',
    },
    signal: AbortSignal.timeout(20_000),
  });

  if (!response.ok) {
    throw new Error(`CelesTrak returned ${response.status} for ${group.id}`);
  }

  const records = parseTle(await response.text()).slice(0, group.limit);
  if (records.length === 0) throw new Error(`No TLE records returned for ${group.id}`);

  return {
    id: group.id,
    label: group.label,
    category: group.category,
    records,
  };
}

export async function fetchCatalog() {
  const groups = [];
  const errors = [];

  for (const group of CATALOG_GROUPS) {
    try {
      groups.push(await fetchGroup(group));
    } catch (error) {
      errors.push(error instanceof Error ? error.message : `Unable to load ${group.id}`);
    }
  }

  if (groups.length === 0) {
    throw new Error(errors[0] ?? 'Unable to load the CelesTrak catalog');
  }

  return {
    source: 'CelesTrak',
    updatedAt: new Date().toISOString(),
    groups,
    errors,
  };
}
