import type { DependencyGraph } from './build-dependency-graph.js';
import type { Diagnostic } from './rules/diagnostic.js';

/** Serializable analysis data shared by the analyzer, HTTP API and browser client. */
export interface AnalysisResult {
  graph: DependencyGraph;
  diagnostics: Diagnostic[];
}

export type { Diagnostic } from './rules/diagnostic.js';
export type { FsdLayer } from './classify-fsd-path.js';
