import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useToast } from './useToast';

describe('useToast', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    const { toasts } = useToast();
    toasts.value = [];
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('adds a toast with its kind, title and text', () => {
    const { show, toasts } = useToast();
    show('celebrate', 'Invitation on its way', 'They will see it soon.');

    expect(toasts.value).toHaveLength(1);
    expect(toasts.value[0]).toMatchObject({
      kind: 'celebrate',
      title: 'Invitation on its way',
      text: 'They will see it soon.',
    });
  });

  it('removes a toast by itself after a few seconds', () => {
    const { show, toasts } = useToast();
    show('success', 'Saved');

    vi.advanceTimersByTime(4999);
    expect(toasts.value).toHaveLength(1);
    vi.advanceTimersByTime(2);
    expect(toasts.value).toHaveLength(0);
  });

  it('keeps an error on screen longer than a success', () => {
    const { show, toasts } = useToast();
    show('error', 'That did not work');

    vi.advanceTimersByTime(6000);
    expect(toasts.value).toHaveLength(1);
    vi.advanceTimersByTime(2100);
    expect(toasts.value).toHaveLength(0);
  });

  it('shows at most three at once, dropping the oldest', () => {
    const { show, toasts } = useToast();
    ['one', 'two', 'three', 'four'].forEach((title) => show('success', title));

    expect(toasts.value.map((toast) => toast.title)).toEqual(['two', 'three', 'four']);
  });

  it('dismisses one toast on request and leaves the others', () => {
    const { show, dismiss, toasts } = useToast();
    const first = show('success', 'first');
    show('success', 'second');

    dismiss(first);
    expect(toasts.value.map((toast) => toast.title)).toEqual(['second']);
  });
});
