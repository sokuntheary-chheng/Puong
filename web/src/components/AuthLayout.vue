<script setup lang="ts">
import BearScene, { type BearPose } from './BearScene.vue';

/**
 * The page shape the account screens share: the bear and a line on the left,
 * a card on the right (stacked on a phone). The sign-in page has the same
 * look; these three — forgot, reset, confirm — use this so they cannot drift
 * from one another.
 *
 * The form styles are global (`.authx-*`) because the form lives in the
 * slot, in the page that uses it, and scoped CSS does not reach across.
 */
withDefaults(
  defineProps<{
    pose?: BearPose;
    line: string;
    sub?: string;
  }>(),
  { pose: 'mail', sub: '' },
);
</script>

<template>
  <section class="authx">
    <div class="authx__hero">
      <BearScene
        class="authx__bear"
        :pose="pose"
        :size="320"
      />
      <p class="authx__line">
        {{ line }}
      </p>
      <p
        v-if="sub"
        class="authx__sub"
      >
        {{ sub }}
      </p>
    </div>

    <div class="authx-card">
      <slot />
    </div>
  </section>
</template>

<style>
.authx {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 27rem);
  gap: clamp(1.5rem, 5vw, 4rem);
  align-items: center;
  min-height: min(70vh, 40rem);
}

.authx__hero {
  display: grid;
  justify-items: center;
  text-align: center;
  gap: 0.5rem;
}

.authx__line {
  font-size: clamp(1.25rem, 1.05rem + 1vw, 1.75rem);
  font-weight: 700;
  line-height: 1.25;
}

.authx__sub {
  max-width: 28rem;
  color: var(--text-muted);
}

.authx-card {
  padding: 1.6rem 1.6rem 1.4rem;
  border: var(--hairline) solid var(--border);
  border-radius: 18px;
  background: color-mix(in srgb, var(--surface) 94%, transparent);
  backdrop-filter: blur(6px);
  box-shadow: var(--shadow);
}

.authx-card__intro {
  margin-bottom: 1rem;
  font-size: 0.95rem;
  color: var(--text-muted);
}

.authx-form {
  display: grid;
  gap: 0.35rem;
}

.authx-form label {
  margin-top: 0.75rem;
  font-size: 0.9rem;
  font-weight: 600;
}

.authx-form input {
  width: 100%;
}

.authx-form .authx-pw {
  position: relative;
}

.authx-form .authx-pw input {
  padding-right: 4.4rem;
}

.authx-form .authx-peek {
  position: absolute;
  top: 50%;
  right: 0.35rem;
  transform: translateY(-50%);
  min-height: 0;
  padding: 0.25rem 0.6rem;
  border: none;
  background: none;
  font-size: 0.82rem;
  color: var(--primary);
}

.authx-submit {
  margin-top: 1.1rem;
  min-height: 44px;
  border-radius: 12px;
  font-size: 1rem;
}

.authx-error {
  margin-top: 1rem;
  padding: 0.55rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-card);
  background: var(--surface);
  font-size: 0.9rem;
}

.authx-note {
  margin-top: 1rem;
  font-size: 0.9rem;
  color: var(--text-muted);
}

.authx-cta {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 1.3rem;
  border-radius: 12px;
  background: var(--primary);
  color: var(--surface);
  font-weight: 600;
  text-decoration: none;
}

.authx-cta:hover {
  background: var(--primary-hover);
  text-decoration: none;
}

.authx-linkbtn {
  min-height: 0;
  padding: 0;
  border: none;
  background: none;
  color: var(--primary);
  font: inherit;
  font-weight: 600;
  text-decoration: underline;
}

.authx-card h1 {
  margin-bottom: 0.35rem;
}

@media (max-width: 820px) {
  .authx {
    grid-template-columns: minmax(0, 1fr);
    min-height: 0;
  }

  .authx__bear {
    width: min(55%, 13rem);
  }

  .authx__sub {
    display: none;
  }

  .authx-card {
    padding: 1.25rem 1.1rem 1.1rem;
  }
}
</style>
