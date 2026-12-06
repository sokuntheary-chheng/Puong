import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '../i18n';
import {
  aMembership,
  aMemory,
  aPerson,
  aUser,
  child,
  grandpa,
  mother,
  people,
  relations,
  routerAt,
  signIn,
  tree,
} from '../testing/fixtures';
import type { Role } from '../types';
import TreeViewView from './TreeViewView.vue';

/* Only the network and the "are you sure?" dialog are faked. The stores, the
   router, the canvas and every child component are the real ones, so what is
   asserted is what a person on this page would see and be able to do. */
vi.mock('../services/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../services/api')>();
  return {
    ...actual,
    getTree: vi.fn(),
    listPeople: vi.fn(),
    listRelations: vi.fn(),
    getMyRole: vi.fn(),
    listMemories: vi.fn(),
    listUsers: vi.fn(),
    listMemberships: vi.fn(),
    getSuccessor: vi.fn(),
    createPerson: vi.fn(),
    deletePerson: vi.fn(),
  };
});
vi.mock('../composables/useConfirm', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../composables/useConfirm')>();
  return { ...actual, confirm: vi.fn() };
});

import * as api from '../services/api';
import { confirm } from '../composables/useConfirm';

/** Everything the page asks for, answered, for a member with `role`. */
function serve(role: Role | null, over: { people?: typeof people; memories?: ReturnType<typeof aMemory>[] } = {}) {
  vi.mocked(api.getTree).mockResolvedValue(tree);
  vi.mocked(api.listPeople).mockResolvedValue(over.people ?? people);
  vi.mocked(api.listRelations).mockResolvedValue(relations);
  vi.mocked(api.getMyRole).mockResolvedValue(role === null ? null : aMembership(role, 'me'));
  vi.mocked(api.listMemories).mockResolvedValue(over.memories ?? [aMemory()]);
  vi.mocked(api.listUsers).mockResolvedValue([aUser('me', 'Me'), aUser('other', 'Other')]);
  vi.mocked(api.listMemberships).mockResolvedValue([aMembership('OWNER', 'me')]);
  vi.mocked(api.getSuccessor).mockResolvedValue({
    treeId: 't1',
    successorId: null,
    successorName: null,
    nominatedAt: null,
    ownerId: 'me',
    ownerName: 'Me',
    ownershipTransferredAt: null,
    previousOwnerId: null,
  });
}

async function open(path = '/trees/t1', role: Role | null = 'OWNER', userId = 'me') {
  signIn(userId);
  const router = await routerAt(path, TreeViewView, 'tree');
  const wrapper = mount(TreeViewView, {
    global: { plugins: [router, i18n] },
    attachTo: document.body,
  });
  await flushPromises();
  return { wrapper, router, role };
}

/** `Family members: 3` for every stat tile. */
const statsOf = (wrapper: Awaited<ReturnType<typeof open>>['wrapper']) =>
  wrapper
    .findAll('.stat')
    .map((stat) => `${stat.get('.stat__label').text()}: ${stat.get('.stat__value').text()}`);

const buttonNamed = (wrapper: Awaited<ReturnType<typeof open>>['wrapper'], text: string) =>
  wrapper.findAll('button').find((button) => button.text().trim() === text);

describe('TreeViewView', () => {
  beforeEach(() => {
    for (const fn of [
      api.getTree,
      api.listPeople,
      api.listRelations,
      api.getMyRole,
      api.listMemories,
      api.listUsers,
      api.listMemberships,
      api.getSuccessor,
      api.createPerson,
      api.deletePerson,
      confirm,
    ]) {
      vi.mocked(fn).mockReset();
    }
  });

  describe('a tree with people', () => {
    it('shows the name, the description, the role and the three counts', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      expect(wrapper.get('h1').text()).toBe('Mango family');
      expect(wrapper.text()).toContain('Four generations of mangoes.');
      expect(wrapper.get('.role').text()).toContain('owner');

      expect(statsOf(wrapper)).toEqual([
        'Family members: 3',
        'Generations: 3',
        'Memories: 1',
      ]);
    });

    it('draws every person on a card, grouped by generation', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      const names = wrapper.findAll('button.card .card__name').map((card) => card.text());
      expect(names).toEqual(['Grandpa Mango', 'Mother Mango', 'Child Mango']);
      expect(wrapper.text()).toContain('Generation 1');
      expect(wrapper.text()).toContain('Generation 3');
    });

    it('asks the API for this tree, once each', async () => {
      serve('OWNER');
      await open();

      expect(api.getTree).toHaveBeenCalledWith('t1');
      expect(api.listPeople).toHaveBeenCalledWith('t1');
      expect(api.listRelations).toHaveBeenCalledWith('t1');
      expect(api.getMyRole).toHaveBeenCalledWith('t1', 'me');
      expect(api.getTree).toHaveBeenCalledTimes(1);
    });
  });

  describe('selecting a person', () => {
    it('opens a panel with the family, the highlighted paths and a link to their page', async () => {
      serve('OWNER');
      const { wrapper, router } = await open();

      await wrapper.findAll('button.card').find((card) => card.text().includes('Mother Mango'))!.trigger('click');
      await flushPromises();

      expect(router.currentRoute.value.query.person).toBe('p2');
      const panel = wrapper.get('.panel');
      expect(panel.get('h2').text()).toBe('Mother Mango');
      expect(panel.text()).toContain('Grew the orchard.');
      expect(panel.text()).toContain('Parents');
      expect(panel.text()).toContain('Grandpa Mango');
      expect(panel.text()).toContain('Children');
      expect(panel.text()).toContain('Child Mango');
      expect(panel.text()).toContain('Highlighted: 1 ancestor, 1 descendant.');
      expect(panel.get('a.panel__open').text()).toBe("Open Mother Mango's page");
    });

    it('marks the ancestor and the descendant on the canvas', async () => {
      serve('OWNER');
      const { wrapper } = await open('/trees/t1?person=p2');

      const cards = Object.fromEntries(
        wrapper.findAll('button.card').map((card) => [card.get('.card__name').text(), card]),
      );
      expect(cards['Grandpa Mango']!.classes()).toContain('card--ancestor');
      expect(cards['Child Mango']!.classes()).toContain('card--descendant');
      expect(cards['Mother Mango']!.classes()).toContain('card--selected');
    });

    it('selecting the same person again closes the panel', async () => {
      serve('OWNER');
      const { wrapper, router } = await open('/trees/t1?person=p2');
      expect(wrapper.find('.panel').exists()).toBe(true);

      await wrapper.findAll('button.card').find((card) => card.text().includes('Mother Mango'))!.trigger('click');
      await flushPromises();

      expect(router.currentRoute.value.query.person).toBeUndefined();
      expect(wrapper.find('.panel').exists()).toBe(false);
    });

    it('a person id that is not in this tree opens no panel', async () => {
      serve('OWNER');
      const { wrapper } = await open('/trees/t1?person=nobody');

      expect(wrapper.find('.panel').exists()).toBe(false);
    });
  });

  describe('what each role may do', () => {
    it('an owner can add people, link relatives, invite, and manage the tree', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      expect(buttonNamed(wrapper, 'Add a person')).toBeDefined();
      expect(buttonNamed(wrapper, 'Link relatives')).toBeDefined();
      expect(wrapper.text()).toContain('Invite a relative');
      expect(wrapper.text()).toContain('Tree settings');
      expect(wrapper.text()).toContain('Delete this tree');
    });

    it('a contributor can add and link, but cannot invite or manage the tree', async () => {
      serve('CONTRIBUTOR');
      const { wrapper } = await open();

      expect(buttonNamed(wrapper, 'Add a person')).toBeDefined();
      expect(buttonNamed(wrapper, 'Link relatives')).toBeDefined();
      expect(wrapper.text()).not.toContain('Invite a relative');
      expect(wrapper.text()).not.toContain('Delete this tree');
    });

    it('a viewer can only read, and is told so', async () => {
      serve('VIEWER');
      const { wrapper } = await open('/trees/t1?person=p2');

      expect(wrapper.get('.role').text()).toContain('you can read, not write');
      expect(buttonNamed(wrapper, 'Add a person')).toBeUndefined();
      expect(buttonNamed(wrapper, 'Link relatives')).toBeUndefined();
      expect(buttonNamed(wrapper, 'Edit')).toBeUndefined();
      expect(buttonNamed(wrapper, 'Delete')).toBeUndefined();
      expect(wrapper.text()).not.toContain('Invite a relative');
    });

    it('a contributor may edit only what they added', async () => {
      serve('CONTRIBUTOR');
      // signed in as "contributor", who created Child Mango but not Mother Mango
      const own = await open('/trees/t1?person=p3', 'CONTRIBUTOR', 'contributor');
      expect(buttonNamed(own.wrapper, 'Edit')).toBeDefined();
      own.wrapper.unmount();

      serve('CONTRIBUTOR');
      const theirs = await open('/trees/t1?person=p2', 'CONTRIBUTOR', 'contributor');
      expect(buttonNamed(theirs.wrapper, 'Edit')).toBeUndefined();
      expect(buttonNamed(theirs.wrapper, 'Delete')).toBeUndefined();
    });
  });

  describe('adding a person', () => {
    it('opens the form, sends the trimmed name for this tree, then closes and counts them', async () => {
      serve('OWNER');
      vi.mocked(api.createPerson).mockResolvedValue(
        aPerson({ id: 'p4', fullName: 'New Cousin' }),
      );
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Add a person')!.trigger('click');
      await wrapper.get('#person-fullName').setValue('  New Cousin  ');
      await wrapper.get('form.pform').trigger('submit');
      await flushPromises();

      expect(api.createPerson).toHaveBeenCalledTimes(1);
      const [treeId, body] = vi.mocked(api.createPerson).mock.calls[0]!;
      expect(treeId).toBe('t1');
      expect(body.fullName).toBe('New Cousin');
      expect(wrapper.find('form.pform').exists()).toBe(false);
      expect(wrapper.findAll('button.card .card__name').map((c) => c.text())).toContain('New Cousin');
    });

    it('refuses an empty name with a message, and sends nothing', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Add a person')!.trigger('click');
      await wrapper.get('form.pform').trigger('submit');
      await flushPromises();

      expect(wrapper.text()).toContain('A full name is required.');
      expect(api.createPerson).not.toHaveBeenCalled();
    });

    it('keeps the form open and says why when the server refuses', async () => {
      serve('OWNER');
      vi.mocked(api.createPerson).mockRejectedValue(
        new api.ApiError(409, ['That person already exists.']),
      );
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Add a person')!.trigger('click');
      await wrapper.get('#person-fullName').setValue('Twin');
      await wrapper.get('form.pform').trigger('submit');
      await flushPromises();

      expect(wrapper.find('form.pform').exists()).toBe(true);
      expect(wrapper.get('[role="alert"]').text()).toContain('That person already exists.');
    });

    it('Link relatives opens the relation form and the same button closes it', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Link relatives')!.trigger('click');
      expect(wrapper.text()).toContain('Link a relative');

      await buttonNamed(wrapper, 'Link relatives')!.trigger('click');
      expect(wrapper.text()).not.toContain('Link a relative');
    });
  });

  describe('deleting a person', () => {
    it('does nothing when the dialog is declined', async () => {
      serve('OWNER');
      vi.mocked(confirm).mockResolvedValue(false);
      const { wrapper } = await open('/trees/t1?person=p2');

      await buttonNamed(wrapper, 'Delete')!.trigger('click');
      await flushPromises();

      expect(confirm).toHaveBeenCalledWith(
        expect.objectContaining({ title: 'Delete Mother Mango?' }),
      );
      expect(api.deletePerson).not.toHaveBeenCalled();
      expect(wrapper.findAll('button.card .card__name')).toHaveLength(3);
    });

    it('deletes, drops the card and closes the panel when confirmed', async () => {
      serve('OWNER');
      vi.mocked(confirm).mockResolvedValue(true);
      vi.mocked(api.deletePerson).mockResolvedValue(undefined);
      const { wrapper, router } = await open('/trees/t1?person=p2');

      await buttonNamed(wrapper, 'Delete')!.trigger('click');
      await flushPromises();

      expect(api.deletePerson).toHaveBeenCalledWith('t1', 'p2');
      expect(wrapper.findAll('button.card .card__name').map((c) => c.text())).not.toContain('Mother Mango');
      expect(router.currentRoute.value.query.person).toBeUndefined();
    });

    it('shows the server’s reason and keeps the person when deleting fails', async () => {
      serve('OWNER');
      vi.mocked(confirm).mockResolvedValue(true);
      vi.mocked(api.deletePerson).mockRejectedValue(new api.ApiError(403, ['Not yours to delete.']));
      const { wrapper } = await open('/trees/t1?person=p2');

      await buttonNamed(wrapper, 'Delete')!.trigger('click');
      await flushPromises();

      expect(wrapper.get('[role="alert"]').text()).toContain('Not yours to delete.');
      expect(wrapper.findAll('button.card .card__name').map((c) => c.text())).toContain('Mother Mango');
    });
  });

  describe('the Memories tab', () => {
    it('lists the tree’s memories with who they are about', async () => {
      serve('OWNER');
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Memories')!.trigger('click');
      await flushPromises();

      expect(api.listMemories).toHaveBeenCalledWith('t1');
      expect(wrapper.text()).toContain('The first mango harvest');
      expect(wrapper.text()).toContain('Mother Mango');
      expect(wrapper.text()).toContain('1975-06-01');
      expect(wrapper.text()).toContain('whole tree');
    });

    it('says so, with the photo-frame bear, when there are none', async () => {
      serve('OWNER', { memories: [] });
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Memories')!.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('No memories have been recorded in this tree yet.');
      expect(wrapper.find('img.scene--memories').exists()).toBe(true);
    });

    it('also says so on a tree with no people at all', async () => {
      serve('OWNER', { people: [], memories: [] });
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Memories')!.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('No memories have been recorded in this tree yet.');
      expect(wrapper.text()).not.toContain('Nobody has been added');
    });

    it('marks a private memory as only-me', async () => {
      serve('OWNER', { memories: [aMemory({ visibility: 'PRIVATE', title: 'A secret' })] });
      const { wrapper } = await open();

      await buttonNamed(wrapper, 'Memories')!.trigger('click');
      await flushPromises();

      expect(wrapper.text()).toContain('A secret');
      expect(wrapper.text()).toContain('only me');
    });
  });

  describe('empty, failing and changing', () => {
    it('an empty tree shows the sapling bear and says to start with a person', async () => {
      serve('OWNER', { people: [], memories: [] });
      const { wrapper } = await open();

      expect(wrapper.text()).toContain('Nobody has been added to this tree yet.');
      expect(wrapper.find('img.scene--sapling').exists()).toBe(true);
      expect(buttonNamed(wrapper, 'Add a person')).toBeDefined();
      expect(statsOf(wrapper)[0]).toBe('Family members: 0');
    });

    it('shows an error with a Try again that asks again, and recovers', async () => {
      serve('OWNER');
      vi.mocked(api.getTree).mockRejectedValueOnce(new api.ApiError(500, ['The database is down.']));
      const { wrapper } = await open();

      expect(wrapper.get('[role="alert"]').text()).toContain('The database is down.');
      expect(wrapper.find('button.card').exists()).toBe(false);

      await buttonNamed(wrapper, 'Try again')!.trigger('click');
      await flushPromises();

      expect(api.getTree).toHaveBeenCalledTimes(2);
      expect(wrapper.find('[role="alert"]').exists()).toBe(false);
      expect(wrapper.findAll('button.card').length).toBe(3);
    });

    it('shows dashes, not zeros, for the counts while it loads', async () => {
      serve('OWNER');
      vi.mocked(api.getTree).mockReturnValue(new Promise(() => undefined));
      const { wrapper } = await open();

      expect(statsOf(wrapper)[0]).toBe('Family members: –');
      expect(wrapper.get('[role="status"]').text()).toContain('Loading');
    });

    it('opening another tree loads that tree', async () => {
      serve('OWNER');
      const { router } = await open();

      await router.push('/trees/t2');
      await flushPromises();

      expect(api.getTree).toHaveBeenCalledWith('t2');
      expect(api.listMemories).toHaveBeenCalledWith('t2');
    });
  });

  it('keeps unrelated people out of the highlighted paths', async () => {
    const stranger = aPerson({ id: 'p9', fullName: 'Stranger Mango' });
    serve('OWNER', { people: [grandpa, mother, child, stranger] });
    const { wrapper } = await open('/trees/t1?person=p2');

    const cards = Object.fromEntries(
      wrapper.findAll('button.card').map((card) => [card.get('.card__name').text(), card]),
    );
    expect(cards['Stranger Mango']!.classes()).not.toContain('card--ancestor');
    expect(cards['Stranger Mango']!.classes()).not.toContain('card--descendant');
    expect(cards['Stranger Mango']!.text()).toContain('not linked yet');
  });
});
