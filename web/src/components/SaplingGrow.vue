<script setup lang="ts">
/** A small tree that grows once — "your tree is planted". No loop. */
const props = withDefaults(defineProps<{ size?: number }>(), { size: 56 });
</script>

<template>
  <svg
    class="sapling"
    viewBox="0 0 64 64"
    :width="props.size"
    :height="props.size"
    aria-hidden="true"
    focusable="false"
  >
    <ellipse
      cx="32"
      cy="57"
      rx="22"
      ry="4"
      fill="#a9c46c"
    />
    <path
      class="sapling__stem"
      d="M32 56V26"
      fill="none"
      stroke="#7a4a2c"
      stroke-width="4"
      stroke-linecap="round"
      pathLength="1"
    />
    <path
      class="sapling__branch"
      d="M32 40l-9-8M32 34l9-8"
      fill="none"
      stroke="#7a4a2c"
      stroke-width="3"
      stroke-linecap="round"
      pathLength="1"
    />
    <circle
      class="sapling__leaf sapling__leaf--a"
      cx="32"
      cy="20"
      r="10"
      fill="#86ab55"
    />
    <circle
      class="sapling__leaf sapling__leaf--b"
      cx="21"
      cy="29"
      r="7"
      fill="#9bbf63"
    />
    <circle
      class="sapling__leaf sapling__leaf--c"
      cx="43"
      cy="24"
      r="7"
      fill="#9bbf63"
    />
  </svg>
</template>

<style scoped>
.sapling__stem,
.sapling__branch {
  stroke-dasharray: 1;
  stroke-dashoffset: 1;
  animation: sapling-draw 0.6s ease-out 0.05s 1 forwards;
}

.sapling__branch {
  animation-delay: 0.45s;
}

.sapling__leaf {
  transform-box: fill-box;
  transform-origin: center bottom;
  transform: scale(0);
  animation: sapling-leaf 0.5s cubic-bezier(0.3, 1.4, 0.5, 1) 1 forwards;
}

.sapling__leaf--a {
  animation-delay: 0.6s;
}

.sapling__leaf--b {
  animation-delay: 0.8s;
}

.sapling__leaf--c {
  animation-delay: 0.95s;
}

@keyframes sapling-draw {
  to {
    stroke-dashoffset: 0;
  }
}

@keyframes sapling-leaf {
  to {
    transform: scale(1);
  }
}
</style>
