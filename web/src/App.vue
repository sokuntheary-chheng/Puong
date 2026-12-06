<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import BearFace from './components/BearFace.vue';
import ConfirmHost from './components/ConfirmHost.vue';
import FooterArt from './components/FooterArt.vue';
import ToastHost from './components/ToastHost.vue';
import { useI18n } from 'vue-i18n';
import { useTheme } from './composables/useTheme';
import { setLocale } from './i18n';
import VerifyBanner from './components/VerifyBanner.vue';
import { demo, saveLocale } from './services/api';
import { useSessionStore } from './stores/session';

/**
 * Application shell: a header that identifies who you are and which tree
 * you are in, and the routed screen below it.
 *
 * The M1 scaffolding is gone — the account switcher was a stand-in for a
 * session, and there is a session now. What is left in the footer is one
 * control the M1 checklist still wants a use for: making a request fail so
 * the error state can be seen on demand. It stops the next call in the
 * browser and says so, rather than pretending the server broke.
 */
const session = useSessionStore();
const { isDark, toggle: toggleTheme } = useTheme();
const { t, locale } = useI18n();

/** The demo controls are for a lecturer clicking around: `VITE_DEMO=false` hides them. */
const showDemo = import.meta.env.VITE_DEMO !== 'false';

/** The other language's own name: the button offers where you can go. */
const otherLanguage = computed(() => (locale.value === 'km' ? 'EN' : 'ខ្មែរ'));

function switchLanguage(): void {
  const next = locale.value === 'km' ? 'en' : 'km';
  setLocale(next);
  /* Signed in: remember it server-side too, so the emails follow. A failure
     here changes nothing the person can see, so it is not reported. */
  if (session.isSignedIn) void saveLocale(next).catch(() => undefined);
}
const route = useRoute();
const router = useRouter();

/**
 * The tree the screen below is inside, if any.
 *
 * The header's search leads to the tree's own search — there is no global
 * search to offer, so outside a tree the icon is simply not drawn rather
 * than drawn as something that does nothing.
 */
const treeId = computed(() => {
  const id = route.params.treeId;
  return typeof id === 'string' ? id : '';
});

/** The two letters the account badge wears. */
function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter((part) => part.length > 0);
  const first = parts[0]?.[0] ?? '';
  const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';
  return `${first}${last}`.toUpperCase();
}

/**
 * The session is normally resolved by the router guard before anything
 * renders; asking again here is free (the call is memoised) and covers the
 * case of a hard reload that somehow reaches a view first.
 */
onMounted(() => {
  void session.restore();
});

/**
 * The session can end while a screen is open — an expired cookie, a logout
 * in another tab, a `401` from any request. The guard only runs on
 * navigation, so without this the header would keep naming somebody the
 * server no longer recognises and the screen would keep offering their
 * controls.
 *
 * `false → true` is not watched: arriving signed out is the normal start of
 * a visit, and bouncing that through `/login` would be the guard's job done
 * twice.
 */
watch(
  () => session.isSignedIn,
  (signedIn) => {
    if (signedIn) return;
    if (route.meta.public === true || route.meta.open === true) return;
    void router.push({ name: 'login', query: { next: route.fullPath } });
  },
);

async function onLogout(): Promise<void> {
  await session.logout();
  /* The watcher above sends us onward; there is no point asking for a page
     the next account may not be allowed to see. */
  if (route.name !== 'login') {
    await router.push({ name: 'login' });
  }
}

const failEndpoint = ref('people.list');
const armed = ref(false);

const failureTargets = [
  { value: 'trees.list', label: 'the tree list on the home screen' },
  { value: 'people.list', label: 'the people on a tree' },
  { value: 'memories.list', label: 'the memories on a person' },
  { value: 'search', label: 'a search' },
];

function armFailure(): void {
  demo.failNext(failEndpoint.value);
  armed.value = true;
}
</script>

<template>
  <div class="shell">
    <a
      class="skip-link"
      href="#main"
    >{{ t('common.skipToContent') }}</a>
    <header class="shell__bar">
      <RouterLink
        to="/"
        class="shell__brand"
      >
        <span
          class="shell__mark"
          aria-hidden="true"
        >
          <BearFace
            mood="happy"
            :size="34"
          />
        </span>
        <span class="shell__names">
          <span class="shell__name">Puong</span>
          <span class="shell__tag">{{ t('common.tagline') }}</span>
        </span>
      </RouterLink>
      <nav
        class="shell__nav"
        :aria-label="t('common.mainNav')"
      >
        <RouterLink to="/">
          {{ t('common.myTrees') }}
        </RouterLink>
        <RouterLink
          v-if="!session.isSignedIn"
          to="/login"
        >
          {{ t('common.logIn') }}
        </RouterLink>
        <button
          v-else
          type="button"
          class="shell__out"
          @click="onLogout"
        >
          {{ t('common.logOut') }}
        </button>
        <RouterLink
          v-if="treeId !== ''"
          class="shell__icon"
          :to="{ name: 'search', params: { treeId } }"
          :aria-label="t('common.searchTree')"
          :title="t('common.searchTree')"
        >
          <svg
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <circle
              cx="11"
              cy="11"
              r="7"
            />
            <path d="m16.5 16.5 4 4" />
          </svg>
        </RouterLink>
        <button
          type="button"
          class="shell__lang"
          :aria-label="t('common.language')"
          :title="t('common.language')"
          :lang="locale === 'km' ? 'en' : 'km'"
          @click="switchLanguage"
        >
          {{ otherLanguage }}
        </button>
        <button
          type="button"
          class="shell__icon shell__theme"
          :aria-label="isDark ? t('common.switchToLight') : t('common.switchToDark')"
          :title="isDark ? t('common.switchToLight') : t('common.switchToDark')"
          @click="toggleTheme"
        >
          <svg
            v-if="isDark"
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <circle
              cx="12"
              cy="12"
              r="4"
            />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </svg>
          <svg
            v-else
            viewBox="0 0 24 24"
            width="18"
            height="18"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
          </svg>
        </button>
        <RouterLink
          v-if="session.isSignedIn"
          class="shell__who"
          to="/account"
          :aria-label="t('common.account')"
          :title="t('common.signedInAs', { name: session.currentDisplayName }) + ' — ' + t('common.account')"
        >
          {{ initialsOf(session.currentDisplayName) }}
        </RouterLink>
        <span
          v-else
          class="shell__who"
          role="img"
          :aria-label="t('common.notSignedIn')"
          :title="t('common.notSignedInHint')"
        >?</span>
      </nav>
    </header>
    <VerifyBanner />

    <ToastHost />
    <ConfirmHost />

    <main
      id="main"
      class="shell__main"
      tabindex="-1"
    >
      <RouterView />
    </main>

    <FooterArt />
    <footer class="shell__foot">
      <p class="shell__credit">
        <BearFace
          mood="sleep"
          :size="26"
        />
        {{ t('common.footerCredit') }}
        <span class="shell__legal">
          <RouterLink to="/privacy">{{ t('common.privacy') }}</RouterLink>
          ·
          <RouterLink to="/terms">{{ t('common.terms') }}</RouterLink>
        </span>
      </p>
      <details v-if="showDemo">
        <summary>Demo controls</summary>

        <div class="controls">
          <fieldset>
            <legend>Failure state</legend>
            <label for="fail-target">Stop the next request in the browser</label>
            <select
              id="fail-target"
              v-model="failEndpoint"
            >
              <option
                v-for="target in failureTargets"
                :key="target.value"
                :value="target.value"
              >
                {{ target.label }}
              </option>
            </select>
            <button
              type="button"
              @click="armFailure"
            >
              Arm
            </button>
            <p
              v-if="armed"
              class="controls__note"
              role="status"
            >
              Armed — open that screen and it will fail once, then recover.
              Nothing is sent; the message says the request was stopped here.
            </p>
          </fieldset>

          <fieldset>
            <legend>Session</legend>
            <p class="controls__note">
              Signed in as
              <strong>{{ session.currentDisplayName }}</strong>.
              The session itself is an <code>httpOnly</code> cookie — view
              it in the network panel and there is no token to read in any
              response body.
            </p>
          </fieldset>
        </div>
      </details>
    </footer>
  </div>
</template>

<style scoped>
.shell {
  min-height: 100vh;
  display: flex;
  flex-direction: column;
}

.shell__bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  /* Lands the bar at ~66px with the 34px mark in it: the reference's
     64–72px, and enough room for the name and its tagline to sit
     comfortably rather than being squeezed. */
  padding: 0.9rem 1.5rem;
  border-bottom: var(--hairline) solid var(--border);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  backdrop-filter: blur(8px);
  position: sticky;
  top: 0;
  z-index: 10;
}

.shell__brand {
  display: flex;
  align-items: center;
  gap: 0.65rem;
  color: var(--text);
}

.shell__brand:hover {
  text-decoration: none;
}

.shell__mark {
  display: grid;
  place-items: center;
  width: 38px;
  height: 38px;
  border-radius: 50%;
  background: var(--sand);
  overflow: hidden;
  transition: transform 0.2s ease;
}

.shell__brand:hover .shell__mark {
  transform: rotate(-6deg) scale(1.06);
}

.shell__names {
  display: grid;
  line-height: 1.15;
}

.shell__name {
  font-size: 1.1rem;
  font-weight: 700;
}

.shell__tag {
  font-size: 0.78rem;
  color: var(--text-muted);
}

.shell__nav {
  display: flex;
  align-items: center;
  gap: 1rem;
  font-size: 0.95rem;
}

.shell__nav a {
  color: var(--text);
  /* "My trees" is one label, not two words that may fall apart. */
  white-space: nowrap;
}

.shell__nav a:hover {
  color: var(--primary);
}

/* The sign-out control sits in the navigation row, so it wears a link's
   typography while being a button: it does something rather than go
   somewhere, and a button is what a keyboard and a screen reader expect. */
.shell__out {
  padding: 0;
  border: none;
  background: none;
  font: inherit;
  color: var(--text);
  white-space: nowrap;
  cursor: pointer;
}

.shell__out:hover {
  color: var(--primary);
}

.shell__nav a[aria-current='page'] {
  font-weight: 600;
  color: var(--primary);
  text-decoration: none;
}

/* The header's search — only drawn inside a tree, where it leads to that
   tree's real search route rather than to nowhere. */
.shell__icon {
  display: grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-control);
  color: var(--text);
  transition:
    color 0.15s ease,
    background-color 0.15s ease;
}

/* The theme switch is a button wearing the search icon's clothes. */
.shell__theme {
  min-height: 36px;
  padding: 0;
  border: none;
  background: none;
  cursor: pointer;
}

.shell__icon:hover {
  background: var(--primary-soft);
  color: var(--primary);
  text-decoration: none;
}

/* The account badge: a disc with initials on the reference's sand, not a
   control — there is nothing to open until M3 brings a real session. */
.shell__who {
  display: grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  background: var(--sand);
  color: var(--text);
  font-size: 0.72rem;
  font-weight: 700;
}

.shell__main {
  flex: 1;
  padding: 1.75rem 1.5rem 3rem;
  max-width: 72rem;
  width: 100%;
  margin: 0 auto;
}

.shell__foot {
  border-top: var(--hairline) solid var(--border);
  background: color-mix(in srgb, var(--surface) 88%, transparent);
  padding: 0.5rem 1.5rem;
  font-size: 0.85rem;
  color: var(--text-muted);
}

.shell__lang {
  min-height: 32px;
  padding: 0 0.6rem;
  border-radius: 999px;
  background: none;
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--text);
}

.shell__legal {
  margin-left: auto;
  font-size: 0.85rem;
}

.shell__legal a {
  color: var(--text-muted);
}

a.shell__who {
  text-decoration: none;
  color: var(--text);
}

a.shell__who:hover {
  outline: 2px solid var(--primary);
  text-decoration: none;
}

.shell__credit {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0.25rem 0;
}

.controls {
  display: flex;
  gap: 2rem;
  flex-wrap: wrap;
  padding: 0.75rem 0 0.25rem;
}

.controls fieldset {
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-card);
  padding: 0.6rem 0.85rem 0.85rem;
  display: grid;
  gap: 0.3rem;
  min-width: 15rem;
}

.controls legend {
  padding: 0 0.3rem;
  font-weight: 600;
}

.controls select {
  font: inherit;
  padding: 0.25rem;
}

.controls button {
  font: inherit;
  margin-top: 0.35rem;
  justify-self: start;
  padding: 0 1rem;
}

.controls__note {
  margin: 0.35rem 0 0;
  font-style: italic;
}

/* ---- narrow screens: one compact line of brand, one line of links ---- */
@media (max-width: 640px) {
  .shell__bar {
    gap: 0.6rem;
    padding: 0.7rem 1rem;
  }

  /* The tagline is a desktop flourish; on a phone the navigation needs
     the room more than it does. */
  .shell__tag {
    display: none;
  }

  .shell__nav {
    gap: 0.7rem;
    font-size: 0.85rem;
  }

  .shell__main {
    padding: 1.1rem 1rem 2.5rem;
  }

  .shell__foot {
    padding: 0.5rem 1rem;
  }
}
</style>
