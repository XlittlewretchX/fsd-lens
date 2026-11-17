import { describe, expect, it } from 'vitest';
import { buildDependencyGraph, checkSliceIsolation, type ProjectFile } from '../src/index.js';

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

const cart = 'features/cart/index.ts';
const checkout = 'features/checkout/index.ts';
const payment = 'features/payment/index.ts';
const entityCart = 'entities/cart/index.ts';
const entityCheckout = 'entities/checkout/@x/cart.ts';

const graph = buildDependencyGraph([
  file(cart, [checkout, payment, 'features/cart/model/count.ts', entityCart]),
  file(checkout, [cart]),
  file(payment),
  file('features/cart/model/count.ts'),
  file(entityCart, [entityCheckout]),
  file(entityCheckout),
  file('app/main.ts', ['app/router/index.ts']),
  file('app/router/index.ts'),
  file('shared/api/index.ts', ['shared/config/index.ts']),
  file('shared/config/index.ts'),
  file('features/index.ts', [cart]),
  file('bootstrap.ts', [cart]),
]);

describe('checkSliceIsolation', () => {
  it('reports imports between different slices in the same layer, including @x by default', () => {
    const diagnostics = checkSliceIsolation(graph);

    expect(diagnostics.map(({ source, target }) => [source, target])).toEqual([
      [cart, checkout],
      [cart, payment],
      [checkout, cart],
      [entityCart, entityCheckout],
    ]);
    const edge = graph.edges.find(({ source, target }) => source === cart && target === checkout)!;
    expect(diagnostics[0]).toMatchObject({
      ruleId: 'slice-isolation',
      severity: 'error',
      line: 1,
      column: 8,
      edgeId: edge.id,
    });
    expect(diagnostics[0].message).toContain('«features/cart» со слайсом «features/checkout»');
  });

  it('allows only the selected pair in the configured direction and layer', () => {
    const diagnostics = checkSliceIsolation(graph, {
      allowedPairs: [{ layer: 'features', from: 'cart', to: 'checkout' }],
    });

    expect(diagnostics.map(({ source, target }) => [source, target])).toEqual([
      [cart, payment],
      [checkout, cart],
      [entityCart, entityCheckout],
    ]);
  });

  it('allows all cross-slice imports within an explicitly allowed layer', () => {
    const diagnostics = checkSliceIsolation(graph, { allowedLayers: ['features'] });

    expect(diagnostics.map(({ source, target }) => [source, target])).toEqual([
      [entityCart, entityCheckout],
    ]);
    expect(checkSliceIsolation(graph)).toHaveLength(4);
  });
});
