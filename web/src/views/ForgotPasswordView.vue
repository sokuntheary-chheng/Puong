<script setup lang="ts">
import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import AuthLayout from '../components/AuthLayout.vue';
import { ApiError, forgotPassword } from '../services/api';

/**
 * /forgot-password — ask for a reset link by email.
 *
 * What it must never do is say whether the address has an account: the API
 * answers 202 either way, and this screen's wording is the same either way
 * too ("if there is an account…"). A form that confirmed "no such account"
 * would be a free way to find out who is registered.
 */
const { t } = useI18n();
const email = ref('');
const busy = ref(false);
const sentTo = ref<string | null>(null);
const error = ref<string | null>(null);

async function onSubmit(): Promise<void> {
  if (busy.value) return;
  error.value = null;

  const address = email.value.trim();
  if (address === '' || !address.includes('@')) {
    error.value = t('forgot.emailErr');
    return;
  }

  busy.value = true;
  try {
    await forgotPassword(address);
    sentTo.value = address;
  } catch (reason) {
    error.value = reason instanceof ApiError ? reason.message : t('auth.genericError');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthLayout
    :pose="sentTo === null ? 'key' : 'mail'"
    :line="sentTo === null ? t('forgot.heroLine') : t('forgot.sentHeroLine')"
    :sub="sentTo === null ? t('forgot.heroSub') : t('forgot.sentHeroSub')"
  >
    <template v-if="sentTo === null">
      <h1>{{ t('forgot.title') }}</h1>
      <p class="authx-card__intro">
        {{ t('forgot.intro') }}
      </p>

      <form
        class="authx-form"
        novalidate
        @submit.prevent="onSubmit"
      >
        <label for="forgot-email">{{ t('auth.email') }}</label>
        <input
          id="forgot-email"
          v-model="email"
          type="email"
          name="email"
          autocomplete="username"
          placeholder="you@example.com"
          required
          :aria-invalid="error !== null"
        />

        <button
          type="submit"
          class="authx-submit"
          :disabled="busy"
        >
          {{ busy ? t('common.sending') : t('forgot.send') }}
        </button>
      </form>

      <p
        v-if="error"
        class="authx-error"
        role="alert"
      >
        {{ error }}
      </p>

      <p class="authx-note">
        {{ t('forgot.remembered') }} <RouterLink to="/login">
          {{ t('auth.backToLogin') }}
        </RouterLink>
      </p>
    </template>

    <template v-else>
      <h1>{{ t('forgot.sentTitle') }}</h1>
      <p
        class="authx-card__intro"
        role="status"
      >
        {{ t('forgot.sentBody', { email: sentTo }) }}
      </p>
      <p class="authx-note">
        {{ t('forgot.wrongAddress') }} <button
          type="button"
          class="authx-linkbtn"
          @click="sentTo = null"
        >
          {{ t('forgot.tryAnother') }}
        </button>
      </p>
      <p class="authx-note">
        <RouterLink to="/login">
          {{ t('auth.backToLogin') }}
        </RouterLink>
      </p>
    </template>
  </AuthLayout>
</template>
