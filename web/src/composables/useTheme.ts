import { computed, ref, type ComputedRef } from 'vue';

/**
 * Light or dark.
 *
 * Until somebody chooses, the app follows the system (`prefers-color-scheme`
 * — CSS does that on its own, so there is no flash). Choosing with the
 * header button stores the choice in `localStorage` and puts it on `<html>`
 * as `data-theme`, which the stylesheet reads. Storage may be unavailable
 * (private windows, blocked site data), so every access is guarded: the app
 * then simply keeps following the system.
 */
type Choice = 'light' | 'dark' | null;

const KEY = 'puong-theme';

function readStored(): Choice {
  try {
    const value = window.localStorage.getItem(KEY);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function writeStored(choice: Choice): void {
  try {
    if (choice === null) window.localStorage.removeItem(KEY);
    else window.localStorage.setItem(KEY, choice);
  } catch {
    /* Not persisted; still applied for this visit. */
  }
}

const choice = ref<Choice>(null);
const systemDark = ref(false);

function apply(): void {
  const root = document.documentElement;
  if (choice.value === null) root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', choice.value);
}

/** Call once, before the app mounts. */
export function initTheme(): void {
  choice.value = readStored();

  if (typeof window.matchMedia === 'function') {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    systemDark.value = query.matches;
    query.addEventListener('change', (event) => {
      systemDark.value = event.matches;
    });
  }
  apply();
}

export function useTheme(): {
  isDark: ComputedRef<boolean>;
  toggle: () => void;
} {
  const isDark = computed(() =>
    choice.value === null ? systemDark.value : choice.value === 'dark',
  );

  function toggle(): void {
    choice.value = isDark.value ? 'light' : 'dark';
    writeStored(choice.value);
    apply();
  }

  return { isDark, toggle };
}
