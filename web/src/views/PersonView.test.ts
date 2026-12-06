import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import {
  aMembership,
  aMemory,
  aPerson,
  mother,
  people,
  relations,
  routerAt,
  signIn,
  tree,
} from '../testing/fixtures';
import type { Memory, Role } from '../types';
import PersonView from './PersonView.vue';

/* The network and the "are you sure?" dialog are faked; the stores, router,
   person form and every child are real. */
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    getTree: vi.fn(),
    listPeople: vi.fn(),
    listRelations: vi.fn(),
    getMyRole: vi.fn(),
    listMemories: vi.fn(),
    updateMemory: vi.fn(),
    deleteMemory: vi.fn(),
    deletePerson: vi.fn(),
    updatePerson: vi.fn(),
  };
});
vi.mock('../composables/useConfirm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../composables/useConfirm')>();
  return { ...actual, confirm: vi.fn() };
});

import * as api from '../services/api';
import { confirm } from '../composables/useConfirm';

const mine = aMemory({ id: 'm-mine', authorId: 'me', title: 'My own story', happenedAt: '1980-01-01' });
const others = aMemory({ id: 'm-other', authorId: 'someone', title: 'Written by another', happenedAt: '1970-01-01' });
const secret = aMemory({
  id: 'm-secret',
  authorId: 'me',
  title: 'Only for me',
  visibility: 'PRIVATE',
  happenedAt: null,
});

function serve(role: Role | null, memories: Memory[] = [mine, others]) {
  vi.mocked(api.getTree).mockResolvedValue(tree);
  vi.mocked(api.listPeople).mockResolvedValue(people);
  vi.mocked(api.listRelations).mockResolvedValue(relations);
  vi.mocked(api.getMyRole).mockResolvedValue(role === null ? null : aMembership(role, 'me'));
  vi.mocked(api.listMemories).mockResolvedValue(memories);
}

async function open(path = '/trees/t1/people/p2', userId = 'me') {
  signIn(userId);
  const router = await routerAt(path, PersonView, 'person');
  const wrapper = mount(PersonView, {
    global: { plugins: [router, i18n] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router };
}

type Wrapper = Awaited<ReturnType<typeof open>>['wrapper'];
const buttons = (wrapper: Wrapper, text: string) =>
  wrapper.findAll('button').filter((button) => button.text().trim() === text);
const memoryItem = (wrapper: Wrapper, title: string) =>
  wrapper.findAll('li.memory').find((item) => item.text().includes(title))!;

describe('PersonView', () => {
  beforeEach(() => {
    for (const fn of [
      api.getTree,
      api.listPeople,
      api.listRelations,
      api.getMyRole,
      api.listMemories,
      api.updateMemory,
      api.deleteMemory,
      api.deletePerson,
      api.updatePerson,
      confirm,
    ]) {
      vi.mocked(fn).mockReset();
    }
  });

  describe('the person', () => {
    it('shows the name, the facts, the biography and the breadcrumb', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      expect(wrapper.get('h1').text()).toBe('Mother Mango');
      const facts = wrapper.get('dl.facts').text();
      expect(facts).toContain('not recorded'); // no nickname
      expect(facts).toContain('1960-03-03');
      expect(facts).toContain('living');
      expect(wrapper.get('.bio').text()).toBe('Grew the orchard.');
      expect(wrapper.get('.crumb').text()).toContain('Mango family');
      expect(wrapper.get('.crumb').text()).toContain('Mother Mango');
    });

    it('shows a death date instead of "living" for someone who has died', async () => {
      serve('OWNER');
      const { wrapper } = await open('/trees/t1/people/p1');

      const facts = wrapper.get('dl.facts').text();
      expect(facts).toContain('2010-05-05');
      expect(facts).not.toContain('living');
    });

    it('lists the relatives by relationship, each a link to their page', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      const groups = wrapper.findAll('.group');
      const byTitle = Object.fromEntries(groups.map((group) => [group.get('h2').text(), group]));
      expect(Object.keys(byTitle)).toEqual(expect.arrayContaining(['Parents', 'Children']));
      expect(byTitle.Parents!.get('a').text()).toBe('Grandpa Mango');
      expect(byTitle.Parents!.get('a').attributes('href')).toBe('/trees/t1/people/p1');
      expect(byTitle.Children!.get('a').text()).toBe('Child Mango');
      expect(Object.keys(byTitle)).not.toContain('Spouse');
    });

    it('says so when nobody in this tree has that id', async () => {
      serve('OWNER');
      const { wrapper } = await open('/trees/t1/people/ghost');

      expect(wrapper.text()).toContain('There is nobody with that id in this tree.');
      expect(wrapper.find('h1').exists()).toBe(false);
    });

    it('shows an error, and Try again asks the tree again', async () => {
      serve('OWNER');
      vi.mocked(api.getTree).mockRejectedValueOnce(new api.ApiError(500, ['Tree is unavailable.']));
      const { wrapper } = await open();

      expect(wrapper.get('[role="alert"]').text()).toContain('Tree is unavailable.');
      await buttons(wrapper, 'Try again')[0]!.trigger('click');
      await flushPromises();

      expect(api.getTree).toHaveBeenCalledTimes(2);
      expect(wrapper.get('h1').text()).toBe('Mother Mango');
    });
  });

  describe('what each role may do to the person', () => {
    it('an owner may edit and delete anyone', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      expect(buttons(wrapper, 'Edit this person')).toHaveLength(1);
      expect(buttons(wrapper, 'Delete').length).toBeGreaterThan(0);
    });

    it('a contributor may change only a person they added', async () => {
      serve('CONTRIBUTOR');
      const theirs = await open('/trees/t1/people/p3', 'contributor');
      expect(buttons(theirs.wrapper, 'Edit this person')).toHaveLength(1);
      theirs.wrapper.unmount();

      serve('CONTRIBUTOR');
      const notTheirs = await open('/trees/t1/people/p2', 'contributor');
      expect(buttons(notTheirs.wrapper, 'Edit this person')).toHaveLength(0);
    });

    it('a viewer sees no write controls at all, and is told why', async () => {
      serve('VIEWER');
      const { wrapper } = await open();

      expect(buttons(wrapper, 'Edit this person')).toHaveLength(0);
      expect(wrapper.find('a.memories__add').exists()).toBe(false);
      expect(wrapper.get('.memories__readonly').text()).toContain(
        'Only an owner or a contributor can add a memory here.',
      );
    });
  });

  describe('editing and deleting the person', () => {
    it('Edit this person opens the form filled in, and saving closes it with the new name', async () => {
      serve('OWNER');
      vi.mocked(api.updatePerson).mockResolvedValue({ ...mother, fullName: 'Mother M. Mango' });
      const { wrapper } = await open();

      await buttons(wrapper, 'Edit this person')[0]!.trigger('click');
      const name = wrapper.get<HTMLInputElement>('#person-fullName');
      expect(name.element.value).toBe('Mother Mango');

      await name.setValue('Mother M. Mango');
      await wrapper.get('form.pform').trigger('submit');
      await flushPromises();

      expect(api.updatePerson).toHaveBeenCalledWith('t1', 'p2', expect.objectContaining({ fullName: 'Mother M. Mango' }));
      expect(wrapper.find('form.pform').exists()).toBe(false);
      expect(wrapper.get('h1').text()).toBe('Mother M. Mango');
    });

    it('Delete asks first, and does nothing if declined', async () => {
      serve('OWNER');
      vi.mocked(confirm).mockResolvedValue(false);
      const { wrapper, router } = await open();

      await wrapper.get('.writes__btn--danger').trigger('click');
      await flushPromises();

      expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Delete Mother Mango?' }));
      expect(api.deletePerson).not.toHaveBeenCalled();
      expect(router.currentRoute.value.path).toBe('/trees/t1/people/p2');
    });

    it('Delete, confirmed, removes the person and goes back to the tree', async () => {
      serve('OWNER');
      vi.mocked(confirm).mockResolvedValue(true);
      vi.mocked(api.deletePerson).mockResolvedValue(undefined);
      const { wrapper, router } = await open();

      await wrapper.get('.writes__btn--danger').trigger('click');
      await flushPromises();

      expect(api.deletePerson).toHaveBeenCalledWith('t1', 'p2');
      expect(router.currentRoute.value.path).toBe('/trees/t1');
    });

    it('shows why when the server refuses, and stays on the page', async () => {
      serve('OWNER');
      vi.mocked(confirm).mockResolvedValue(true);
      vi.mocked(api.deletePerson).mockRejectedValue(new api.ApiError(403, ['You may not delete this person.']));
      const { wrapper, router } = await open();

      await wrapper.get('.writes__btn--danger').trigger('click');
      await flushPromises();

      expect(wrapper.get('.writes__error').text()).toContain('You may not delete this person.');
      expect(router.currentRoute.value.path).toBe('/trees/t1/people/p2');
    });
  });

  describe('memories', () => {
    it('lists them in the order the API sent, with their date, visibility and text', async () => {
      serve('OWNER', [mine, others, secret]);
      const { wrapper } = await open();

      expect(api.listMemories).toHaveBeenCalledWith('t1', { personId: 'p2' });
      const titles = wrapper.findAll('li.memory h3').map((h) => h.text());
      expect(titles).toEqual(['My own story', 'Written by another', 'Only for me']);
      expect(wrapper.findAll('li.memory')).toHaveLength(3);
      expect(memoryItem(wrapper, 'Only for me').text()).toContain('only me');
      expect(memoryItem(wrapper, 'Only for me').text()).toContain('no date recorded');
      expect(memoryItem(wrapper, 'My own story').text()).toContain('whole tree');
      expect(memoryItem(wrapper, 'My own story').text()).toContain('1980-01-01');
    });

    it('with none, shows the photo-frame bear and says so by name', async () => {
      serve('OWNER', []);
      const { wrapper } = await open();

      expect(wrapper.text()).toContain('No memories have been recorded for Mother Mango yet.');
      expect(wrapper.find('img.scene--memories').exists()).toBe(true);
    });

    it('writers get an Add a memory link to this person', async () => {
      serve('CONTRIBUTOR');
      const { wrapper } = await open();

      const link = wrapper.get('a.memories__add');
      expect(link.attributes('href')).toBe('/trees/t1/people/p2/memories/new');
    });

    it('shows an error with Try again when the memories fail to load', async () => {
      serve('OWNER');
      vi.mocked(api.listMemories).mockRejectedValueOnce(new api.ApiError(500, ['Memories are down.']));
      const { wrapper } = await open();

      expect(wrapper.text()).toContain('Memories are down.');
      vi.mocked(api.listMemories).mockResolvedValue([mine]);
      const retry = buttons(wrapper, 'Try again')[0]!;
      await retry.trigger('click');
      await flushPromises();

      expect(wrapper.findAll('li.memory')).toHaveLength(1);
    });

    describe('who may edit or delete a memory', () => {
      it('the author may edit and delete their own', async () => {
        serve('CONTRIBUTOR', [mine]);
        const { wrapper } = await open('/trees/t1/people/p2', 'me');

        const item = memoryItem(wrapper, 'My own story');
        expect(item.findAll('.memory__btn').map((b) => b.text())).toEqual(['Edit', 'Delete']);
      });

      it('an owner may delete a shared memory of someone else but never edit it', async () => {
        serve('OWNER', [others]);
        const { wrapper } = await open();

        const item = memoryItem(wrapper, 'Written by another');
        expect(item.findAll('.memory__btn').map((b) => b.text())).toEqual(['Delete']);
      });

      it('nobody but the author is offered anything on a private memory', async () => {
        serve('OWNER', [aMemory({ id: 'x', authorId: 'someone', visibility: 'PRIVATE', title: 'Theirs' })]);
        const { wrapper } = await open();

        expect(memoryItem(wrapper, 'Theirs').find('.memory__btn').exists()).toBe(false);
      });

      it('a contributor has no controls on someone else’s memory', async () => {
        serve('CONTRIBUTOR', [others]);
        const { wrapper } = await open();

        expect(memoryItem(wrapper, 'Written by another').find('.memory__btn').exists()).toBe(false);
      });

      it('a viewer has none either, even on their own', async () => {
        serve('VIEWER', [mine]);
        const { wrapper } = await open();

        expect(memoryItem(wrapper, 'My own story').find('.memory__btn').exists()).toBe(false);
      });
    });

    describe('editing a memory in place', () => {
      async function startEdit() {
        serve('CONTRIBUTOR', [mine, others]);
        const opened = await open('/trees/t1/people/p2', 'me');
        await memoryItem(opened.wrapper, 'My own story').findAll('.memory__btn')[0]!.trigger('click');
        return opened.wrapper;
      }

      it('opens the form filled with the memory', async () => {
        const wrapper = await startEdit();

        const form = memoryItem(wrapper, 'My own story').get('form.medit');
        expect(form.get<HTMLInputElement>('input[type="text"]').element.value).toBe('My own story');
        expect(form.get<HTMLTextAreaElement>('textarea').element.value).toBe('We picked forty mangoes.');
      });

      it('refuses an empty title or body, with a message, and sends nothing', async () => {
        const wrapper = await startEdit();
        const form = memoryItem(wrapper, 'My own story').get('form.medit');

        await form.get('input[type="text"]').setValue('   ');
        await form.trigger('submit');
        await flushPromises();

        expect(form.get('.medit__error').text()).toContain('A title and a body are both required');
        expect(api.updateMemory).not.toHaveBeenCalled();
      });

      it('saves the trimmed change, closes the form and shows the new title', async () => {
        const wrapper = await startEdit();
        vi.mocked(api.updateMemory).mockResolvedValue({ ...mine, title: 'My better story' });
        const form = memoryItem(wrapper, 'My own story').get('form.medit');

        await form.get('input[type="text"]').setValue('  My better story ');
        await form.get('select').setValue('PRIVATE');
        await form.trigger('submit');
        await flushPromises();

        expect(api.updateMemory).toHaveBeenCalledWith('t1', 'm-mine', {
          title: 'My better story',
          body: 'We picked forty mangoes.',
          happenedAt: '1980-01-01',
          visibility: 'PRIVATE',
        });
        expect(wrapper.find('form.medit').exists()).toBe(false);
        expect(wrapper.text()).toContain('My better story');
      });

      it('re-settles the list by date when an edit moves a memory', async () => {
        const wrapper = await startEdit();
        vi.mocked(api.updateMemory).mockResolvedValue({ ...mine, happenedAt: '1950-01-01' });
        const form = memoryItem(wrapper, 'My own story').get('form.medit');

        await form.get('input[type="date"]').setValue('1950-01-01');
        await form.trigger('submit');
        await flushPromises();

        expect(wrapper.findAll('li.memory h3').map((h) => h.text())).toEqual([
          'Written by another',
          'My own story',
        ]);
      });

      it('shows the server’s reason and keeps the form open when saving fails', async () => {
        const wrapper = await startEdit();
        vi.mocked(api.updateMemory).mockRejectedValue(new api.ApiError(403, ['You may not edit this memory.']));

        await wrapper.get('form.medit').trigger('submit');
        await flushPromises();

        expect(wrapper.get('.medit__error').text()).toContain('You may not edit this memory.');
        expect(wrapper.find('form.medit').exists()).toBe(true);
      });

      it('Cancel closes the form without sending anything', async () => {
        const wrapper = await startEdit();

        await wrapper.get('.medit__cancel').trigger('click');

        expect(wrapper.find('form.medit').exists()).toBe(false);
        expect(api.updateMemory).not.toHaveBeenCalled();
      });
    });

    describe('deleting a memory', () => {
      it('does nothing when declined', async () => {
        serve('CONTRIBUTOR', [mine]);
        vi.mocked(confirm).mockResolvedValue(false);
        const { wrapper } = await open('/trees/t1/people/p2', 'me');

        await memoryItem(wrapper, 'My own story').get('.memory__btn--danger').trigger('click');
        await flushPromises();

        expect(confirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Delete “My own story”?' }));
        expect(api.deleteMemory).not.toHaveBeenCalled();
        expect(wrapper.findAll('li.memory')).toHaveLength(1);
      });

      it('removes it from the list when confirmed', async () => {
        serve('CONTRIBUTOR', [mine, others]);
        vi.mocked(confirm).mockResolvedValue(true);
        vi.mocked(api.deleteMemory).mockResolvedValue(undefined);
        const { wrapper } = await open('/trees/t1/people/p2', 'me');

        await memoryItem(wrapper, 'My own story').get('.memory__btn--danger').trigger('click');
        await flushPromises();

        expect(api.deleteMemory).toHaveBeenCalledWith('t1', 'm-mine');
        expect(wrapper.findAll('li.memory h3').map((h) => h.text())).toEqual(['Written by another']);
      });

      it('shows why, and keeps the memory, when the server refuses', async () => {
        serve('CONTRIBUTOR', [mine]);
        vi.mocked(confirm).mockResolvedValue(true);
        vi.mocked(api.deleteMemory).mockRejectedValue(new api.ApiError(404, ['That memory is already gone.']));
        const { wrapper } = await open('/trees/t1/people/p2', 'me');

        await memoryItem(wrapper, 'My own story').get('.memory__btn--danger').trigger('click');
        await flushPromises();

        expect(wrapper.text()).toContain('That memory is already gone.');
        expect(wrapper.findAll('li.memory')).toHaveLength(1);
      });
    });
  });

  it('opening another person loads that person’s memories', async () => {
    serve('OWNER');
    const { router } = await open();

    await router.push('/trees/t1/people/p3');
    await flushPromises();

    expect(api.listMemories).toHaveBeenLastCalledWith('t1', { personId: 'p3' });
  });

  it('a person added by someone else is still shown with their own details', async () => {
    serve('OWNER');
    vi.mocked(api.listPeople).mockResolvedValue([aPerson({ id: 'p2', fullName: 'Mother Mango', nickname: 'Mum' })]);
    const { wrapper } = await open();

    expect(wrapper.get('dl.facts').text()).toContain('Mum');
  });
});
