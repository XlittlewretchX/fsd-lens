import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  checkArchitecture,
  loadProjectConfig,
  parseProjectConfig,
  type ProjectFile,
} from '../src/index.js';

function file(path: string, ...targets: string[]): ProjectFile {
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

const testFile = 'features/cart/tests/cart.test.ts';
const component = 'features/cart/ui/Cart.vue';
const count = 'features/checkout/model/count.ts';
const name = 'features/checkout/model/name.ts';
const graph = buildDependencyGraph([
  file(testFile, count, name),
  file(component, count, name),
  file(count),
  file(name),
]);

describe('rule exceptions', () => {
  it('suppresses only the selected rule for matching source and target paths', () => {
    const config = parseProjectConfig(
      JSON.stringify({
        rules: { 'public-api': 'error' },
        exceptions: [{ rules: ['public-api'], source: '**/*.test.ts', target: '**/count.ts' }],
      }),
    );
    const snapshot = structuredClone(graph);
    const diagnostics = checkArchitecture(graph, config);
    expect(diagnostics.filter(({ ruleId }) => ruleId === 'slice-isolation')).toHaveLength(4);
    expect(
      diagnostics
        .filter(({ ruleId }) => ruleId === 'public-api')
        .map(({ source, target, severity }) => [source, target, severity]),
    ).toEqual([
      [testFile, name, 'error'],
      [component, count, 'error'],
      [component, name, 'error'],
    ]);
    expect(diagnostics.every(({ edgeId }) => graph.edges.some(({ id }) => id === edgeId))).toBe(
      true,
    );
    expect(graph).toEqual(snapshot);
  });

  it('keeps permissions directional and combines overlapping exceptions without duplicates', () => {
    const config = parseProjectConfig(
      JSON.stringify({
        exceptions: [
          { rules: ['public-api'], source: testFile },
          { rules: ['public-api', 'slice-isolation'], source: testFile, target: count },
          { rules: ['slice-isolation'], source: count, target: component },
        ],
      }),
    );
    const diagnostics = checkArchitecture(graph, config);
    expect(diagnostics.filter(({ ruleId }) => ruleId === 'public-api')).toHaveLength(2);
    expect(diagnostics.filter(({ ruleId }) => ruleId === 'slice-isolation')).toHaveLength(3);
    expect(new Set(diagnostics.map(({ id }) => id)).size).toBe(diagnostics.length);
  });

  it('matches unresolved imports by source only when no target is requested', () => {
    const source: ProjectFile = {
      path: testFile,
      imports: [
        {
          specifier: './missing.ts',
          kind: 'import',
          typeOnly: false,
          line: 1,
          column: 8,
          resolution: { status: 'unresolved' },
        },
      ],
    };
    const unresolved = buildDependencyGraph([source]);
    const input = { rules: ['unresolved-import'], source: '**/*.test.ts' };
    const withTarget = parseProjectConfig(
      JSON.stringify({ exceptions: [{ ...input, target: '**' }] }),
    );
    expect(checkArchitecture(unresolved, withTarget)).toHaveLength(1);
    const withoutTarget = parseProjectConfig(JSON.stringify({ exceptions: [input] }));
    expect(checkArchitecture(unresolved, withoutTarget)).toEqual([]);
    expect(unresolved.unresolvedImports).toHaveLength(1);
  });

  it('keeps @x exceptions separate from isolation and Public API checks', () => {
    const consumer = 'entities/artist/index.ts';
    const wrongAddress = 'entities/song/@x/playlist.ts';
    const crossGraph = buildDependencyGraph([file(consumer, wrongAddress), file(wrongAddress)]);
    const config = parseProjectConfig(
      JSON.stringify({
        crossApi: { enabled: true },
        exceptions: [{ rules: ['cross-api'], source: 'entities/**', target: 'entities/song/@x/*' }],
      }),
    );
    expect(checkArchitecture(crossGraph, config).map(({ ruleId }) => ruleId)).toEqual([
      'slice-isolation',
      'public-api',
    ]);
  });

  it('applies the JSON fixture to an existing Public API violation', async () => {
    const config = await loadProjectConfig(
      fileURLToPath(
        new URL('../../../fixtures/rules/public-api/fsd-inspector.config.json', import.meta.url),
      ),
    );
    const fixtureGraph = buildDependencyGraph([
      file('pages/cart/index.ts', 'features/cart/model/count.ts'),
      file('features/cart/model/count.ts'),
    ]);
    expect(checkArchitecture(fixtureGraph)).toHaveLength(1);
    expect(checkArchitecture(fixtureGraph, config)).toEqual([]);
    expect(checkArchitecture(graph, config)).toHaveLength(8);
  });
});
