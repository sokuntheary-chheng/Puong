import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import type { AsyncState } from '../stores/asyncState';
import { i18n } from '../i18n';
import AsyncStateView from './AsyncState.vue';

const state = (over: Partial<AsyncState<unknown>>): AsyncState<unknown> => ({
  status: 'idle',
  data: null,
  error: null,
  ...over,
});

const mountWith = (s: AsyncState<unknown>, empty = false) =>
  mount(AsyncStateView, {
    props: { state: s, empty },
    slots: { default: '<p>the content</p>' },
    global: { plugins: [i18n] },
  });

describe('AsyncState', () => {
  it('renders nothing before a request has been made', () => {
    const wrapper = mountWith(state({ status: 'idle' }));
    expect(wrapper.text()).toBe('');
  });

  it('announces loading politely, as a status', () => {
    const wrapper = mountWith(state({ status: 'loading' }));
    const region = wrapper.get('[role="status"]');
    expect(region.text()).toContain('Loading');
    expect(wrapper.text()).not.toContain('the content');
  });

  it('announces an error as an alert and offers a retry', async () => {
    const wrapper = mountWith(state({ status: 'error', error: 'API is down' }));
    expect(wrapper.get('[role="alert"]').text()).toContain('API is down');

    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('shows the empty message when the data is ready but empty', () => {
    const wrapper = mountWith(state({ status: 'ready', data: [] }), true);
    expect(wrapper.text()).toContain('nothing here yet');
    expect(wrapper.text()).not.toContain('the content');
  });

  it('shows the content when ready and not empty', () => {
    const wrapper = mountWith(state({ status: 'ready', data: [1] }));
    expect(wrapper.text()).toContain('the content');
  });
});
