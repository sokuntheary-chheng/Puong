<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useConfirm } from '../composables/useConfirm';
import BearScene from './BearScene.vue';

/**
 * Draws the question `confirm()` asks — once, in the shell.
 *
 * A native `<dialog>` opened with `showModal()`: the rest of the page goes
 * inert, Tab stays inside, Esc cancels, and focus returns to the button that
 * opened it. "Cancel" is focused first, so pressing Enter by reflex keeps
 * the family tree rather than deleting it.
 */
const { pending, answer } = useConfirm();
const { t } = useI18n();
const dialog = ref<HTMLDialogElement | null>(null);

watch(pending, async (value) => {
  await nextTick();
  const element = dialog.value;
  if (element === null) return;

  if (value !== null && !element.open) {
    if (typeof element.showModal === 'function') element.showModal();
    else element.setAttribute('open', '');
  } else if (value === null && element.open) {
    element.close();
  }
});

/** Esc, or the backdrop: the same as pressing Cancel. */
function onCancel(event: Event): void {
  event.preventDefault();
  answer(false);
}

function onBackdrop(event: MouseEvent): void {
  if (event.target === dialog.value) answer(false);
}
</script>

<template>
  <dialog
    ref="dialog"
    class="confirm"
    aria-labelledby="confirm-title"
    aria-describedby="confirm-message"
    @cancel="onCancel"
    @click="onBackdrop"
  >
    <div
      v-if="pending"
      class="confirm__box"
    >
      <BearScene
        class="confirm__bear"
        pose="warn"
        :size="130"
      />
      <h2
        id="confirm-title"
        class="confirm__title"
      >
        {{ pending.title }}
      </h2>
      <p
        id="confirm-message"
        class="confirm__message"
      >
        {{ pending.message }}
      </p>
      <div class="confirm__actions">
        <button
          type="button"
          class="confirm__cancel"
          autofocus
          @click="answer(false)"
        >
          {{ pending.cancelLabel ?? t('confirm.keepIt') }}
        </button>
        <button
          type="button"
          class="confirm__danger"
          @click="answer(true)"
        >
          {{ pending.confirmLabel ?? t('confirm.delete') }}
        </button>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.confirm {
  width: min(26rem, calc(100vw - 2rem));
  padding: 0;
  border: var(--hairline) solid var(--border);
  border-radius: 18px;
  background: var(--surface);
  color: var(--text);
  box-shadow: 0 24px 60px -20px rgb(0 0 0 / 45%);
}

.confirm::backdrop {
  background: rgb(35 42 28 / 55%);
  backdrop-filter: blur(2px);
}

.confirm[open] {
  animation: confirm-in 0.18s ease-out;
}

@keyframes confirm-in {
  from {
    opacity: 0;
    transform: translateY(8px) scale(0.98);
  }
}

.confirm__box {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 1.4rem 1.4rem 1.25rem;
  text-align: center;
}

.confirm__title {
  margin: 0.25rem 0 0;
  font-size: 1.2rem;
}

.confirm__message {
  color: var(--text-muted);
  font-size: 0.95rem;
}

.confirm__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
  margin-top: 0.9rem;
}

.confirm__actions button {
  min-height: 44px;
  padding: 0 1.3rem;
  border-radius: 12px;
}

.confirm__danger {
  border-color: var(--danger);
  background: var(--danger);
  color: var(--surface);
}

.confirm__danger:hover:not(:disabled) {
  border-color: var(--danger);
  filter: brightness(0.92);
}
</style>
