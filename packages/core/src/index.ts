export { classifyFsdPath, type FsdLayer, type FsdLocation } from './classify-fsd-path.js';
export {
  buildDependencyGraph,
  type DependencyGraph,
  type FileDependency,
  type FileNode,
  type ProjectFile,
  type ProjectImport,
} from './build-dependency-graph.js';
export {
  aggregateDependencyGraph,
  type AggregatedDependency,
  type AggregatedGraph,
  type AggregatedNode,
  type AggregationLevel,
} from './aggregate-dependency-graph.js';
export { checkLayerDependencies } from './rules/check-layer-dependencies.js';
export { checkSliceIsolation, type SliceIsolationOptions } from './rules/check-slice-isolation.js';
export { checkPublicApi, type PublicApiOptions } from './rules/check-public-api.js';
export { checkCrossApi, type CrossApiOptions } from './rules/check-cross-api.js';
export type { CrossApiPolicy } from './rules/cross-api-entry.js';
export { checkDependencyCycles } from './rules/check-dependency-cycles.js';
export { checkUnresolvedImports } from './rules/check-unresolved-imports.js';
export type { Diagnostic } from './rules/diagnostic.js';
export {
  parseProjectConfig,
  loadProjectConfig,
  ruleIds,
  type ProjectConfig,
  type RuleId,
  type RuleSeverity,
  type RuleException,
} from './project-config.js';
export { checkArchitecture } from './check-architecture.js';
export {
  analyzeProject,
  type AnalyzeProjectOptions,
  type AnalysisResult,
} from './analyze-project.js';
export {
  checkRestrictedImports,
  type ImportRestriction,
} from './rules/check-restricted-imports.js';
