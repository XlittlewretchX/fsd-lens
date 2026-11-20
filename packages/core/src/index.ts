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
export { checkPublicApi } from './rules/check-public-api.js';
export { checkDependencyCycles } from './rules/check-dependency-cycles.js';
export { checkUnresolvedImports } from './rules/check-unresolved-imports.js';
export type { Diagnostic } from './rules/diagnostic.js';
