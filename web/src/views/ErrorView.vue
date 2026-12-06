<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import StatusPage from '../components/StatusPage.vue';

/**
 * The page a screen that could not be loaded at all falls back to — most
 * often a script that failed to download (a dropped connection, or a new
 * version deployed while this tab was open). The router sends people here
 * from `router.onError`; the fix is nearly always "try again", so that is
 * the button.
 */
const { t } = useI18n();

function reload(): void {
  window.location.assign('/');
}
</script>

<template>
  <StatusPage
    :code="t('status.errorCode')"
    :title="t('status.errorTitle')"
    :message="t('status.errorBody')"
  >
    <button
      type="button"
      @click="reload"
    >
      {{ t('common.tryAgain') }}
    </button>
    <RouterLink
      class="is-quiet"
      to="/"
    >
      {{ t('common.backToTrees') }}
    </RouterLink>
  </StatusPage>
</template>
