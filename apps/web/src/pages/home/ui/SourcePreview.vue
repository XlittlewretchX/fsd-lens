<template>
  <section class="source" aria-labelledby="source-title" :aria-busy="loading">
    <header class="source__header">
      <h4 id="source-title" class="source__title">Исходный код</h4>
      <span v-if="snippet" class="source__range"
        >{{ snippet.startLine }}–{{ snippet.endLine }}</span
      >
    </header>
    <p v-if="loading" class="source__state" role="status">Загружаем фрагмент…</p>
    <div v-else-if="failure !== null" class="source__state" role="alert">
      <p class="source__message">{{ sourceErrorMessages[failure] ?? sourceErrorFallback }}</p>
      <button class="source__retry" type="button" @click="load(diagnosticId)">
        Повторить загрузку кода
      </button>
    </div>
    <template v-else-if="snippet">
      <div class="source__code" role="region" aria-label="Фрагмент исходного кода" tabindex="0">
        <ol class="source__lines" :start="snippet.startLine">
          <li
            v-for="(line, index) in snippet.lines"
            :key="index"
            class="source__line"
            :class="{ 'source__line--active': snippet.startLine + index === snippet.line }"
            :aria-current="snippet.startLine + index === snippet.line ? 'location' : undefined"
          >
            <span class="source__number" aria-hidden="true">{{ snippet.startLine + index }}</span
            ><code class="source__text">{{ line || ' ' }}</code>
          </li>
        </ol>
      </div>
      <p class="source__hint">
        Выделена строка {{ snippet.line }} · столбец {{ snippet.column }}. Содержимое файла на
        момент загрузки.
      </p>
      <div class="source__editor">
        <label class="source__editor-label" for="source-editor"
          >Редактор<span class="source__choice"
            ><select id="source-editor" v-model="editor" class="source__select">
              <option v-for="(label, value) in editorOptions" :key="value" :value="value">
                {{ label }}
              </option></select
            ><ChevronDown :size="14" aria-hidden="true" /></span
        ></label>
        <a v-if="editorUrl" class="source__open" :href="editorUrl"
          >Открыть в редакторе<ArrowUpRight :size="14" aria-hidden="true"
        /></a>
        <button
          v-else-if="linkFailed"
          type="button"
          class="source__retry"
          @click="prepareLink(diagnosticId, editor)"
        >
          Повторить загрузку ссылки
        </button>
        <button v-else class="source__open" type="button" disabled>
          {{ linkLoading ? 'Готовим ссылку…' : 'Ссылка недоступна' }}
        </button>
      </div>
    </template>
  </section>
</template>

<script setup lang="ts">
import { onUnmounted, ref, watch } from 'vue';
import { ArrowUpRight, ChevronDown } from '@lucide/vue';
import { editorIds, type EditorId } from '@fsd/core/contracts';
import { useSource } from '../model/use-source';
import {
  editorOptions,
  editorPreferenceKey,
  sourceErrorMessages,
  sourceErrorFallback,
} from '../config/source-preview';

const props = defineProps<{ diagnosticId: string }>();
function initialEditor(): EditorId {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(editorPreferenceKey) ?? 'null');
    return editorIds.find((value) => value === saved) ?? 'vscode';
  } catch {
    return 'vscode';
  }
}
const editor = ref<EditorId>(initialEditor());
const { snippet, loading, failure, editorUrl, linkLoading, linkFailed, load, prepareLink, cancel } =
  useSource();
watch(
  () => props.diagnosticId,
  (id) => {
    void load(id);
    void prepareLink(id, editor.value);
  },
  { immediate: true },
);
watch(editor, (value) => {
  try {
    localStorage.setItem(editorPreferenceKey, JSON.stringify(value));
  } catch {
    /* The preference still works for this session. */
  }
  void prepareLink(props.diagnosticId, value);
});
onUnmounted(cancel);
</script>

<style scoped lang="scss">
.source {
  margin-top: var(--space-5);
  &__header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: var(--space-2);
  }
  &__title {
    margin: 0;
    font-size: var(--font-size-small);
    font-weight: 500;
    color: var(--color-muted);
  }
  &__range {
    font-size: var(--font-size-small);
    color: var(--color-muted);
    font-variant-numeric: tabular-nums;
  }
  &__code {
    overflow: auto;
    max-height: var(--source-max-height);
    background: var(--color-background);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-medium);
  }
  &__lines {
    list-style: none;
    padding: var(--space-2) 0;
    margin: 0;
    min-width: 100%;
    width: max-content;
  }
  &__line {
    display: flex;
    position: relative;
    font-size: var(--font-size-small);
    line-height: 1.8;
    &--active {
      background: var(--color-selection);
      &::before {
        content: '';
        position: absolute;
        inset: 0 auto 0 0;
        width: var(--selection-marker-width);
        background: var(--color-accent);
      }
    }
  }
  &__number {
    width: var(--line-number-width);
    flex-shrink: 0;
    text-align: right;
    padding-right: var(--space-3);
    font-family: var(--font-mono);
    color: var(--color-muted);
    user-select: none;
  }
  &__text {
    white-space: pre;
    tab-size: 2;
    padding-right: var(--space-4);
  }
  &__hint {
    color: var(--color-muted);
    font-size: var(--font-size-small);
    line-height: 1.5;
    margin: var(--space-2) 0 var(--space-3);
  }
  &__editor {
    display: flex;
    align-items: end;
    flex-wrap: wrap;
    gap: var(--space-2);
  }
  &__editor-label {
    display: grid;
    gap: var(--space-1);
    font-size: var(--font-size-small);
    color: var(--color-muted);
  }
  &__select,
  &__open,
  &__retry {
    font: inherit;
    font-size: var(--font-size-small);
    box-sizing: border-box;
    height: var(--control-height);
    line-height: var(--line-height-base);
    border-radius: var(--radius-medium);
    border: var(--border-width) solid var(--color-border);
    color: var(--color-text);
    background: var(--color-surface-raised);
    padding: 0 var(--space-2);
  }
  &__choice {
    position: relative;
    display: flex;
    > svg {
      position: absolute;
      right: var(--space-2);
      top: 50%;
      transform: translateY(-50%);
      pointer-events: none;
    }
  }
  &__select {
    appearance: none;
    width: 100%;
    padding-right: var(--space-8);
  }
  &__open {
    display: inline-flex;
    gap: var(--space-1);
    align-items: center;
    justify-content: center;
    text-decoration: none;
    &:disabled {
      color: var(--color-muted);
    }
  }
  &__retry {
    cursor: pointer;
  }
  &__select:hover,
  &__open:not(:disabled):hover,
  &__retry:hover {
    border-color: var(--color-accent);
  }
  &__state {
    color: var(--color-muted);
    font-size: var(--font-size-label);
    padding: var(--space-3);
    border: var(--border-width) solid var(--color-border);
    border-radius: var(--radius-medium);
    margin: 0;
  }
  &__message {
    margin: 0 0 var(--space-2);
  }
}
</style>
