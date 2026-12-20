import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { cp, mkdtemp, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import process from 'node:process';
import { test } from 'node:test';
import { fileURLToPath, URL, URLSearchParams } from 'node:url';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const repository = fileURLToPath(new URL('../../../', import.meta.url));
const manifest = JSON.parse(await readFile(join(repository, 'package.json'), 'utf8'));
const archive = join(repository, 'dist', `${manifest.name}-${manifest.version}.tgz`);
const yarn = join(repository, 'node_modules/@yarnpkg/cli-dist/bin/yarn.js');

test('archive contains only runtime files, workflow templates, README and licenses', async () => {
  const { stdout } = await exec('tar', ['-tzf', archive], { cwd: repository });
  const files = stdout.trim().split('\n');
  assert.ok(files.includes('package/dist/bin.js'));
  assert.ok(files.includes('package/README.md'));
  assert.ok(files.includes('package/LICENSE'));
  assert.ok(files.includes('package/dist/web/index.html'));
  for (const manager of ['npm', 'pnpm', 'yarn']) {
    assert.ok(files.includes(`package/templates/${manager}.yml`));
  }
  assert.ok(files.some((file) => file.endsWith('.woff2')));
  assert.ok(files.some((file) => file.endsWith('/font-licenses/Inter.txt')));
  assert.ok(files.some((file) => file.endsWith('/Lucide-LICENSE.txt')));
  for (const file of files) {
    assert.match(
      file,
      /^package\/(?:package\.json|README\.md|LICENSE|templates\/(?:npm|pnpm|yarn)\.yml|dist\/(?:bin\.js|chunk-[\w-]+\.js|web\/.+))$/u,
    );
    assert.doesNotMatch(
      file,
      /(?:AGENTS\.md|DESIGN\.md|\.env|\.codex|\/src\/|\/tests\/|\/fixtures\/)/u,
    );
  }
});

for (const manager of ['npm', 'pnpm', 'yarn-node-modules', 'yarn-pnp']) {
  test(
    `${manager} installs and runs the distribution outside the workspace`,
    { timeout: 180000 },
    async (t) => {
      const root = await realpath(await mkdtemp(join(tmpdir(), `fsd-${manager}-`)));
      t.after(() => rm(root, { recursive: true, force: true }));
      const isYarn = manager.startsWith('yarn-');
      const env = {
        ...process.env,
        NODE_PATH: '',
        NODE_OPTIONS: '',
        YARN_ENABLE_SCRIPTS: 'false',
        YARN_ENABLE_TELEMETRY: '0',
        YARN_ENABLE_GLOBAL_CACHE: 'false',
        YARN_ENABLE_IMMUTABLE_INSTALLS: 'false',
        YARN_NODE_LINKER: manager === 'yarn-pnp' ? 'pnp' : 'node-modules',
      };
      const options = { cwd: root, env, timeout: 120000, maxBuffer: 4 * 1024 * 1024 };
      const runWithManager = (args) => {
        const clean = { ...options, env: { ...env, NODE_OPTIONS: '' } };
        if (isYarn) return exec(process.execPath, [yarn, 'fsd-lens', ...args], clean);
        if (manager === 'pnpm') return exec('pnpm', ['exec', 'fsd-lens', ...args], clean);
        return exec('npm', ['exec', '--offline', '--', 'fsd-lens', ...args], clean);
      };
      await writeFile(
        join(root, 'package.json'),
        JSON.stringify({
          name: 'fsd-lens-install-test',
          private: true,
          packageManager: isYarn
            ? 'yarn@4.19.0'
            : manager === 'pnpm'
              ? manifest.packageManager
              : undefined,
        }),
      );
      let bin;

      await t.test(
        'manager installs the archive without private packages or install scripts',
        async () => {
          if (isYarn) {
            await exec(
              process.execPath,
              [yarn, 'add', '--dev', `fsd-lens@file:${archive}`],
              options,
            );
          } else if (manager === 'pnpm') {
            await exec(
              'pnpm',
              [
                'add',
                '--save-dev',
                '--ignore-scripts',
                '--store-dir',
                join(root, 'store'),
                archive,
              ],
              options,
            );
          } else {
            await exec(
              'npm',
              [
                'install',
                '--ignore-scripts',
                '--no-audit',
                '--no-fund',
                '--cache',
                join(root, 'cache'),
                archive,
              ],
              options,
            );
          }
          const inspect = [
            '-p',
            `JSON.stringify({bin: require.resolve('fsd-lens/dist/bin.js'), manifest: require('fsd-lens/package.json'), nodeOptions: process.env.NODE_OPTIONS || ''})`,
          ];
          const result = isYarn
            ? await exec(process.execPath, [yarn, 'node', ...inspect], options)
            : await exec(process.execPath, inspect, options);
          const runtime = JSON.parse(result.stdout);
          bin = runtime.bin;
          assert.ok(bin.startsWith(root + '/'), bin);
          const packageJson = runtime.manifest;
          assert.equal(packageJson.name, 'fsd-lens');
          assert.equal(packageJson.version, manifest.version);
          assert.equal(packageJson.bin['fsd-lens'], './dist/bin.js');
          assert.deepEqual(Object.keys(packageJson.bin), ['fsd-lens']);
          assert.deepEqual(packageJson.repository, manifest.repository);
          assert.equal(packageJson.homepage, manifest.homepage);
          assert.deepEqual(packageJson.bugs, manifest.bugs);
          assert.deepEqual(packageJson.publishConfig, {
            access: 'public',
            registry: 'https://registry.npmjs.org/',
          });
          assert.equal(packageJson.bundleDependencies, undefined);
          assert.equal(packageJson.bundledDependencies, undefined);
          assert.ok(
            Object.keys(packageJson.dependencies).every((name) => !name.startsWith('@fsd/')),
          );
          assert.ok(
            Object.values(packageJson.dependencies).every(
              (version) => !version.startsWith('workspace:'),
            ),
          );
          const help = await runWithManager(['--help']);
          assert.match(help.stdout, /fsd-lens analyze/u);
          // Reuse Yarn's loader environment to launch the CLI directly and test graceful signal handling.
          // The ESM loader's own ExperimentalWarning isn't a diagnostic from the application.
          if (manager === 'yarn-pnp') {
            await assert.rejects(stat(join(root, 'node_modules')), { code: 'ENOENT' });
            assert.match(runtime.nodeOptions, /\.pnp\.cjs/u);
            env.NODE_OPTIONS = `${runtime.nodeOptions} --disable-warning=ExperimentalWarning`;
          }
        },
      );

      const project = join(root, 'test project');
      await cp(join(repository, 'fixtures/rules/restricted-imports'), project, { recursive: true });
      const run = (args) => exec(process.execPath, [bin, ...args], options);
      let original;

      await t.test(
        'installed init --ci creates a usable config and the matching workflow',
        async () => {
          await cp(join(repository, 'fixtures/rules/layer-direction/src'), join(root, 'src'), {
            recursive: true,
          });
          await runWithManager(['init', '--ci']);
          const workflow = join(root, '.github/workflows/fsd-lens.yml');
          const expected = join(
            repository,
            'packages/cli/templates',
            `${isYarn ? 'yarn' : manager}.yml`,
          );
          assert.equal(await readFile(workflow, 'utf8'), await readFile(expected, 'utf8'));
          await assert.rejects(run(['analyze']), (error) => {
            assert.equal(error.code, 1);
            assert.match(error.stdout, /\[error\] layer-direction/u);
            return true;
          });
          await writeFile(workflow, 'name: Custom\n');
          await run(['init', '--ci']);
          assert.equal(await readFile(workflow, 'utf8'), 'name: Custom\n');
        },
      );

      await t.test(
        'installed analyze reads config and returns text, JSON and failure exit codes',
        async () => {
          const help = await run(['--help']);
          assert.match(help.stdout, /fsd-lens analyze/u);
          assert.equal(help.stderr, '');
          await assert.rejects(run(['analyze', project, '--format', 'json']), (error) => {
            assert.equal(error.code, 1);
            assert.equal(error.stderr, '');
            original = JSON.parse(error.stdout);
            assert.equal(original.diagnostics.length, 1);
            assert.equal(original.diagnostics[0].ruleId, 'restricted-imports');
            assert.equal(original.diagnostics[0].source, 'features/payment/index.ts');
            assert.ok(original.graph.edges.length > 0);
            return true;
          });
          await assert.rejects(run(['analyze', project]), (error) => {
            assert.equal(error.code, 1);
            assert.match(error.stdout, /restricted-imports/u);
            return true;
          });
          await assert.rejects(run(['analyze', project, '--config', 'missing.json']), (error) => {
            assert.equal(error.code, 2);
            assert.equal(error.stdout, '');
            assert.match(error.stderr, /ENOENT/u);
            return true;
          });
          const vueProject = join(root, 'vue project');
          await cp(join(repository, 'fixtures/imports/vue'), vueProject, { recursive: true });
          const vue = await run(['analyze', vueProject, '--source', 'src', '--format', 'json']);
          const result = JSON.parse(vue.stdout);
          assert.equal(vue.stderr, '');
          assert.deepEqual(result.diagnostics, []);
          assert.ok(result.graph.nodes.some((node) => node.id.endsWith('.vue')));
          assert.ok(result.graph.edges.length > 0);
        },
      );

      await t.test(
        'installed serve provides web assets, API, source and rerun',
        { timeout: 20000 },
        async (t) => {
          const child = spawn(process.execPath, [bin, 'serve', project, '--port', '0'], {
            cwd: root,
            env,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
          const exited = once(child, 'close');
          t.after(async () => {
            if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
            await exited;
          });
          let stdout = '';
          let stderr = '';
          const address = new Promise((resolve) => {
            child.stdout.setEncoding('utf8').on('data', (chunk) => {
              stdout += chunk;
              const url = stdout.match(/^(http:\/\/127\.0\.0\.1:\d+)\/\n/u)?.[1];
              if (url) resolve(url);
            });
            child.once('close', () => resolve(null));
          });
          child.stderr.setEncoding('utf8').on('data', (chunk) => {
            stderr += chunk;
          });
          const url = await address;
          assert.ok(url, stderr);
          const request = (path, options = {}) =>
            globalThis.fetch(`${url}${path}`, {
              ...options,
              signal: globalThis.AbortSignal.timeout(5000),
            });
          const page = await request('/');
          assert.equal(page.status, 200);
          const html = await page.text();
          assert.match(html, /<title>FSD Lens<\/title>/u);
          const js = html.match(/<script[^>]+src="([^"]+)"/u)?.[1];
          const css = html.match(/<link[^>]+href="([^"]+\.css)"/u)?.[1];
          assert.ok(js);
          assert.ok(css);
          for (const asset of [js, css, '/favicon.svg', '/font-licenses/Inter.txt']) {
            const response = await request(asset);
            assert.equal(response.status, 200, asset);
            assert.ok((await response.text()).length > 0);
          }
          const report = await (await request('/api/analysis')).json();
          assert.deepEqual(report, original);
          const query = new URLSearchParams({ diagnosticId: report.diagnostics[0].id });
          const source = await (await request(`/api/analysis/source?${query}`)).json();
          assert.equal(source.source, 'features/payment/index.ts');
          assert.ok(source.lines.some((line) => line.includes('legacyClient')));
          query.set('editor', 'vscode');
          const link = await (await request(`/api/analysis/editor-link?${query}`)).json();
          assert.match(link.url, /^vscode:\/\/file\//u);
          assert.ok(decodeURIComponent(link.url).includes(await realpath(project)));
          await writeFile(
            join(project, 'src/features/payment/index.ts'),
            'export const payment = true;\n',
          );
          const updated = await request('/api/analysis', { method: 'POST' });
          assert.equal(updated.status, 200);
          assert.deepEqual((await updated.json()).diagnostics, []);
          child.kill('SIGTERM');
          assert.deepEqual(await exited, [0, null]);
          assert.equal(stderr, '');
        },
      );
    },
  );
}
