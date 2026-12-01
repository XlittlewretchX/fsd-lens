import { computed, ref, shallowRef } from 'vue';
import type { AnalysisResult, Diagnostic, FsdLayer } from '@fsd/core/contracts';
import { loadReport } from '../api/load-report';

export type ReportDiagnostic = Diagnostic & {
  layer: FsdLayer | 'unclassified';
  targetLayer: FsdLayer | null;
};

export interface ReportFilters {
  rule: string;
  layer: string;
  severity: string;
}

export function useReport(filters: Readonly<ReportFilters>) {
  const report = shallowRef<AnalysisResult | null>(null);
  const loading = ref(false);
  const failed = ref(false);
  let controller: AbortController | undefined;

  async function load() {
    if (loading.value) return;
    controller = new AbortController();
    const signal = controller.signal;
    loading.value = true;
    failed.value = false;
    try {
      report.value = await loadReport(signal);
    } catch {
      if (!signal.aborted) failed.value = true;
    } finally {
      if (!signal.aborted) loading.value = false;
    }
  }

  const rows = computed<ReportDiagnostic[]>(() => {
    if (!report.value) return [];
    const layers = new Map(report.value.graph.nodes.map((node) => [node.id, node.location?.layer]));
    return report.value.diagnostics.map((diagnostic) => ({
      ...diagnostic,
      layer: layers.get(diagnostic.source) ?? 'unclassified',
      targetLayer: diagnostic.target ? (layers.get(diagnostic.target) ?? null) : null,
    }));
  });
  const rules = computed(() => [...new Set(rows.value.map(({ ruleId }) => ruleId))].sort());
  const visible = computed(() =>
    rows.value.filter(
      (row) =>
        (!filters.rule || row.ruleId === filters.rule) &&
        (!filters.layer || row.layer === filters.layer) &&
        (!filters.severity || row.severity === filters.severity),
    ),
  );
  const counts = computed(() => {
    const totals = { error: 0, warning: 0, info: 0 };
    for (const row of rows.value) totals[row.severity]++;
    return totals;
  });

  function cancel() {
    controller?.abort();
  }

  return { report, loading, failed, visible, rules, counts, load, cancel };
}
