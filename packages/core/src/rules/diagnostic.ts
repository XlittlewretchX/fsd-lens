import type { FileDependency } from '../build-dependency-graph.js';

export interface Diagnostic {
  id: string;
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  description: string;
  message: string;
  specifier: string;
  source: string;
  target: string | null;
  line: number;
  column: number;
  edgeId: string | null;
}

type DiagnosticDetails = Pick<
  Diagnostic,
  'ruleId' | 'severity' | 'title' | 'description' | 'message'
>;

export function diagnosticForEdge(edge: FileDependency, details: DiagnosticDetails): Diagnostic {
  return {
    ...details,
    id: JSON.stringify([details.ruleId, edge.id]),
    source: edge.source,
    specifier: edge.specifier,
    target: edge.target,
    line: edge.line,
    column: edge.column,
    edgeId: edge.id,
  };
}
