import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { i18n } from '../i18n';
import ForgotPasswordView from './ForgotPasswordView.vue';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return { ...actual, forgotPassword: vi.fn() };
});

import * as api from '../services/api';

function open() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<p>home</p>' } },
      { path: '/login', component: { template: '<p>login</p>' } },
      { path: '/forgot-password', component: ForgotPasswordView },
    ],
  });
  return mount(ForgotPasswordView, { global: { plugins: [router, i18n] } });
}

describe('ForgotPasswordView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(api.forgotPassword).mockReset();
  });

  it('asks for the address, trimmed, and then tells the same story whoever it was', async () => {
    vi.mocked(api.forgotPassword).mockResolvedValue(undefined);
    const wrapper = open();

    await wrapper.get('input[type="email"]').setValue('  dara@example.com ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.forgotPassword).toHaveBeenCalledWith('dara@example.com');
    /* "If there is an account" — never "we found you" or "no such account". */
    expect(wrapper.text()).toContain('If there is an account for');
    expect(wrapper.text()).toContain('dara@example.com');
    expect(wrapper.text()).not.toMatch(/no (such )?account|not found|does not exist/i);
  });

  it('refuses an empty or malformed address without calling the server', async () => {
    const wrapper = open();

    await wrapper.get('input[type="email"]').setValue('not-an-email');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.forgotPassword).not.toHaveBeenCalled();
    expect(wrapper.get('[role="alert"]').text()).toContain('email address');
  });

  it('shows the server’s refusal, for example when asked too often', async () => {
    vi.mocked(api.forgotPassword).mockRejectedValue(
      new api.ApiError(429, ['Too many requests. Try again in a minute.']),
    );
    const wrapper = open();

    await wrapper.get('input[type="email"]').setValue('dara@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.get('[role="alert"]').text()).toContain('Too many requests');
  });

  it('lets somebody go back and try another address', async () => {
    vi.mocked(api.forgotPassword).mockResolvedValue(undefined);
    const wrapper = open();
    await wrapper.get('input[type="email"]').setValue('dara@example.com');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    await wrapper.get('.authx-linkbtn').trigger('click');

    expect(wrapper.find('input[type="email"]').exists()).toBe(true);
  });
});
