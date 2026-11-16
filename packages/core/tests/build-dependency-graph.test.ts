import { describe, expect, it } from 'vitest';
import { buildDependencyGraph, type ProjectImport } from '../src/index.js';

const source = 'pages/home/ui/HomePage.vue';
const target = 'shared/ui/button/index.ts';
const importSite: Omit<ProjectImport, 'resolution'> = {
  specifier: '@/shared/ui/button',
  kind: 'import',
  typeOnly: false,
  line: 3,
  column: 20,
};

describe('buildDependencyGraph', () => {
  it('keeps separate import occurrences and connects both endpoint nodes', () => {
    const imports: ProjectImport[] = [
      { ...importSite, resolution: { status: 'resolved', target } },
      {
        ...importSite,
        kind: 'export',
        typeOnly: true,
        line: 7,
        resolution: { status: 'resolved', target },
      },
    ];
    const files = [
      { path: source, imports },
      { path: target, imports: [] },
      { path: 'env.d.ts', imports: [] },
    ];

    const graph = buildDependencyGraph(files);
    const [first, second] = graph.edges;
    expect(graph.edges).toHaveLength(2);
    expect(first).toMatchObject({ ...importSite, source, target });
    expect(second).toMatchObject({ source, target, kind: 'export', typeOnly: true, line: 7 });
    expect(first.id).not.toBe(second.id);
    expect(graph.nodes).toEqual([
      {
        id: source,
        location: { layer: 'pages', slice: 'home', segment: 'ui' },
        incoming: [],
        outgoing: [first.id, second.id],
      },
      {
        id: target,
        location: { layer: 'shared', slice: null, segment: 'ui' },
        incoming: [first.id, second.id],
        outgoing: [],
      },
      { id: 'env.d.ts', location: null, incoming: [], outgoing: [] },
    ]);

    const reordered = buildDependencyGraph([
      files[2],
      files[1],
      { path: source, imports: [...imports].reverse() },
    ]);
    expect(reordered.edges.map(({ id }) => id)).toEqual([second.id, first.id]);
  });

  it('retains external and unresolved references with their source locations', () => {
    const external = { ...importSite, specifier: 'vue' };
    const unresolved = { ...importSite, specifier: './missing.vue', line: 4 };
    const graph = buildDependencyGraph([
      {
        path: source,
        imports: [
          { ...external, resolution: { status: 'external' } },
          { ...unresolved, resolution: { status: 'unresolved' } },
        ],
      },
    ]);

    expect(graph.edges).toEqual([]);
    expect(graph.nodes).toHaveLength(1);
    expect(graph.externalImports).toEqual([{ ...external, source }]);
    expect(graph.unresolvedImports).toEqual([{ ...unresolved, source }]);
  });

  it('retains self-imports for later cycle detection', () => {
    const graph = buildDependencyGraph([
      {
        path: source,
        imports: [{ ...importSite, resolution: { status: 'resolved', target: source } }],
      },
    ]);

    const [edge] = graph.edges;
    expect(edge).toMatchObject({ source, target: source });
    expect(graph.nodes[0]).toMatchObject({ incoming: [edge.id], outgoing: [edge.id] });
  });

  it('rejects graph inputs that omit a resolved target or repeat a node or edge', () => {
    const dependency: ProjectImport = { ...importSite, resolution: { status: 'resolved', target } };
    const targetFile = { path: target, imports: [] };

    expect(() => buildDependencyGraph([{ path: source, imports: [dependency] }])).toThrow(
      /Import target is missing/,
    );
    expect(() => buildDependencyGraph([targetFile, targetFile])).toThrow(/Duplicate file path/);
    expect(() =>
      buildDependencyGraph([{ path: source, imports: [dependency, dependency] }, targetFile]),
    ).toThrow(/Duplicate import edge/);
  });
});
