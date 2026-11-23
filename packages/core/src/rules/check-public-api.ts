import type { DependencyGraph } from '../build-dependency-graph.js';
import { isCrossApiEntryPoint, type CrossApiPolicy } from './cross-api-entry.js';
import { diagnosticForEdge, type Diagnostic } from './diagnostic.js';

const entryPoint = /^index\.(?:ts|tsx|js|jsx)$/;

export interface PublicApiOptions {
  crossApi?: CrossApiPolicy;
}

/** Reports imports of internal slice files from outside the slice. */
export function checkPublicApi(
  graph: DependencyGraph,
  options: PublicApiOptions = {},
): Diagnostic[] {
  const locationByFile = new Map(graph.nodes.map(({ id, location }) => [id, location]));
  const diagnostics: Diagnostic[] = [];

  for (const edge of graph.edges) {
    const source = locationByFile.get(edge.source);
    const target = locationByFile.get(edge.target);
    if (!target?.slice || (source?.layer === target.layer && source.slice === target.slice)) {
      continue;
    }

    const slicePath = `${target.layer}/${target.slice}`;
    const pathInSlice = edge.target.slice(slicePath.length + 1);
    if (entryPoint.test(pathInSlice)) continue;
    if (options.crossApi && isCrossApiEntryPoint(source, target, edge.target, options.crossApi)) {
      continue;
    }

    diagnostics.push(
      diagnosticForEdge(edge, {
        ruleId: 'public-api',
        severity: 'warning',
        title: 'Обход Public API слайса',
        description: 'Импорты извне слайса должны проходить через его публичную точку входа.',
        message: `Импорт «${edge.specifier}» обращается к внутреннему файлу «${edge.target}». Используйте публичную точку входа слайса «${slicePath}».`,
      }),
    );
  }

  return diagnostics;
}
