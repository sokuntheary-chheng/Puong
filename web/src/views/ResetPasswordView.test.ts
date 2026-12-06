import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '../i18n';
import ResetPasswordView from './ResetPasswordView.vue';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return { ...actual, resetPassword: vi.fn() };
});

import * as api from '../services/api';

async function open(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/login', name: 'login', component: { template: '<p>login</p>' } },
      { path: '/forgot-password', component: { template: '<p>forgot</p>' } },
      { path: '/reset-password', name: 'reset-password', component: ResetPasswordView },
    ],
  });
  await router.push(path);
  await router.isReady();
  const wrapper = mount(ResetPasswordView, { global: { plugins: [router, i18n] } });
  await flushPromises();
  return { wrapper, router };
}

describe('ResetPasswordView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(api.resetPassword).mockReset();
  });

  it('takes the token out of the address bar as soon as it has read it', async () => {
    const { router } = await open('/reset-password?token=abc123');

    expect(router.currentRoute.value.fullPath).toBe('/reset-password');
  });

  it('refuses mismatched passwords and short ones without calling the server', async () => {
    const { wrapper } = await open('/reset-password?token=abc123');

    await wrapper.get('#reset-password').setValue('long-enough-1');
    await wrapper.get('#reset-confirm').setValue('long-enough-2');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.get('[role="alert"]').text()).toContain('do not match');

    await wrapper.get('#reset-password').setValue('short');
    await wrapper.get('#reset-confirm').setValue('short');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.get('[role="alert"]').text()).toContain('at least 8');

    expect(api.resetPassword).not.toHaveBeenCalled();
  });

  it('sends the token and the new password, then goes to the login page with a note', async () => {
    vi.mocked(api.resetPassword).mockResolvedValue(undefined);
    const { wrapper, router } = await open('/reset-password?token=abc123');

    await wrapper.get('#reset-password').setValue('a-brand-new-pass');
    await wrapper.get('#reset-confirm').setValue('a-brand-new-pass');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.resetPassword).toHaveBeenCalledWith('abc123', 'a-brand-new-pass');
    expect(router.currentRoute.value.fullPath).toBe('/login?reset=1');
  });

  it('shows the server’s message when the link has expired', async () => {
    vi.mocked(api.resetPassword).mockRejectedValue(
      new api.ApiError(400, ['This link is invalid or has expired. Please request a new one.']),
    );
    const { wrapper, router } = await open('/reset-password?token=abc123');

    await wrapper.get('#reset-password').setValue('a-brand-new-pass');
    await wrapper.get('#reset-confirm').setValue('a-brand-new-pass');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('invalid or has expired');
    expect(router.currentRoute.value.path).toBe('/reset-password');
  });

  it('with no token at all, offers a way to ask for a new link instead of a form', async () => {
    const { wrapper } = await open('/reset-password');

    expect(wrapper.find('form').exists()).toBe(false);
    expect(wrapper.text()).toContain('This link is not valid');
    expect(wrapper.find('a[href="/forgot-password"]').exists()).toBe(true);
  });
});
