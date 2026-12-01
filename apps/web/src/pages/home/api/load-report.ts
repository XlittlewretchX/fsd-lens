import type { AnalysisResult } from '@fsd/core/contracts';

export async function loadReport(signal: AbortSignal): Promise<AnalysisResult> {
  const response = await fetch('/api/analysis', { signal, cache: 'no-store' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<AnalysisResult>;
}
