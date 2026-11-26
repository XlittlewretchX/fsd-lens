import type { DependencyGraph } from './build-dependency-graph.js';
import { parseProjectConfig, type ProjectConfig, type RuleId } from './project-config.js';
import { checkLayerDependencies } from './rules/check-layer-dependencies.js';
import { checkSliceIsolation } from './rules/check-slice-isolation.js';
import { checkPublicApi } from './rules/check-public-api.js';
import { checkDependencyCycles } from './rules/check-dependency-cycles.js';
import { checkUnresolvedImports } from './rules/check-unresolved-imports.js';
import { checkCrossApi } from './rules/check-cross-api.js';
import { checkRestrictedImports } from './rules/check-restricted-imports.js';
import type { Diagnostic } from './rules/diagnostic.js';
import { matchPathGlob } from './match-path-glob.js';

/** Applies project policies to existing facts without mutating the graph. */
export function checkArchitecture(
  graph: DependencyGraph,
  config: ProjectConfig = parseProjectConfig('{}'),
): Diagnostic[] {
  const checks: [RuleId, () => Diagnostic[]][] = [
    ['layer-direction', () => checkLayerDependencies(graph)],
    ['slice-isolation', () => checkSliceIsolation(graph, config.sliceIsolation)],
    ['public-api', () => checkPublicApi(graph, config.publicApi)],
    ['cycles', () => checkDependencyCycles(graph)],
    ['unresolved-import', () => checkUnresolvedImports(graph)],
    ['cross-api', () => checkCrossApi(graph, config.crossApi)],
    ['restricted-imports', () => checkRestrictedImports(graph, config.restrictedImports)],
  ];

  return checks.flatMap(([ruleId, check]) => {
    const severity = config.rules[ruleId];
    if (severity === 'off') return [];
    const exceptions = config.exceptions.filter((exception) => exception.rules.includes(ruleId));
    return check()
      .filter(
        (diagnostic) =>
          !exceptions.some(
            (exception) =>
              matchPathGlob(diagnostic.source, exception.source) &&
              (exception.target === undefined ||
                (diagnostic.target !== null && matchPathGlob(diagnostic.target, exception.target))),
          ),
      )
      .map((diagnostic) => ({ ...diagnostic, severity }));
  });
}
