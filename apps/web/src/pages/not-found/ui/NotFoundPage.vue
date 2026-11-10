<script setup lang="ts">
import { RouterLink } from 'vue-router';
</script>

<template>
  <section aria-labelledby="not-found-title">
    <h1 id="not-found-title">Страница не найдена</h1>
    <p>Проверьте адрес или вернитесь на главную страницу.</p>
    <RouterLink :to="{ name: 'home' }">На главную</RouterLink>
  </section>
</template>
