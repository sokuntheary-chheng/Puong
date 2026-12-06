<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { useToast } from '../composables/useToast';
import BearScene from './BearScene.vue';
import SaplingGrow from './SaplingGrow.vue';
import StarBurst from './StarBurst.vue';

/**
 * Where toasts are drawn — once, in the shell.
 *
 * A polite live region (not `role="status"`, which the screens' own inline
 * confirmations already use): a screen reader hears each toast arrive
 * without being interrupted, and a test that asks for "the status" still
 * finds exactly one.
 */
const { toasts, dismiss } = useToast();
const { t } = useI18n();
</script>

<template>
  <div
    class="toasts"
    aria-live="polite"
    aria-relevant="additions"
  >
    <TransitionGroup name="toast">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast"
        :class="`toast--${toast.kind}`"
      >
        <span class="toast__art">
          <BearScene
            v-if="toast.kind === 'celebrate'"
            pose="celebrate"
            :size="72"
          />
          <SaplingGrow
            v-else-if="toast.kind === 'grow'"
            :size="56"
          />
          <StarBurst
            v-else-if="toast.kind === 'star'"
            :size="52"
          />
          <BearScene
            v-else
            :pose="toast.kind === 'error' ? 'sad' : 'thumbs'"
            :size="64"
          />
        </span>
        <span class="toast__body">
          <strong class="toast__title">{{ toast.title }}</strong>
          <span
            v-if="toast.text"
            class="toast__text"
          >{{ toast.text }}</span>
        </span>
        <button
          type="button"
          class="toast__close"
          :aria-label="t('common.dismissNotification')"
          @click="dismiss(toast.id)"
        >
          ×
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 50;
  display: grid;
  gap: 0.6rem;
  width: min(23rem, calc(100vw - 2rem));
  pointer-events: none;
}

.toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.6rem 0.7rem 0.6rem 0.6rem;
  border: var(--hairline) solid var(--border);
  border-left: 4px solid var(--success);
  border-radius: 14px;
  background: var(--surface);
  box-shadow: 0 12px 30px -12px rgb(61 74 40 / 40%);
}

.toast--error {
  border-left-color: var(--danger);
}

.toast__art {
  display: grid;
  place-items: center;
  flex: 0 0 auto;
  width: 4.2rem;
}

.toast__body {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
  flex: 1;
}

.toast__title {
  font-size: 0.95rem;
}

.toast__text {
  font-size: 0.85rem;
  color: var(--text-muted);
}

.toast__close {
  align-self: flex-start;
  min-height: 0;
  padding: 0 0.4rem;
  border: none;
  background: none;
  font-size: 1.25rem;
  line-height: 1.3;
  color: var(--text-muted);
}

.toast-enter-active,
.toast-leave-active {
  transition:
    opacity 0.25s ease,
    transform 0.25s ease;
}

.toast-enter-from,
.toast-leave-to {
  opacity: 0;
  transform: translateY(12px);
}
</style>
