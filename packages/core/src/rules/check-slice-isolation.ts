import type { DependencyGraph } from '../build-dependency-graph.js';
import type { FsdLayer } from '../classify-fsd-path.js';
import { diagnosticForEdge, type Diagnostic } from './diagnostic.js';

type SlicedLayer = Exclude<FsdLayer, 'app' | 'shared'>;

export interface SliceIsolationOptions {
  allowedLayers?: readonly SlicedLayer[];
  allowedPairs?: readonly { layer: SlicedLayer; from: string; to: string }[];
}

/** Checks dependencies between different slices in the same layer. */
export function checkSliceIsolation(
  graph: DependencyGraph,
  options: SliceIsolationOptions = {},
): Diagnostic[] {
  const locationByFile = new Map(graph.nodes.map(({ id, location }) => [id, location]));
  const allowedLayers = new Set<FsdLayer>(options.allowedLayers);
  const allowedPairs = new Set(
    options.allowedPairs?.map(({ layer, from, to }) => JSON.stringify([layer, from, to])),
  );
  const diagnostics: Diagnostic[] = [];

  for (const edge of graph.edges) {
    const source = locationByFile.get(edge.source);
    const target = locationByFile.get(edge.target);

    if (
      !source?.slice ||
      !target?.slice ||
      source.layer !== target.layer ||
      source.slice === target.slice
    ) {
      continue;
    }

    const { layer } = source;
    if (
      allowedLayers.has(layer) ||
      allowedPairs.has(JSON.stringify([layer, source.slice, target.slice]))
    ) {
      continue;
    }

    diagnostics.push(
      diagnosticForEdge(edge, {
        ruleId: 'slice-isolation',
        severity: 'error',
        title: 'Нарушение изоляции слайсов',
        description: 'По умолчанию слайсы одного слоя не могут импортировать друг друга.',
        message: `Импорт «${edge.specifier}» связывает слайс «${layer}/${source.slice}» со слайсом «${layer}/${target.slice}».`,
      }),
    );
  }

  return diagnostics;
}
