<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import { useToast } from '../composables/useToast';
import { ApiError, resendVerification } from '../services/api';
import { useSessionStore } from '../stores/session';

/**
 * A slim reminder under the header while the address is unconfirmed.
 *
 * Shown, never enforced: nothing in the app is blocked on it. It can be
 * dismissed for the visit, and it is not drawn on the confirmation page
 * itself (which is already about exactly this).
 */
const { t } = useI18n();
const session = useSessionStore();
const route = useRoute();
const toast = useToast();

const dismissed = ref(false);
const sending = ref(false);

const visible = computed(
  () =>
    session.isSignedIn &&
    !session.emailVerified &&
    !dismissed.value &&
    route.name !== 'verify-email',
);

async function onResend(): Promise<void> {
  if (sending.value) return;
  sending.value = true;
  try {
    await resendVerification();
    toast.show('success', t('verify.linkSent'), t('verify.linkSentBody'));
  } catch (reason) {
    toast.show(
      'error',
      t('verify.couldNotSend'),
      reason instanceof ApiError ? reason.message : t('verify.tryLater'),
    );
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <aside
    v-if="visible"
    class="vbanner"
    :aria-label="t('banner.label')"
  >
    <i18n-t
      keypath="banner.text"
      tag="span"
      class="vbanner__text"
    >
      <template #email>
        <strong>{{ session.currentUser?.email }}</strong>
      </template>
    </i18n-t>
    <span class="vbanner__actions">
      <button
        type="button"
        class="vbanner__send"
        :disabled="sending"
        @click="onResend"
      >
        {{ sending ? t('common.sending') : t('banner.sendAgain') }}
      </button>
      <button
        type="button"
        class="vbanner__close"
        :aria-label="t('common.dismiss')"
        @click="dismissed = true"
      >
        ×
      </button>
    </span>
  </aside>
</template>

<style scoped>
.vbanner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.4rem 1rem;
  padding: 0.5rem 1.5rem;
  border-bottom: var(--hairline) solid var(--border);
  background: var(--primary-soft);
  font-size: 0.9rem;
  text-align: center;
}

.vbanner__actions {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

.vbanner__send {
  min-height: 32px;
  padding: 0 0.85rem;
  font-size: 0.85rem;
}

.vbanner__close {
  min-height: 0;
  padding: 0 0.4rem;
  border: none;
  background: none;
  font-size: 1.3rem;
  line-height: 1;
  color: var(--text-muted);
}
</style>
