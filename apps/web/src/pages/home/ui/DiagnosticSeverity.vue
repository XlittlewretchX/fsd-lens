<template>
  <span class="severity" :class="`severity--${severity}`">
    <component :is="icons[severity]" :size="15" :stroke-width="1.7" aria-hidden="true" />
    <span v-if="!compact">{{ severityLabels[severity] }}</span>
    <span v-else class="severity__accessible">{{ severityLabels[severity] }}</span>
  </span>
</template>

<script setup lang="ts">
import { CircleAlert, TriangleAlert, Info } from '@lucide/vue';
import type { Diagnostic } from '@fsd/core/contracts';
import { severityLabels } from '../config/report-labels';

defineProps<{ severity: Diagnostic['severity']; compact?: boolean }>();
const icons = { error: CircleAlert, warning: TriangleAlert, info: Info };
</script>

<style scoped lang="scss">
.severity {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  font-size: var(--font-size-small);
  white-space: nowrap;
  &--error {
    color: var(--color-error);
  }
  &--warning {
    color: var(--color-warning);
  }
  &--info {
    color: var(--color-info);
  }
  &__accessible {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }
}
</style>
