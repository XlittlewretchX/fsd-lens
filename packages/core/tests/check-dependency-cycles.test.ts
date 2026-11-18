import { describe, expect, it } from 'vitest';
import { buildDependencyGraph, checkDependencyCycles, type ProjectFile } from '../src/index.js';

function file(path: string, ...targets: string[]): ProjectFile {
  return {
    path,
    imports: targets.map((target, index) => ({
      specifier: `./${target}`,
      kind: 'import',
      typeOnly: false,
      line: index + 1,
      column: 8,
      resolution: { status: 'resolved', target },
    })),
  };
}

describe('checkDependencyCycles', () => {
  it('reports each circular import and excludes edges between separate cycles', () => {
    const graph = buildDependencyGraph([
      file('entry.ts', 'alpha.ts'),
      file('alpha.ts', 'beta.ts', 'beta.ts'),
      file('beta.ts', 'gamma.ts', 'left.ts'),
      file('gamma.ts', 'alpha.ts'),
      file('left.ts', 'right.ts'),
      file('right.ts', 'left.ts', 'leaf.ts'),
      file('leaf.ts'),
    ]);

    const diagnostics = checkDependencyCycles(graph);
    expect(diagnostics.map(({ source, target, line }) => [source, target, line])).toEqual([
      ['alpha.ts', 'beta.ts', 1],
      ['alpha.ts', 'beta.ts', 2],
      ['beta.ts', 'gamma.ts', 1],
      ['gamma.ts', 'alpha.ts', 1],
      ['left.ts', 'right.ts', 1],
      ['right.ts', 'left.ts', 1],
    ]);
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'cycles',
      severity: 'warning',
      column: 8,
      edgeId: graph.edges.find(({ source, line }) => source === 'alpha.ts' && line === 1)?.id,
    });
    expect(diagnostics[0].id).not.toBe(diagnostics[1].id);
  });

  it('reports a self-import and leaves a converging acyclic graph alone', () => {
    const graph = buildDependencyGraph([
      file('entry.ts', 'left.ts', 'right.ts'),
      file('left.ts', 'leaf.ts'),
      file('right.ts', 'leaf.ts'),
      file('leaf.ts'),
      file('self.ts', 'self.ts'),
    ]);

    const diagnostics = checkDependencyCycles(graph);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({ source: 'self.ts', target: 'self.ts' });
    expect(diagnostics[0].message).toContain('ссылается на тот же файл');
  });

  it('handles a deep chain with a cycle at its end', () => {
    const size = 12_000;
    const files = Array.from({ length: size }, (_, index) =>
      file(`${index}.ts`, `${index + 1 < size ? index + 1 : index - 1}.ts`),
    );

    const diagnostics = checkDependencyCycles(buildDependencyGraph(files));
    expect(diagnostics.map(({ source }) => source)).toEqual(['11998.ts', '11999.ts']);
  });
});
