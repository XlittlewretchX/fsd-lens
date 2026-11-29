import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeProject, loadProjectConfig, type AnalysisResult } from '@fsd/core';
import { startAnalysisServer } from '../src/index.js';

const cleanup: (() => Promise<unknown>)[] = [];
const fixture = (path: string) =>
  fileURLToPath(new URL(`../../../fixtures/${path}`, import.meta.url));

async function start(root: string, options: Parameters<typeof startAnalysisServer>[1] = {}) {
  const server = await startAnalysisServer(root, { ...options, port: 0 });
  cleanup.push(server.close);
  return server.url;
}

async function project() {
  const root = await mkdtemp(join(tmpdir(), 'fsd-api-'));
  cleanup.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'shared'));
  await writeFile(join(root, 'shared/api.ts'), 'export {};');
  return root;
}

afterEach(async () => {
  for (const close of cleanup.splice(0).reverse()) await close();
});

describe('local analysis API', () => {
  it('returns the same graph and diagnostics as the independent analyzer', async () => {
    const root = fixture('rules/layer-direction/src');
    const url = await start(root);
    expect(url).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
    const response = await fetch(`${url}/api/analysis`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(await analyzeProject(root));
  });

  it('applies the chosen project configuration', async () => {
    const root = fixture('rules/restricted-imports');
    const config = await loadProjectConfig(join(root, 'fsd-inspector.config.json'));
    const url = await start(root, { config });
    const result = (await (await fetch(`${url}/api/analysis`)).json()) as AnalysisResult;
    expect(result.diagnostics).toEqual([expect.objectContaining({ ruleId: 'restricted-imports' })]);
  });

  it('re-reads sources on POST and ignores attempts to select another project', async () => {
    const root = await project();
    const url = await start(root);
    await writeFile(join(root, 'shared/api.ts'), 'import "./missing.js";');
    const response = await fetch(`${url}/api/analysis`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ projectDirectory: '/does-not-exist', config: {} }),
    });
    expect(response.status).toBe(200);
    const result = (await response.json()) as AnalysisResult;
    expect(result.diagnostics).toEqual([expect.objectContaining({ ruleId: 'unresolved-import' })]);
    expect(await (await fetch(`${url}/api/analysis`)).json()).toEqual(result);
  });

  it('retains the last successful report after failure and allows recovery', async () => {
    const root = await project();
    const url = await start(root);
    const previous = await (await fetch(`${url}/api/analysis`)).json();
    await writeFile(join(root, 'Broken.vue'), '<script setup>');
    const failed = await fetch(`${url}/api/analysis`, { method: 'POST' });
    expect(failed.status).toBe(503);
    expect(JSON.stringify(await failed.json())).not.toContain(root);
    expect(await (await fetch(`${url}/api/analysis`)).json()).toEqual(previous);
    await rm(join(root, 'Broken.vue'));
    expect((await fetch(`${url}/api/analysis`, { method: 'POST' })).status).toBe(200);
  });

  it('handles concurrent rerun requests consistently', async () => {
    const url = await start(await project());
    const responses = await Promise.all(
      Array.from({ length: 4 }, () => fetch(`${url}/api/analysis`, { method: 'POST' })),
    );
    expect(responses.map(({ status }) => status)).toEqual([200, 200, 200, 200]);
    const results = await Promise.all(responses.map((response) => response.json()));
    expect(results.every((value) => JSON.stringify(value) === JSON.stringify(results[0]))).toBe(
      true,
    );
  });

  it('allows same-origin browser requests', async () => {
    const url = await start(await project());
    expect((await fetch(`${url}/api/analysis`, { headers: { Origin: url } })).status).toBe(200);
  });

  it.each([
    ['Origin', 'https://example.com'],
    ['Origin', 'null'],
    ['Sec-Fetch-Site', 'cross-site'],
  ])('rejects foreign browser headers: %s=%s', async (name, value) => {
    const url = await start(await project());
    for (const method of ['GET', 'POST']) {
      const response = await fetch(`${url}/api/analysis`, { method, headers: { [name]: value } });
      expect(response.status).toBe(403);
      expect(response.headers.has('access-control-allow-origin')).toBe(false);
    }
  });

  it('rejects a foreign Host header (DNS rebinding)', async () => {
    const url = await start(await project());
    for (const method of ['GET', 'POST']) {
      const status = await new Promise<number | undefined>((resolve, reject) => {
        const req = request(
          `${url}/api/analysis`,
          {
            method,
            headers: { Host: 'attacker.example:3000' },
          },
          (response) => {
            response.resume();
            resolve(response.statusCode);
          },
        );
        req.on('error', reject);
        req.end();
      });
      expect(status).toBe(403);
    }
  });

  it('does not expose a file endpoint or a way to switch projects', async () => {
    const url = await start(await project());
    expect((await fetch(`${url}/api/source?path=/etc/passwd`)).status).toBe(404);
    expect((await fetch(`${url}/api/projects`, { method: 'POST' })).status).toBe(404);
  });

  it('fails before listening when initial analysis fails', async () => {
    const root = await project();
    await writeFile(join(root, 'Broken.vue'), '<script setup>');
    await expect(startAnalysisServer(root, { port: 0 })).rejects.toThrow(SyntaxError);
  });

  it.each([-1, 65536, 1.5, NaN])('rejects invalid port %s', async (port) => {
    await expect(startAnalysisServer('.', { port })).rejects.toThrow(TypeError);
  });
});
