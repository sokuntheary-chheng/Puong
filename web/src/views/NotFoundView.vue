<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import StatusPage from '../components/StatusPage.vue';

/**
 * Any address the router does not know.
 *
 * It used to bounce silently to "/", which hides a mistyped link — the page
 * you landed on is not the page you asked for, and nothing says so. A
 * sentence and a way home is kinder than a redirect.
 */
const { t } = useI18n();
</script>

<template>
  <StatusPage
    code="404"
    pose="search"
    :title="t('status.notFoundTitle')"
    :message="t('status.notFoundBody')"
  >
    <RouterLink to="/">
      {{ t('common.backToTrees') }}
    </RouterLink>
  </StatusPage>
</template>
