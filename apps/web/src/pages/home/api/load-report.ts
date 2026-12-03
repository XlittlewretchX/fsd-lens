import type { AnalysisResult } from '@fsd/core/contracts';

async function requestReport(signal: AbortSignal, method?: 'POST'): Promise<AnalysisResult> {
  const response = await fetch('/api/analysis', {
    signal,
    cache: 'no-store',
    ...(method && { method }),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json() as Promise<AnalysisResult>;
}

export const loadReport = (signal: AbortSignal) => requestReport(signal);
export const rerunReport = (signal: AbortSignal) => requestReport(signal, 'POST');
