<template>
  <div class="issues">
    <div class="issues__columns" aria-hidden="true">
      <span class="issues__column-main">Нарушение / источник</span
      ><span class="issues__column-rule">Правило</span
      ><span class="issues__column-layer">Слой</span>
    </div>
    <ul class="issues__items" aria-label="Диагностики">
      <li v-for="diagnostic in diagnostics" :key="diagnostic.id" class="issues__item">
        <button
          class="issues__row"
          :class="{ 'issues__row--selected': diagnostic.id === selectedId }"
          :aria-pressed="diagnostic.id === selectedId"
          :aria-label="`${severityLabels[diagnostic.severity]}: ${diagnostic.title}, ${diagnostic.source}:${diagnostic.line}:${diagnostic.column}`"
          type="button"
          @click="emit('select', diagnostic.id)"
          @keydown.down.prevent="moveSelection($event, 1)"
          @keydown.up.prevent="moveSelection($event, -1)"
        >
          <DiagnosticSeverity :severity="diagnostic.severity" compact />
          <span class="issues__main"
            ><span class="issues__title">{{ diagnostic.title }}</span
            ><code
              class="issues__source"
              :title="`${diagnostic.source}:${diagnostic.line}:${diagnostic.column}`"
              >{{ diagnostic.source }}:{{ diagnostic.line }}:{{ diagnostic.column }}</code
            ></span
          >
          <code class="issues__rule" :title="diagnostic.ruleId">{{ diagnostic.ruleId }}</code>
          <span class="issues__layer">{{ layerLabels[diagnostic.layer] }}</span>
          <ChevronRight class="issues__chevron" :size="14" aria-hidden="true" />
        </button>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
import { ChevronRight } from '@lucide/vue';
import type { ReportDiagnostic } from '../model/use-report';
import { layerLabels, severityLabels } from '../config/report-labels';
import DiagnosticSeverity from './DiagnosticSeverity.vue';
defineProps<{ diagnostics: ReportDiagnostic[]; selectedId?: string }>();
const emit = defineEmits<{ select: [id: string] }>();
function moveSelection(event: KeyboardEvent, step: number) {
  const button = event.currentTarget as HTMLButtonElement;
  const row = button.closest('li');
  const next = step > 0 ? row?.nextElementSibling : row?.previousElementSibling;
  const target = next?.querySelector('button');
  target?.focus();
  target?.click();
}
</script>

<style scoped lang="scss">
.issues {
  min-width: 0;
  &__columns {
    position: sticky;
    top: 0;
    z-index: 1;
    display: grid;
    grid-template-columns:
      16px minmax(0, 1fr) var(--rule-column-width) var(--layer-column-width)
      14px;
    padding: 0 var(--space-4);
    align-items: center;
    height: var(--panel-bar-height);
    gap: var(--space-3);
    color: var(--color-muted);
    font-size: var(--font-size-small);
    border-bottom: var(--border-width) solid var(--color-border-subtle);
    background: var(--color-surface);
  }
  &__column-main {
    grid-column: 2;
  }
  &__column-rule {
    grid-column: 3;
  }
  &__column-layer {
    grid-column: 4;
  }
  &__items {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  &__item {
    border-bottom: var(--border-width) solid var(--color-border-subtle);
  }
  &__row {
    position: relative;
    display: grid;
    grid-template-columns:
      16px minmax(0, 1fr) var(--rule-column-width) var(--layer-column-width)
      14px;
    align-items: center;
    gap: var(--space-3);
    width: 100%;
    padding: var(--space-4);
    text-align: left;
    font: inherit;
    color: var(--color-text);
    border: 0;
    background: transparent;
    cursor: pointer;
    transition: background-color var(--transition-duration);
    &:hover {
      background: var(--color-surface-hover);
    }
    &--selected {
      background: var(--color-selection);
      &:hover {
        background: var(--color-selection);
      }
      &::before {
        content: '';
        position: absolute;
        top: 0;
        bottom: 0;
        left: 0;
        width: var(--selection-marker-width);
        background: var(--color-accent);
      }
    }
    &:focus-visible {
      outline-offset: -3px;
    }
  }
  &__main {
    display: grid;
    gap: var(--space-1);
    min-width: 0;
  }
  &__title {
    font-size: var(--font-size-label);
    font-weight: 500;
    line-height: 1.5;
  }
  &__source,
  &__rule {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    font-size: var(--font-size-small);
    color: var(--color-muted);
  }
  &__layer {
    font-size: var(--font-size-small);
    color: var(--color-muted);
  }
  &__chevron {
    color: var(--color-muted);
  }
  @container (max-width: 600px) {
    &__columns {
      grid-template-columns: 16px minmax(0, 1fr) var(--layer-column-width) 14px;
    }
    &__column-rule {
      display: none;
    }
    &__column-layer {
      grid-column: 3;
    }
    &__row {
      grid-template-columns: 16px minmax(0, 1fr) var(--layer-column-width) 14px;
    }
    &__rule {
      display: none;
    }
  }
  @container (max-width: 440px) {
    &__columns {
      grid-template-columns: 16px minmax(0, 1fr) 14px;
    }
    &__column-layer {
      display: none;
    }
    &__row {
      grid-template-columns: 16px minmax(0, 1fr) 14px;
    }
    &__layer {
      display: none;
    }
  }
}
</style>
