import { createServer as createHttpServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { createServer } from 'vite';
import { expect, it } from 'vitest';
import { analysisProxy } from '../vite.config';

it('only translates the dev page Origin and preserves untrusted headers for the API guard', async () => {
  const upstream = createHttpServer((request, response) => {
    response.setHeader('content-type', 'application/json');
    response.end(JSON.stringify({ method: request.method, origin: request.headers.origin }));
  });
  let web: Awaited<ReturnType<typeof createServer>> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      upstream.once('error', reject);
      upstream.listen(0, '127.0.0.1', resolve);
    });
    const target = `http://127.0.0.1:${(upstream.address() as AddressInfo).port}`;
    web = await createServer({
      configFile: false,
      server: {
        host: '127.0.0.1',
        port: 0,
        cors: false,
        proxy: { '/api': analysisProxy(target) },
      },
    });
    await web.listen();
    const origin = new URL(web.resolvedUrls!.local[0]).origin;
    const endpoint = `${origin}/api/analysis`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { origin, 'sec-fetch-site': 'same-origin' },
    });
    expect(await response.json()).toEqual({ method: 'POST', origin: target });
    const untrusted: Record<string, string>[] = [
      { origin: 'https://foreign.example' },
      { origin, 'sec-fetch-site': 'cross-site' },
    ];
    for (const headers of untrusted) {
      const forwarded = await fetch(endpoint, { method: 'POST', headers });
      expect(await forwarded.json()).toEqual({ method: 'POST', origin: headers.origin });
      expect(forwarded.headers.get('access-control-allow-origin')).toBeNull();
    }
  } finally {
    await web?.close();
    await new Promise<void>((resolve, reject) =>
      upstream.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
