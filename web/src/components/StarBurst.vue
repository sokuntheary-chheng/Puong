<script setup lang="ts">
/** A star that pops once — "memory kept". No loop. */
const props = withDefaults(defineProps<{ size?: number }>(), { size: 48 });
</script>

<template>
  <svg
    class="star"
    viewBox="0 0 48 48"
    :width="props.size"
    :height="props.size"
    aria-hidden="true"
    focusable="false"
  >
    <path
      class="star__main"
      d="M24 6l5 11 12 1.4-9 8 2.6 11.8L24 32l-10.6 6.2L16 26.4l-9-8L19 17z"
      fill="#f4cc57"
      stroke="#c4922a"
      stroke-width="2"
      stroke-linejoin="round"
    />
    <g
      class="star__sparks"
      stroke="#e58d6a"
      stroke-width="2.4"
      stroke-linecap="round"
    >
      <path d="M24 1v3M43 8l-2 2M47 24h-3M5 8l2 2M1 24h3" />
    </g>
  </svg>
</template>

<style scoped>
.star__main {
  transform-box: fill-box;
  transform-origin: center;
  animation: star-pop 0.6s cubic-bezier(0.3, 1.5, 0.5, 1) 1 both;
}

.star__sparks {
  animation: star-spark 0.8s ease-out 0.2s 1 both;
}

@keyframes star-pop {
  from {
    transform: scale(0) rotate(-40deg);
  }
  to {
    transform: scale(1) rotate(0);
  }
}

@keyframes star-spark {
  from {
    opacity: 0;
  }
  40% {
    opacity: 1;
  }
  to {
    opacity: 0;
  }
}
</style>
