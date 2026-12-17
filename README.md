# Mistral Orbital Command

A real-time 3D satellite and space-debris tracker styled as a Mistral mission-control console. It propagates live CelesTrak two-line element sets (TLEs) with SGP4 and renders the results around an interactive day/night Earth.

## Features

- Live CelesTrak catalogs for space stations, bright and weather satellites, and the Cosmos 2251, Iridium 33, and Fengyun 1C debris fields
- Interactive Three.js globe with local NASA Blue Marble day/night textures, atmospheric glow, coordinate grid, and starfield
- SGP4 position and velocity propagation using `satellite.js`
- Selectable objects, hover labels, category/source filters, NORAD/name search, orbit paths, and ground tracks
- Live altitude, velocity, latitude, longitude, inclination, period, eccentricity, and TLE-age telemetry
- Follow-object camera mode, zoom, reset, automatic rotation, pause, live resume, and 1×/10×/100× playback
- Six-hour server cache, request coalescing, partial-source reporting, and stale-cache fallback during upstream outages
- Responsive mission-control interface with no API keys or client-side CelesTrak CORS dependency

## Run locally

Requires Node.js 22 or newer.

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5173`. Vite serves the client and proxies `/api` to the loopback TLE server on port 3001.

### Production build

```bash
npm run build
npm start
```

Open `http://127.0.0.1:3001`. The Express server serves both the built client and the TLE API. `HOST` and `PORT` can be set explicitly; both default to loopback-only values (`127.0.0.1` and `3001`).

To serve the production build through Vite's preview server instead:

```bash
npm run preview
```

Then open `http://127.0.0.1:4173`.

## Verification

```bash
npm test
npm run build
npm audit
```

The test suite covers TLE parsing, catalog deduplication, finite SGP4 telemetry, orbit and ground-track sampling, solar-direction normalization, altitude compression, server caching, stale fallback, and API errors.

## Data and visualization notes

- TLE data comes from [CelesTrak](https://celestrak.org/NORAD/elements/). The server refreshes its cache every six hours and limits large groups to keep rendering responsive.
- Positions are propagated in real time and converted to an Earth-centered, Earth-fixed WGS 84 view.
- Radial altitude is logarithmically compressed for visual clarity. Marker distance from Earth is therefore not true scale; telemetry values remain in real kilometres and kilometres per second.
- This is a visualization tool, not an operational collision-avoidance or space-domain-awareness system.

## Project structure

```text
server/               CelesTrak client, cache, and Express API
public/textures/      Local Earth imagery and attribution
src/components/       Catalog, telemetry, and time-control panels
src/lib/              TLE parsing and orbital mathematics
src/scene/            Three.js renderer and interaction layer
tests/                Unit and loopback API tests
```

## Credits

Earth textures are local copies of the `three-globe` example assets, originating from NASA Visible Earth; see `public/textures/README.md`. Orbital propagation is provided by `satellite.js`. Interface icons are from Lucide.
