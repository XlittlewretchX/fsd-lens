import { createApp } from 'vue';
import App from './App.vue';
import { router } from './router';
import '@fontsource-variable/inter';
import '@fontsource-variable/jetbrains-mono';
import './styles/index.scss';

createApp(App).use(router).mount('#app');
