import { computed, ref, shallowRef } from 'vue';
import type { AnalysisResult, Diagnostic, FsdLayer } from '@fsd/core/contracts';
import { loadReport, rerunReport } from '../api/load-report';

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
  const rerunning = ref(false);
  const rerunFailed = ref(false);
  const revision = ref(0);
  let controller: AbortController | undefined;

  async function load() {
    if (loading.value || rerunning.value) return;
    controller = new AbortController();
    const signal = controller.signal;
    loading.value = true;
    failed.value = false;
    try {
      const result = await loadReport(signal);
      if (!signal.aborted) report.value = result;
    } catch {
      if (!signal.aborted) failed.value = true;
    } finally {
      if (!signal.aborted) loading.value = false;
    }
  }

  async function rerun() {
    if (!report.value || loading.value || rerunning.value) return;
    controller = new AbortController();
    const signal = controller.signal;
    rerunning.value = true;
    rerunFailed.value = false;
    try {
      const result = await rerunReport(signal);
      if (!signal.aborted) {
        report.value = result;
        revision.value++;
      }
    } catch {
      if (!signal.aborted) rerunFailed.value = true;
    } finally {
      if (!signal.aborted) rerunning.value = false;
    }
  }

  function reportJson(): string | null {
    return report.value ? `${JSON.stringify(report.value, null, 2)}\n` : null;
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

  return {
    report,
    loading,
    failed,
    rerunning,
    rerunFailed,
    revision,
    visible,
    rules,
    counts,
    load,
    rerun,
    reportJson,
    cancel,
  };
}
