<template>
  <div class="shell">
    <a class="shell__skip" href="#main">Перейти к содержимому</a>
    <header class="shell__header">
      <RouterLink class="shell__brand" :to="{ name: 'home' }">
        <span class="shell__mark"><Layers :size="17" aria-hidden="true" /></span>
        FSD Inspector
      </RouterLink>
    </header>
    <main id="main" class="shell__main" tabindex="-1"><RouterView /></main>
  </div>
</template>

<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
import { Layers } from '@lucide/vue';
</script>

<style scoped lang="scss">
.shell {
  min-height: 100dvh;
  &__header {
    height: var(--app-header-height);
    display: flex;
    align-items: center;
    padding: 0 var(--space-6);
    border-bottom: var(--border-width) solid var(--color-border-subtle);
    background: var(--color-background);
  }
  &__brand {
    display: inline-flex;
    align-items: center;
    gap: var(--space-3);
    font-size: var(--font-size-base);
    font-weight: 600;
    color: var(--color-text);
    text-decoration: none;
    letter-spacing: -0.02em;
  }
  &__mark {
    display: grid;
    place-items: center;
    width: var(--brand-size);
    height: var(--brand-size);
    border-radius: var(--radius-medium);
    background: var(--color-selection);
    color: var(--color-accent);
  }
  &__main {
    outline: none;
  }
  &__skip {
    position: absolute;
    z-index: 3;
    top: var(--space-2);
    left: var(--space-2);
    transform: translateY(-200%);
    padding: var(--space-2);
    background: var(--color-surface);
    &:focus {
      transform: translateY(0);
    }
  }
}
</style>
