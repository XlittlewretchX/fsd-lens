export interface Diagnostic {
  id: string;
  ruleId: string;
  severity: 'error' | 'warning' | 'info';
  title: string;
  description: string;
  message: string;
  source: string;
  target: string;
  line: number;
  column: number;
  edgeId: string;
}
