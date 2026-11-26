import type { DependencyGraph } from '../build-dependency-graph.js';
import { matchPathGlob } from '../match-path-glob.js';
import { diagnosticForEdge, type Diagnostic } from './diagnostic.js';

export interface ImportRestriction {
  id: string;
  source: string;
  target: string;
  message?: string;
}

/** Checks declarative project restrictions independently of FSD layer classification. */
export function checkRestrictedImports(
  graph: DependencyGraph,
  restrictions: readonly ImportRestriction[] = [],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];

  for (const restriction of restrictions) {
    for (const edge of graph.edges) {
      if (
        !matchPathGlob(edge.source, restriction.source) ||
        !matchPathGlob(edge.target, restriction.target)
      )
        continue;

      const diagnostic = diagnosticForEdge(edge, {
        ruleId: 'restricted-imports',
        severity: 'error',
        title: `Запрещённая зависимость (${restriction.id})`,
        description: restriction.message ?? 'Зависимость запрещена конфигурацией проекта.',
        message: `Ограничение «${restriction.id}» запрещает импорт «${edge.specifier}» из «${edge.source}» в «${edge.target}».`,
      });
      diagnostics.push({
        ...diagnostic,
        id: JSON.stringify([diagnostic.ruleId, restriction.id, edge.id]),
      });
    }
  }

  return diagnostics;
}
