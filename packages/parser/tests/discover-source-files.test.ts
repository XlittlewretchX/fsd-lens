import { afterEach, describe, expect, it } from 'vitest';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { discoverSourceFiles } from '../src/index.js';

const fixture = fileURLToPath(new URL('../../../fixtures/discovery/project/', import.meta.url));
const temporaryDirectories: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'fsd-discovery-'));
  temporaryDirectories.push(directory);
  return directory;
}

async function sourceFile(root: string, path: string, contents = 'export const value = 1;') {
  const absolutePath = join(root, path);
  await mkdir(dirname(absolutePath), { recursive: true });
  await writeFile(absolutePath, contents);
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => rm(directory, { recursive: true, force: true })),
  );
});

describe('discoverSourceFiles', () => {
  it('finds all supported source formats, declarations, spaces and Unicode paths in a real project', async () => {
    expect(await discoverSourceFiles(fixture)).toEqual([
      'src/app/index.ts',
      'src/entities/project/model/project.js',
      'src/features/search/ui/Search.tsx',
      'src/pages/home/ui/HomePage.vue',
      'src/shared/lib/name with spaces.ts',
      'src/shared/ui/Label.jsx',
      'src/types.d.ts',
      'src/заметки/название.ts',
    ]);
  });

  it('returns the same paths for a relative root and repeated discovery', async () => {
    const expected = await discoverSourceFiles(fixture);
    expect(await discoverSourceFiles(relative(process.cwd(), fixture))).toEqual(expected);
    expect(await discoverSourceFiles(fixture)).toEqual(expected);
  });

  it('returns an empty array for an empty directory', async () => {
    expect(await discoverSourceFiles(await temporaryDirectory())).toEqual([]);
  });

  it('skips dependencies, build outputs, caches and generated artifacts at any depth', async () => {
    const root = await temporaryDirectory();
    for (const path of [
      'node_modules/library/index.ts',
      'dist/index.js',
      'build/index.js',
      '.git/hooks/check.ts',
      '.data/drafts/private.ts',
      '.next/server/page.js',
      '.nuxt/app.vue',
      '.output/server/index.js',
      'coverage/report.js',
      'src/node_modules/nested/index.ts',
      'src/dist/index.ts',
      'src/generated/client.ts',
      'src/__generated__/schema.ts',
      'src/.cache/model.js',
      'src/model.generated.ts',
      'src/view.gen.tsx',
      'src/view.generated.vue',
      'src/view.vue.map',
    ]) {
      await sourceFile(root, path);
    }
    await sourceFile(root, 'src/model.ts');
    expect(await discoverSourceFiles(root)).toEqual(['src/model.ts']);
  });

  it('handles directories with source-like names and preserves ordinary hidden directories', async () => {
    const root = await temporaryDirectory();
    await sourceFile(root, 'folder.ts/child.js');
    await sourceFile(root, '.custom/component.vue');
    expect(await discoverSourceFiles(root)).toEqual([
      '.custom/component.vue',
      'folder.ts/child.js',
    ]);
  });

  it('ignores external, internal, broken and cyclic symbolic links', async () => {
    const root = await temporaryDirectory();
    const outside = await temporaryDirectory();
    await sourceFile(root, 'src/real.ts');
    await sourceFile(outside, 'private.ts');
    await symlink(join(outside, 'private.ts'), join(root, 'external.ts'), 'file');
    await symlink(outside, join(root, 'external-directory'), 'dir');
    await symlink(join(root, 'src/real.ts'), join(root, 'internal.ts'), 'file');
    await symlink(root, join(root, 'loop'), 'dir');
    await symlink(join(outside, 'missing.ts'), join(root, 'broken.ts'), 'file');
    expect(await discoverSourceFiles(root)).toEqual(['src/real.ts']);
  });

  it('rejects a symbolic link used as the root, including a trailing separator', async () => {
    const parent = await temporaryDirectory();
    const root = await temporaryDirectory();
    await symlink(root, join(parent, 'linked-root'), 'dir');
    await expect(discoverSourceFiles(join(parent, 'linked-root'))).rejects.toThrow(TypeError);
    await expect(discoverSourceFiles(join(parent, 'linked-root') + '/')).rejects.toThrow(TypeError);
  });

  it('reports a missing or non-directory root instead of returning an empty result', async () => {
    const root = await temporaryDirectory();
    await sourceFile(root, 'file.ts');
    await expect(discoverSourceFiles(join(root, 'missing'))).rejects.toMatchObject({
      code: 'ENOENT',
    });
    await expect(discoverSourceFiles(join(root, 'file.ts'))).rejects.toThrow(TypeError);
  });

  it('never executes source files or project configuration', async () => {
    const root = await temporaryDirectory();
    const source = 'throw new Error("Project code must never execute during discovery");';
    await sourceFile(root, 'src/index.ts', source);
    await sourceFile(root, 'vite.config.js', source);
    await sourceFile(root, 'package.json', '{"scripts":{"postinstall":"exit 1"}}');
    expect(await discoverSourceFiles(root)).toEqual(['src/index.ts', 'vite.config.js']);
  });
});
