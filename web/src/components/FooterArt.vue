<script setup lang="ts">
import BearFace from './BearFace.vue';
</script>

<template>
  <div
    class="foot-art"
    aria-hidden="true"
  >
    <!-- the bear peeks over the hill; the hill is drawn on top of it -->
    <BearFace
      class="foot-art__bear"
      mood="happy"
      :size="54"
    />
    <svg
      class="foot-art__hill"
      viewBox="0 0 1200 40"
      preserveAspectRatio="none"
      focusable="false"
    >
      <path
        d="M0 22C90 4 180 6 280 18S470 36 600 24 860 2 980 12 1130 30 1200 18V40H0Z"
        class="foot-art__hill-a"
      />
      <path
        d="M0 30C110 16 220 20 340 30S560 38 700 28 960 14 1080 24 1170 34 1200 30V40H0Z"
        class="foot-art__hill-b"
      />
    </svg>
    <!-- tufts of grass and a few flowers along the ridge (px-independent) -->
    <span class="foot-art__tufts">
      <i
        v-for="n in 9"
        :key="n"
        :style="{ left: `${6 + n * 10}%` }"
        :class="{ 'is-flower': n % 3 === 0 }"
      />
    </span>
  </div>
</template>

<style scoped>
.foot-art {
  position: relative;
  height: 60px;
  overflow: hidden;
  pointer-events: none;
}

.foot-art__bear {
  position: absolute;
  right: clamp(1.5rem, 12%, 9rem);
  bottom: 12px;
  transition: transform 0.25s ease;
}

.foot-art__hill {
  position: absolute;
  left: 0;
  bottom: 0;
  width: 100%;
  height: 34px;
}

.foot-art__hill-a {
  fill: var(--hill-a);
}

.foot-art__hill-b {
  fill: var(--hill-b);
}

.foot-art__tufts {
  position: absolute;
  inset: auto 0 6px;
  height: 20px;
}

.foot-art__tufts i {
  position: absolute;
  bottom: 0;
  width: 9px;
  height: 14px;
  border-radius: 9px 9px 0 0;
  background: #9bbf63;
  transform: rotate(-12deg);
}

.foot-art__tufts i::after {
  content: '';
  position: absolute;
  left: 6px;
  bottom: 0;
  width: 7px;
  height: 11px;
  border-radius: 7px 7px 0 0;
  background: #86ab55;
  transform: rotate(22deg);
}

.foot-art__tufts i.is-flower {
  width: 3px;
  height: 14px;
  border-radius: 2px;
  background: #86ab55;
  transform: none;
}

.foot-art__tufts i.is-flower::after {
  left: -4px;
  top: -6px;
  bottom: auto;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  background: #f0c24a;
  box-shadow: 0 0 0 2px #fdf4dc;
  transform: none;
}
</style>
