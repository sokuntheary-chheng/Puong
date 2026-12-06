<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import AuthLayout from '../components/AuthLayout.vue';
import { ApiError, resetPassword } from '../services/api';

/**
 * /reset-password?token=… — choose a new password from the emailed link.
 *
 * The token is read once and then **removed from the address bar**
 * (`router.replace`): a URL that carries a credential should not sit in the
 * history, be copied from the bar by mistake, or be sent on as a referrer
 * to anything this page links to. It lives in a variable for as long as the
 * page is open.
 */
const { t } = useI18n();
const route = useRoute();
const router = useRouter();

const token = ref('');
const password = ref('');
const confirm = ref('');
const showPassword = ref(false);
const busy = ref(false);
const error = ref<string | null>(null);

onMounted(() => {
  const value = route.query.token;
  token.value = typeof value === 'string' ? value : '';
  void router.replace({ name: 'reset-password', query: {} });
});

const hasToken = computed(() => token.value !== '');

function problem(): string | null {
  if (password.value.length < 8) return t('reset.errShort');
  if (password.value.length > 72) return t('reset.errLong');
  if (password.value !== confirm.value) return t('reset.errMismatch');
  return null;
}

async function onSubmit(): Promise<void> {
  if (busy.value) return;
  error.value = problem();
  if (error.value !== null) return;

  busy.value = true;
  try {
    await resetPassword(token.value, password.value);
    await router.replace({ name: 'login', query: { reset: '1' } });
  } catch (reason) {
    error.value = reason instanceof ApiError ? reason.message : t('auth.genericError');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <AuthLayout
    :pose="hasToken ? 'key' : 'search'"
    :line="hasToken ? t('reset.heroLine') : t('reset.heroBad')"
    :sub="hasToken ? t('reset.heroSub') : ''"
  >
    <template v-if="hasToken">
      <h1>{{ t('reset.title') }}</h1>
      <p class="authx-card__intro">
        {{ t('reset.intro') }}
      </p>

      <form
        class="authx-form"
        novalidate
        @submit.prevent="onSubmit"
      >
        <label for="reset-password">{{ t('reset.newPassword') }}</label>
        <div class="authx-pw">
          <input
            id="reset-password"
            v-model="password"
            :type="showPassword ? 'text' : 'password'"
            name="password"
            autocomplete="new-password"
            minlength="8"
            maxlength="72"
            required
            :aria-invalid="error !== null"
          />
          <button
            type="button"
            class="authx-peek"
            :aria-pressed="showPassword"
            :aria-label="showPassword ? t('common.hidePassword') : t('common.showPassword')"
            @click="showPassword = !showPassword"
          >
            {{ showPassword ? t('common.hide') : t('common.show') }}
          </button>
        </div>

        <label for="reset-confirm">{{ t('reset.again') }}</label>
        <input
          id="reset-confirm"
          v-model="confirm"
          :type="showPassword ? 'text' : 'password'"
          name="confirm"
          autocomplete="new-password"
          required
          :aria-invalid="error !== null"
        />

        <button
          type="submit"
          class="authx-submit"
          :disabled="busy"
        >
          {{ busy ? t('common.saving') : t('reset.save') }}
        </button>
      </form>

      <p
        v-if="error"
        class="authx-error"
        role="alert"
      >
        {{ error }}
      </p>
    </template>

    <template v-else>
      <h1>{{ t('reset.invalidTitle') }}</h1>
      <p class="authx-card__intro">
        {{ t('reset.invalidBody') }}
      </p>
      <RouterLink
        class="authx-submit authx-cta"
        to="/forgot-password"
      >
        {{ t('reset.newLink') }}
      </RouterLink>
    </template>
  </AuthLayout>
</template>
