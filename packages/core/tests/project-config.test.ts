import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadProjectConfig, parseProjectConfig } from '../src/index.js';

const fixture = fileURLToPath(
  new URL('../../../fixtures/rules/cross-api/fsd-inspector.config.json', import.meta.url),
);

describe('project configuration', () => {
  it('keeps current rule defaults and disables @x validation', () => {
    const config = parseProjectConfig('{}');
    expect(config.rules).toEqual({
      'layer-direction': 'error',
      'slice-isolation': 'error',
      'public-api': 'warning',
      cycles: 'warning',
      'unresolved-import': 'warning',
      'cross-api': 'warning',
      'restricted-imports': 'error',
    });
    expect(config.crossApi.enabled).toBe(false);
    expect(config.publicApi).toEqual({});
    expect(config.sliceIsolation).toEqual({ allowedLayers: [], allowedPairs: [] });
    expect(config.exceptions).toEqual([]);
    expect(config.sourceDirectory).toBe('.');
    expect(config.restrictedImports).toEqual([]);

    config.rules.cycles = 'off';
    expect(parseProjectConfig('{}').rules.cycles).toBe('warning');
  });

  it('loads a project JSON file and fills omitted defaults', async () => {
    const config = await loadProjectConfig(fixture);
    expect(config.rules['cross-api']).toBe('error');
    expect(config.rules['layer-direction']).toBe('error');
    expect(config.crossApi).toEqual({ enabled: true, allowedLayers: ['entities'], exceptions: [] });
    expect(config.sliceIsolation.allowedPairs).toEqual([
      { layer: 'entities', from: 'artist', to: 'song' },
    ]);
  });

  it.each([
    ['null', '$'],
    ['[]', '$'],
    ['{"rule":{}}', '$.rule'],
    ['{"sourceDirectory":null}', '$.sourceDirectory'],
    ['{"sourceDirectory":"../src"}', '$.sourceDirectory'],
    ['{"sourceDirectory":"/src"}', '$.sourceDirectory'],
    ['{"rules":null}', '$.rules'],
    ['{"rules":{"typo":"off"}}', '$.rules.typo'],
    ['{"rules":{"cycles":false}}', '$.rules.cycles'],
    ['{"rules":{"cycles":"warn"}}', '$.rules.cycles'],
    ['{"sliceIsolation":null}', '$.sliceIsolation'],
    ['{"sliceIsolation":{"allowedLayers":null}}', '$.sliceIsolation.allowedLayers'],
    ['{"sliceIsolation":{"allowedLayers":"features"}}', '$.sliceIsolation.allowedLayers'],
    ['{"sliceIsolation":{"allowedLayers":["shared"]}}', '$.sliceIsolation.allowedLayers[0]'],
    [
      '{"sliceIsolation":{"allowedPairs":[{"layer":"features","from":"cart"}]}}',
      '$.sliceIsolation.allowedPairs[0].to',
    ],
    [
      '{"sliceIsolation":{"allowedPairs":[{"layer":"features","from":"cart/model","to":"checkout"}]}}',
      '$.sliceIsolation.allowedPairs[0].from',
    ],
    ['{"publicApi":null}', '$.publicApi'],
    ['{"publicApi":{"crossApi":null}}', '$.publicApi.crossApi'],
    ['{"publicApi":{"crossApi":{"enabled":true}}}', '$.publicApi.crossApi.enabled'],
    ['{"crossApi":{"enabled":"true"}}', '$.crossApi.enabled'],
    ['{"crossApi":{"enabled":null}}', '$.crossApi.enabled'],
    ['{"crossApi":{"allowedLayers":["app"]}}', '$.crossApi.allowedLayers[0]'],
    ['{"crossApi":{"severity":"error"}}', '$.crossApi.severity'],
    [
      '{"crossApi":{"exceptions":[{"source":"../outside.ts","target":"entities/song/index.ts"}]}}',
      '$.crossApi.exceptions[0].source',
    ],
    [
      '{"crossApi":{"exceptions":[{"source":"entities/artist/index.ts","target":"/absolute.ts"}]}}',
      '$.crossApi.exceptions[0].target',
    ],
    ['{"__proto__":{}}', '$.__proto__'],
  ])('rejects invalid configuration %s at %s', (source, path) => {
    expect(() => parseProjectConfig(source)).toThrow(TypeError);
    expect(() => parseProjectConfig(source)).toThrow(path);
  });

  it('rejects JSON syntax errors and JavaScript instead of executing it', () => {
    expect(() => parseProjectConfig('{"rules":')).toThrow(SyntaxError);
    expect(() => parseProjectConfig('export default { rules: {} }')).toThrow(SyntaxError);
  });

  it.each([
    [null, '$.restrictedImports'],
    [[null], '$.restrictedImports[0]'],
    [[{ source: '**', target: '**' }], '$.restrictedImports[0].id'],
    [[{ id: 'Invalid ID', source: '**', target: '**' }], '$.restrictedImports[0].id'],
    [[{ id: 'no-legacy', target: '**' }], '$.restrictedImports[0].source'],
    [[{ id: 'no-legacy', source: '**' }], '$.restrictedImports[0].target'],
    [[{ id: 'no-legacy', source: '**', target: '../outside.ts' }], '$.restrictedImports[0].target'],
    [[{ id: 'no-legacy', source: '**/*.{ts,js}', target: '**' }], '$.restrictedImports[0].source'],
    [
      [{ id: 'no-legacy', source: '**', target: '**', message: '' }],
      '$.restrictedImports[0].message',
    ],
    [
      [{ id: 'no-legacy', source: '**', target: '**', message: null }],
      '$.restrictedImports[0].message',
    ],
    [
      [{ id: 'no-legacy', source: '**', target: '**', allow: true }],
      '$.restrictedImports[0].allow',
    ],
    [
      [
        { id: 'no-legacy', source: '**', target: '**' },
        { id: 'no-legacy', source: 'app/**', target: 'shared/**' },
      ],
      '$.restrictedImports[1].id',
    ],
  ])('rejects invalid import restrictions %j at %s', (restrictedImports, path) => {
    expect(() => parseProjectConfig(JSON.stringify({ restrictedImports }))).toThrow(path);
  });

  it.each([
    [null, '$.exceptions'],
    [[null], '$.exceptions[0]'],
    [[{ source: '**' }], '$.exceptions[0].rules'],
    [[{ rules: [], source: '**' }], '$.exceptions[0].rules'],
    [[{ rules: ['typo'], source: '**' }], '$.exceptions[0].rules[0]'],
    [[{ rules: ['cycles'] }], '$.exceptions[0].source'],
    [[{ rules: ['cycles'], source: '/absolute.ts' }], '$.exceptions[0].source'],
    [[{ rules: ['cycles'], source: '../outside.ts' }], '$.exceptions[0].source'],
    [[{ rules: ['cycles'], source: '**', target: null }], '$.exceptions[0].target'],
    [[{ rules: ['cycles'], source: '**', severity: 'off' }], '$.exceptions[0].severity'],
    ...[
      '!features/**',
      'features/**file.ts',
      'features/***/index.ts',
      '**/*.{ts,tsx}',
      '**/[ab].ts',
      '**/+(a|b).ts',
      'features\\cart\\*.ts',
    ].map((source): [unknown, string] => [
      [{ rules: ['cycles'], source }],
      '$.exceptions[0].source',
    ]),
  ])('rejects invalid exceptions %j at %s', (exceptions, path) => {
    expect(() => parseProjectConfig(JSON.stringify({ exceptions }))).toThrow(path);
  });

  it('preserves missing-file errors and adds the filename to validation and syntax errors', async () => {
    const directory = await mkdtemp(join(tmpdir(), 'fsd-config-'));
    const filename = join(directory, 'fsd-inspector.config.json');
    try {
      await expect(loadProjectConfig(filename)).rejects.toMatchObject({ code: 'ENOENT' });
      await writeFile(filename, '{"rules":{"cycles":"warn"}}');
      await expect(loadProjectConfig(filename)).rejects.toThrow(`${filename}: $.rules.cycles`);
      await expect(loadProjectConfig(filename)).rejects.toBeInstanceOf(TypeError);
      await writeFile(filename, '{');
      await expect(loadProjectConfig(filename)).rejects.toThrow(filename);
      await expect(loadProjectConfig(filename)).rejects.toBeInstanceOf(SyntaxError);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
