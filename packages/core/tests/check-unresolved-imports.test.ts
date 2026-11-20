import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  checkUnresolvedImports,
  type ProjectFile,
  type ProjectImport,
} from '../src/index.js';

function unresolved(kind: ProjectImport['kind'], line: number, typeOnly = false): ProjectImport {
  return {
    specifier: './missing',
    kind,
    typeOnly,
    line,
    column: 8,
    resolution: { status: 'unresolved' },
  };
}

describe('checkUnresolvedImports', () => {
  it('reports each unresolved reference at its own position and links it to the source node', () => {
    const source = 'pages/home/index.ts';
    const graph = buildDependencyGraph([
      {
        path: source,
        imports: [
          unresolved('import', 1),
          unresolved('import', 2, true),
          unresolved('export', 3),
          unresolved('dynamic', 4),
        ],
      },
    ]);
    const snapshot = structuredClone(graph);
    const diagnostics = checkUnresolvedImports(graph);

    expect(diagnostics).toHaveLength(4);
    expect(diagnostics.map(({ line }) => line)).toEqual([1, 2, 3, 4]);
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'unresolved-import',
      severity: 'warning',
      source,
      specifier: './missing',
      line: 1,
      column: 8,
      target: null,
      edgeId: null,
    });
    expect(diagnostics[0].message).toContain('«./missing»');
    expect(graph.nodes.some(({ id }) => id === diagnostics[0].source)).toBe(true);
    expect(new Set(diagnostics.map(({ id }) => id)).size).toBe(4);
    expect(checkUnresolvedImports(graph)).toEqual(diagnostics);
    expect(graph).toEqual(snapshot);
  });

  it('keeps identifiers stable when the file and reference order changes', () => {
    const files: ProjectFile[] = [
      { path: 'a.ts', imports: [unresolved('import', 1), unresolved('dynamic', 2)] },
      { path: 'b.ts', imports: [unresolved('export', 1)] },
    ];
    const reordered = [...files]
      .reverse()
      .map((file) => ({ ...file, imports: [...file.imports].reverse() }));

    const identifiers = (input: ProjectFile[]) =>
      checkUnresolvedImports(buildDependencyGraph(input))
        .map(({ id }) => id)
        .sort();
    expect(identifiers(reordered)).toEqual(identifiers(files));
  });

  it('accepts a graph containing only resolved and external references', () => {
    const graph = buildDependencyGraph([
      {
        path: 'index.ts',
        imports: [
          { ...unresolved('import', 1), specifier: 'vue', resolution: { status: 'external' } },
          {
            ...unresolved('import', 2),
            specifier: './local',
            resolution: { status: 'resolved', target: 'local.ts' },
          },
        ],
      },
      { path: 'local.ts', imports: [] },
    ]);

    expect(checkUnresolvedImports(graph)).toEqual([]);
    expect(checkUnresolvedImports(buildDependencyGraph([]))).toEqual([]);
  });
});
