import { describe, expect, it } from 'vitest';
import {
  buildDependencyGraph,
  checkPublicApi,
  checkSliceIsolation,
  type ProjectImport,
} from '../src/index.js';

function resolved(specifier: string, target: string, line = 1): ProjectImport {
  return {
    specifier,
    kind: 'import',
    typeOnly: false,
    line,
    column: 8,
    resolution: { status: 'resolved', target },
  };
}

describe('checkPublicApi', () => {
  it('checks the resolved file and reports deep imports, including nested index files', () => {
    const source = 'pages/cart/index.ts';
    const entry = 'features/cart/index.ts';
    const internal = 'features/cart/model/count.ts';
    const nestedIndex = 'features/cart/model/index.ts';
    const rootInternal = 'features/cart/constants.ts';
    const graph = buildDependencyGraph([
      {
        path: source,
        imports: [
          resolved('@/features/cart', entry),
          resolved('@/cart-count', internal, 2),
          resolved('@/features/cart/model', nestedIndex, 3),
          resolved('@/features/cart/constants', rootInternal, 4),
        ],
      },
      { path: entry, imports: [resolved('./model/count', internal)] },
      { path: internal, imports: [] },
      { path: nestedIndex, imports: [] },
      { path: rootInternal, imports: [] },
    ]);

    const diagnostics = checkPublicApi(graph);
    expect(diagnostics.map(({ target }) => target)).toEqual([internal, nestedIndex, rootInternal]);
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'public-api',
      severity: 'warning',
      source,
      target: internal,
      line: 2,
      column: 8,
      edgeId: graph.edges.find((edge) => edge.source === source && edge.target === internal)?.id,
    });
    expect(diagnostics[0].message).toContain('публичную точку входа слайса «features/cart»');
  });

  it('checks public API independently of permissions for cross-slice imports', () => {
    const entry = 'features/checkout/index.js';
    const internal = 'features/checkout/model/session.ts';
    const graph = buildDependencyGraph([
      {
        path: 'features/cart/index.ts',
        imports: [
          resolved('../checkout', entry),
          resolved('../checkout/model/session', internal, 2),
        ],
      },
      { path: entry, imports: [] },
      { path: internal, imports: [] },
    ]);

    expect(
      checkSliceIsolation(graph, {
        allowedPairs: [{ layer: 'features', from: 'cart', to: 'checkout' }],
      }),
    ).toEqual([]);
    expect(checkPublicApi(graph).map(({ target }) => target)).toEqual([internal]);
  });

  it('checks imports from the source root and limits the rule to targets inside slices', () => {
    const internal = 'features/cart/model/count.ts';
    const graph = buildDependencyGraph([
      {
        path: 'main.ts',
        imports: [
          resolved('./features/cart/model/count', internal),
          resolved('./shared/config/settings', 'shared/config/settings.ts', 2),
          resolved('./app/router', 'app/router/index.ts', 3),
          resolved('./settings', 'settings.ts', 4),
        ],
      },
      { path: internal, imports: [] },
      { path: 'shared/config/settings.ts', imports: [] },
      { path: 'app/router/index.ts', imports: [] },
      { path: 'settings.ts', imports: [] },
    ]);

    expect(checkPublicApi(graph).map(({ target }) => target)).toEqual([internal]);
  });
});
