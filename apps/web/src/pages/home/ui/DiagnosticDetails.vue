<template>
  <aside class="inspector" aria-labelledby="details-title">
    <header class="inspector__bar">
      <PanelRight :size="16" aria-hidden="true" />
      <h2 id="details-title" class="inspector__heading">Подробности</h2>
    </header>
    <div v-if="diagnostic" class="inspector__body">
      <div class="inspector__identity">
        <DiagnosticSeverity :severity="diagnostic.severity" /><code class="inspector__rule">{{
          diagnostic.ruleId
        }}</code>
      </div>
      <h3 class="inspector__title">{{ diagnostic.title }}</h3>
      <p class="inspector__message">{{ diagnostic.message }}</p>
      <SourcePreview :diagnostic-id="diagnostic.id" />

      <section
        v-if="diagnostic.targetLayer && diagnostic.layer !== 'unclassified'"
        class="inspector__section"
        aria-label="Направление зависимости"
      >
        <h4 class="inspector__label">Направление импорта</h4>
        <div class="inspector__flow">
          <code class="inspector__layer">{{ diagnostic.layer }}</code
          ><ArrowRight :size="16" aria-hidden="true" /><code class="inspector__layer">{{
            diagnostic.targetLayer
          }}</code>
        </div>
        <p v-if="diagnostic.ruleId === 'layer-direction'" class="inspector__restriction">
          <CircleSlash :size="13" aria-hidden="true" />Недопустимое направление
        </p>
      </section>

      <section class="inspector__section" aria-label="Расположение нарушения">
        <h4 class="inspector__label">Расположение</h4>
        <dl class="inspector__properties">
          <div class="inspector__property">
            <dt>Источник</dt>
            <dd>
              <FileCode class="inspector__file-icon" :size="14" aria-hidden="true" /><code>{{
                diagnostic.source
              }}</code>
            </dd>
          </div>
          <div class="inspector__property">
            <dt>Позиция</dt>
            <dd>Строка {{ diagnostic.line }} · столбец {{ diagnostic.column }}</dd>
          </div>
          <div class="inspector__property">
            <dt>Слой</dt>
            <dd>{{ layerLabels[diagnostic.layer] }}</dd>
          </div>
          <div class="inspector__property">
            <dt>Цель</dt>
            <dd>
              <code v-if="diagnostic.target">{{ diagnostic.target }}</code
              ><span v-else>Цель не определена</span>
            </dd>
          </div>
          <div class="inspector__property">
            <dt>Импорт</dt>
            <dd>
              <code>{{ diagnostic.specifier }}</code>
            </dd>
          </div>
        </dl>
      </section>

      <section class="inspector__section" aria-label="Объяснение правила">
        <h4 class="inspector__label">Объяснение правила</h4>
        <p class="inspector__explanation">{{ diagnostic.description }}</p>
      </section>
    </div>
    <div v-else class="inspector__empty">
      <MousePointer2 :size="24" :stroke-width="1.3" aria-hidden="true" />
      <p class="inspector__empty-title">Выберите диагностику</p>
      <span class="inspector__empty-text"
        >Здесь появятся причина нарушения и подробности зависимости.</span
      >
    </div>
  </aside>
</template>

<script setup lang="ts">
import { ArrowRight, CircleSlash, FileCode, MousePointer2, PanelRight } from '@lucide/vue';
import type { ReportDiagnostic } from '../model/use-report';
import { layerLabels } from '../config/report-labels';
import DiagnosticSeverity from './DiagnosticSeverity.vue';
import SourcePreview from './SourcePreview.vue';
defineProps<{ diagnostic: ReportDiagnostic | null }>();
</script>

<style scoped lang="scss">
.inspector {
  min-width: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  background: var(--color-inspector);
  &__bar {
    position: sticky;
    top: 0;
    z-index: 1;
    background: var(--color-inspector);
    display: flex;
    align-items: center;
    gap: var(--space-2);
    height: var(--panel-bar-height);
    padding: 0 var(--space-5);
    color: var(--color-muted);
    border-bottom: var(--border-width) solid var(--color-border-subtle);
  }
  &__heading {
    font-size: var(--font-size-small);
    font-weight: 500;
    margin: 0;
  }
  &__body {
    padding: var(--space-5);
  }
  &__identity {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-3);
    margin-bottom: var(--space-4);
  }
  &__rule {
    font-size: var(--font-size-small);
    color: var(--color-muted);
  }
  &__title {
    font-size: var(--font-size-detail-title);
    font-weight: 600;
    letter-spacing: -0.02em;
    line-height: 1.4;
    margin: 0 0 var(--space-3);
  }
  &__message {
    font-size: var(--font-size-label);
    color: var(--color-muted);
    line-height: 1.7;
    margin: 0;
    overflow-wrap: anywhere;
  }
  &__section {
    margin-top: var(--space-5);
    padding-top: var(--space-4);
    border-top: var(--border-width) solid var(--color-border-subtle);
  }
  &__label {
    font-size: var(--font-size-small);
    color: var(--color-muted);
    font-weight: 500;
    margin: 0 0 var(--space-3);
  }
  &__flow {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    color: var(--color-muted);
  }
  &__layer {
    font-size: var(--font-size-label);
    color: var(--color-text);
    border: var(--border-width) solid var(--color-border);
    background: var(--color-surface-raised);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-small);
  }
  &__restriction {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--color-error);
    font-size: var(--font-size-small);
    margin: var(--space-3) 0 0;
  }
  &__properties {
    display: grid;
    gap: var(--space-3);
    margin: 0;
  }
  &__property {
    display: grid;
    grid-template-columns: 76px minmax(0, 1fr);
    align-items: baseline;
    gap: var(--space-3);
    font-size: var(--font-size-small);
    dt {
      color: var(--color-muted);
    }
    dd {
      display: flex;
      align-items: baseline;
      gap: var(--space-2);
      margin: 0;
      min-width: 0;
      overflow-wrap: anywhere;
    }
  }
  &__file-icon {
    flex-shrink: 0;
    align-self: start;
    margin-top: 2px;
    color: var(--color-muted);
  }

  &__explanation {
    color: var(--color-muted);
    font-size: var(--font-size-label);
    line-height: 1.7;
    margin: 0;
  }
  &__empty {
    display: grid;
    justify-items: center;
    text-align: center;
    padding: var(--space-10) var(--space-6);
    color: var(--color-muted);
  }
  &__empty-title {
    margin: var(--space-4) 0 var(--space-2);
    font-weight: 500;
    color: var(--color-text);
  }
  &__empty-text {
    font-size: var(--font-size-small);
    max-width: 26ch;
  }
  @media (max-width: 800px) {
    & {
      overflow: visible;
      border-left: 0;
      border-top: var(--border-width) solid var(--color-border);
    }
  }
}
</style>
