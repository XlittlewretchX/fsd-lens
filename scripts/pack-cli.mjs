import { execFileSync } from 'node:child_process';
import { chmod, cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const output = join(root, 'dist');
const staging = join(output, 'package');
const directories = ['packages/cli', 'packages/core', 'packages/parser', 'apps/api'];
const readManifest = async (directory) =>
  JSON.parse(await readFile(join(directory, 'package.json'), 'utf8'));
const rootManifest = await readManifest(root);
const packages = await Promise.all(
  directories.map(async (directory) => ({
    directory: join(root, directory),
    manifest: await readManifest(join(root, directory)),
  })),
);
const versions = Object.fromEntries(
  packages.map(({ manifest }) => [manifest.name, manifest.version]),
);
// npm treats bundled workspaces as complete; expose their external dependencies on the root package.
const runtimeDependencies = { ...versions };
for (const { manifest } of packages) {
  for (const [name, version] of Object.entries(manifest.dependencies ?? {})) {
    if (version.startsWith('workspace:')) continue;
    if (runtimeDependencies[name] && runtimeDependencies[name] !== version) {
      throw new Error(`Conflicting runtime dependency versions: ${name}`);
    }
    runtimeDependencies[name] = version;
  }
}

await rm(staging, { recursive: true, force: true });
await mkdir(join(staging, 'dist'), { recursive: true });

for (const { directory, manifest } of packages) {
  const destination = join(staging, 'node_modules', manifest.name);
  const dependencies = Object.fromEntries(
    Object.entries(manifest.dependencies ?? {}).map(([name, version]) => {
      if (version.startsWith('workspace:')) {
        if (!versions[name]) throw new Error(`Missing bundled workspace dependency: ${name}`);
        return [name, versions[name]];
      }
      return [name, version];
    }),
  );
  const exports = manifest.exports
    ? Object.fromEntries(
        Object.entries(manifest.exports).map(([path, conditions]) => [
          path,
          Object.fromEntries(
            Object.entries(conditions).filter(([condition]) => condition !== 'source'),
          ),
        ]),
      )
    : undefined;
  await mkdir(destination, { recursive: true });
  await cp(join(directory, 'dist'), join(destination, 'dist'), { recursive: true });
  await cp(join(root, 'LICENSE'), join(destination, 'LICENSE'));
  await writeFile(
    join(destination, 'package.json'),
    JSON.stringify(
      {
        name: manifest.name,
        version: manifest.version,
        private: true,
        license: manifest.license,
        type: manifest.type,
        exports,
        dependencies,
      },
      null,
      2,
    ) + '\n',
  );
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
      files: ['dist'],
      dependencies: runtimeDependencies,
      bundleDependencies: Object.keys(versions),
    },
    null,
    2,
  ) + '\n',
);
await writeFile(
  join(staging, 'dist/bin.js'),
  "#!/usr/bin/env node\nimport '@fsd/cli/dist/bin.js';\n",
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
