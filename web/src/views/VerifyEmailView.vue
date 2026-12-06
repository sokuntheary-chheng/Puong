<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import AuthLayout from '../components/AuthLayout.vue';
import { useToast } from '../composables/useToast';
import { ApiError, resendVerification, verifyEmail } from '../services/api';
import { useSessionStore } from '../stores/session';

/**
 * /verify-email?token=… — what the link in the confirmation email opens.
 *
 * It spends the token on arrival (like the reset page, the token is moved
 * out of the address bar first) and says what happened. This route is open
 * to everybody: the person may be signed in, signed out, or on their phone
 * with a different browser from the one they registered in.
 */
const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const session = useSessionStore();
const toast = useToast();

const state = ref<'checking' | 'done' | 'failed'>('checking');
const message = ref('');
const resending = ref(false);

onMounted(async () => {
  const value = route.query.token;
  const token = typeof value === 'string' ? value : '';
  void router.replace({ name: 'verify-email', query: {} });

  if (token === '') {
    state.value = 'failed';
    message.value = t('verify.missingCode');
    return;
  }

  try {
    await verifyEmail(token);
    await session.restore();
    await session.refresh();
    state.value = 'done';
  } catch (reason) {
    state.value = 'failed';
    message.value = reason instanceof ApiError ? reason.message : t('auth.genericError');
  }
});

async function onResend(): Promise<void> {
  if (resending.value) return;
  resending.value = true;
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
    resending.value = false;
  }
}
</script>

<template>
  <AuthLayout
    :pose="state === 'done' ? 'celebrate' : state === 'failed' ? 'search' : 'mail'"
    :line="
      state === 'done'
        ? t('verify.doneLine')
        : state === 'failed'
          ? t('verify.failedLine')
          : t('verify.checkingLine')
    "
  >
    <template v-if="state === 'checking'">
      <h1>{{ t('verify.oneMoment') }}</h1>
      <p
        class="authx-card__intro"
        role="status"
      >
        {{ t('verify.confirming') }}
      </p>
    </template>

    <template v-else-if="state === 'done'">
      <h1>{{ t('verify.doneTitle') }}</h1>
      <p
        class="authx-card__intro"
        role="status"
      >
        {{ t('verify.doneBody') }}
      </p>
      <RouterLink
        class="authx-submit authx-cta"
        :to="session.isSignedIn ? '/' : '/login'"
      >
        {{ session.isSignedIn ? t('verify.goTrees') : t('common.logIn') }}
      </RouterLink>
    </template>

    <template v-else>
      <h1>{{ t('reset.invalidTitle') }}</h1>
      <p
        class="authx-error"
        role="alert"
      >
        {{ message }}
      </p>
      <button
        v-if="session.isSignedIn"
        type="button"
        class="authx-submit"
        :disabled="resending"
        @click="onResend"
      >
        {{ resending ? t('common.sending') : t('reset.newLink') }}
      </button>
      <RouterLink
        v-else
        class="authx-submit authx-cta"
        to="/login"
      >
        {{ t('verify.loginToRequest') }}
      </RouterLink>
    </template>
  </AuthLayout>
</template>
