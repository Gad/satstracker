import express from 'express';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchCatalog } from './catalog.mjs';

const CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const directory = path.dirname(fileURLToPath(import.meta.url));
const distPath = path.resolve(directory, '../dist');

export function createApp({ loadCatalog = fetchCatalog, cacheTtlMs = CACHE_TTL_MS } = {}) {
  const app = express();
  let cache = null;
  let pending = null;

  async function getCatalog() {
    if (cache && Date.now() - new Date(cache.updatedAt).getTime() < cacheTtlMs) {
      return { ...cache, stale: false };
    }

    if (!pending) {
      pending = loadCatalog()
        .then((catalog) => {
          cache = catalog;
          return { ...catalog, stale: false };
        })
        .catch((error) => {
          if (cache) {
            return {
              ...cache,
              stale: true,
              warning: error instanceof Error ? error.message : 'Live catalog refresh failed',
            };
          }
          throw error;
        })
        .finally(() => {
          pending = null;
        });
    }

    return pending;
  }

  app.disable('x-powered-by');

  app.get('/api/health', (_request, response) => {
    response.json({ ok: true });
  });

  app.get('/api/tle', async (_request, response) => {
    response.set('Cache-Control', 'no-cache');
    try {
      response.json(await getCatalog());
    } catch (error) {
      response.status(502).json({
        error: error instanceof Error ? error.message : 'Unable to load live TLE data',
      });
    }
  });

  if (existsSync(distPath)) {
    app.use(express.static(distPath));
    app.get('*', (_request, response) => {
      response.sendFile(path.join(distPath, 'index.html'));
    });
  }

  return app;
}
