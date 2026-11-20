import type { DependencyGraph } from '../build-dependency-graph.js';
import type { Diagnostic } from './diagnostic.js';

/** Reports import sites for which the resolver could not identify a local target. */
export function checkUnresolvedImports(graph: DependencyGraph): Diagnostic[] {
  return graph.unresolvedImports.map(({ source, specifier, line, column }) => ({
    id: JSON.stringify(['unresolved-import', source, line, column, specifier]),
    ruleId: 'unresolved-import',
    severity: 'warning',
    title: 'Неразрешённый импорт',
    description: 'Резолвер не смог определить локальную цель импорта.',
    message: `Не удалось разрешить импорт «${specifier}» из файла «${source}». Проверьте путь, настройки алиасов и исключения обнаружения файлов.`,
    specifier,
    source,
    target: null,
    line,
    column,
    edgeId: null,
  }));
}
