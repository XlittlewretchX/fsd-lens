<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
</script>

<template>
  <a class="skip-link" href="#main">Перейти к содержимому</a>
  <header class="app-header">
    <RouterLink class="brand" :to="{ name: 'home' }">FSD Inspector</RouterLink>
    <span class="app-label">Feature-Sliced Design</span>
  </header>
  <main id="main" tabindex="-1">
    <RouterView />
  </main>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-6) clamp(1.5rem, 5vw, 4rem);
  border-bottom: 1px solid var(--color-border);
}

.brand {
  color: var(--color-text);
  font-size: 1.125rem;
  font-weight: 650;
  text-decoration: none;
}

.app-label {
  color: var(--color-muted);
  font-size: 0.75rem;
}

main {
  max-width: 70rem;
  margin-inline: auto;
  padding: clamp(2rem, 8vw, 6rem) var(--space-6);
}

.skip-link {
  position: absolute;
  top: var(--space-4);
  left: var(--space-4);
  transform: translateY(-200%);
  padding: var(--space-4);
  background: var(--color-surface);
}

.skip-link:focus {
  transform: translateY(0);
}

@media (max-width: 30rem) {
  .app-label {
    display: none;
  }
}
</style>
