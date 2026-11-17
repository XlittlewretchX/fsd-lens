import type { DependencyGraph } from '../build-dependency-graph.js';
import { layers } from '../classify-fsd-path.js';
import type { Diagnostic } from './diagnostic.js';

const ruleId = 'layer-direction';

/** Reports dependencies from a lower FSD layer to a higher one. */
export function checkLayerDependencies(graph: DependencyGraph): Diagnostic[] {
  const layerByFile = new Map(graph.nodes.map((node) => [node.id, node.location?.layer]));
  const diagnostics: Diagnostic[] = [];

  for (const { id: edgeId, source, target, line, column, specifier } of graph.edges) {
    const sourceLayer = layerByFile.get(source);
    const targetLayer = layerByFile.get(target);

    if (
      !sourceLayer ||
      !targetLayer ||
      layers.indexOf(sourceLayer) <= layers.indexOf(targetLayer)
    ) {
      continue;
    }

    diagnostics.push({
      id: JSON.stringify([ruleId, edgeId]),
      ruleId,
      severity: 'error',
      title: 'Нарушение направления зависимостей между слоями',
      description: 'Зависимости между слоями должны быть направлены к нижележащим слоям FSD.',
      message: `Импорт «${specifier}» связывает слой «${sourceLayer}» с вышележащим слоем «${targetLayer}».`,
      source,
      target,
      line,
      column,
      edgeId,
    });
  }

  return diagnostics;
}
