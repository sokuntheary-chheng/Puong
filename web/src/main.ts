import { createApp } from 'vue';
import { createPinia } from 'pinia';
import './style.css';
import App from './App.vue';
import { initTheme } from './composables/useTheme';
import { i18n } from './i18n';
import router from './router';

/* Before mount, so the first paint is already the right colours. */
initTheme();

createApp(App).use(createPinia()).use(router).use(i18n).mount('#app');
