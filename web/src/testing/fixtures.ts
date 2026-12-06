import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import type { Component } from 'vue';
import { useSessionStore } from '../stores/session';
import type { Memory, Membership, Person, Relation, Role, Tree, User } from '../types';

/**
 * Shared fixtures for the page-level component tests.
 *
 * A small three-generation family — Grandpa → Mother → Child — because that
 * is the least that exercises what the pages are for: an ancestor path, a
 * descendant path, and a person in the middle who has both.
 */
export const tree: Tree = {
  id: 't1',
  name: 'Mango family',
  description: 'Four generations of mangoes.',
  coverPhotoUrl: null,
  ownerId: 'owner',
  successorId: null,
  createdAt: '2026-01-01T00:00:00.000Z',
};

export function aPerson(over: Partial<Person> & { id: string; fullName: string }): Person {
  return {
    treeId: 't1',
    nickname: null,
    gender: null,
    birthDate: null,
    deathDate: null,
    isLiving: true,
    photoUrl: null,
    bio: null,
    createdById: 'owner',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

export const grandpa = aPerson({ id: 'p1', fullName: 'Grandpa Mango', birthDate: '1935-01-01', deathDate: '2010-05-05', isLiving: false });
export const mother = aPerson({ id: 'p2', fullName: 'Mother Mango', birthDate: '1960-03-03', bio: 'Grew the orchard.' });
export const child = aPerson({ id: 'p3', fullName: 'Child Mango', birthDate: '1990-07-07', createdById: 'contributor' });

export const people: Person[] = [grandpa, mother, child];

/** `PARENT` reads "from is the parent of to". */
export const relations: Relation[] = [
  { id: 'r1', treeId: 't1', fromId: 'p1', toId: 'p2', type: 'PARENT' },
  { id: 'r2', treeId: 't1', fromId: 'p2', toId: 'p3', type: 'PARENT' },
];

export function aMemory(over: Partial<Memory> = {}): Memory {
  return {
    id: 'm1',
    treeId: 't1',
    personId: 'p2',
    authorId: 'owner',
    title: 'The first mango harvest',
    body: 'We picked forty mangoes.',
    happenedAt: '1975-06-01',
    photoUrl: null,
    visibility: 'TREE',
    createdAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

export function aMembership(role: Role, userId: string): Membership {
  return {
    id: `mb-${userId}`,
    treeId: 't1',
    userId,
    role,
    status: 'ACTIVE',
    invitedAt: null,
    acceptedAt: '2026-01-01T00:00:00.000Z',
  };
}

export function aUser(id: string, displayName: string): User {
  return {
    id,
    email: `${id}@example.com`,
    displayName,
    createdAt: '2026-01-01T00:00:00.000Z',
    emailVerifiedAt: '2026-01-01T00:00:00.000Z',
    totpEnabledAt: null,
    locale: 'en',
  };
}

/** A fresh Pinia, signed in as `userId` (or nobody). */
export function signIn(userId: string | null): void {
  setActivePinia(createPinia());
  const session = useSessionStore();
  if (userId !== null) session.currentUser = aUser(userId, `User ${userId}`);
}

/**
 * A router with the routes the two pages link to, parked at `path`.
 * The pages under test are mounted by the test itself, so the route table
 * only needs names that resolve.
 */
export async function routerAt(
  path: string,
  page: Component,
  own: 'tree' | 'person',
) {
  const stub = { template: '<p />' };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: stub },
      { path: '/trees/:treeId', name: 'tree', component: own === 'tree' ? page : stub },
      {
        path: '/trees/:treeId/people/:personId',
        name: 'person',
        component: own === 'person' ? page : stub,
      },
      { path: '/trees/:treeId/people/:personId/memories/new', name: 'memory-new', component: stub },
      { path: '/trees/:treeId/search', name: 'search', component: stub },
    ],
  });
  await router.push(path);
  await router.isReady();
  return router;
}
