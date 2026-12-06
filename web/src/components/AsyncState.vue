<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import type { AsyncState } from '../stores/asyncState';
import BearScene from './BearScene.vue';

/**
 * Renders one asynchronous value, whatever state it is in.
 *
 * The point of a wrapper rather than four `v-if`s in every view is that
 * loading, empty and error are then answered the same way on every screen,
 * and that adding a screen cannot quietly forget one of them — which is
 * exactly what the M1 checklist asks to be visible.
 *
 * Each state announces itself: `role="status"` for loading, because it is
 * an update rather than a problem, and `role="alert"` for an error, because
 * it is one. A screen reader user is told the fetch failed instead of
 * being left with a blank region.
 *
 * `empty` is passed in rather than derived, because "nothing to show" means
 * different things in different places: no trees, no people in this tree,
 * no memories for this person, no search results.
 */
const props = withDefaults(
  defineProps<{
    state: AsyncState<unknown>;
    empty?: boolean;
    /** Which scene the empty state shows: the bear inviting you to begin
        ('invite'), holding a photograph ('memories'), asleep ('moon'), or
        nothing ('none' — the slot draws its own picture). */
    art?: 'sapling' | 'memories' | 'moon' | 'search' | 'none';
  }>(),
  { empty: false, art: 'moon' },
);

const emit = defineEmits<{
  retry: [];
}>();

const { t } = useI18n();
</script>

<template>
  <!-- Idle: the request has not been made yet. Rendering nothing keeps the
       view from showing a spinner for data nobody has asked for. -->
  <div v-if="props.state.status === 'idle'" />

  <div
    v-else-if="props.state.status === 'loading'"
    class="async async--loading"
    role="status"
    aria-live="polite"
  >
    <slot name="loading">
      <BearScene
        class="async__travel"
        pose="travel"
        :size="64"
      />
      <span>{{ t('asyncState.loading') }}</span>
    </slot>
  </div>

  <div
    v-else-if="props.state.status === 'error'"
    class="async async--error"
    role="alert"
  >
    <BearScene
      class="async__bear"
      pose="sad"
      :size="140"
    />
    <slot
      name="error"
      :error="props.state.error"
    >
      <p class="async__title">
        {{ t('asyncState.error') }}
      </p>
      <p class="async__detail">
        {{ props.state.error }}
      </p>
      <button
        type="button"
        @click="emit('retry')"
      >
        {{ t('common.tryAgain') }}
      </button>
    </slot>
  </div>

  <slot v-else-if="!props.empty" />

  <div
    v-else
    class="async async--empty"
  >
    <BearScene
      v-if="props.art !== 'none'"
      class="async__bear"
      :pose="props.art"
      :size="200"
    />
    <slot name="empty">
      <p>{{ t('asyncState.empty') }}</p>
    </slot>
  </div>
</template>

<style scoped>
.async {
  padding: 1.25rem;
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.async--loading {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  color: var(--text-muted);
}

.async--error,
.async--empty {
  display: grid;
  justify-items: center;
  gap: 0.5rem;
  padding: 1.75rem 1.25rem;
  text-align: center;
}

.async--error {
  border-top: 3px solid var(--danger);
}

.async--empty {
  color: var(--text-muted);
}

.async--empty :deep(p) {
  max-width: 34rem;
}

.async__bear {
  margin-bottom: 0.25rem;
}

.async__travel {
  animation: async-bob 1.1s ease-in-out infinite;
}

@keyframes async-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-4px);
  }
}

.async__title {
  margin: 0 0 0.25rem;
  font-weight: 600;
  color: var(--danger);
}

.async__detail {
  margin: 0 0 0.75rem;
  font-size: 0.9rem;
}
</style>
