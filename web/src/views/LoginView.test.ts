import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import LoginView from './LoginView.vue';

/* Only the network is faked. The store, the router and the component are the
   real ones, so the test checks what the user would see — not what the
   component's variables happen to be called. */
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return { ...actual, login: vi.fn(), register: vi.fn() };
});

import * as api from '../services/api';

const user = {
  id: 'u1',
  email: 'dara@example.com',
  displayName: 'Dara',
  createdAt: '2026-01-01T00:00:00.000Z',
};

async function open(path = '/login') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: { template: '<p>home</p>' } },
      { path: '/login', component: LoginView },
      { path: '/trees/:id', component: { template: '<p>tree</p>' } },
    ],
  });
  await router.push(path);
  await router.isReady();
  const wrapper = mount(LoginView, { global: { plugins: [router] } });
  return { wrapper, router };
}

describe('LoginView', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  it('signs in and goes home', async () => {
    vi.mocked(api.login).mockResolvedValue(user);
    const { wrapper, router } = await open();

    await wrapper.get('input[type="email"]').setValue(' dara@example.com ');
    await wrapper.get('input[type="password"]').setValue('hunter2hunter2');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.login).toHaveBeenCalledWith({
      email: 'dara@example.com',
      password: 'hunter2hunter2',
    });
    expect(router.currentRoute.value.fullPath).toBe('/');
  });

  it('shows the server’s message when the credentials are wrong, and stays put', async () => {
    vi.mocked(api.login).mockRejectedValue(
      new api.ApiError(401, ['Email or password is incorrect.']),
    );
    const { wrapper, router } = await open();

    await wrapper.get('input[type="email"]').setValue('dara@example.com');
    await wrapper.get('input[type="password"]').setValue('wrong');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Email or password is incorrect.');
    expect(router.currentRoute.value.path).toBe('/login');
  });

  it('returns to the page that sent the visitor here', async () => {
    vi.mocked(api.login).mockResolvedValue(user);
    const { wrapper, router } = await open('/login?next=/trees/t1');

    await wrapper.get('input[type="email"]').setValue('dara@example.com');
    await wrapper.get('input[type="password"]').setValue('hunter2hunter2');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(router.currentRoute.value.fullPath).toBe('/trees/t1');
  });

  it.each(['//evil.example', 'https://evil.example', 'javascript:alert(1)'])(
    'never follows an off-site ?next=%s',
    async (next) => {
      vi.mocked(api.login).mockResolvedValue(user);
      const { wrapper, router } = await open(
        `/login?next=${encodeURIComponent(next)}`,
      );

      await wrapper.get('input[type="email"]').setValue('dara@example.com');
      await wrapper.get('input[type="password"]').setValue('hunter2hunter2');
      await wrapper.get('form').trigger('submit');
      await flushPromises();

      expect(router.currentRoute.value.fullPath).toBe('/');
    },
  );

  it('switches to the register form and sends the display name too', async () => {
    vi.mocked(api.register).mockResolvedValue(user);
    vi.mocked(api.login).mockResolvedValue(user);
    const { wrapper } = await open();

    const buttons = wrapper.findAll('.auth__modes button');
    await buttons[1].trigger('click');
    expect(wrapper.get('h1').text()).toBe('Create an account');

    await wrapper.get('input[autocomplete="name"]').setValue('Dara');
    await wrapper.get('input[type="email"]').setValue('dara@example.com');
    await wrapper.get('input[type="password"]').setValue('hunter2hunter2');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(api.register).toHaveBeenCalledWith(
      expect.objectContaining({ displayName: 'Dara', email: 'dara@example.com' }),
    );
  });
});
