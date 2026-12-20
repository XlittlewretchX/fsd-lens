import { execFileSync } from 'node:child_process';
import { chmod, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { build } from 'esbuild';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const staging = join(output, 'package');
const directories = ['packages/cli', 'packages/core', 'packages/parser', 'apps/api'];
const readManifest = async (directory) =>
  JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
const rootManifest = await readManifest(root);
const packages = await Promise.all(
  directories.map((directory) => readManifest(join(root, directory))),
);
const workspaceNames = new Set(packages.map((manifest) => manifest.name));
const runtimeDependencies = {};
for (const manifest of packages) {
  for (const [name, version] of Object.entries(manifest.dependencies ?? {})) {
    if (version.startsWith('workspace:')) {
      if (!workspaceNames.has(name)) throw new Error(`Missing workspace package: ${name}`);
      continue;
    }
    if (runtimeDependencies[name] && runtimeDependencies[name] !== version) {
      throw new Error(`Conflicting runtime dependency versions: ${name}`);
    }
    runtimeDependencies[name] = version;
  }
}

await rm(staging, { recursive: true, force: true });
await mkdir(join(staging, 'dist'), { recursive: true });

await build({
  absWorkingDir: root,
  entryPoints: [join(root, 'packages/cli/dist/bin.js')],
  outdir: join(staging, 'dist'),
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22.18',
  splitting: true,
  // Keep API chunks beside bin.js: their import.meta.url resolves the bundled ./web/ directory.
  chunkNames: 'chunk-[hash]',
  external: Object.keys(runtimeDependencies),
  keepNames: true,
  tsconfigRaw: {},
});
await cp(join(root, 'apps/api/dist/web'), join(staging, 'dist/web'), { recursive: true });
await mkdir(join(staging, 'templates'));
for (const name of ['npm.yml', 'pnpm.yml', 'yarn.yml']) {
  await cp(join(root, 'packages/cli/templates', name), join(staging, 'templates', name));
}

await writeFile(
  join(staging, 'package.json'),
  JSON.stringify(
    {
      name: rootManifest.name,
      version: rootManifest.version,
      description: rootManifest.description,
      keywords: rootManifest.keywords,
      repository: rootManifest.repository,
      homepage: rootManifest.homepage,
      bugs: rootManifest.bugs,
      license: rootManifest.license,
      type: 'module',
      engines: rootManifest.engines,
      publishConfig: rootManifest.publishConfig,
      bin: { 'fsd-lens': './dist/bin.js' },
      files: ['dist', 'templates'],
      dependencies: runtimeDependencies,
    },
    null,
    2,
  ) + '\n',
);
await chmod(join(staging, 'dist/bin.js'), 0o755);
for (const file of ['README.md', 'LICENSE']) await cp(join(root, file), join(staging, file));

const [packed] = JSON.parse(
  execFileSync('npm', ['pack', '--json', '--ignore-scripts', '--pack-destination', output], {
    cwd: staging,
    encoding: 'utf8',
    env: { ...process.env, npm_config_cache: join(output, '.npm-cache') },
  }),
);
process.stdout.write(`${join(output, packed.filename)}\n`);
