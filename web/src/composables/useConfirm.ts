import { ref } from 'vue';

/**
 * Asking "are you sure?" without the browser's own popup.
 *
 * `confirm({...})` resolves to `true` or `false`, so a caller reads exactly
 * like it did with `window.confirm` — `if (!(await confirm({...}))) return;` —
 * while the question is drawn by `ConfirmHost` (a real `<dialog>`: focus is
 * trapped, Esc cancels, and the screen reader is told what is being asked).
 */
export interface ConfirmOptions {
  title: string;
  message: string;
  /** The destructive button's label — name the thing, not just "OK". */
  confirmLabel?: string;
  cancelLabel?: string;
}

export interface PendingConfirm extends ConfirmOptions {
  resolve: (answer: boolean) => void;
}

const pending = ref<PendingConfirm | null>(null);

export function confirm(options: ConfirmOptions): Promise<boolean> {
  /* A second question replaces the first, which is answered "no". */
  pending.value?.resolve(false);

  return new Promise<boolean>((resolve) => {
    pending.value = { ...options, resolve };
  });
}

function answer(value: boolean): void {
  const current = pending.value;
  pending.value = null;
  current?.resolve(value);
}

export function useConfirm(): {
  pending: typeof pending;
  confirm: typeof confirm;
  answer: typeof answer;
} {
  return { pending, confirm, answer };
}
