import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import {
  analyzeProject,
  loadProjectConfig,
  parseProjectConfig,
  type AnalysisResult,
} from '@fsd/core';
import type { SourceSnippet } from '../src/index.js';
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

  it('does not expose arbitrary files or a way to switch projects', async () => {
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

async function snippetUrl(url: string) {
  const result = (await (await fetch(`${url}/api/analysis`)).json()) as AnalysisResult;
  return `${url}/api/analysis/source?diagnosticId=${encodeURIComponent(result.diagnostics[0].id)}`;
}

describe('diagnostic source snippets', () => {
  it('returns bounded context and original diagnostic coordinates', async () => {
    const root = await project();
    const lines = Array.from({ length: 12 }, (_, index) => `// line ${index + 1}`);
    lines[6] = 'import "./missing.js";';
    await writeFile(join(root, 'shared/api.ts'), lines.join('\r\n'));
    const url = await start(root);
    const response = await fetch(await snippetUrl(url));
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const snippet = (await response.json()) as SourceSnippet;
    expect(snippet).toMatchObject({
      source: 'shared/api.ts',
      line: 7,
      column: 8,
      startLine: 4,
      endLine: 10,
    });
    expect(snippet.lines).toEqual(lines.slice(3, 10));
    expect(snippet.diagnosticId).toBeDefined();
    expect(JSON.stringify(snippet)).not.toContain(root);
  });

  it('clips context to the file boundaries', async () => {
    const root = await project();
    await writeFile(join(root, 'shared/api.ts'), 'import "./missing.js";');
    const url = await start(root);
    const snippet = (await (await fetch(await snippetUrl(url))).json()) as SourceSnippet;
    expect(snippet).toMatchObject({
      line: 1,
      startLine: 1,
      endLine: 1,
      lines: ['import "./missing.js";'],
    });
  });

  it('uses whole Vue SFC coordinates with sourceDirectory', async () => {
    const root = await project();
    await mkdir(join(root, 'src/shared'), { recursive: true });
    const lines = [
      '<template><div /></template>',
      '<script setup lang="ts">',
      'import "./missing.js";',
      '</script>',
    ];
    await writeFile(join(root, 'src/shared/Panel.vue'), lines.join('\n'));
    const url = await start(root, { config: parseProjectConfig('{"sourceDirectory":"src"}') });
    const snippet = (await (await fetch(await snippetUrl(url))).json()) as SourceSnippet;
    expect(snippet).toMatchObject({ source: 'shared/Panel.vue', line: 3, lines });
  });

  it('supports dependencies outside sourceDirectory within the project', async () => {
    const root = await project();
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src/main.ts'), 'import "../shared/api.js";');
    await writeFile(join(root, 'shared/api.ts'), 'import "./missing.js";');
    const url = await start(root, { config: parseProjectConfig('{"sourceDirectory":"src"}') });
    const response = await fetch(await snippetUrl(url));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      source: '../shared/api.ts',
      lines: ['import "./missing.js";'],
    });
  });

  it.each(['', '?path=/etc/passwd', '?diagnosticId=', '?diagnosticId=a&diagnosticId=b'])(
    'rejects invalid parameters: %s',
    async (query) => {
      const url = await start(await project());
      expect((await fetch(`${url}/api/analysis/source${query}`)).status).toBe(400);
    },
  );

  it.each(['../.env', '/etc/passwd', '%2e%2e/secret', 'unknown'])(
    'does not accept arbitrary paths as identifiers: %s',
    async (id) => {
      const url = await start(await project());
      expect(
        (await fetch(`${url}/api/analysis/source?diagnosticId=${encodeURIComponent(id)}`)).status,
      ).toBe(404);
    },
  );

  it.each([
    'deleted',
    'directory',
    'oversized',
    'moved-line',
    'file-link',
    'directory-link',
  ] as const)('rejects a source that becomes %s after analysis', async (change) => {
    const root = await project();
    const filename = join(root, 'shared/api.ts');
    await writeFile(filename, '// one\n// two\nimport "./missing.js";');
    const url = await start(root);
    const endpoint = await snippetUrl(url);
    if (change === 'directory-link') {
      const outside = await project();
      await writeFile(join(outside, 'shared/api.ts'), 'PRIVATE SOURCE');
      await rename(join(root, 'shared'), join(root, 'previous-shared'));
      await symlink(join(outside, 'shared'), join(root, 'shared'));
    } else {
      await rm(filename);
      if (change === 'directory') await mkdir(filename);
      if (change === 'oversized') await writeFile(filename, 'x'.repeat(1024 * 1024 + 1));
      if (change === 'moved-line') await writeFile(filename, 'export {};');
      if (change === 'file-link') {
        const outside = await project();
        await writeFile(join(outside, 'shared/api.ts'), 'PRIVATE SOURCE');
        await symlink(join(outside, 'shared/api.ts'), filename);
      }
    }
    const response = await fetch(endpoint);
    expect(response.status).toBe(409);
    const error = JSON.stringify(await response.json());
    expect(error).not.toContain('PRIVATE SOURCE');
    expect(error).not.toContain(root);
  });

  it('rejects identifiers removed by reanalysis', async () => {
    const root = await project();
    await writeFile(join(root, 'shared/api.ts'), 'import "./missing.js";');
    const url = await start(root);
    const endpoint = await snippetUrl(url);
    await writeFile(join(root, 'shared/api.ts'), 'export {};');
    await fetch(`${url}/api/analysis`, { method: 'POST' });
    expect((await fetch(endpoint)).status).toBe(404);
  });

  it('applies the origin restriction to source requests', async () => {
    const root = await project();
    await writeFile(join(root, 'shared/api.ts'), 'import "./missing.js";');
    const url = await start(root);
    expect(
      (await fetch(await snippetUrl(url), { headers: { Origin: 'https://example.com' } })).status,
    ).toBe(403);
  });
});

describe('editor links', () => {
  it.each(['vscode', 'vscode-insiders', 'cursor', 'webstorm', 'idea'])(
    'generates a %s link to the selected source position',
    async (editor) => {
      const root = await project();
      const filename = 'api #?% (тест).ts';
      await writeFile(join(root, 'shared', filename), 'import "./missing.js";');
      const url = await start(root);
      const result = (await (await fetch(`${url}/api/analysis`)).json()) as AnalysisResult;
      const diagnostic = result.diagnostics[0];
      const response = await fetch(
        `${url}/api/analysis/editor-link?${new URLSearchParams({ diagnosticId: diagnostic.id, editor })}`,
      );
      expect(response.status).toBe(200);
      expect(response.headers.get('cache-control')).toBe('no-store');
      const link = (await response.json()) as { url: string; diagnosticId: string; editor: string };
      const uri = new URL(link.url);
      expect(uri.protocol).toBe(`${editor}:`);
      expect(uri.hash).toBe('');
      if (editor === 'webstorm' || editor === 'idea') {
        expect(uri.hostname).toBe('open');
        expect(uri.pathname).toBe('');
        expect(uri.searchParams.get('file')).toBe(await realpath(join(root, 'shared', filename)));
        expect(uri.searchParams.get('line')).toBe(String(diagnostic.line));
        expect(uri.searchParams.get('column')).toBe(String(diagnostic.column));
        expect([...uri.searchParams.keys()]).toEqual(['file', 'line', 'column']);
      } else {
        expect(uri.hostname).toBe('file');
        expect(uri.search).toBe('');
        expect(decodeURIComponent(uri.pathname)).toContain(
          `/shared/${filename}:${diagnostic.line}:${diagnostic.column}`,
        );
      }
      expect(link).toMatchObject({ editor, diagnosticId: diagnostic.id });
    },
  );

  it.each(['', 'javascript', 'command:run', 'sublime', 'vscode&editor=javascript'])(
    'rejects unknown editor %s',
    async (editor) => {
      const url = await start(await project());
      const response = await fetch(
        `${url}/api/analysis/editor-link?${new URLSearchParams({ diagnosticId: 'unknown', editor })}`,
      );
      expect(response.status).toBe(400);
      expect(await response.text()).not.toContain('"url"');
    },
  );

  it('rejects arbitrary paths and missing or repeated identifiers', async () => {
    const url = await start(await project());
    expect((await fetch(`${url}/api/analysis/editor-link?editor=vscode`)).status).toBe(400);
    expect(
      (await fetch(`${url}/api/analysis/editor-link?editor=vscode&diagnosticId=a&diagnosticId=b`))
        .status,
    ).toBe(400);
    expect(
      (await fetch(`${url}/api/analysis/editor-link?editor=vscode&diagnosticId=/etc/passwd`))
        .status,
    ).toBe(404);
  });

  it.each(['file-link', 'directory-link', 'deleted', 'directory'])(
    'rejects sources replaced with %s',
    async (change) => {
      const root = await project();
      await writeFile(join(root, 'shared/api.ts'), 'import "./missing.js";');
      const url = await start(root);
      const result = (await (await fetch(`${url}/api/analysis`)).json()) as AnalysisResult;
      if (change === 'directory-link') {
        const outside = await project();
        await rename(join(root, 'shared'), join(root, 'previous-shared'));
        await symlink(join(outside, 'shared'), join(root, 'shared'));
      } else {
        await rm(join(root, 'shared/api.ts'));
        if (change === 'directory') await mkdir(join(root, 'shared/api.ts'));
        if (change === 'file-link') {
          const outside = await project();
          await symlink(join(outside, 'shared/api.ts'), join(root, 'shared/api.ts'));
        }
      }
      const response = await fetch(
        `${url}/api/analysis/editor-link?${new URLSearchParams({ diagnosticId: result.diagnostics[0].id, editor: 'vscode' })}`,
      );
      expect(response.status).toBe(409);
      expect(await response.text()).not.toContain(root);
    },
  );

  it('applies browser origin checks to editor links', async () => {
    const url = await start(await project());
    expect(
      (
        await fetch(`${url}/api/analysis/editor-link?editor=vscode&diagnosticId=x`, {
          headers: { Origin: 'https://example.com' },
        })
      ).status,
    ).toBe(403);
  });
});
