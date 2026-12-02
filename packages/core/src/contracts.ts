import type { DependencyGraph } from './build-dependency-graph.js';
import type { Diagnostic } from './rules/diagnostic.js';

/** Serializable analysis data shared by the analyzer, HTTP API and browser client. */
export interface AnalysisResult {
  graph: DependencyGraph;
  diagnostics: Diagnostic[];
}

export type { Diagnostic } from './rules/diagnostic.js';
export type { FsdLayer } from './classify-fsd-path.js';

export interface SourceSnippet {
  diagnosticId: string;
  source: string;
  line: number;
  column: number;
  startLine: number;
  endLine: number;
  lines: string[];
}

export const editorIds = ['vscode', 'vscode-insiders', 'cursor', 'webstorm', 'idea'] as const;
export type EditorId = (typeof editorIds)[number];

export interface EditorLink {
  diagnosticId: string;
  editor: EditorId;
  url: string;
}
