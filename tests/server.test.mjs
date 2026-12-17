import http from 'node:http';
import { once } from 'node:events';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../server/app.mjs';

const servers = [];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise((resolve) => server.close(resolve))));
});

async function startServer(app) {
  const server = app.listen(0, '127.0.0.1');
  servers.push(server);
  await once(server, 'listening');
  return server;
}

function get(server, path) {
  const address = server.address();
  return new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: address.port, path }, (response) => {
      let body = '';
      response.setEncoding('utf8');
      response.on('data', (chunk) => { body += chunk; });
      response.on('end', () => resolve({ status: response.statusCode, body: JSON.parse(body) }));
    }).on('error', reject);
  });
}

const catalog = {
  source: 'CelesTrak',
  updatedAt: new Date().toISOString(),
  groups: [],
  errors: [],
};

describe('TLE server', () => {
  it('coalesces catalog requests through the cache', async () => {
    const loadCatalog = vi.fn().mockResolvedValue(catalog);
    const server = await startServer(createApp({ loadCatalog }));
    const first = await get(server, '/api/tle');
    const second = await get(server, '/api/tle');
    expect(first.status).toBe(200);
    expect(first.body.stale).toBe(false);
    expect(second.body).toEqual(first.body);
    expect(loadCatalog).toHaveBeenCalledTimes(1);
  });

  it('returns stale cached data when a refresh fails', async () => {
    const loadCatalog = vi.fn()
      .mockResolvedValueOnce(catalog)
      .mockRejectedValueOnce(new Error('upstream unavailable'));
    const server = await startServer(createApp({ loadCatalog, cacheTtlMs: -1 }));
    await get(server, '/api/tle');
    const response = await get(server, '/api/tle');
    expect(response.status).toBe(200);
    expect(response.body.stale).toBe(true);
    expect(response.body.warning).toBe('upstream unavailable');
  });

  it('returns a bad-gateway error when no cached catalog exists', async () => {
    const loadCatalog = vi.fn().mockRejectedValue(new Error('upstream unavailable'));
    const server = await startServer(createApp({ loadCatalog }));
    const response = await get(server, '/api/tle');
    expect(response.status).toBe(502);
    expect(response.body.error).toBe('upstream unavailable');
  });

  it('exposes a loopback health check', async () => {
    const server = await startServer(createApp({ loadCatalog: vi.fn() }));
    const response = await get(server, '/api/health');
    expect(response).toEqual({ status: 200, body: { ok: true } });
  });
});
