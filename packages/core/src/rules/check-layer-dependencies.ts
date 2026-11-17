import type { DependencyGraph } from '../build-dependency-graph.js';
import { layers } from '../classify-fsd-path.js';
import { diagnosticForEdge, type Diagnostic } from './diagnostic.js';

/** Reports dependencies from a lower FSD layer to a higher one. */
export function checkLayerDependencies(graph: DependencyGraph): Diagnostic[] {
  const layerByFile = new Map(graph.nodes.map((node) => [node.id, node.location?.layer]));
  const diagnostics: Diagnostic[] = [];

  for (const edge of graph.edges) {
    const sourceLayer = layerByFile.get(edge.source);
    const targetLayer = layerByFile.get(edge.target);

    if (
      !sourceLayer ||
      !targetLayer ||
      layers.indexOf(sourceLayer) <= layers.indexOf(targetLayer)
    ) {
      continue;
    }

    diagnostics.push(
      diagnosticForEdge(edge, {
        ruleId: 'layer-direction',
        severity: 'error',
        title: 'Нарушение направления зависимостей между слоями',
        description: 'Зависимости между слоями должны быть направлены к нижележащим слоям FSD.',
        message: `Импорт «${edge.specifier}» связывает слой «${sourceLayer}» с вышележащим слоем «${targetLayer}».`,
      }),
    );
  }

  return diagnostics;
}
