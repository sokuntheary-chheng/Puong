<script setup lang="ts">
import QRCode from 'qrcode';
import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import BearScene from '../components/BearScene.vue';
import { confirm } from '../composables/useConfirm';
import { useToast } from '../composables/useToast';
import {
  ApiError,
  changePassword,
  deleteAccount,
  disableTwoFactor,
  enableTwoFactor,
  regenerateRecoveryCodes,
  resendVerification,
  setupTwoFactor,
} from '../services/api';
import { useSessionStore } from '../stores/session';

/**
 * /account — the signed-in member's own sign-in details.
 *
 * Three things, each its own card: whether the email is confirmed, changing
 * the password, and two-step login. Everything here is a request to the API
 * and nothing is kept in the browser: not the password fields (cleared the
 * moment they are used), not the setup key (held in a variable until the
 * card is closed), not the recovery codes (shown once, then gone).
 */
const session = useSessionStore();
const router = useRouter();
const toast = useToast();
const { t, d } = useI18n();

function messageOf(reason: unknown): string {
  return reason instanceof ApiError ? reason.message : t('auth.genericError');
}

/* ---- email ------------------------------------------------------------ */

const resending = ref(false);

async function onResend(): Promise<void> {
  if (resending.value) return;
  resending.value = true;
  try {
    await resendVerification();
    toast.show('success', t('verify.linkSent'), t('verify.linkSentBody'));
  } catch (reason) {
    toast.show('error', t('verify.couldNotSend'), messageOf(reason));
  } finally {
    resending.value = false;
  }
}

/* ---- password --------------------------------------------------------- */

const current = ref('');
const next = ref('');
const again = ref('');
const showPasswords = ref(false);
const pwBusy = ref(false);
const pwError = ref<string | null>(null);

async function onChangePassword(): Promise<void> {
  if (pwBusy.value) return;
  pwError.value = null;

  if (next.value.length < 8) {
    pwError.value = t('reset.errShort');
    return;
  }
  if (next.value.length > 72) {
    pwError.value = t('reset.errLong');
    return;
  }
  if (next.value !== again.value) {
    pwError.value = t('reset.errMismatch');
    return;
  }

  pwBusy.value = true;
  try {
    await changePassword(current.value, next.value);
    current.value = '';
    next.value = '';
    again.value = '';
    toast.show('success', t('account.passwordChanged'), t('account.passwordChangedBody'));
  } catch (reason) {
    pwError.value = messageOf(reason);
  } finally {
    pwBusy.value = false;
  }
}

/* ---- two-step login ---------------------------------------------------- */

type Step = 'idle' | 'setup' | 'codes' | 'disable' | 'regen';
const step = ref<Step>('idle');
const enabled = computed(() => session.currentUser?.totpEnabledAt != null);

const seed = ref('');
const qr = ref('');
const code = ref('');
const recovery = ref<string[]>([]);
const acknowledged = ref(false);
/** True when the codes on screen replace an older set, not a first set. */
const codesAreNew = ref(false);
const copied = ref(false);
const offPassword = ref('');
const tfBusy = ref(false);
const tfError = ref<string | null>(null);

async function startSetup(): Promise<void> {
  if (tfBusy.value) return;
  tfError.value = null;
  tfBusy.value = true;
  try {
    const setup = await setupTwoFactor();
    seed.value = setup.secret;
    qr.value = await QRCode.toDataURL(setup.otpauthUri, { width: 192, margin: 1 });
    code.value = '';
    step.value = 'setup';
  } catch (reason) {
    tfError.value = messageOf(reason);
  } finally {
    tfBusy.value = false;
  }
}

async function confirmEnable(): Promise<void> {
  if (tfBusy.value) return;
  tfError.value = null;
  tfBusy.value = true;
  try {
    recovery.value = await enableTwoFactor(code.value.trim());
    codesAreNew.value = false;
    seed.value = '';
    qr.value = '';
    code.value = '';
    acknowledged.value = false;
    await session.refresh();
    step.value = 'codes';
  } catch (reason) {
    tfError.value = messageOf(reason);
  } finally {
    tfBusy.value = false;
  }
}

function finishCodes(): void {
  recovery.value = [];
  step.value = 'idle';
  if (codesAreNew.value) {
    toast.show('success', t('account.codesNewToast'), t('account.codesNewToastBody'));
  } else {
    toast.show('success', t('account.tfOnToast'), t('account.tfOnToastBody'));
  }
}

async function copyCodes(): Promise<void> {
  try {
    await navigator.clipboard.writeText(recovery.value.join('\n'));
    copied.value = true;
    setTimeout(() => (copied.value = false), 2500);
  } catch {
    /* Clipboard blocked: the codes are on screen, and Download still works. */
  }
}

function downloadCodes(): void {
  const text = `${t('account.codesFileHeader')}\n\n${recovery.value.join('\n')}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'puong-recovery-codes.txt';
  link.click();
  URL.revokeObjectURL(url);
}

function cancelSetup(): void {
  seed.value = '';
  qr.value = '';
  code.value = '';
  tfError.value = null;
  step.value = 'idle';
}

async function confirmDisable(): Promise<void> {
  if (tfBusy.value) return;
  tfError.value = null;
  tfBusy.value = true;
  try {
    await disableTwoFactor(offPassword.value, code.value.trim());
    offPassword.value = '';
    code.value = '';
    await session.refresh();
    step.value = 'idle';
    toast.show('success', t('account.tfOffToast'), t('account.tfOffToastBody'));
  } catch (reason) {
    tfError.value = messageOf(reason);
  } finally {
    tfBusy.value = false;
  }
}

async function confirmRegenerate(): Promise<void> {
  if (tfBusy.value) return;
  tfError.value = null;
  tfBusy.value = true;
  try {
    recovery.value = await regenerateRecoveryCodes(offPassword.value, code.value.trim());
    codesAreNew.value = true;
    offPassword.value = '';
    code.value = '';
    acknowledged.value = false;
    step.value = 'codes';
  } catch (reason) {
    tfError.value = messageOf(reason);
  } finally {
    tfBusy.value = false;
  }
}

function openRegenerate(): void {
  tfError.value = null;
  code.value = '';
  offPassword.value = '';
  step.value = 'regen';
}

/* ---- deleting the account ---------------------------------------------- */

const delOpen = ref(false);
const delPassword = ref('');
const delCode = ref('');
const delBusy = ref(false);
const delError = ref<string | null>(null);

function openDelete(): void {
  delError.value = null;
  delPassword.value = '';
  delCode.value = '';
  delOpen.value = true;
}

async function onDelete(): Promise<void> {
  if (delBusy.value) return;
  delError.value = null;
  /* The dialog's default button is "keep it": one stray Enter cannot do this. */
  const sure = await confirm({
    title: t('account.deleteConfirmTitle'),
    message: t('account.deleteConfirmBody'),
    confirmLabel: t('account.deleteConfirm'),
    cancelLabel: t('confirm.keepIt'),
  });
  if (!sure) return;

  delBusy.value = true;
  try {
    await deleteAccount(delPassword.value, delCode.value.trim());
    session.forget();
    toast.show('success', t('account.deletedToast'), t('account.deletedToastBody'));
    await router.replace('/login');
  } catch (reason) {
    delError.value = messageOf(reason);
  } finally {
    delBusy.value = false;
  }
}

function openDisable(): void {
  tfError.value = null;
  code.value = '';
  offPassword.value = '';
  step.value = 'disable';
}
</script>

<template>
  <section class="account">
    <header class="account__head">
      <BearScene
        pose="key"
        :size="84"
      />
      <div>
        <h1>{{ t('account.title') }}</h1>
        <p class="account__sub">
          {{ t('account.subtitle') }}
        </p>
      </div>
    </header>

    <!-- ===== profile and email ===== -->
    <section
      class="acard"
      aria-labelledby="acc-profile"
    >
      <h2 id="acc-profile">
        {{ t('account.profile') }}
      </h2>
      <dl class="acard__facts">
        <div>
          <dt>{{ t('account.name') }}</dt>
          <dd>{{ session.currentUser?.displayName }}</dd>
        </div>
        <div>
          <dt>{{ t('auth.email') }}</dt>
          <dd>
            {{ session.currentUser?.email }}
            <span
              class="badge"
              :class="session.emailVerified ? 'badge--ok' : 'badge--warn'"
            >
              {{ session.emailVerified ? t('account.confirmed') : t('account.unconfirmed') }}
            </span>
          </dd>
        </div>
      </dl>
      <button
        v-if="!session.emailVerified"
        type="button"
        class="acard__btn"
        :disabled="resending"
        @click="onResend"
      >
        {{ resending ? t('common.sending') : t('banner.sendAgain') }}
      </button>
    </section>

    <!-- ===== change password ===== -->
    <section
      class="acard"
      aria-labelledby="acc-password"
    >
      <h2 id="acc-password">
        {{ t('account.passwordTitle') }}
      </h2>
      <p class="acard__intro">
        {{ t('account.passwordIntro') }}
      </p>

      <form
        class="aform"
        novalidate
        @submit.prevent="onChangePassword"
      >
        <label for="acc-current">{{ t('account.currentPassword') }}</label>
        <input
          id="acc-current"
          v-model="current"
          :type="showPasswords ? 'text' : 'password'"
          autocomplete="current-password"
          required
          :aria-invalid="pwError !== null"
        />

        <label for="acc-new">{{ t('reset.newPassword') }}</label>
        <input
          id="acc-new"
          v-model="next"
          :type="showPasswords ? 'text' : 'password'"
          autocomplete="new-password"
          minlength="8"
          maxlength="72"
          required
          :aria-invalid="pwError !== null"
        />

        <label for="acc-again">{{ t('reset.again') }}</label>
        <input
          id="acc-again"
          v-model="again"
          :type="showPasswords ? 'text' : 'password'"
          autocomplete="new-password"
          required
          :aria-invalid="pwError !== null"
        />

        <label class="aform__check">
          <input
            v-model="showPasswords"
            type="checkbox"
          />
          {{ t('account.showPasswords') }}
        </label>

        <p
          v-if="pwError"
          class="aform__error"
          role="alert"
        >
          {{ pwError }}
        </p>

        <button
          type="submit"
          class="acard__btn acard__btn--primary"
          :disabled="pwBusy"
        >
          {{ pwBusy ? t('common.saving') : t('account.passwordSubmit') }}
        </button>
      </form>
    </section>

    <!-- ===== two-step login ===== -->
    <section
      class="acard acard--bear"
      aria-labelledby="acc-2fa"
    >
      <BearScene
        class="acard__bear"
        pose="lock"
        :size="88"
      />
      <h2 id="acc-2fa">
        {{ t('account.tfTitle') }}
        <span
          class="badge"
          :class="enabled ? 'badge--ok' : 'badge--off'"
        >
          {{ enabled ? t('account.tfOn') : t('account.tfOff') }}
        </span>
      </h2>

      <!-- idle: off -->
      <template v-if="step === 'idle' && !enabled">
        <p class="acard__intro">
          {{ t('account.tfIntro') }}
        </p>
        <p
          v-if="tfError"
          class="aform__error"
          role="alert"
        >
          {{ tfError }}
        </p>
        <button
          type="button"
          class="acard__btn acard__btn--primary"
          :disabled="tfBusy"
          @click="startSetup"
        >
          {{ tfBusy ? t('common.working') : t('account.tfSetup') }}
        </button>
      </template>

      <!-- idle: on -->
      <template v-else-if="step === 'idle' && enabled">
        <p class="acard__intro">
          {{
            t('account.tfSince', {
              date: session.currentUser?.totpEnabledAt
                ? d(new Date(session.currentUser.totpEnabledAt), 'short')
                : '',
            })
          }}
        </p>
        <div class="aform__row">
          <button
            type="button"
            class="acard__btn"
            @click="openRegenerate"
          >
            {{ t('account.tfRegen') }}
          </button>
          <button
            type="button"
            class="acard__btn"
            @click="openDisable"
          >
            {{ t('account.tfTurnOff') }}
          </button>
        </div>
      </template>

      <!-- new recovery codes -->
      <template v-else-if="step === 'regen'">
        <p class="acard__intro">
          {{ t('account.tfRegenIntro') }}
        </p>
        <form
          class="aform"
          novalidate
          @submit.prevent="confirmRegenerate"
        >
          <label for="acc-regen-password">{{ t('auth.password') }}</label>
          <input
            id="acc-regen-password"
            v-model="offPassword"
            type="password"
            autocomplete="current-password"
            required
            :aria-invalid="tfError !== null"
          />
          <label for="acc-regen-code">{{ t('auth.codeLabel') }}</label>
          <input
            id="acc-regen-code"
            v-model="code"
            type="text"
            autocomplete="one-time-code"
            placeholder="123456"
            maxlength="20"
            required
            :aria-invalid="tfError !== null"
          />
          <p
            v-if="tfError"
            class="aform__error"
            role="alert"
          >
            {{ tfError }}
          </p>
          <div class="aform__row">
            <button
              type="submit"
              class="acard__btn acard__btn--primary"
              :disabled="tfBusy"
            >
              {{ tfBusy ? t('common.working') : t('account.tfRegenConfirm') }}
            </button>
            <button
              type="button"
              class="acard__btn"
              @click="step = 'idle'"
            >
              {{ t('common.cancel') }}
            </button>
          </div>
        </form>
      </template>

      <!-- setting up -->
      <template v-else-if="step === 'setup'">
        <p class="acard__intro">
          {{ t('account.tfScan') }}
        </p>
        <div class="tf">
          <img
            v-if="qr"
            class="tf__qr"
            :src="qr"
            :alt="t('account.tfQrAlt')"
            width="192"
            height="192"
          />
          <div class="tf__side">
            <p class="tf__help">
              {{ t('account.tfCantScan') }}
            </p>
            <code class="tf__key">{{ seed }}</code>
          </div>
        </div>

        <form
          class="aform"
          novalidate
          @submit.prevent="confirmEnable"
        >
          <label for="acc-code">{{ t('account.tfEnterCode') }}</label>
          <input
            id="acc-code"
            v-model="code"
            type="text"
            inputmode="numeric"
            autocomplete="one-time-code"
            placeholder="123456"
            maxlength="7"
            required
            :aria-invalid="tfError !== null"
          />
          <p
            v-if="tfError"
            class="aform__error"
            role="alert"
          >
            {{ tfError }}
          </p>
          <div class="aform__row">
            <button
              type="submit"
              class="acard__btn acard__btn--primary"
              :disabled="tfBusy"
            >
              {{ tfBusy ? t('common.working') : t('account.tfConfirm') }}
            </button>
            <button
              type="button"
              class="acard__btn"
              @click="cancelSetup"
            >
              {{ t('common.cancel') }}
            </button>
          </div>
        </form>
      </template>

      <!-- recovery codes, shown once -->
      <template v-else-if="step === 'codes'">
        <h3 class="codes__title">
          {{ t('account.codesTitle') }}
        </h3>
        <p class="acard__intro">
          {{ t('account.codesHelp') }}
        </p>
        <ul
          class="codes"
          :aria-label="t('account.codesTitle')"
        >
          <li
            v-for="item in recovery"
            :key="item"
          >
            <code>{{ item }}</code>
          </li>
        </ul>
        <div class="aform__row">
          <button
            type="button"
            class="acard__btn"
            @click="copyCodes"
          >
            {{ copied ? t('account.copied') : t('account.copy') }}
          </button>
          <button
            type="button"
            class="acard__btn"
            @click="downloadCodes"
          >
            {{ t('account.download') }}
          </button>
        </div>
        <label class="aform__check">
          <input
            v-model="acknowledged"
            type="checkbox"
          />
          {{ t('account.codesAck') }}
        </label>
        <button
          type="button"
          class="acard__btn acard__btn--primary"
          :disabled="!acknowledged"
          @click="finishCodes"
        >
          {{ t('common.done') }}
        </button>
      </template>

      <!-- turning it off -->
      <template v-else-if="step === 'disable'">
        <p class="acard__intro">
          {{ t('account.tfOffIntro') }}
        </p>
        <form
          class="aform"
          novalidate
          @submit.prevent="confirmDisable"
        >
          <label for="acc-off-password">{{ t('auth.password') }}</label>
          <input
            id="acc-off-password"
            v-model="offPassword"
            type="password"
            autocomplete="current-password"
            required
            :aria-invalid="tfError !== null"
          />
          <label for="acc-off-code">{{ t('auth.codeLabel') }}</label>
          <input
            id="acc-off-code"
            v-model="code"
            type="text"
            autocomplete="one-time-code"
            placeholder="123456"
            maxlength="20"
            required
            :aria-invalid="tfError !== null"
          />
          <p
            v-if="tfError"
            class="aform__error"
            role="alert"
          >
            {{ tfError }}
          </p>
          <div class="aform__row">
            <button
              type="submit"
              class="acard__btn acard__btn--danger"
              :disabled="tfBusy"
            >
              {{ tfBusy ? t('common.working') : t('account.tfOffConfirm') }}
            </button>
            <button
              type="button"
              class="acard__btn"
              @click="step = 'idle'"
            >
              {{ t('common.cancel') }}
            </button>
          </div>
        </form>
      </template>
    </section>

    <!-- ===== delete the account ===== -->
    <section
      class="acard acard--danger"
      aria-labelledby="acc-delete"
    >
      <h2 id="acc-delete">
        {{ t('account.deleteTitle') }}
      </h2>
      <p class="acard__intro">
        {{ t('account.deleteIntro') }}
      </p>
      <p class="acard__intro">
        {{ t('account.deleteOwned') }}
      </p>
      <button
        v-if="!delOpen"
        type="button"
        class="acard__btn acard__btn--danger"
        @click="openDelete"
      >
        {{ t('account.deleteOpen') }}
      </button>
      <form
        v-else
        class="aform"
        novalidate
        @submit.prevent="onDelete"
      >
        <label for="acc-del-password">{{ t('auth.password') }}</label>
        <input
          id="acc-del-password"
          v-model="delPassword"
          type="password"
          autocomplete="current-password"
          required
          :aria-invalid="delError !== null"
        />
        <template v-if="enabled">
          <label for="acc-del-code">{{ t('auth.codeLabel') }}</label>
          <input
            id="acc-del-code"
            v-model="delCode"
            type="text"
            autocomplete="one-time-code"
            placeholder="123456"
            maxlength="20"
            required
            :aria-invalid="delError !== null"
          />
        </template>
        <p
          v-if="delError"
          class="aform__error"
          role="alert"
        >
          {{ delError }}
        </p>
        <div class="aform__row">
          <button
            type="submit"
            class="acard__btn acard__btn--danger"
            :disabled="delBusy || delPassword === ''"
          >
            {{ delBusy ? t('common.working') : t('account.deleteConfirm') }}
          </button>
          <button
            type="button"
            class="acard__btn"
            @click="delOpen = false"
          >
            {{ t('common.cancel') }}
          </button>
        </div>
      </form>
    </section>
  </section>
</template>

<style scoped>
.account {
  display: grid;
  gap: 1.1rem;
  max-width: 44rem;
  margin: 0 auto;
}

.account__head {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.account__sub {
  color: var(--text-muted);
}

.acard {
  position: relative;
  padding: 1.2rem 1.3rem 1.3rem;
  border: var(--hairline) solid var(--border);
  border-radius: 16px;
  background: var(--surface);
  box-shadow: var(--shadow);
}

.acard--danger {
  border-color: color-mix(in srgb, var(--danger) 45%, var(--border));
}

.acard--bear {
  padding-right: 7.5rem;
}

@media (max-width: 560px) {
  .acard--bear {
    padding-right: 1.3rem;
    padding-top: 5.2rem;
  }
}

.acard__bear {
  position: absolute;
  top: 0.6rem;
  right: 0.9rem;
}

.acard h2 {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
  margin: 0 0 0.4rem;
  font-size: 1.1rem;
}

.acard__intro {
  margin-bottom: 0.8rem;
  color: var(--text-muted);
  font-size: 0.95rem;
}

.acard__facts {
  display: grid;
  gap: 0.6rem;
  margin: 0.3rem 0 0.8rem;
}

.acard__facts dt {
  font-size: 0.8rem;
  color: var(--text-muted);
}

.acard__facts dd {
  margin: 0;
  font-weight: 600;
}

.acard__btn {
  padding: 0 1.1rem;
  border-radius: 10px;
}

.acard__btn--primary {
  border-color: var(--primary);
  background: var(--primary);
  color: var(--surface);
}

.acard__btn--danger {
  border-color: var(--danger);
  background: var(--danger);
  color: var(--surface);
}

.badge {
  padding: 0.1rem 0.6rem;
  border-radius: 999px;
  font-size: 0.75rem;
  font-weight: 700;
}

.badge--ok {
  background: color-mix(in srgb, var(--success) 22%, transparent);
  color: var(--success);
}

.badge--warn {
  background: color-mix(in srgb, #f0c24a 30%, transparent);
  color: var(--text);
}

.badge--off {
  background: var(--primary-soft);
  color: var(--text-muted);
}

.aform {
  display: grid;
  gap: 0.35rem;
  max-width: 24rem;
}

.aform label {
  margin-top: 0.6rem;
  font-size: 0.9rem;
  font-weight: 600;
}

.aform input[type='text'],
.aform input[type='password'] {
  width: 100%;
}

.aform__check {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 400;
}

.aform__error {
  margin-top: 0.6rem;
  padding: 0.5rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-card);
  font-size: 0.9rem;
}

.aform__row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.6rem;
  margin-top: 0.7rem;
}

.acard form > .acard__btn,
.aform > .acard__btn {
  justify-self: start;
  margin-top: 0.7rem;
}

.tf {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1.2rem;
  margin-bottom: 0.6rem;
}

/* A QR code must stay black on white to be read, in dark mode too. */
.tf__qr {
  padding: 0.4rem;
  border-radius: 10px;
  background: #fff;
}

.tf__side {
  display: grid;
  gap: 0.4rem;
  min-width: 0;
}

.tf__help {
  font-size: 0.85rem;
  color: var(--text-muted);
}

.tf__key {
  display: block;
  padding: 0.5rem 0.7rem;
  word-break: break-all;
  font-size: 0.95rem;
  letter-spacing: 0.08em;
}

.codes__title {
  margin: 0 0 0.3rem;
  font-size: 1rem;
}

.codes {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.4rem 1rem;
  max-width: 22rem;
  margin: 0.5rem 0 0.8rem;
  padding: 0.8rem 1rem;
  border: var(--hairline) dashed var(--border);
  border-radius: 12px;
  list-style: none;
}

.codes code {
  font-size: 1rem;
  background: none;
}

@media (max-width: 640px) {
  .account__head :deep(img) {
    display: none;
  }
}
</style>
