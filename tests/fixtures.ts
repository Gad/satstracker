export const ISS = {
  name: 'ISS (ZARYA)',
  noradId: '25544',
  line1: '1 25544U 98067A   26351.38521832  .00004852  00000+0  93226-4 0  9993',
  line2: '2 25544  51.6313 113.3899 0006957 138.0477 222.1046 15.49907287600153',
};

export const CSS = {
  name: 'CSS (TIANHE)',
  noradId: '48274',
  line1: '1 48274U 21035A   26351.27632470  .00011355  00000+0  14415-3 0  9996',
  line2: '2 48274  41.4699 289.2914 0005560  55.4952 304.6411 15.59288086321761',
};

export const CATALOG_FIXTURE = {
  source: 'CelesTrak',
  updatedAt: '2026-12-17T17:37:12.940Z',
  errors: [],
  groups: [
    { id: 'stations', label: 'Space stations', category: 'station' as const, records: [ISS, CSS] },
    { id: 'visual', label: 'Bright satellites', category: 'satellite' as const, records: [ISS] },
  ],
};
