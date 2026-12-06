<script setup lang="ts">
import { computed } from 'vue';
import celebrate from '../assets/bears/celebrate.png';
import detective from '../assets/bears/detective.png';
import hello from '../assets/bears/hello.png';
import key from '../assets/bears/key.png';
import lock from '../assets/bears/lock.png';
import mail from '../assets/bears/mail.png';
import memories from '../assets/bears/memories.png';
import moon from '../assets/bears/moon.png';
import sad from '../assets/bears/sad.png';
import sapling from '../assets/bears/sapling.png';
import scroll from '../assets/bears/scroll.png';
import thumbs from '../assets/bears/thumbs.png';
import travel from '../assets/bears/travel.png';
import warn from '../assets/bears/warn.png';

/**
 * The Puong bear in a situation: one illustration per situation, the files in
 * `docs/images` resized into `assets/bears`.
 *
 *   hello     — waving: welcome, a first visit
 *   mail      — holding an envelope: "check your email", an invitation
 *   key       — a golden key: passwords and sign-in
 *   lock      — a padlock and shield: two-step login, privacy
 *   scroll    — a checked scroll: the terms of use
 *   celebrate — arms up and confetti: something went well
 *   thumbs    — two thumbs up: saved, done
 *   warn      — a serious "are you sure?" sign: before deleting
 *   sad       — wiping a tear: an error, something went wrong
 *   search    — a magnifying glass: nothing found, page not found
 *   travel    — setting off with a suitcase: loading
 *   sapling   — planting a tree: the empty tree, plant the first person
 *   memories  — holding a framed photograph: the memories screens
 *   moon      — asleep on the moon: nothing here yet, no rush
 *
 * `invite` and `sit` are the names from before the illustrations existed
 * (they were drawn in SVG); they are kept as aliases for `sapling` and `sad`.
 *
 * Decorative: the words beside it carry the meaning (empty `alt`). The only
 * motion is one hop when `celebrate` appears — a mascot, not a distraction.
 */
const PICTURES = {
  hello,
  mail,
  key,
  lock,
  scroll,
  celebrate,
  thumbs,
  warn,
  sad,
  search: detective,
  travel,
  sapling,
  memories,
  moon,
  invite: sapling,
  sit: sad,
} as const;

export type BearPose = keyof typeof PICTURES;

const props = withDefaults(
  defineProps<{
    pose?: BearPose;
    /** The longest side, in px. */
    size?: number;
  }>(),
  { pose: 'sapling', size: 160 },
);

const picture = computed(() => PICTURES[props.pose]);
</script>

<template>
  <img
    class="scene"
    :class="`scene--${props.pose}`"
    :src="picture"
    alt=""
    :style="{ maxWidth: `${props.size}px`, maxHeight: `${props.size}px` }"
  />
</template>

<style scoped>
.scene {
  display: block;
  flex: 0 0 auto;
  max-width: 100%;
  width: auto;
  height: auto;
  object-fit: contain;
}

/* One hop when the celebration appears — then the bear stands still. */
.scene--celebrate {
  animation: scene-hop 0.7s cubic-bezier(0.3, 0.7, 0.4, 1) 1;
}

@keyframes scene-hop {
  0% {
    transform: translateY(0);
  }
  35% {
    transform: translateY(-14px);
  }
  70% {
    transform: translateY(0);
  }
  85% {
    transform: translateY(-4px);
  }
  100% {
    transform: translateY(0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .scene--celebrate {
    animation: none;
  }
}
</style>
