import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createImportResolver, extractImports } from '../src/index.js';

const fixtures = fileURLToPath(new URL('../../../fixtures/imports/', import.meta.url));

describe('createImportResolver', () => {
  it('resolves relative imports with extension substitution and classifies bare packages', async () => {
    const resolveImport = await createImportResolver(join(fixtures, 'typescript'));

    expect(resolveImport('src/index.ts', './labels.js')).toEqual({
      status: 'resolved',
      target: 'src/labels.ts',
    });
    expect(resolveImport('src/index.ts', './defaults')).toEqual({
      status: 'resolved',
      target: 'src/defaults.ts',
    });
    expect(resolveImport('src/index.ts', './missing')).toEqual({ status: 'unresolved' });
    for (const specifier of ['react/jsx-runtime', '@scope/package', 'node:fs']) {
      expect(resolveImport('src/index.ts', specifier)).toEqual({ status: 'external' });
    }
    expect(resolveImport('src/index.ts', '@/unconfigured')).toEqual({ status: 'unresolved' });
  });

  it('resolves Vue imports and inherited paths with exact matches and wildcard fallbacks', async () => {
    const resolveImport = await createImportResolver(join(fixtures, 'vue'));
    expect(resolveImport('src/ProjectPanel.vue', './PanelTitle.vue')).toEqual({
      status: 'resolved',
      target: 'src/PanelTitle.vue',
    });
    expect(resolveImport('src/ProjectPanel.vue', '@/ui/PanelTitle')).toEqual({
      status: 'resolved',
      target: 'src/PanelTitle.vue',
    });
    expect(resolveImport('src/PanelTitle.vue', '@/ui/primary')).toEqual({
      status: 'resolved',
      target: 'src/ProjectPanel.vue',
    });
    expect(resolveImport('src/ProjectPanel.vue', '@/labels')).toEqual({
      status: 'resolved',
      target: 'src/labels.ts',
    });
    expect(resolveImport('src/ProjectPanel.vue', '@/ui/missing')).toEqual({ status: 'unresolved' });
  });

  it('resolves references produced by the Vue parser', async () => {
    const root = join(fixtures, 'vue');
    const importer = 'src/ProjectPanel.vue';
    const resolveImport = await createImportResolver(root);
    const source = await readFile(join(root, importer), 'utf8');

    expect(
      extractImports(importer, source).map(({ specifier }) => resolveImport(importer, specifier)),
    ).toEqual([
      { status: 'resolved', target: 'src/labels.ts' },
      { status: 'resolved', target: 'src/PanelTitle.vue' },
      { status: 'resolved', target: 'src/labels.ts' },
      { status: 'resolved', target: 'src/labels.ts' },
    ]);
  });

  it('resolves directory indexes and baseUrl against the project file list', async () => {
    const root = await mkdtemp(join(tmpdir(), 'fsd-resolver-'));
    try {
      await mkdir(join(root, 'src', 'tool'), { recursive: true });
      await mkdir(join(root, 'src', 'generated'));
      await writeFile(join(root, 'src', 'main.ts'), '');
      await writeFile(join(root, 'src', 'tool', 'index.ts'), '');
      await writeFile(join(root, 'src', 'generated', 'private.ts'), '');
      await symlink(join(root, 'src', 'tool', 'index.ts'), join(root, 'src', 'link.ts'), 'file');
      await writeFile(
        join(root, 'tsconfig.app.json'),
        '{ "compilerOptions": { "baseUrl": "./src", "paths": { "@tools/*": ["*"] } } }',
      );

      const resolveImport = await createImportResolver(root, 'tsconfig.app.json');
      for (const specifier of ['./tool', './tool/', 'tool', '@tools/tool']) {
        expect(resolveImport('src/main.ts', specifier)).toEqual({
          status: 'resolved',
          target: 'src/tool/index.ts',
        });
      }
      for (const specifier of ['./generated/private', './link', '../../outside.ts']) {
        expect(resolveImport('src/main.ts', specifier)).toEqual({ status: 'unresolved' });
      }
      expect(() => resolveImport('../outside.ts', './main')).toThrow(TypeError);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each(['tsconfig.json', 'config/base.json'])(
    'reports JSON syntax errors in %s',
    async (filename) => {
      const root = await mkdtemp(join(tmpdir(), 'fsd-resolver-'));
      try {
        await mkdir(join(root, 'config'));
        if (filename !== 'tsconfig.json') {
          await writeFile(join(root, 'tsconfig.json'), '{"extends":"./config/base.json"}');
        }
        await writeFile(join(root, filename), '{');
        await expect(createImportResolver(root)).rejects.toThrow(SyntaxError);
        await expect(createImportResolver(root)).rejects.toThrow(join(root, filename));
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  it('reports invalid config and rejects inheritance outside the project', async () => {
    const parent = await mkdtemp(join(tmpdir(), 'fsd-resolver-'));
    const root = join(parent, 'project');
    try {
      await mkdir(root);
      const config = join(root, 'tsconfig.json');
      await writeFile(config, '{ "compilerOptions": { "paths": { "bad": [42] } } }');
      await expect(createImportResolver(root)).rejects.toThrow(/invalid compilerOptions.paths/);

      await writeFile(config, '{ "extends": "../base.json" }');
      await writeFile(join(parent, 'base.json'), '{}');
      await expect(createImportResolver(root)).rejects.toThrow(/base\.json/);

      await rm(config);
      await symlink(join(parent, 'base.json'), config, 'file');
      await expect(createImportResolver(root)).rejects.toThrow(/tsconfig\.json/);
    } finally {
      await rm(parent, { recursive: true, force: true });
    }
  });
});
