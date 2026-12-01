<template>
  <div class="summary">
    <dl class="summary__scope" aria-label="Сводка анализа">
      <div class="summary__metric">
        <FileCode :size="16" aria-hidden="true" />
        <dt>Файлы</dt>
        <dd>{{ files }}</dd>
      </div>
      <div class="summary__metric">
        <GitFork :size="16" aria-hidden="true" />
        <dt>Зависимости</dt>
        <dd>{{ edges }}</dd>
      </div>
      <div class="summary__metric">
        <ListChecks :size="16" aria-hidden="true" />
        <dt>Диагностики</dt>
        <dd>{{ total }}</dd>
      </div>
    </dl>
    <div class="summary__results" aria-label="Серьёзность диагностик">
      <span class="summary__result"
        ><DiagnosticSeverity severity="error" compact aria-hidden="true" />Ошибок:
        <strong>{{ counts.error }}</strong></span
      >
      <span class="summary__result"
        ><DiagnosticSeverity severity="warning" compact aria-hidden="true" />Предупреждений:
        <strong>{{ counts.warning }}</strong></span
      >
      <span class="summary__result"
        ><DiagnosticSeverity severity="info" compact aria-hidden="true" />Сообщений:
        <strong>{{ counts.info }}</strong></span
      >
    </div>
  </div>
</template>

<script setup lang="ts">
import { FileCode, GitFork, ListChecks } from '@lucide/vue';
import DiagnosticSeverity from './DiagnosticSeverity.vue';
defineProps<{
  files: number;
  edges: number;
  total: number;
  counts: { error: number; warning: number; info: number };
}>();
</script>

<style scoped lang="scss">
.summary {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-5);
  background: var(--color-surface-raised);
  border: var(--border-width) solid var(--color-border-subtle);
  border-radius: var(--radius-large);
  &__scope {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-6);
    margin: 0;
  }
  &__metric {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-muted);
    font-size: var(--font-size-label);
    dd {
      margin: 0 0 0 var(--space-1);
      color: var(--color-text);
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
  }
  &__results {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-4);
  }
  &__result {
    display: inline-flex;
    align-items: center;
    gap: var(--space-2);
    font-size: var(--font-size-small);
    color: var(--color-muted);
    strong {
      color: var(--color-text);
      font-weight: 500;
      font-variant-numeric: tabular-nums;
    }
  }
}
</style>
