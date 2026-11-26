import { access, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { analyzeProject, loadProjectConfig, parseProjectConfig } from '../src/index.js';

const fixture = (path: string) =>
  fileURLToPath(new URL(`../../../fixtures/${path}`, import.meta.url));
const sourceConfig = () => parseProjectConfig('{"sourceDirectory":"src"}');
const temporaryDirectories: string[] = [];

async function project(files: Record<string, string>) {
  const root = await mkdtemp(join(tmpdir(), 'fsd-analysis-'));
  temporaryDirectories.push(root);
  for (const [path, source] of Object.entries(files)) {
    const filename = join(root, path);
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(filename, source);
  }
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })),
  );
});

describe('analyzeProject', () => {
  it.each([
    ['layer-direction', 'layer-direction', 1],
    ['slice-isolation', 'slice-isolation', 1],
    ['public-api', 'public-api', 1],
    ['cycles', 'cycles', 2],
    ['unresolved-imports', 'unresolved-import', 4],
  ] as const)('runs the full pipeline on the %s fixture', async (name, ruleId, count) => {
    const result = await analyzeProject(fixture(`rules/${name}`), { config: sourceConfig() });
    expect(result.diagnostics).toHaveLength(count);
    expect(result.diagnostics.every((diagnostic) => diagnostic.ruleId === ruleId)).toBe(true);
    expect(result.graph.nodes.every(({ location }) => location !== null)).toBe(true);
    for (const diagnostic of result.diagnostics) {
      expect(result.graph.nodes.some(({ id }) => id === diagnostic.source)).toBe(true);
      if (diagnostic.edgeId !== null) {
        expect(result.graph.edges.some(({ id }) => id === diagnostic.edgeId)).toBe(true);
      }
    }
  });

  it('supports a source directory as the project root with default configuration', async () => {
    const result = await analyzeProject(fixture('rules/layer-direction/src'));
    expect(result.diagnostics.map(({ ruleId }) => ruleId)).toEqual(['layer-direction']);
    expect(result.graph.nodes.map(({ id }) => id)).toContain('pages/catalog/index.ts');
  });

  it.each(['restricted-imports', 'cross-api', 'public-api'])(
    'applies project configuration to %s',
    async (name) => {
      const root = fixture(`rules/${name}`);
      const config = await loadProjectConfig(join(root, 'fsd-inspector.config.json'));
      const result = await analyzeProject(root, { config });
      const rules = result.diagnostics.map(({ ruleId }) => ruleId);
      expect(rules).toEqual(
        name === 'public-api'
          ? []
          : name === 'cross-api'
            ? ['public-api', 'cross-api']
            : ['restricted-imports'],
      );
    },
  );

  it('analyzes JSX and TSX while keeping package imports external', async () => {
    const result = await analyzeProject(fixture('imports/react'), { config: sourceConfig() });
    expect(result.graph.nodes).toHaveLength(4);
    expect(result.graph.edges).toHaveLength(3);
    expect(result.graph.externalImports).toMatchObject([
      { source: 'Counter.tsx', specifier: 'react' },
    ]);
    expect(result.graph.unresolvedImports).toEqual([]);
    expect(result.diagnostics).toEqual([]);
  });

  it('preserves Vue SFC import positions and follows aliased imports from an extended tsconfig', async () => {
    const root = await project({
      'tsconfig.json': '{"extends":"./config/paths.json"}',
      'config/paths.json': '{"compilerOptions":{"paths":{"@/*":["../src/*"]}}}',
      'src/pages/home/ui/Home.vue':
        '<script setup lang="ts">\nimport { value } from "@/features/cart/model/value";\n</script>\n<template><div>{{ value }}</div></template>',
      'src/features/cart/model/value.ts': 'export const value = 1;',
    });
    const { graph, diagnostics } = await analyzeProject(root, { config: sourceConfig() });
    expect(graph.unresolvedImports).toEqual([]);
    expect(diagnostics).toMatchObject([
      {
        ruleId: 'public-api',
        source: 'pages/home/ui/Home.vue',
        target: 'features/cart/model/value.ts',
        line: 2,
        column: 23,
      },
    ]);
  });

  it('includes only reachable dependencies outside the source root and handles cycles', async () => {
    const root = await project({
      'src/features/cart/index.ts':
        'import { value } from "../../../lib/value"; export const cart = value;',
      'lib/value.ts': 'export { value } from "./internal";',
      'lib/internal.ts': 'import "./value"; export const value = 1;',
      'unrelated.ts': 'throw new Error("Unrelated source must not be read");',
      'unrelated.vue': '<script setup>',
    });
    const result = await analyzeProject(root, { config: sourceConfig() });
    expect(result.graph.nodes.map(({ id }) => id)).toEqual([
      'features/cart/index.ts',
      '../lib/value.ts',
      '../lib/internal.ts',
    ]);
    expect(result.graph.nodes.slice(1).every(({ location }) => location === null)).toBe(true);
    expect(result.graph.edges).toHaveLength(3);
    expect(result.diagnostics.map(({ ruleId }) => ruleId)).toEqual(['cycles', 'cycles']);
    expect(await analyzeProject(root, { config: sourceConfig() })).toEqual(result);
  });

  it('does not execute source files or project configuration scripts', async () => {
    const root = await project({
      'src/app/index.ts': 'import "node:fs"; throw new Error("Must not execute");',
      'fsd-inspector.config.js': 'throw new Error("Must not execute config");',
      'package.json': '{"scripts":{"prepare":"exit 1","build":"exit 1"}}',
      'src/node_modules/ignored.ts': 'import "./missing";',
      'src/dist/ignored.ts': 'import "./missing";',
    });
    const result = await analyzeProject(root, { config: sourceConfig() });
    expect(result.graph.nodes.map(({ id }) => id)).toEqual(['app/index.ts']);
    expect(result.graph.externalImports[0].specifier).toBe('node:fs');
    expect(result.diagnostics).toEqual([]);
    await expect(access(join(root, 'node_modules'))).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('supports explicit tsconfig selection without loading other configurations', async () => {
    const root = await project({
      'tsconfig.json': '{',
      'config/tsconfig.app.json': '{"compilerOptions":{"paths":{"@/*":["../src/*"]}}}',
      'src/pages/home/index.ts': 'import "@/features/cart";',
      'src/features/cart/index.ts': 'export const value = 1;',
    });
    const result = await analyzeProject(root, {
      config: sourceConfig(),
      tsconfig: 'config/tsconfig.app.json',
    });
    expect(result.graph.edges).toHaveLength(1);
    expect(result.diagnostics).toEqual([]);
    await expect(analyzeProject(root, { config: sourceConfig() })).rejects.toThrow(SyntaxError);
  });

  it('returns an empty graph for an empty source directory', async () => {
    const root = await project({ 'src/.gitkeep': '' });
    expect(await analyzeProject(root, { config: sourceConfig() })).toEqual({
      graph: { nodes: [], edges: [], externalImports: [], unresolvedImports: [] },
      diagnostics: [],
    });
  });

  it('propagates missing source roots and malformed Vue errors', async () => {
    const root = await project({ 'src/Bad.vue': '<script setup>' });
    await expect(analyzeProject(root, { config: sourceConfig() })).rejects.toThrow(SyntaxError);
    await expect(analyzeProject(join(root, 'missing'))).rejects.toMatchObject({ code: 'ENOENT' });
    await expect(
      analyzeProject(root, { config: { ...sourceConfig(), sourceDirectory: 'missing' } }),
    ).rejects.toMatchObject({ code: 'ENOENT' });
  });

  it('rejects source roots escaping the project and ignores symbolic-link import targets', async () => {
    const root = await project({ 'src/app/index.ts': 'import "../../linked";' });
    const outside = await project({ 'external.ts': 'throw new Error("Must not read outside");' });
    await symlink(join(outside, 'external.ts'), join(root, 'linked.ts'));
    await symlink(outside, join(root, 'linked-directory'), 'dir');
    await expect(
      analyzeProject(root, { config: { ...sourceConfig(), sourceDirectory: '../' } }),
    ).rejects.toThrow('inside the project');
    await expect(
      analyzeProject(root, { config: { ...sourceConfig(), sourceDirectory: 'linked-directory' } }),
    ).rejects.toThrow('symbolic links');
    const result = await analyzeProject(root, { config: sourceConfig() });
    expect(result.graph.nodes.map(({ id }) => id)).toEqual(['app/index.ts']);
    expect(result.diagnostics.map(({ ruleId }) => ruleId)).toEqual(['unresolved-import']);
  });
});
