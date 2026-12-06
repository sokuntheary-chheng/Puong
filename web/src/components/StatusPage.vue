<script setup lang="ts">
import BearScene, { type BearPose } from './BearScene.vue';
import ConfettiBits from './ConfettiBits.vue';

/**
 * One layout for every "you are not on a normal screen" page — 404 now, and
 * the generic error page — so they look alike and are fixed in one place.
 * Words on the left, the bear on the right, confetti round the edges; on a
 * phone the bear goes above the words.
 *
 * The big "404" is drawn as three stacked outlines in the palette's sage,
 * cream-yellow and terracotta, like the lettering in the reference.
 */
withDefaults(
  defineProps<{
    code?: string;
    title: string;
    message: string;
    pose?: BearPose;
  }>(),
  { code: '', pose: 'sad' },
);
</script>

<template>
  <section class="status">
    <ConfettiBits />

    <div class="status__words">
      <svg
        v-if="code"
        class="status__code"
        viewBox="0 0 380 150"
        role="img"
        :aria-label="code"
      >
        <g
          font-family="system-ui, 'Segoe UI', Arial, sans-serif"
          font-weight="800"
          :font-size="code.length > 3 ? 108 : 148"
          text-anchor="middle"
          fill="none"
          stroke-linejoin="round"
        >
          <text
            x="190"
            :y="code.length > 3 ? 108 : 128"
            stroke="#b8c98a"
            stroke-width="18"
          >{{ code }}</text>
          <text
            x="190"
            :y="code.length > 3 ? 108 : 128"
            stroke="#f0d878"
            stroke-width="11"
          >{{ code }}</text>
          <text
            x="190"
            :y="code.length > 3 ? 108 : 128"
            stroke="#e58d6a"
            stroke-width="4"
          >{{ code }}</text>
        </g>
      </svg>

      <h1>{{ title }}</h1>
      <p>{{ message }}</p>
      <div class="status__actions">
        <slot />
      </div>
    </div>

    <BearScene
      class="status__bear"
      :pose="pose"
      :size="340"
    />
  </section>
</template>

<style scoped>
.status {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
  align-items: center;
  gap: 1rem;
  min-height: min(68vh, 36rem);
  padding: 1.5rem 0;
}

.status__words {
  position: relative;
  display: grid;
  justify-items: center;
  gap: 0.6rem;
  text-align: center;
}

.status__code {
  width: min(100%, 24rem);
  height: auto;
}

.status h1 {
  margin: 0.4rem 0 0;
  font-size: clamp(1.6rem, 1.3rem + 1.4vw, 2.4rem);
}

.status p {
  max-width: 26rem;
  color: var(--text-muted);
}

.status__actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.6rem;
  margin-top: 0.6rem;
}

.status__actions :slotted(a),
.status__actions :slotted(button) {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  padding: 0 1.3rem;
  border: var(--hairline) solid var(--primary);
  border-radius: 12px;
  background: var(--primary);
  color: var(--surface);
  font-weight: 600;
  text-decoration: none;
}

.status__actions :slotted(a:hover),
.status__actions :slotted(button:hover) {
  background: var(--primary-hover);
  text-decoration: none;
}

.status__actions :slotted(.is-quiet) {
  background: var(--surface);
  color: var(--text);
  border-color: var(--border);
}

.status__bear {
  position: relative;
  justify-self: center;
}

@media (max-width: 820px) {
  .status {
    grid-template-columns: minmax(0, 1fr);
  }

  .status__bear {
    order: -1;
    width: min(70%, 15rem);
  }

}
</style>
