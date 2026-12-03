<template>
  <section class="report" aria-labelledby="report-title" :aria-busy="loading">
    <header class="report__heading">
      <div class="report__breadcrumb">
        <ScanLine :size="15" aria-hidden="true" /><span>Анализ проекта</span
        ><ChevronRight :size="12" aria-hidden="true" /><span class="report__current">Отчёт</span>
      </div>
      <div class="report__intro">
        <div>
          <h1 id="report-title" class="report__title">Отчёт об архитектуре</h1>
          <p class="report__subtitle">Зависимости проекта и нарушения архитектурных правил</p>
        </div>
        <div v-if="report" class="report__actions" aria-label="Действия с отчётом">
          <button
            type="button"
            class="report__action report__action--primary"
            :disabled="rerunning"
            :aria-busy="rerunning"
            @click="rerun"
          >
            <RotateCcw :size="14" :class="{ report__spinner: rerunning }" aria-hidden="true" />
            {{ rerunning ? 'Анализируем…' : 'Повторить анализ' }}
          </button>
          <button
            type="button"
            class="report__action"
            :disabled="rerunning"
            title="Скачать полный отчёт без учёта фильтров"
            @click="downloadJson"
          >
            <Download :size="14" aria-hidden="true" />Скачать JSON
          </button>
        </div>
      </div>
      <p v-if="rerunFailed" class="report__notice report__notice--error" role="alert">
        Не удалось повторить анализ. Проверьте локальный сервер и доступ к проекту. Показан
        последний успешный отчёт.
      </p>
      <p v-else-if="revision > 0 && !rerunning" class="report__notice" role="status">
        Отчёт обновлён.
      </p>
    </header>

    <div v-if="loading" role="status" class="report__state">
      <LoaderCircle class="report__spinner" :size="22" aria-hidden="true" />
      <h2 class="report__state-title">Загружаем отчёт…</h2>
      <p class="report__state-text">Получаем результат локального анализа.</p>
    </div>
    <div v-else-if="failed" role="alert" class="report__state">
      <CircleAlert class="report__error-icon" :size="24" aria-hidden="true" />
      <h2 class="report__state-title">Не удалось загрузить отчёт</h2>
      <p class="report__state-text">
        Проверьте, что локальный сервер анализа запущен, и повторите загрузку.
      </p>
      <button class="report__retry" type="button" @click="load">Повторить загрузку</button>
    </div>

    <template v-else-if="report">
      <div class="report__summary">
        <ReportSummary
          :files="report.graph.nodes.length"
          :edges="report.graph.edges.length"
          :total="report.diagnostics.length"
          :counts="counts"
        />
      </div>
      <section class="report__diagnostics" aria-labelledby="diagnostics-title">
        <header class="report__section-heading">
          <h2 id="diagnostics-title" class="report__section-title">Нарушения и замечания</h2>
          <span class="report__total">{{ report.diagnostics.length }}</span>
        </header>
        <div v-if="report.diagnostics.length === 0" class="report__state">
          <CircleCheck class="report__success-icon" :size="28" aria-hidden="true" />
          <h3 class="report__state-title">Нарушений по включённым правилам не найдено.</h3>
          <p class="report__state-text">В отчёте нет диагностик для выбранных исходников.</p>
        </div>
        <template v-else>
          <form class="report__toolbar" aria-label="Фильтры диагностик" @submit.prevent>
            <span class="report__filter-label"
              ><ListFilter :size="15" aria-hidden="true" />Фильтры</span
            >
            <label class="report__filter" for="report-rule"
              ><span class="report__accessible">Правило</span
              ><select
                id="report-rule"
                v-model="filters.rule"
                class="report__select"
                :class="{ 'report__select--active': filters.rule }"
              >
                <option value="">Все правила</option>
                <option v-for="rule in rules" :key="rule" :value="rule">{{ rule }}</option>
              </select></label
            >
            <label class="report__filter" for="report-layer"
              ><span class="report__accessible">Слой источника</span
              ><select
                id="report-layer"
                v-model="filters.layer"
                class="report__select"
                :class="{ 'report__select--active': filters.layer }"
              >
                <option value="">Все слои</option>
                <option v-for="(label, layer) in layerLabels" :key="layer" :value="layer">
                  {{ label }}
                </option>
              </select></label
            >
            <label class="report__filter" for="report-severity"
              ><span class="report__accessible">Серьёзность</span
              ><select
                id="report-severity"
                v-model="filters.severity"
                class="report__select"
                :class="{ 'report__select--active': filters.severity }"
              >
                <option value="">Все уровни</option>
                <option
                  v-for="(label, severity) in severityLabels"
                  :key="severity"
                  :value="severity"
                >
                  {{ label }}
                </option>
              </select></label
            >
            <button
              type="button"
              class="report__reset"
              :disabled="!hasFilters"
              @click="resetFilters"
            >
              <RotateCcw :size="13" aria-hidden="true" />Сбросить фильтры
            </button>
            <span role="status" class="report__matches"
              >Показано {{ visible.length }} из {{ report.diagnostics.length }}</span
            >
          </form>
          <div
            ref="panes"
            class="report__panes"
            :class="{ 'report__panes--resizing': drag !== null }"
            :style="{ '--inspector-size': `${inspectorWidth}px` }"
          >
            <div class="report__list-pane">
              <div v-if="visible.length === 0" class="report__state">
                <ListFilter :size="24" aria-hidden="true" />
                <h3 class="report__state-title">Нет диагностик по выбранным фильтрам.</h3>
                <p class="report__state-text">Измените условия или сбросьте фильтры.</p>
                <button class="report__reset" type="button" @click="resetFilters">
                  Сбросить фильтры
                </button>
              </div>
              <DiagnosticList
                v-else
                :diagnostics="visible"
                :selected-id="selected?.id"
                @select="selectedId = $event"
              />
            </div>
            <div
              class="report__splitter"
              role="separator"
              tabindex="0"
              aria-orientation="vertical"
              aria-labelledby="details-title"
              aria-controls="diagnostic-details"
              :aria-valuemin="inspectorMinWidth"
              :aria-valuemax="inspectorMaxWidth"
              :aria-valuenow="Math.round(inspectorWidth)"
              :aria-valuetext="`${Math.round(inspectorWidth)} пикселей`"
              title="Перетащите границу или используйте ← и →. Двойной щелчок сбрасывает ширину."
              @pointerdown="startResize"
              @pointermove="resizeInspector"
              @pointerup="stopResize"
              @pointercancel="stopResize"
              @lostpointercapture="drag = null"
              @keydown="resizeWithKeyboard"
              @dblclick="setInspectorWidth(inspectorDefaultWidth)"
            />
            <DiagnosticDetails id="diagnostic-details" :key="revision" :diagnostic="selected" />
          </div>
        </template>
      </section>
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref, watch } from 'vue';
import {
  ScanLine,
  ChevronRight,
  CircleAlert,
  CircleCheck,
  ListFilter,
  RotateCcw,
  LoaderCircle,
  Download,
} from '@lucide/vue';
import { layerLabels, severityLabels, reportDownloadFilename } from '../config/report-labels';
import { useReport, type ReportFilters } from '../model/use-report';
import DiagnosticDetails from './DiagnosticDetails.vue';
import DiagnosticList from './DiagnosticList.vue';
import ReportSummary from './ReportSummary.vue';

const filters = reactive<ReportFilters>({ rule: '', layer: '', severity: '' });
const {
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
} = useReport(filters);
let downloadUrl: string | null = null;
function clearDownload() {
  if (downloadUrl) URL.revokeObjectURL(downloadUrl);
  downloadUrl = null;
}
function downloadJson() {
  if (rerunning.value) return;
  const json = reportJson();
  if (json === null) return;
  downloadUrl ??= URL.createObjectURL(new Blob([json], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = downloadUrl;
  link.download = reportDownloadFilename;
  document.body.append(link);
  link.click();
  link.remove();
}
watch(report, clearDownload);
const selectedId = ref<string | null>(null);
const selected = computed(
  () => visible.value.find(({ id }) => id === selectedId.value) ?? visible.value[0] ?? null,
);
const hasFilters = computed(() => Boolean(filters.rule || filters.layer || filters.severity));
const inspectorDefaultWidth = 380;
const inspectorMinWidth = 300;
const panes = ref<HTMLElement | null>(null);
const preferredInspectorWidth = ref(inspectorDefaultWidth);
const inspectorMaxWidth = ref(inspectorDefaultWidth);
const inspectorWidth = computed(() =>
  Math.min(preferredInspectorWidth.value, inspectorMaxWidth.value),
);
const drag = ref<{ pointerId: number; x: number; width: number } | null>(null);
function setInspectorWidth(width: number) {
  preferredInspectorWidth.value = Math.max(
    inspectorMinWidth,
    Math.min(inspectorMaxWidth.value, width),
  );
}
watch(panes, (element, _, onCleanup) => {
  if (!element) return;
  const measure = () => {
    inspectorMaxWidth.value = Math.max(inspectorMinWidth, element.clientWidth - 328);
  };
  measure();
  const observer = new ResizeObserver(measure);
  observer.observe(element);
  onCleanup(() => observer.disconnect());
});
function startResize(event: PointerEvent) {
  if (event.button !== 0 || !event.isPrimary) return;
  event.preventDefault();
  const handle = event.currentTarget as HTMLElement;
  handle.focus();
  handle.setPointerCapture(event.pointerId);
  drag.value = { pointerId: event.pointerId, x: event.clientX, width: inspectorWidth.value };
}
function resizeInspector(event: PointerEvent) {
  if (drag.value?.pointerId !== event.pointerId) return;
  setInspectorWidth(drag.value.width + drag.value.x - event.clientX);
}
function stopResize(event: PointerEvent) {
  if (drag.value?.pointerId !== event.pointerId) return;
  drag.value = null;
  (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
}
function resizeWithKeyboard(event: KeyboardEvent) {
  const step = event.shiftKey ? 80 : 24;
  switch (event.key) {
    case 'ArrowLeft':
      setInspectorWidth(inspectorWidth.value + step);
      break;
    case 'ArrowRight':
      setInspectorWidth(inspectorWidth.value - step);
      break;
    case 'Home':
      setInspectorWidth(inspectorMinWidth);
      break;
    case 'End':
      setInspectorWidth(inspectorMaxWidth.value);
      break;
    default:
      return;
  }
  event.preventDefault();
}
function resetFilters() {
  filters.rule = '';
  filters.layer = '';
  filters.severity = '';
}
onMounted(load);
onUnmounted(() => {
  cancel();
  clearDownload();
});
</script>

<style scoped lang="scss">
.report {
  padding: var(--space-8) var(--workspace-gutter) var(--space-6);
  &__heading {
    margin-bottom: var(--space-6);
  }
  &__intro {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: var(--space-4);
  }
  &__actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  &__action {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    height: var(--control-height);
    padding: 0 var(--space-3);
    font: inherit;
    font-size: var(--font-size-small);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-medium);
    background: var(--color-surface-raised);
    color: var(--color-text);
    cursor: pointer;
    &:not(:disabled):hover {
      background: var(--color-surface-hover);
    }
    &--primary {
      background: var(--color-button);
      color: var(--color-button-text);
      border-color: transparent;
      &:not(:disabled):hover {
        background: var(--color-button-hover);
      }
    }
    &:disabled {
      opacity: 0.6;
      cursor: default;
    }
  }
  &__notice {
    margin: var(--space-3) 0 0;
    font-size: var(--font-size-small);
    color: var(--color-muted);
    &--error {
      color: var(--color-error);
    }
  }
  &__breadcrumb {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-muted);
    font-size: var(--font-size-small);
    margin-bottom: var(--space-4);
  }
  &__current {
    color: var(--color-text);
  }
  &__title {
    margin: 0 0 var(--space-2);
    font-size: var(--font-size-heading);
    font-weight: 600;
    letter-spacing: -0.035em;
    line-height: 1.25;
  }
  &__subtitle {
    color: var(--color-muted);
    font-size: var(--font-size-label);
    margin: 0;
  }
  &__summary {
    margin-bottom: var(--space-8);
  }
  &__diagnostics {
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-large);
    overflow: clip;
    background: var(--color-surface);
  }
  &__section-heading {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-4) var(--space-5);
    border-bottom: var(--border-width) solid var(--color-border-subtle);
  }
  &__section-title {
    margin: 0;
    font-size: var(--font-size-base);
    font-weight: 600;
  }
  &__total {
    font-size: var(--font-size-small);
    color: var(--color-muted);
    padding: 0 var(--space-2);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-small);
    font-variant-numeric: tabular-nums;
  }
  &__toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-3) var(--space-5);
    border-bottom: var(--border-width) solid var(--color-border);
  }
  &__filter-label {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    margin-right: var(--space-2);
    color: var(--color-muted);
    font-size: var(--font-size-small);
  }
  &__filter {
    min-width: 0;
  }
  &__select,
  &__reset,
  &__retry {
    font: inherit;
    font-size: var(--font-size-small);
    min-height: var(--control-height);
    border-radius: var(--radius-medium);
    padding: 0 var(--space-3);
    border: var(--border-width) solid var(--color-border);
    background: var(--color-surface-raised);
    color: var(--color-text);
  }
  &__select {
    max-width: var(--filter-max-width);
    cursor: pointer;
    &--active {
      color: var(--color-accent);
      border-color: var(--color-accent);
      background: var(--color-selection);
    }
  }
  &__reset {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: var(--space-2);
    background: transparent;
    border-color: transparent;
    cursor: pointer;
    color: var(--color-muted);
    &:disabled {
      opacity: 0.45;
      cursor: default;
    }
  }
  &__reset:not(:disabled):hover,
  &__select:hover {
    background: var(--color-surface-hover);
    color: var(--color-text);
  }
  &__retry {
    background: var(--color-button);
    color: var(--color-button-text);
    cursor: pointer;
    border-color: transparent;
    &:hover {
      background: var(--color-button-hover);
    }
  }
  &__matches {
    margin-left: auto;
    font-size: var(--font-size-small);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  &__panes {
    display: grid;
    grid-template-columns: minmax(0, 1fr) var(--splitter-width) var(--inspector-size);
    height: max(var(--workspace-min-height), calc(100dvh - var(--workspace-chrome-height)));
    &--resizing {
      cursor: col-resize;
      user-select: none;
    }
  }
  &__list-pane {
    container-type: inline-size;
    overflow: auto;
    overscroll-behavior: contain;
    min-width: 0;
  }
  &__splitter {
    position: relative;
    cursor: col-resize;
    touch-action: none;
    background: var(--color-inspector);
    &::before {
      content: '';
      position: absolute;
      inset: 0;
      width: var(--border-width);
      margin: auto;
      background: var(--color-border);
    }
    &::after {
      content: '';
      position: absolute;
      inset: 0;
      height: var(--space-8);
      width: var(--selection-marker-width);
      margin: auto;
      border-radius: var(--radius-small);
      background: var(--color-muted);
    }
    &:hover::before,
    &:focus-visible::before,
    .report__panes--resizing &::before {
      width: var(--selection-marker-width);
      background: var(--color-accent);
    }
    &:focus-visible {
      outline-offset: calc(-1 * var(--focus-width));
    }
  }
  &__state {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    text-align: center;
    min-height: var(--empty-state-height);
    padding: var(--space-8);
    color: var(--color-muted);
  }
  &__state-title {
    color: var(--color-text);
    font-size: var(--font-size-base);
    font-weight: 500;
    margin: var(--space-4) 0 var(--space-2);
  }
  &__state-text {
    font-size: var(--font-size-label);
    max-width: 48ch;
    margin: 0 0 var(--space-4);
  }
  &__accessible {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
  &__success-icon {
    color: var(--color-success);
  }
  &__error-icon {
    color: var(--color-error);
  }
  &__spinner {
    animation: report-spin 1s linear infinite;
  }
  @media (max-width: 800px) {
    &__splitter {
      display: none;
    }
    &__panes {
      grid-template-columns: minmax(0, 1fr);
      height: auto;
    }
    & {
      padding: var(--space-6) var(--space-4);
    }
    &__matches {
      width: 100%;
      margin-top: var(--space-1);
    }
  }
  @media (prefers-reduced-motion: reduce) {
    &__success-icon {
      color: var(--color-success);
    }
    &__error-icon {
      color: var(--color-error);
    }
    &__spinner {
      animation: none;
    }
  }
}
@keyframes report-spin {
  to {
    transform: rotate(360deg);
  }
}
</style>
