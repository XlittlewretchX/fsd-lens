import { describe, expect, it } from 'vitest';
import { buildDependencyGraph, checkLayerDependencies, type ProjectImport } from '../src/index.js';

function localImport(
  target: string,
  details: Partial<Pick<ProjectImport, 'kind' | 'typeOnly' | 'line'>> = {},
): ProjectImport {
  return {
    specifier: `@/${target}`,
    kind: 'import',
    typeOnly: false,
    line: 1,
    column: 8,
    ...details,
    resolution: { status: 'resolved', target },
  };
}

describe('checkLayerDependencies', () => {
  it('reports an upward dependency at its exact import site and links it to the graph', () => {
    const source = 'shared/api/catalog.ts';
    const target = 'features/catalog/index.ts';
    const graph = buildDependencyGraph([
      { path: source, imports: [localImport(target, { kind: 'export', typeOnly: true, line: 4 })] },
      { path: target, imports: [localImport('entities/product/index.ts')] },
      { path: 'entities/product/index.ts', imports: [] },
      { path: 'pages/catalog/index.ts', imports: [localImport(target)] },
    ]);

    const diagnostics = checkLayerDependencies(graph);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'layer-direction',
      severity: 'error',
      source,
      target,
      line: 4,
      column: 8,
      edgeId: graph.edges.find((edge) => edge.source === source)?.id,
    });
    expect(diagnostics[0].message).toContain('вышележащим слоем «features»');
    expect(checkLayerDependencies(graph)[0].id).toBe(diagnostics[0].id);
  });

  it('skips same-layer, unclassified, external and unresolved imports', () => {
    const sharedImport = localImport('shared/config/index.ts');
    const graph = buildDependencyGraph([
      { path: 'app/main.ts', imports: [localImport('app/router/index.ts')] },
      { path: 'app/router/index.ts', imports: [] },
      { path: 'features/cart/index.ts', imports: [localImport('features/checkout/index.ts')] },
      { path: 'features/checkout/index.ts', imports: [] },
      { path: 'boot.ts', imports: [localImport('app/main.ts')] },
      {
        path: 'shared/api/index.ts',
        imports: [
          sharedImport,
          localImport('boot.ts', { line: 2 }),
          { ...sharedImport, specifier: 'vue', line: 3, resolution: { status: 'external' } },
          {
            ...sharedImport,
            specifier: './missing',
            line: 4,
            resolution: { status: 'unresolved' },
          },
        ],
      },
      { path: 'shared/config/index.ts', imports: [] },
    ]);

    expect(checkLayerDependencies(graph)).toEqual([]);
  });
});
