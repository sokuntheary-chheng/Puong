<script setup lang="ts">
/**
 * The sprinkle of rings, dots and crosses round the edges of the bear's
 * big moments (404, the empty home). Fixed positions: the same pattern every
 * visit, so nothing shifts as the page loads. The parent must be
 * `position: relative`; the bits never take clicks.
 */
const bits: { x: number; y: number; shape: 'ring' | 'dot' | 'cross'; color: string }[] = [
  { x: 8, y: 12, shape: 'ring', color: '#e58d6a' },
  { x: 34, y: 6, shape: 'ring', color: '#86ab55' },
  { x: 47, y: 16, shape: 'dot', color: '#f0c24a' },
  { x: 4, y: 52, shape: 'dot', color: '#f0c24a' },
  { x: 16, y: 82, shape: 'cross', color: '#86ab55' },
  { x: 40, y: 90, shape: 'ring', color: '#86ab55' },
  { x: 50, y: 64, shape: 'cross', color: '#e58d6a' },
  { x: 62, y: 10, shape: 'cross', color: '#f0c24a' },
  { x: 70, y: 36, shape: 'ring', color: '#e58d6a' },
  { x: 92, y: 14, shape: 'cross', color: '#86ab55' },
  { x: 96, y: 44, shape: 'dot', color: '#e58d6a' },
  { x: 90, y: 78, shape: 'cross', color: '#f0c24a' },
  { x: 66, y: 88, shape: 'ring', color: '#86ab55' },
  { x: 78, y: 62, shape: 'dot', color: '#f0c24a' },
];
</script>

<template>
  <svg
    v-for="(piece, index) in bits"
    :key="index"
    class="confetti"
    :style="{ left: `${piece.x}%`, top: `${piece.y}%` }"
    viewBox="0 0 20 20"
    width="18"
    height="18"
    aria-hidden="true"
    focusable="false"
  >
    <circle
      v-if="piece.shape === 'ring'"
      cx="10"
      cy="10"
      r="6"
      fill="none"
      :stroke="piece.color"
      stroke-width="4"
    />
    <circle
      v-else-if="piece.shape === 'dot'"
      cx="10"
      cy="10"
      r="5"
      :fill="piece.color"
    />
    <path
      v-else
      d="M10 3v14M3 10h14"
      :stroke="piece.color"
      stroke-width="5"
      stroke-linecap="round"
    />
  </svg>
</template>

<style scoped>
.confetti {
  position: absolute;
  pointer-events: none;
}

/* On a phone the sprinkle keeps to the edges and stays out of the words. */
@media (max-width: 820px) {
  .confetti:nth-child(n + 8) {
    display: none;
  }
}
</style>
