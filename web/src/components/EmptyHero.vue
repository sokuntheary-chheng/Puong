<script setup lang="ts">
import bearSit from '../assets/bear-sit.png';
import ConfettiBits from './ConfettiBits.vue';

/**
 * The big friendly empty state: words on the left, the bear on the right,
 * confetti round the edges. For the one screen where "nothing here" is also
 * "start here" — a new account's home page.
 *
 * The words come in through the slot, so the page owns what it says and
 * which button it offers.
 */
</script>

<template>
  <div class="hero">
    <div class="hero__confetti">
      <ConfettiBits />
    </div>
    <div class="hero__words">
      <slot />
    </div>
    <img
      class="hero__bear"
      :src="bearSit"
      alt=""
      width="442"
      height="533"
    />
  </div>
</template>

<style scoped>
.hero {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
  align-items: center;
  gap: clamp(1rem, 4vw, 3rem);
  padding: clamp(0.5rem, 2vw, 1.5rem) clamp(0.5rem, 3vw, 2rem);
  text-align: left;
}

/* The sprinkle stays on the bear's side, out of the words. */
.hero__confetti {
  position: absolute;
  inset: 0 0 0 46%;
  pointer-events: none;
}

.hero__words {
  position: relative;
  display: grid;
  justify-items: start;
  gap: 0.9rem;
  max-width: 30rem;
}

.hero__words :slotted(h2) {
  margin: 0;
  font-size: clamp(1.6rem, 1.15rem + 1.8vw, 2.6rem);
  font-weight: 800;
  line-height: 1.12;
  letter-spacing: -0.01em;
  color: var(--text);
}

.hero__words :slotted(.hero__lead) {
  font-size: clamp(1.1rem, 1rem + 0.5vw, 1.4rem);
  font-weight: 700;
  line-height: 1.3;
  color: var(--text);
}

.hero__words :slotted(p) {
  max-width: 26rem;
  color: var(--text-muted);
}

.hero__words :slotted(.hero__lead) {
  color: var(--text);
}

.hero__words :slotted(.hero__cta) {
  min-height: 52px;
  margin-top: 0.4rem;
  padding: 0 2.2rem;
  border: none;
  border-radius: 999px;
  background: var(--primary);
  color: var(--surface);
  font-size: 1.05rem;
  font-weight: 700;
  box-shadow: 0 8px 18px -8px var(--primary);
}

.hero__words :slotted(.hero__cta:hover) {
  background: var(--primary-hover);
}

.hero__bear {
  position: relative;
  justify-self: center;
  width: min(100%, 20rem);
  height: auto;
}

@media (max-width: 820px) {
  /* Stacked on a phone, the sprinkle would land on the bear itself. */
  .hero__confetti {
    display: none;
  }

  .hero {
    grid-template-columns: minmax(0, 1fr);
    text-align: center;
  }

  .hero__bear {
    order: -1;
    width: min(60%, 13rem);
  }

  .hero__words {
    justify-items: center;
    max-width: none;
  }
}
</style>
