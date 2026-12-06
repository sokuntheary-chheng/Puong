import { ref } from 'vue';

/**
 * Notifications that confirm something happened — and never carry the only
 * copy of an error. Every failure is still written next to the control that
 * caused it (and announced there with `role="alert"`); a toast is the
 * friendly second mention, which is why it is safe for it to disappear.
 *
 * `kind` picks the little scene beside the words:
 *   success   — the happy bear
 *   error     — the sad bear
 *   celebrate — the bear with its arms up (an invitation was answered)
 *   grow      — a sapling growing (a tree was planted)
 *   star      — a star pops (a memory was kept)
 */
export type ToastKind = 'success' | 'error' | 'celebrate' | 'grow' | 'star';

export interface Toast {
  id: number;
  kind: ToastKind;
  title: string;
  text: string;
}

const toasts = ref<Toast[]>([]);
let nextId = 1;

function dismiss(id: number): void {
  toasts.value = toasts.value.filter((toast) => toast.id !== id);
}

function show(kind: ToastKind, title: string, text = ''): number {
  const id = nextId++;
  /* Three at most: a fourth would push the oldest off-screen unread anyway. */
  toasts.value = [...toasts.value, { id, kind, title, text }].slice(-3);
  setTimeout(() => dismiss(id), kind === 'error' ? 8000 : 5000);
  return id;
}

export function useToast(): {
  toasts: typeof toasts;
  show: typeof show;
  dismiss: typeof dismiss;
} {
  return { toasts, show, dismiss };
}
