import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  checkCrossApi,
  checkLayerDependencies,
  checkPublicApi,
  checkSliceIsolation,
  type ProjectFile,
} from '../src/index.js';

function file(path: string, ...targets: string[]): ProjectFile {
  return {
    path,
    imports: targets.map((target, index) => ({
      specifier: `@/${target}`,
      kind: 'import',
      typeOnly: true,
      line: index + 1,
      column: 8,
      resolution: { status: 'resolved', target },
    })),
  };
}

const consumer = 'entities/artist/model/artist.ts';
const addressed = 'entities/song/@x/artist.ts';
const wrongAddress = 'entities/song/@x/playlist.ts';
const graph = buildDependencyGraph([
  file(consumer, addressed, wrongAddress),
  file(addressed, 'entities/song/model/song.ts'),
  file(wrongAddress, 'entities/song/model/song.ts'),
  file('entities/song/model/song.ts'),
]);

describe('checkCrossApi', () => {
  it('is disabled by default and never requires @x to be present', () => {
    expect(checkCrossApi(graph)).toEqual([]);
    expect(checkCrossApi(graph, { enabled: false })).toEqual([]);
    const ordinaryGraph = buildDependencyGraph([
      file('pages/home/index.ts', 'entities/song/index.ts'),
      file('entities/song/index.ts'),
    ]);
    expect(checkCrossApi(ordinaryGraph, { enabled: true })).toEqual([]);
  });

  it('reports an existing import addressed to another consumer at its import site', () => {
    const diagnostics = checkCrossApi(graph, { enabled: true });
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'cross-api',
      severity: 'warning',
      source: consumer,
      target: wrongAddress,
      line: 2,
      column: 8,
      edgeId: graph.edges.find(
        ({ source, target }) => source === consumer && target === wrongAddress,
      )?.id,
    });
    expect(diagnostics[0].message).toContain('@x/artist');
  });

  it.each(['error', 'info', 'off'] as const)('supports %s severity', (severity) => {
    const diagnostics = checkCrossApi(graph, { enabled: true, severity });
    expect(diagnostics.map((diagnostic) => diagnostic.severity)).toEqual(
      severity === 'off' ? [] : [severity],
    );
  });

  it('uses directional file exceptions without modifying the graph or other checks', () => {
    const snapshot = structuredClone(graph);
    expect(
      checkCrossApi(graph, {
        enabled: true,
        exceptions: [{ source: consumer, target: wrongAddress }],
      }),
    ).toEqual([]);
    expect(
      checkCrossApi(graph, {
        enabled: true,
        exceptions: [{ source: wrongAddress, target: consumer }],
      }),
    ).toHaveLength(1);
    expect(checkSliceIsolation(graph)).toHaveLength(2);
    expect(graph).toEqual(snapshot);
  });

  it('checks allowed layers and accepts a consumer directory with an index file', () => {
    const featureGraph = buildDependencyGraph([
      file('features/artist/index.ts', 'features/song/@x/artist/index.ts'),
      file('features/song/@x/artist/index.ts'),
    ]);
    expect(checkCrossApi(featureGraph, { enabled: true })).toHaveLength(1);
    expect(checkCrossApi(featureGraph, { enabled: true, allowedLayers: ['features'] })).toEqual([]);
    expect(checkCrossApi(graph, { enabled: true, allowedLayers: [] })).toHaveLength(2);
  });

  it('validates the resolved target when an alias hides or imitates an @x path', () => {
    const aliased = file(consumer, addressed, 'entities/song/index.ts');
    aliased.imports = aliased.imports.map((reference, index) => ({
      ...reference,
      specifier: index === 0 ? '@/song-for-artist' : '@/entities/song/@x/artist',
    }));
    const aliasGraph = buildDependencyGraph([
      aliased,
      file(addressed),
      file('entities/song/index.ts'),
    ]);

    expect(checkCrossApi(aliasGraph, { enabled: true }).map(({ target }) => target)).toEqual([
      'entities/song/index.ts',
    ]);
  });

  it.each([
    ['entities/song/@x/artist/model/internal.ts', consumer],
    ['entities/song/model/@x/artist.ts', consumer],
    [addressed, 'pages/artist/index.ts'],
    [addressed, 'entities/song/model/song.ts'],
    [addressed, 'main.ts'],
  ])('rejects invalid entry %s for consumer %s', (target, source) => {
    const invalid = buildDependencyGraph([file(source, target), file(target)]);
    expect(checkCrossApi(invalid, { enabled: true })).toHaveLength(1);
  });

  it('keeps diagnostic activation, slice permissions and Public API policy independent', () => {
    const correct = buildDependencyGraph([file(consumer, addressed), file(addressed)]);
    const permission = {
      allowedPairs: [{ layer: 'entities' as const, from: 'artist', to: 'song' }],
    };
    const publicApiPolicy = { crossApi: { allowedLayers: ['entities' as const] } };

    expect(checkCrossApi(correct)).toEqual([]);
    expect(checkCrossApi(correct, { enabled: true })).toEqual([]);
    expect(checkSliceIsolation(correct)).toHaveLength(1);
    expect(checkSliceIsolation(correct, permission)).toEqual([]);
    expect(checkPublicApi(correct)).toHaveLength(1);
    expect(checkPublicApi(correct, publicApiPolicy)).toEqual([]);
    expect(checkPublicApi(graph, publicApiPolicy).map(({ target }) => target)).toEqual([
      wrongAddress,
    ]);

    const upward = buildDependencyGraph([
      file('entities/artist/index.ts', 'features/song/@x/artist.ts'),
      file('features/song/@x/artist.ts'),
    ]);
    expect(checkLayerDependencies(upward)).toHaveLength(1);
    expect(checkCrossApi(upward, { enabled: true, allowedLayers: ['features'] })).toHaveLength(1);
  });
});
