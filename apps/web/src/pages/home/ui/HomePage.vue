<script setup lang="ts">
const methodologyUrl = 'https://fsd.how/ru/';
</script>

<template>
  <section aria-labelledby="home-title">
    <h1 id="home-title">FSD Inspector</h1>
    <p>Рабочее пространство для проектов на основе Feature-Sliced Design.</p>
    <p class="notice">Подключение проектов и анализ пока недоступны.</p>
    <a :href="methodologyUrl" target="_blank" rel="noopener noreferrer">
      Документация Feature-Sliced Design ↗
    </a>
  </section>
</template>

<style scoped>
.notice {
  color: var(--color-muted);
}
</style>
