<script setup lang="ts">
/**
 * The Puong bear — the app's signature, drawn once and used everywhere.
 *
 * A face rather than a full illustration, because a face is what survives
 * at 28px in the header and still reads at 120px on an empty screen. The
 * colours are the ones in the sleeping-bear picture on the sign-in page, so
 * the small bears and the big one are visibly the same animal.
 *
 * The mood says something the text beside it also says:
 *   sleep — nothing here yet (an empty list is a bear napping, not a failure)
 *   happy — working on it / welcome
 *   sad   — something went wrong, or this page does not exist
 *
 * Decorative by default (`aria-hidden`): the words next to it carry the
 * meaning, and a screen reader should not announce a drawing as well.
 */
import avatar from '../assets/bears/avatar.png';

const props = withDefaults(
  defineProps<{
    mood?: 'sleep' | 'happy' | 'sad' | 'serious';
    /** Width and height in px. */
    size?: number;
    /** Bobbing while something loads; the page's reduced-motion rule stops it. */
    bob?: boolean;
  }>(),
  { mood: 'happy', size: 64, bob: false },
);
</script>

<template>
  <!-- The happy face is the Kawaii avatar picture; the other moods are
       still drawn, because only this one has an illustration. -->
  <img
    v-if="props.mood === 'happy'"
    class="bear bear--avatar"
    :class="{ 'bear--bob': props.bob }"
    :src="avatar"
    alt=""
    :style="{ width: `${props.size}px`, height: 'auto' }"
  />
  <svg
    v-else
    class="bear"
    :class="[`bear--${props.mood}`, { 'bear--bob': props.bob }]"
    viewBox="0 0 120 120"
    :width="props.size"
    :height="props.size"
    aria-hidden="true"
    focusable="false"
  >
    <!-- ears -->
    <circle
      cx="27"
      cy="36"
      r="15"
      fill="#834f33"
    />
    <circle
      cx="27"
      cy="37"
      r="8"
      fill="#f7bc94"
    />
    <circle
      cx="93"
      cy="36"
      r="15"
      fill="#834f33"
    />
    <circle
      cx="93"
      cy="37"
      r="8"
      fill="#f7bc94"
    />

    <g class="bear__head">
      <!-- head -->
      <ellipse
        cx="60"
        cy="66"
        rx="41"
        ry="37"
        fill="#b87548"
      />
      <!-- the tuft of hair: the same spiky wisp the sleeping bear wears -->
      <path
        d="M37 40L33 27L44 33L46 20L54 31L61 22L66 36Z"
        fill="#b87548"
        stroke="#b87548"
        stroke-width="2"
        stroke-linejoin="round"
      />
      <ellipse
        cx="60"
        cy="82"
        rx="30"
        ry="20"
        fill="#cc885c"
      />
      <!-- muzzle, nose, mouth -->
      <ellipse
        cx="60"
        cy="80"
        rx="17"
        ry="14"
        fill="#f7bc94"
      />
      <ellipse
        cx="60"
        cy="74"
        rx="5.5"
        ry="4"
        fill="#231a14"
      />
      <path
        v-if="props.mood === 'sleep'"
        d="M52 84.5q4 4.5 8 0q4 4.5 8 0"
        fill="none"
        stroke="#6b3a22"
        stroke-width="2"
        stroke-linecap="round"
      />
      <path
        v-else-if="props.mood === 'serious'"
        d="M53 87h14"
        fill="none"
        stroke="#6b3a22"
        stroke-width="2"
        stroke-linecap="round"
      />
      <path
        v-else
        d="M52 88q8-6 16 0"
        fill="none"
        stroke="#6b3a22"
        stroke-width="2"
        stroke-linecap="round"
      />

      <!-- eyes -->
      <template v-if="props.mood === 'sleep'">
        <path
          d="M36 62q7 7 14 0"
          fill="none"
          stroke="#1c1410"
          stroke-width="2.8"
          stroke-linecap="round"
        />
        <path
          d="M70 62q7 7 14 0"
          fill="none"
          stroke="#1c1410"
          stroke-width="2.8"
          stroke-linecap="round"
        />
      </template>
      <g
        v-else
        class="bear__eyes"
      >
        <circle
          cx="43"
          cy="61"
          r="4.2"
          fill="#1c1410"
        />
        <circle
          cx="77"
          cy="61"
          r="4.2"
          fill="#1c1410"
        />
        <circle
          cx="44.4"
          cy="59.6"
          r="1.3"
          fill="#fff"
        />
        <circle
          cx="78.4"
          cy="59.6"
          r="1.3"
          fill="#fff"
        />
      </g>

      <!-- brows (serious) and a tear (sad) -->
      <path
        v-if="props.mood === 'serious'"
        d="M34 52l15 2M86 52l-15 2"
        stroke="#6b3a22"
        stroke-width="2.6"
        stroke-linecap="round"
      />
      <template v-if="props.mood === 'sad'">
        <path
          d="M35 57l14-5M85 57l-14-5"
          stroke="#6b3a22"
          stroke-width="2.4"
          stroke-linecap="round"
        />
        <path
          d="M40 69q-4 7 0 9q4-2 0-9z"
          fill="#8fc3e6"
        />
      </template>
    </g>

    <!-- z z — only the sleeping bear dreams -->
    <template v-if="props.mood === 'sleep'">
      <text
        class="bear__z"
        x="93"
        y="20"
        font-size="13"
        font-weight="700"
        fill="#83946a"
      >z</text>
      <text
        class="bear__z bear__z--late"
        x="104"
        y="9"
        font-size="9"
        font-weight="700"
        fill="#83946a"
      >z</text>
    </template>
  </svg>
</template>

<style scoped>
.bear {
  display: block;
  flex: 0 0 auto;
}

.bear--bob {
  animation: bear-bob 1.1s ease-in-out infinite;
}

/* A hover blink — the mascot reacts, it does not perform. */
.bear:hover .bear__eyes {
  transform-box: fill-box;
  transform-origin: center;
  animation: bear-blink 0.35s ease-in-out 1;
}

@keyframes bear-blink {
  0%,
  100% {
    transform: scaleY(1);
  }
  50% {
    transform: scaleY(0.08);
  }
}

.bear--sleep .bear__head {
  transform-origin: 60px 100px;
  animation: bear-breathe 3.6s ease-in-out infinite;
}

.bear__z {
  animation: bear-z 3.6s ease-in-out infinite;
}

.bear__z--late {
  animation-delay: 1.2s;
}

@keyframes bear-bob {
  0%,
  100% {
    transform: translateY(0);
  }
  50% {
    transform: translateY(-5px);
  }
}

@keyframes bear-breathe {
  0%,
  100% {
    transform: scale(1);
  }
  50% {
    transform: scale(1.025);
  }
}

@keyframes bear-z {
  0%,
  100% {
    opacity: 0.25;
  }
  50% {
    opacity: 1;
  }
}
</style>
