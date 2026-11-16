import { describe, expect, it } from 'vitest';
import {
  aggregateDependencyGraph,
  buildDependencyGraph,
  type DependencyGraph,
  type ProjectFile,
} from '../src/index.js';

const files: ProjectFile[] = [
  file('features/cart/index.ts', [
    'features/cart/model/state.ts',
    'features/checkout/index.ts',
    'entities/cart/index.ts',
  ]),
  file('features/cart/model/state.ts', ['entities/cart/index.ts', 'shared/api/client.ts']),
  file('features/checkout/index.ts', ['entities/cart/index.ts']),
  file('entities/cart/index.ts', ['features/cart/index.ts']),
  file('shared/api/client.ts', ['shared/config/settings.ts', 'env.d.ts']),
  file('shared/config/settings.ts'),
  file('app/main.ts'),
  file('env.d.ts'),
];

function file(path: string, targets: string[] = []): ProjectFile {
  return {
    path,
    imports: targets.map((target, index) => ({
      specifier: `@/${target}`,
      kind: 'import',
      typeOnly: false,
      line: index + 1,
      column: 8,
      resolution: { status: 'resolved', target },
    })),
  };
}

function importId(graph: DependencyGraph, source: string, target: string) {
  return graph.edges.find((edge) => edge.source === source && edge.target === target)!.id;
}

describe('aggregateDependencyGraph', () => {
  it('groups slice files without merging slices with the same name in different layers', () => {
    const graph = buildDependencyGraph(files);
    const slices = aggregateDependencyGraph(graph, 'slice');
    const featureCart = slices.nodes.find(
      (node) => node.layer === 'features' && node.slice === 'cart',
    )!;
    const entityCart = slices.nodes.find(
      (node) => node.layer === 'entities' && node.slice === 'cart',
    )!;
    const shared = slices.nodes.find((node) => node.layer === 'shared')!;

    expect(slices.nodes).toHaveLength(6);
    expect(featureCart.fileIds).toEqual(['features/cart/index.ts', 'features/cart/model/state.ts']);
    expect(entityCart.fileIds).toEqual(['entities/cart/index.ts']);
    expect(shared).toMatchObject({
      slice: null,
      fileIds: ['shared/api/client.ts', 'shared/config/settings.ts'],
    });

    const imports = (source: string, target: string) =>
      slices.edges.find((edge) => edge.source === source && edge.target === target)?.fileEdgeIds;

    expect(imports(featureCart.id, entityCart.id)).toEqual(
      graph.edges
        .filter(
          (edge) =>
            edge.source.startsWith('features/cart/') && edge.target === 'entities/cart/index.ts',
        )
        .map((edge) => edge.id),
    );
    expect(imports(entityCart.id, featureCart.id)).toHaveLength(1);
    expect(featureCart.internalEdgeIds).toEqual([
      importId(graph, 'features/cart/index.ts', 'features/cart/model/state.ts'),
    ]);
    expect(slices.nodes.find((node) => node.layer === 'app')?.fileIds).toEqual(['app/main.ts']);
    expect(slices.nodes.find((node) => node.layer === null)?.fileIds).toEqual(['env.d.ts']);
  });

  it('preserves all original links when multiple slices collapse into a layer', () => {
    const graph = buildDependencyGraph(files);
    const snapshot = structuredClone(graph);
    const layers = aggregateDependencyGraph(graph, 'layer');
    const features = layers.nodes.find((node) => node.layer === 'features')!;
    const entities = layers.nodes.find((node) => node.layer === 'entities')!;
    const shared = layers.nodes.find((node) => node.layer === 'shared')!;
    const outside = layers.nodes.find((node) => node.layer === null)!;

    expect(layers.nodes).toHaveLength(5);
    expect(features).toMatchObject({
      slice: null,
      internalEdgeIds: [
        importId(graph, 'features/cart/index.ts', 'features/cart/model/state.ts'),
        importId(graph, 'features/cart/index.ts', 'features/checkout/index.ts'),
      ],
    });
    expect(layers.edges).toContainEqual(
      expect.objectContaining({
        source: features.id,
        target: entities.id,
        fileEdgeIds: [
          importId(graph, 'features/cart/index.ts', 'entities/cart/index.ts'),
          importId(graph, 'features/cart/model/state.ts', 'entities/cart/index.ts'),
          importId(graph, 'features/checkout/index.ts', 'entities/cart/index.ts'),
        ],
      }),
    );
    expect(layers.edges).toContainEqual(
      expect.objectContaining({
        source: shared.id,
        target: outside.id,
        fileEdgeIds: [importId(graph, 'shared/api/client.ts', 'env.d.ts')],
      }),
    );

    const originalIds = [
      ...layers.nodes.flatMap((node) => node.internalEdgeIds),
      ...layers.edges.flatMap((edge) => edge.fileEdgeIds),
    ];
    expect(originalIds.sort()).toEqual(graph.edges.map(({ id }) => id).sort());
    expect(graph).toEqual(snapshot);
  });

  it('keeps group and dependency IDs stable when the file order changes', () => {
    const original = aggregateDependencyGraph(buildDependencyGraph(files), 'slice');
    const reordered = aggregateDependencyGraph(buildDependencyGraph([...files].reverse()), 'slice');

    expect(reordered.nodes.map(({ id }) => id).sort()).toEqual(
      original.nodes.map(({ id }) => id).sort(),
    );
    expect(reordered.edges.map(({ id }) => id).sort()).toEqual(
      original.edges.map(({ id }) => id).sort(),
    );
  });
});
