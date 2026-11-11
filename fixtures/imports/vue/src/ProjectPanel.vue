<script lang="ts">
export { defaultLabel } from './labels';
</script>

<script setup lang="ts">
import PanelTitle from './PanelTitle.vue';
import type { PanelLabel } from './labels';

const label: PanelLabel = { text: 'Project overview' };
const loadDefaultLabel = () => import('./labels');
</script>

<template>
  <PanelTitle :text="label.text" />
  <button type="button" @click="loadDefaultLabel">Load default label</button>
</template>
