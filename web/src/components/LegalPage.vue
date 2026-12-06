<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import BearScene from './BearScene.vue';

/**
 * The shared shape of the two legal pages: a readable column of prose.
 *
 * The text itself is English only — legal wording is the one thing that
 * should not be machine-translated or half-translated — and the page says so
 * when the interface is in another language.
 */
defineProps<{ title: string; updated: string; pose?: 'lock' | 'scroll' }>();

const { t, locale } = useI18n();
</script>

<template>
  <article class="legal">
    <header class="legal__head">
      <BearScene
        :pose="pose ?? 'scroll'"
        :size="120"
      />
      <div>
        <h1>{{ title }}</h1>
        <p class="legal__meta">
          {{ t('legal.updated', { date: updated }) }}
        </p>
      </div>
    </header>
    <p
      v-if="locale !== 'en'"
      class="legal__lang"
      role="note"
    >
      {{ t('legal.englishOnly') }}
    </p>
    <slot />
    <p class="legal__back">
      <RouterLink to="/">
        {{ t('common.backToTrees') }}
      </RouterLink>
    </p>
  </article>
</template>

<style>
.legal {
  max-width: 44rem;
  margin: 0 auto;
  padding: 1.4rem 1.6rem 1.8rem;
  border: var(--hairline) solid var(--border);
  border-radius: 16px;
  background: color-mix(in srgb, var(--surface) 96%, transparent);
  box-shadow: var(--shadow);
}

.legal__head {
  display: flex;
  align-items: center;
  gap: 1rem;
}

.legal__head h1 {
  margin: 0;
}

.legal h2 {
  margin: 1.5rem 0 0.35rem;
  font-size: 1.1rem;
}

.legal p,
.legal li {
  line-height: 1.6;
}

.legal p {
  margin: 0.4rem 0;
}

.legal ul {
  margin: 0.4rem 0;
  padding-left: 1.3rem;
}

.legal__meta {
  color: var(--text-muted);
  font-size: 0.9rem;
}

.legal__lang {
  padding: 0.5rem 0.75rem;
  border-left: 3px solid var(--primary);
  background: var(--primary-soft);
  border-radius: 8px;
  font-size: 0.9rem;
}

.legal__back {
  margin-top: 1.6rem;
}

@media (max-width: 640px) {
  .legal {
    padding: 1.1rem 1rem 1.4rem;
  }
}
</style>
