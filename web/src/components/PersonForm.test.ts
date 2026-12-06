import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import PersonForm from './PersonForm.vue';

vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    createPerson: vi.fn(),
    updatePerson: vi.fn(),
    uploadPhoto: vi.fn(),
  };
});

import * as api from '../services/api';
import type { Person } from '../types';

const saved = { id: 'p1', fullName: 'Sokha Chan' } as Person;

const mountForm = (person: Person | null = null) =>
  mount(PersonForm, {
    props: { treeId: 't1', person },
    attachTo: document.body,
    global: { plugins: [i18n] },
  });

describe('PersonForm', () => {
  beforeEach(() => {
    vi.mocked(api.createPerson).mockReset();
    vi.mocked(api.updatePerson).mockReset();
  });

  it('shows no error until the form has been submitted', () => {
    const wrapper = mountForm();
    expect(wrapper.text()).not.toContain('A full name is required.');
  });

  it('refuses an empty name, says why, and sends nothing', async () => {
    const wrapper = mountForm();
    await wrapper.get('form').trigger('submit');

    expect(wrapper.text()).toContain('A full name is required.');
    expect(api.createPerson).not.toHaveBeenCalled();
    expect(wrapper.emitted('saved')).toBeUndefined();
  });

  it('refuses a death date before the birth date', async () => {
    const wrapper = mountForm();
    await wrapper.get('#person-fullName').setValue('Sokha Chan');
    await wrapper.get('#person-isLiving').setValue(false);
    await wrapper.get('#person-birthDate').setValue('2000-01-01');
    await wrapper.get('#person-deathDate').setValue('1990-01-01');
    await wrapper.get('form').trigger('submit');

    expect(wrapper.text()).toContain('must not be before');
    expect(api.createPerson).not.toHaveBeenCalled();
  });

  it('creates a person with the trimmed name and leaves empty optional fields out', async () => {
    vi.mocked(api.createPerson).mockResolvedValue(saved);
    const wrapper = mountForm();
    await wrapper.get('#person-fullName').setValue('  Sokha Chan ');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const [treeId, payload] = vi.mocked(api.createPerson).mock.calls[0];
    expect(treeId).toBe('t1');
    expect(payload.fullName).toBe('Sokha Chan');
    expect(payload).not.toHaveProperty('nickname');
    expect(payload).not.toHaveProperty('bio');
    expect(wrapper.emitted('saved')?.[0]).toEqual([saved]);
  });

  it('clears an optional field on edit by sending an empty string', async () => {
    vi.mocked(api.updatePerson).mockResolvedValue(saved);
    const wrapper = mountForm({
      id: 'p1',
      fullName: 'Sokha Chan',
      nickname: 'Kha',
      isLiving: true,
    } as Person);

    expect((wrapper.get('#person-fullName').element as HTMLInputElement).value).toBe(
      'Sokha Chan',
    );
    await wrapper.get('#person-nickname').setValue('');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    const [, id, payload] = vi.mocked(api.updatePerson).mock.calls[0];
    expect(id).toBe('p1');
    expect(payload.nickname).toBe('');
  });

  it('shows the server’s message when saving fails, and does not close', async () => {
    vi.mocked(api.createPerson).mockRejectedValue(
      new api.ApiError(403, ['Only a contributor may add a person.']),
    );
    const wrapper = mountForm();
    await wrapper.get('#person-fullName').setValue('Sokha Chan');
    await wrapper.get('form').trigger('submit');
    await flushPromises();

    expect(wrapper.text()).toContain('Only a contributor may add a person.');
    expect(wrapper.emitted('saved')).toBeUndefined();
  });
});
