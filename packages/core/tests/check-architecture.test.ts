import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  checkArchitecture,
  loadProjectConfig,
  parseProjectConfig,
  ruleIds,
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

const consumer = 'entities/artist/model/artist.ts';
const addressed = 'entities/song/@x/artist.ts';
const wrongAddress = 'entities/song/@x/playlist.ts';
const crossGraph = buildDependencyGraph([
  file(consumer, addressed, wrongAddress),
  file(addressed),
  file(wrongAddress),
]);

describe('checkArchitecture', () => {
  const missingFile = file('pages/home/index.ts', 'features/cart/model/cart.ts');
  missingFile.imports = [
    ...missingFile.imports,
    {
      specifier: './missing.js',
      kind: 'import',
      typeOnly: false,
      line: 2,
      column: 8,
      resolution: { status: 'unresolved' },
    },
  ];
  const graph = buildDependencyGraph([
    missingFile,
    file('features/cart/model/cart.ts', 'pages/home/index.ts', 'features/checkout/index.ts'),
    file('features/checkout/index.ts'),
  ]);

  it('runs existing rules with default severities and preserves graph links', () => {
    const snapshot = structuredClone(graph);
    const diagnostics = checkArchitecture(graph);
    expect(diagnostics.map(({ ruleId }) => ruleId)).toEqual([
      'layer-direction',
      'slice-isolation',
      'public-api',
      'cycles',
      'cycles',
      'unresolved-import',
    ]);
    expect(diagnostics.find(({ ruleId }) => ruleId === 'public-api')).toMatchObject({
      severity: 'warning',
      source: missingFile.path,
      target: 'features/cart/model/cart.ts',
      edgeId: graph.edges[0].id,
      line: 1,
      column: 8,
    });
    expect(graph).toEqual(snapshot);
  });

  it.each(['error', 'warning', 'info', 'off'] as const)(
    'applies %s severity to all rules',
    (severity) => {
      const config = parseProjectConfig(
        JSON.stringify({
          rules: Object.fromEntries(ruleIds.map((id) => [id, severity])),
          crossApi: { enabled: true },
        }),
      );
      const diagnostics = [
        ...checkArchitecture(graph, config),
        ...checkArchitecture(crossGraph, config),
      ];
      expect(diagnostics.every((diagnostic) => diagnostic.severity === severity)).toBe(true);
      expect(diagnostics.length).toBe(severity === 'off' ? 0 : 11);
    },
  );

  it.each(['pages', 'widgets', 'features', 'entities'])(
    'applies same-layer permissions to %s',
    (layer) => {
      const graph = buildDependencyGraph([
        file(`${layer}/cart/index.ts`, `${layer}/checkout/index.ts`),
        file(`${layer}/checkout/index.ts`),
      ]);
      const config = parseProjectConfig(
        JSON.stringify({ sliceIsolation: { allowedLayers: [layer] } }),
      );
      expect(checkArchitecture(graph)).toHaveLength(1);
      expect(checkArchitecture(graph, config)).toEqual([]);
    },
  );

  it('loads directional pair permissions and @x policies from a project file', async () => {
    const config = await loadProjectConfig(
      fileURLToPath(
        new URL('../../../fixtures/rules/cross-api/fsd-inspector.config.json', import.meta.url),
      ),
    );
    const diagnostics = checkArchitecture(crossGraph, config);
    expect(diagnostics.map(({ ruleId, target, severity }) => [ruleId, target, severity])).toEqual([
      ['public-api', wrongAddress, 'warning'],
      ['cross-api', wrongAddress, 'error'],
    ]);
    const reverse = buildDependencyGraph([
      file('entities/song/index.ts', 'entities/artist/index.ts'),
      file('entities/artist/index.ts'),
    ]);
    expect(checkArchitecture(reverse, config).map(({ ruleId }) => ruleId)).toEqual([
      'slice-isolation',
    ]);
  });

  it('keeps @x validation, recognition as Public API and slice permissions independent', () => {
    const valid = buildDependencyGraph([file(consumer, addressed), file(addressed)]);
    const diagnostics = (input: unknown) =>
      checkArchitecture(valid, parseProjectConfig(JSON.stringify(input))).map(
        ({ ruleId }) => ruleId,
      );
    expect(diagnostics({})).toEqual(['slice-isolation', 'public-api']);
    expect(diagnostics({ crossApi: { enabled: true } })).toEqual(['slice-isolation', 'public-api']);
    expect(diagnostics({ publicApi: { crossApi: {} } })).toEqual(['slice-isolation']);
    expect(diagnostics({ sliceIsolation: { allowedLayers: ['entities'] } })).toEqual([
      'public-api',
    ]);
  });

  it('limits @x exceptions to their own diagnostic and honors allowed layers', () => {
    const config = parseProjectConfig(
      JSON.stringify({
        crossApi: {
          enabled: true,
          allowedLayers: [],
          exceptions: [{ source: consumer, target: wrongAddress }],
        },
      }),
    );
    const diagnostics = checkArchitecture(crossGraph, config);
    expect(
      diagnostics.filter(({ ruleId }) => ruleId === 'cross-api').map(({ target }) => target),
    ).toEqual([addressed]);
    expect(diagnostics.filter(({ ruleId }) => ruleId === 'slice-isolation')).toHaveLength(2);
    expect(diagnostics.filter(({ ruleId }) => ruleId === 'public-api')).toHaveLength(2);
  });
});
