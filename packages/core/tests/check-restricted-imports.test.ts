import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  checkArchitecture,
  checkRestrictedImports,
  loadProjectConfig,
  parseProjectConfig,
  type ImportRestriction,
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

const source = 'features/payment/index.ts';
const legacy = 'shared/api/legacy/index.ts';
const current = 'shared/api/current.ts';
const restriction: ImportRestriction = {
  id: 'payment-no-legacy-api',
  source: 'features/payment/**',
  target: 'shared/api/legacy/**',
  message: 'Оплата должна использовать актуальный API.',
};
const graph = buildDependencyGraph([file(source, legacy, current), file(legacy), file(current)]);

describe('checkRestrictedImports', () => {
  it('reports a configured restriction with the original import site and graph link', () => {
    const snapshot = structuredClone(graph);
    expect(checkRestrictedImports(graph)).toEqual([]);
    expect(checkArchitecture(graph)).toEqual([]);
    const diagnostics = checkRestrictedImports(graph, [restriction]);
    expect(diagnostics).toHaveLength(1);
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'restricted-imports',
      severity: 'error',
      source,
      target: legacy,
      specifier: `@/${legacy}`,
      line: 1,
      column: 8,
      edgeId: graph.edges[0].id,
      description: restriction.message,
    });
    expect(diagnostics[0].message).toContain(restriction.id);
    expect(graph).toEqual(snapshot);
  });

  it('checks resolved paths independently of alias spelling and import kind', () => {
    const aliased = file(source, legacy, legacy);
    aliased.imports = aliased.imports.map((reference, index) => ({
      ...reference,
      specifier: '@/old-client',
      kind: index === 0 ? 'export' : 'dynamic',
      typeOnly: index === 0,
    }));
    const diagnostics = checkRestrictedImports(buildDependencyGraph([aliased, file(legacy)]), [
      restriction,
    ]);
    expect(diagnostics).toHaveLength(2);
    expect(diagnostics.map(({ line }) => line)).toEqual([1, 2]);
    expect(new Set(diagnostics.map(({ id }) => id)).size).toBe(2);
  });

  it.each([
    ['app/bootstrap.ts', 'app/providers/router.ts'],
    ['shared/api/current.ts', legacy],
    ['scripts/check.ts', 'scripts/internal.ts'],
  ])('supports custom restrictions from %s to %s', (source, target) => {
    const graph = buildDependencyGraph([file(source, target), file(target)]);
    const restrictions = [{ id: 'custom-boundary', source, target }];
    expect(checkArchitecture(graph)).toEqual([]);
    expect(checkRestrictedImports(graph, restrictions)).toHaveLength(1);
    const reversed = buildDependencyGraph([file(target, source), file(source)]);
    expect(checkRestrictedImports(reversed, restrictions)).toEqual([]);
  });

  it('preserves distinct stable diagnostics for overlapping named restrictions', () => {
    const restrictions = [restriction, { ...restriction, id: 'no-legacy-anywhere', source: '**' }];
    const diagnostics = checkRestrictedImports(graph, restrictions);
    expect(diagnostics).toHaveLength(2);
    expect(new Set(diagnostics.map(({ id }) => id)).size).toBe(2);
    expect(checkRestrictedImports(graph, restrictions)).toEqual(diagnostics);
  });

  it('does not invent targets for external and unresolved imports', () => {
    const input: ProjectFile = {
      path: source,
      imports: ['external', 'unresolved'].map((status, index) => ({
        specifier: '@/old-client',
        kind: 'import',
        typeOnly: false,
        line: index + 1,
        column: 8,
        resolution: { status: status as 'external' | 'unresolved' },
      })),
    };
    const unresolved = buildDependencyGraph([input]);
    expect(checkRestrictedImports(unresolved, [restriction])).toEqual([]);
    expect(checkArchitecture(unresolved).map(({ ruleId }) => ruleId)).toEqual([
      'unresolved-import',
    ]);
  });
});

describe('configured import restrictions', () => {
  it('loads the fixture configuration and applies its explanation', async () => {
    const config = await loadProjectConfig(
      fileURLToPath(
        new URL(
          '../../../fixtures/rules/restricted-imports/fsd-inspector.config.json',
          import.meta.url,
        ),
      ),
    );
    expect(config.restrictedImports).toEqual([restriction]);
    expect(checkArchitecture(graph, config)).toEqual(checkRestrictedImports(graph, [restriction]));
  });

  it.each(['error', 'warning', 'info', 'off'] as const)('supports %s severity', (severity) => {
    const config = parseProjectConfig(
      JSON.stringify({
        rules: { 'restricted-imports': severity },
        restrictedImports: [restriction],
      }),
    );
    expect(checkArchitecture(graph, config).map(({ severity }) => severity)).toEqual(
      severity === 'off' ? [] : [severity],
    );
  });

  it('keeps custom restrictions independent of slice permissions and scopes exceptions to selected rules', () => {
    const target = 'features/checkout/model/count.ts';
    const graph = buildDependencyGraph([file(source, target), file(target)]);
    const input = {
      restrictedImports: [
        {
          id: 'payment-no-checkout',
          source: 'features/payment/**',
          target: 'features/checkout/**',
        },
      ],
      sliceIsolation: { allowedLayers: ['features'] },
    };
    const config = parseProjectConfig(JSON.stringify(input));
    expect(checkArchitecture(graph, config).map(({ ruleId }) => ruleId)).toEqual([
      'public-api',
      'restricted-imports',
    ]);
    const excepted = parseProjectConfig(
      JSON.stringify({ ...input, exceptions: [{ rules: ['restricted-imports'], source, target }] }),
    );
    expect(checkArchitecture(graph, excepted).map(({ ruleId }) => ruleId)).toEqual(['public-api']);
  });
});
