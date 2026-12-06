<script setup lang="ts">
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRoute, useRouter } from 'vue-router';
import bearMoon from '../assets/bear-moon.png';
import bearHello from '../assets/bears/hello.png';
import bearLock from '../assets/bears/lock.png';
import bearNight from '../assets/bears/moon-night.png';
import { ApiError } from '../services/api';
import { useTheme } from '../composables/useTheme';
import { useToast } from '../composables/useToast';
import { useSessionStore } from '../stores/session';

/**
 * /login — the only public screen in the application, and the only way in.
 *
 * Three things happen here and nowhere else in the browser: an account is
 * created, a session is started, and — for an account that has two-step
 * login on — the second step is answered. All end the same way: the API sets
 * an `httpOnly`, `SameSite=Strict` cookie and answers with the account, and
 * then the router puts you back where you were going (`?next=`), because
 * arriving at a login form is a detour, not a destination.
 *
 * The password is sent once, over the wire, and is never stored by this
 * page: there is nothing in `localStorage`, nothing in a Vuex/Pinia field
 * that outlives the tab, and no token to read. The challenge that carries an
 * account from "password right" to "code right" lives in a variable of this
 * component and nowhere else. That is the storage choice MILESTONES.md
 * defends.
 */
const session = useSessionStore();
const route = useRoute();
const router = useRouter();
const toast = useToast();
const { t, locale } = useI18n();

/* The seeded-password hint is for the demo; `VITE_DEMO=false` hides it. */
const showDemo = import.meta.env.VITE_DEMO !== 'false';
const { isDark } = useTheme();

/** Arriving from a finished password reset (`?reset=1`). */
const justReset = computed(() => route.query.reset === '1');

const mode = ref<'login' | 'register'>('login');
const email = ref('');
const password = ref('');
const displayName = ref('');

/** The server's answer, or null while everything is fine. */
const error = ref<string | null>(null);
const busy = ref(false);
/** The eye on the password field: show what was typed, on request. */
const showPassword = ref(false);

/** Set once the password was right but a code is still needed. */
const challenge = ref<string | null>(null);
const code = ref('');
const useRecovery = ref(false);

const isRegister = computed(() => mode.value === 'register');

/** Switching modes keeps what has been typed — an email is an email. */
function switchMode(next: 'login' | 'register'): void {
  mode.value = next;
  error.value = null;
}

/**
 * Where to go once signed in: the page that sent us here, or the front
 * door. Same rule as the router guard — a path inside this app only.
 */
function destination(): string {
  const next = route.query.next;
  if (typeof next !== 'string') return '/';
  if (!next.startsWith('/') || next.startsWith('//')) return '/';
  return next;
}

function messageOf(reason: unknown): string {
  return reason instanceof ApiError ? reason.message : t('auth.genericError');
}

async function onSubmit(): Promise<void> {
  if (busy.value) return;
  error.value = null;
  busy.value = true;

  try {
    if (isRegister.value) {
      const address = email.value.trim();
      await session.register({
        email: address,
        displayName: displayName.value.trim(),
        password: password.value,
        locale: locale.value === 'km' ? 'km' : 'en',
      });
      toast.show(
        'celebrate',
        t('toast.welcome.title'),
        t('toast.welcome.text', { email: address }),
      );
    } else {
      const result = await session.login({
        email: email.value.trim(),
        password: password.value,
      });
      if ('twoFactorRequired' in result) {
        /* Right password, but no session yet: ask for the second step. */
        challenge.value = result.challenge;
        code.value = '';
        useRecovery.value = false;
        return;
      }
    }
    await router.replace(destination());
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    busy.value = false;
  }
}

async function onVerify(): Promise<void> {
  if (busy.value || challenge.value === null) return;
  error.value = null;
  busy.value = true;

  try {
    await session.completeTwoFactor(challenge.value, code.value.trim());
    password.value = '';
    await router.replace(destination());
  } catch (reason) {
    error.value = messageOf(reason);
  } finally {
    busy.value = false;
  }
}

/** Abandon the second step and start again from the password. */
function backToPassword(): void {
  challenge.value = null;
  code.value = '';
  password.value = '';
  error.value = null;
}
</script>

<template>
  <section class="auth-page">
    <div class="auth-hero">
      <!-- Registering: the bear waves hello. Signing in: it sleeps — on the
           flat moon by day, on the starry one when the page is dark. -->
      <img
        v-if="challenge !== null"
        class="auth-hero__bear auth-hero__hello"
        :src="bearLock"
        alt=""
        width="320"
        height="375"
      />
      <img
        v-else-if="isRegister"
        class="auth-hero__bear auth-hero__hello"
        :src="bearHello"
        alt=""
        width="400"
        height="433"
      />
      <img
        v-else-if="isDark"
        class="auth-hero__bear auth-hero__night"
        :src="bearNight"
        alt=""
        width="433"
        height="433"
      />
      <img
        v-else
        class="auth-hero__bear"
        :src="bearMoon"
        alt=""
        width="433"
        height="433"
      />
      <p class="auth-hero__line">
        {{ t('auth.heroLine') }}
      </p>
      <p class="auth-hero__sub">
        {{ t('auth.heroSub') }}
      </p>
    </div>

    <div class="auth-card">
      <!-- ============ the second step ============ -->
      <template v-if="challenge !== null">
        <h1>{{ t('auth.stepTitle') }}</h1>
        <p class="auth__intro">
          {{ useRecovery ? t('auth.recoveryHint') : t('auth.stepIntro') }}
        </p>

        <form
          class="auth"
          novalidate
          @submit.prevent="onVerify"
        >
          <label for="login-code">{{
            useRecovery ? t('auth.recoveryLabel') : t('auth.codeLabel')
          }}</label>
          <input
            id="login-code"
            v-model="code"
            type="text"
            name="code"
            :inputmode="useRecovery ? 'text' : 'numeric'"
            autocomplete="one-time-code"
            :placeholder="useRecovery ? 'abcde-fghij' : '123456'"
            :maxlength="useRecovery ? 20 : 7"
            required
            autofocus
            :aria-invalid="error !== null"
          />

          <button
            type="submit"
            class="auth__submit"
            :disabled="busy"
          >
            {{ busy ? t('common.working') : t('auth.verify') }}
          </button>
        </form>

        <p
          v-if="error"
          class="auth__error"
          role="alert"
        >
          {{ error }}
        </p>

        <p class="auth__note">
          <button
            type="button"
            class="auth__linkbtn"
            @click="useRecovery = !useRecovery"
          >
            {{ useRecovery ? t('auth.useCode') : t('auth.useRecovery') }}
          </button>
        </p>
        <p class="auth__note">
          <button
            type="button"
            class="auth__linkbtn"
            @click="backToPassword"
          >
            {{ t('auth.backToLogin') }}
          </button>
        </p>
      </template>

      <!-- ============ the password step ============ -->
      <template v-else>
        <h1>{{ isRegister ? t('auth.registerTitle') : t('auth.loginTitle') }}</h1>
        <p class="auth__intro">
          {{ isRegister ? t('auth.introRegister') : showDemo ? t('auth.introLogin') : t('auth.introLoginPlain') }}
        </p>

        <p
          v-if="justReset"
          class="auth__reset"
          role="status"
        >
          {{ t('auth.resetDone') }}
        </p>

        <div
          class="auth__modes"
          role="group"
          :aria-label="t('auth.modesLabel')"
        >
          <button
            type="button"
            :class="{ 'is-on': !isRegister }"
            :aria-pressed="!isRegister"
            @click="switchMode('login')"
          >
            {{ t('auth.loginTab') }}
          </button>
          <button
            type="button"
            :class="{ 'is-on': isRegister }"
            :aria-pressed="isRegister"
            @click="switchMode('register')"
          >
            {{ t('auth.registerTab') }}
          </button>
        </div>

        <form
          class="auth"
          novalidate
          @submit.prevent="onSubmit"
        >
          <label
            v-if="isRegister"
            for="register-name"
          >{{ t('auth.displayName') }}</label>
          <input
            v-if="isRegister"
            id="register-name"
            v-model="displayName"
            type="text"
            name="displayName"
            autocomplete="name"
            maxlength="80"
            :placeholder="t('auth.displayNamePh')"
            required
          />

          <label for="login-email">{{ t('auth.email') }}</label>
          <input
            id="login-email"
            v-model="email"
            type="email"
            name="email"
            autocomplete="username"
            placeholder="you@example.com"
            required
          />

          <label for="login-password">{{ t('auth.password') }}</label>
          <div class="auth__pw">
            <input
              id="login-password"
              v-model="password"
              :type="showPassword ? 'text' : 'password'"
              name="password"
              :autocomplete="isRegister ? 'new-password' : 'current-password'"
              minlength="8"
              :placeholder="isRegister ? t('auth.passwordPhNew') : t('auth.passwordPh')"
              required
            />
            <button
              type="button"
              class="auth__peek"
              :aria-pressed="showPassword"
              :aria-label="showPassword ? t('common.hidePassword') : t('common.showPassword')"
              @click="showPassword = !showPassword"
            >
              {{ showPassword ? t('common.hide') : t('common.show') }}
            </button>
          </div>

          <RouterLink
            v-if="!isRegister"
            class="auth__forgot"
            to="/forgot-password"
          >
            {{ t('auth.forgot') }}
          </RouterLink>

          <button
            type="submit"
            class="auth__submit"
            :disabled="busy"
          >
            {{ busy ? t('common.working') : isRegister ? t('auth.submitRegister') : t('auth.submitLogin') }}
          </button>
        </form>

        <p
          v-if="error"
          class="auth__error"
          role="alert"
        >
          {{ error }}
        </p>

        <p
          v-if="session.error && !error"
          class="auth__note"
          role="status"
        >
          {{ session.error }}
        </p>

        <p class="auth__note">
          {{ isRegister ? t('auth.noteRegister') : t('auth.noteLogin') }}
        </p>

        <i18n-t
          v-if="isRegister"
          keypath="auth.agree"
          tag="p"
          class="auth__note auth__agree"
        >
          <template #terms>
            <RouterLink to="/terms">
              {{ t('common.terms') }}
            </RouterLink>
          </template>
          <template #privacy>
            <RouterLink to="/privacy">
              {{ t('common.privacy') }}
            </RouterLink>
          </template>
        </i18n-t>
      </template>
    </div>
  </section>
</template>

<style scoped>
/* Two columns on a desktop — the bear on the left, the form on the right —
   and one on a phone, where the bear shrinks to a header above the card. */
.auth-page {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 27rem);
  gap: clamp(1.5rem, 5vw, 4rem);
  align-items: center;
  min-height: min(70vh, 40rem);
}

.auth-hero {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.5rem;
}

.auth-hero__bear {
  width: min(100%, 26rem);
  height: auto;
  animation: auth-float 6s ease-in-out infinite;
}

.auth-hero__hello {
  width: min(100%, 22rem);
}

.auth-hero__night {
  border-radius: 32px;
  box-shadow: 0 0 70px -12px rgb(255 226 140 / 28%);
}

.auth-hero__line {
  font-size: clamp(1.25rem, 1.05rem + 1vw, 1.75rem);
  font-weight: 700;
  line-height: 1.25;
}

.auth-hero__sub {
  max-width: 28rem;
  color: var(--text-muted);
}

@keyframes auth-float {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-8px);
  }
}

.auth-card {
  padding: 1.6rem 1.6rem 1.4rem;
  border: var(--hairline) solid var(--border);
  border-radius: 18px;
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  backdrop-filter: blur(6px);
}

.auth__intro {
  margin-bottom: 1rem;
  font-size: 0.95rem;
  color: var(--text-muted);
}

.auth__linkbtn {
  min-height: 0;
  padding: 0;
  border: none;
  background: none;
  color: var(--primary);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
}

.auth__agree a {
  text-decoration: underline;
}

.auth__reset {
  margin-bottom: 0.75rem;
  padding: 0.55rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--success);
  border-radius: var(--radius-card);
  background: var(--surface);
  font-size: 0.9rem;
}

.auth__forgot {
  justify-self: end;
  margin-top: 0.35rem;
  font-size: 0.85rem;
}

.auth__modes {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.25rem;
  margin-bottom: 0.25rem;
  padding: 0.25rem;
  border-radius: 12px;
  background: var(--primary-soft);
}

.auth__modes button {
  padding: 0.3rem 0.6rem;
  border: none;
  border-radius: 9px;
  background: none;
  font: inherit;
  font-size: 0.9rem;
  color: var(--text-muted);
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.auth__modes button.is-on {
  background: var(--surface);
  color: var(--primary);
  font-weight: 700;
  box-shadow: 0 1px 3px rgb(61 74 40 / 14%);
}

.auth {
  display: grid;
  gap: 0.35rem;
}

.auth label {
  margin-top: 0.75rem;
  font-size: 0.9rem;
  font-weight: 600;
}

.auth input {
  width: 100%;
}

.auth__pw {
  position: relative;
}

.auth__pw input {
  padding-right: 4.4rem;
}

.auth__peek {
  position: absolute;
  top: 50%;
  right: 0.35rem;
  transform: translateY(-50%);
  min-height: 0;
  padding: 0.25rem 0.6rem;
  border: none;
  background: none;
  font-size: 0.82rem;
  color: var(--primary);
}

.auth__peek:hover:not(:disabled) {
  text-decoration: underline;
}

.auth__submit {
  margin-top: 1.1rem;
  min-height: 44px;
  border-radius: 12px;
  font-size: 1rem;
}

.auth__submit:disabled {
  opacity: 0.6;
  cursor: wait;
}

/* The one message that must be impossible to miss: it is why the form did
   not work. `role="alert"` in the template, danger treatment here. */
.auth__error {
  margin-top: 1rem;
  padding: 0.55rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-card);
  background: var(--surface);
  font-size: 0.9rem;
}

.auth__note {
  margin-top: 1rem;
  font-size: 0.88rem;
  color: var(--text-muted);
}

@media (max-width: 820px) {
  .auth-page {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }

  .auth-hero__bear {
    width: min(55%, 12rem);
  }

  .auth-hero__sub {
    display: none;
  }

  .auth-card {
    padding: 1.25rem 1.1rem 1.1rem;
  }
}
</style>
