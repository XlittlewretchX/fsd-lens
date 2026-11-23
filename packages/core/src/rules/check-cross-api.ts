import type { DependencyGraph } from '../build-dependency-graph.js';
import { isCrossApiEntryPoint, type CrossApiPolicy } from './cross-api-entry.js';
import { diagnosticForEdge, type Diagnostic } from './diagnostic.js';

export interface CrossApiOptions extends CrossApiPolicy {
  enabled?: boolean;
  severity?: Diagnostic['severity'] | 'off';
  exceptions?: readonly { source: string; target: string }[];
}

/** Optionally validates existing @x imports without requiring their presence. */
export function checkCrossApi(graph: DependencyGraph, options: CrossApiOptions = {}): Diagnostic[] {
  const severity = options.severity ?? 'warning';
  if (!options.enabled || severity === 'off') return [];

  const locationByFile = new Map(graph.nodes.map(({ id, location }) => [id, location]));
  const exceptions = new Set(
    options.exceptions?.map(({ source, target }) => JSON.stringify([source, target])),
  );
  const diagnostics: Diagnostic[] = [];

  for (const edge of graph.edges) {
    const hasCrossApiPath =
      edge.target.split('/').includes('@x') || edge.specifier.split('/').includes('@x');
    if (!hasCrossApiPath || exceptions.has(JSON.stringify([edge.source, edge.target]))) continue;

    const source = locationByFile.get(edge.source);
    const target = locationByFile.get(edge.target);
    if (isCrossApiEntryPoint(source, target, edge.target, options)) continue;

    diagnostics.push(
      diagnosticForEdge(edge, {
        ruleId: 'cross-api',
        severity,
        title: 'Некорректный адресный Public API',
        description: '@x API должен быть адресован слайсу-потребителю в разрешённом слое.',
        message: `Импорт «${edge.specifier}» обращается к «${edge.target}». Ожидается адресный вход @x/${source?.slice ?? '<слайс-потребитель>'} в другом слайсе того же разрешённого слоя.`,
      }),
    );
  }

  return diagnostics;
}
