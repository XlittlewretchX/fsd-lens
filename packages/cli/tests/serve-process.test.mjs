import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { fileURLToPath, URL, URLSearchParams } from 'node:url';

const bin = fileURLToPath(new URL('../dist/bin.js', import.meta.url));
const fixture = fileURLToPath(
  new URL('../../../fixtures/rules/restricted-imports', import.meta.url),
);

function launch(t, args) {
  const child = spawn(process.execPath, [bin, ...args], {
    cwd: fixture,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const exited = once(child, 'close');
  let stdout = '';
  let stderr = '';
  let ready;
  const url = new Promise((resolve) => {
    ready = resolve;
  });
  child.stdout.setEncoding('utf8').on('data', (chunk) => {
    stdout += chunk;
    const match = stdout.match(/^(http:\/\/127\.0\.0\.1:\d+)\/\n/u);
    if (match) ready(match[1]);
  });
  child.stderr.setEncoding('utf8').on('data', (chunk) => {
    stderr += chunk;
  });
  child.once('close', () => ready(null));
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
  });
  return { child, exited, url, stdout: () => stdout, stderr: () => stderr };
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  test(
    `serve loads configuration, handles HTTP and releases its port after ${signal}`,
    { timeout: 15000 },
    async (t) => {
      const server = launch(t, ['serve', fixture, '--port', '0']);
      const url = await server.url;
      assert.ok(url, server.stderr());
      const page = await globalThis.fetch(`${url}/`);
      assert.equal(page.status, 200);
      assert.match(page.headers.get('content-type'), /text\/html/u);
      const html = await page.text();
      assert.match(html, /<title>FSD Inspector<\/title>/u);
      assert.doesNotMatch(html, /\/src\/app\/main\.ts|@vite\/client/u);
      const script = html.match(/<script[^>]+src="([^"]+)"/u)?.[1];
      const stylesheet = html.match(/<link[^>]+href="([^"]+\.css)"/u)?.[1];
      assert.ok(script);
      assert.ok(stylesheet);
      for (const asset of [script, stylesheet, '/favicon.svg']) {
        const resource = await globalThis.fetch(`${url}${asset}`);
        assert.equal(resource.status, 200, asset);
        assert.equal(resource.headers.get('x-content-type-options'), 'nosniff');
        assert.ok((await resource.text()).length > 0);
      }
      const response = await globalThis.fetch(`${url}/api/analysis`);
      assert.equal(response.status, 200);
      const result = await response.json();
      assert.equal(result.diagnostics[0].ruleId, 'restricted-imports');
      const source = await globalThis.fetch(
        `${url}/api/analysis/source?${new URLSearchParams({ diagnosticId: result.diagnostics[0].id })}`,
      );
      assert.equal(source.status, 200);
      assert.equal((await source.json()).source, 'features/payment/index.ts');
      assert.equal((await globalThis.fetch(`${url}/api/analysis`, { method: 'POST' })).status, 200);
      server.child.kill(signal);
      assert.deepEqual(await server.exited, [0, null]);
      assert.equal(server.stderr(), '');
      const replacement = launch(t, ['serve', fixture, '--port', new URL(url).port]);
      assert.equal(await replacement.url, url, replacement.stderr());
      replacement.child.kill(signal);
      assert.deepEqual(await replacement.exited, [0, null]);
    },
  );
}

test(
  'serve applies explicit config, source and tsconfig options',
  { timeout: 15000 },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), 'fsd-serve-'));
    t.after(() => rm(root, { recursive: true, force: true }));
    await mkdir(join(root, 'src/shared'), { recursive: true });
    await mkdir(join(root, 'src/features/cart'), { recursive: true });
    await writeFile(join(root, 'src/shared/api.ts'), 'import "@/features/cart";');
    await writeFile(join(root, 'src/features/cart/index.ts'), 'export {};');
    await writeFile(join(root, 'tsconfig.json'), '{broken');
    await writeFile(
      join(root, 'aliases.json'),
      '{"compilerOptions":{"paths":{"@/*":["./src/*"]}}}',
    );
    await writeFile(
      join(root, 'policy.json'),
      '{"sourceDirectory":"missing","rules":{"layer-direction":"info"}}',
    );
    const server = launch(t, [
      'serve',
      root,
      '--port',
      '0',
      '--source',
      'src',
      '--tsconfig',
      'aliases.json',
      '--config',
      join(root, 'policy.json'),
    ]);
    const url = await server.url;
    assert.ok(url, server.stderr());
    const report = await (await globalThis.fetch(`${url}/api/analysis`)).json();
    assert.equal(report.graph.edges.length, 1);
    assert.equal(report.diagnostics[0].ruleId, 'layer-direction');
    assert.equal(report.diagnostics[0].severity, 'info');
    server.child.kill('SIGTERM');
    assert.deepEqual(await server.exited, [0, null]);
  },
);

test('serve reports an occupied port and exits with code 2', { timeout: 15000 }, async (t) => {
  const first = launch(t, ['serve', fixture, '--port', '0']);
  const url = await first.url;
  assert.ok(url, first.stderr());
  const second = launch(t, ['serve', fixture, '--port', new URL(url).port]);
  assert.deepEqual(await second.exited, [2, null]);
  assert.equal(second.stdout(), '');
  assert.match(second.stderr(), /EADDRINUSE/u);
  first.child.kill('SIGTERM');
  await first.exited;
});

test('serve reports a missing config without starting a server', { timeout: 15000 }, async (t) => {
  const child = launch(t, ['serve', fixture, '--config', join(fixture, 'missing.json')]);
  assert.deepEqual(await child.exited, [2, null]);
  assert.equal(child.stdout(), '');
  assert.match(child.stderr(), /ENOENT/u);
});
