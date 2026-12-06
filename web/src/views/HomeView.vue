<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import AsyncState from '../components/AsyncState.vue';
import BearFace from '../components/BearFace.vue';
import EmptyHero from '../components/EmptyHero.vue';
import { useToast } from '../composables/useToast';
import {
  acceptInvitation,
  acceptSuccessor,
  ApiError,
  declineInvitation,
  declineSuccessor,
} from '../services/api';
import type { Invitation, Successorship } from '../types';
import { useInboxStore } from '../stores/inbox';
import { useSessionStore } from '../stores/session';
import { useTreesStore } from '../stores/trees';

/**
 * / — Home, the trees the signed-in member belongs to (FR-1.2, FR-1.3).
 *
 * The store is loaded once on mount. `fetch` is idempotent, so the retry
 * offered by AsyncState simply runs it again — and it fetches the list
 * first, the totals second, so a failed list never leaves the counts
 * totalling somebody else's trees.
 *
 * **Creating a tree (FR-2.1) lives here too**, behind the header's primary
 * button. It has to: every account starts with no memberships, so without a
 * way to make the first tree, registering would land somebody on an empty
 * screen with nothing to do about it. The form opens in place rather than
 * on a route of its own — it is three fields and a submit, and a route for
 * it would need its own guard, its own loading state and its own error
 * handling for no gain in clarity.
 *
 * **The two banners above the list are M4's story 2 and story 10**: an
 * invitation waiting for an answer (FR-3.2) and a nomination waiting for an
 * answer (FR-9.1). Both are fetched here rather than inside the banner
 * components because both are *the home page's* business — they say "there
 * is something waiting for you", which is the first thing this screen
 * should say and the last thing it should stop saying once answered.
 *
 * The counts row below is drawn from the same three states every other
 * screen uses, so a total that is not known yet shows a dash rather than a
 * 0 that looks like an answer.
 */
const store = useTreesStore();
const { t } = useI18n();
const router = useRouter();
const session = useSessionStore();

/**
 * FR-3.2 and FR-9.1 — the two lists of things waiting for an answer.
 *
 * They come from `stores/inbox` rather than being fetched here, because the
 * route guard has already asked for them before this view was ever created
 * (see `router/index.ts`): reading the store means "/" shows the banners
 * without a second round trip, and the guard's answer and the view's answer
 * can never disagree.
 *
 * The templates below reach them as `inbox.invitations` / `inbox.nominations`.
 */
const inbox = useInboxStore();
const toast = useToast();

/**
 * One busy flag for the four banner buttons.
 *
 * Accepting twice is not harmless: the second click is a request in flight
 * against a membership that has already changed, and the loser of that race
 * is a 409 the user did not ask for. Disabling every button in the banners
 * while any of them runs is simpler than per-row state, and none of these
 * lists is long enough for it to cost anything.
 */
const acting = ref(false);
const bannerError = ref<string | null>(null);

function messageOf(reason: unknown, fallback: string): string {
  return reason instanceof ApiError ? reason.message : fallback;
}

onMounted(() => {
  void store.fetch();
  void inbox.load();
});

/* The account switcher changes who "me" is without navigating anywhere,
   and both lists are answered per session — so switching member has to
   re-read them, exactly as the memories list does on the person page. */
watch(
  () => session.currentUserId,
  () => {
    void inbox.refresh();
  },
);

const isEmpty = computed(() => store.trees.data.length === 0);

/** Only honest once the list itself has landed. */
const countsReady = computed(() => store.counts.status === 'ready');

function statValue(ready: boolean, count: number): string {
  return ready ? String(count) : '–';
}

/** The tinted circle each tree card wears. */
function initial(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}

/* ---- answer an invitation (story 2, FR-3.3) ---- */

async function answerInvitation(invitation: Invitation, accept: boolean): Promise<void> {
  if (acting.value) return;
  acting.value = true;
  bannerError.value = null;

  try {
    if (accept) await acceptInvitation(invitation.membershipId);
    else await declineInvitation(invitation.membershipId);
    if (accept) {
      toast.show(
        'celebrate',
        t('toast.joined.title'),
        t('toast.joined.text', { tree: invitation.treeName }),
      );
    }

    /* Accepting changes which trees are mine, so the list itself has to be
       re-read rather than having the new tree pushed into it by hand —
       the list is the server's answer, not a local collection. */
    inbox.invitations.data = inbox.invitations.data.filter(
      (row) => row.membershipId !== invitation.membershipId,
    );
    await store.fetch();
  } catch (reason) {
    bannerError.value = messageOf(
      reason,
      t('home.inviteFailed'),
    );
  } finally {
    acting.value = false;
  }
}

/* ---- answer a nomination (story 10, FR-9.2) ---- */

async function answerNomination(nomination: Successorship, accept: boolean): Promise<void> {
  if (acting.value) return;
  acting.value = true;
  bannerError.value = null;

  try {
    if (accept) await acceptSuccessor(nomination.treeId);
    else await declineSuccessor(nomination.treeId);

    inbox.nominations.data = inbox.nominations.data.filter(
      (row) => row.treeId !== nomination.treeId,
    );
    await store.fetch();
  } catch (reason) {
    bannerError.value = messageOf(
      reason,
      t('home.nominationFailed'),
    );
  } finally {
    acting.value = false;
  }
}

/** An invitation is a date, and the banner says which day it runs out. */
function dayOf(value: string): string {
  return value.slice(0, 10);
}

/* ---- create a tree ---- */

const creating = ref(false);
const name = ref('');
const description = ref('');
const createError = ref<string | null>(null);
const saving = ref(false);

function openForm(): void {
  creating.value = true;
  createError.value = null;
}

function closeForm(): void {
  creating.value = false;
  createError.value = null;
  name.value = '';
  description.value = '';
}

/**
 * FR-2.2 — checked here as well as in the API.
 *
 * The form is `novalidate`, so the browser will submit a one-character name
 * and the API will be the one to refuse it. Catching it first means the
 * message is about *this* form instead of arriving as a paragraph of API
 * error text, and it costs one comparison. The API keeps its own check: a
 * rule the client can be talked out of is not a rule.
 */
function nameProblem(value: string): string | null {
  const length = value.trim().length;
  if (length < 2) return t('home.nameShort');
  if (length > 120) return t('home.nameLong');
  return null;
}

async function onCreate(): Promise<void> {
  if (saving.value) return;
  createError.value = null;

  const problem = nameProblem(name.value);
  if (problem !== null) {
    createError.value = problem;
    return;
  }

  saving.value = true;

  try {
    const tree = await store.create({
      name: name.value.trim(),
      ...(description.value.trim() === '' ? {} : { description: description.value.trim() }),
    });
    closeForm();
    toast.show(
      'grow',
      t('toast.planted.title'),
      t('toast.planted.text', { tree: tree.name }),
    );
    /* Straight into the new tree: making a family and then being shown a
       list containing it would be one screen too many. */
    await router.push({ name: 'tree', params: { treeId: tree.id } });
  } catch (reason) {
    createError.value =
      reason instanceof ApiError
        ? reason.message
        : t('home.createFailed');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <section>
    <header class="head">
      <div class="head__who">
        <BearFace
          mood="happy"
          :size="56"
        />
        <div class="head__text">
          <h1>{{ t('common.myTrees') }}</h1>
          <p class="head__tagline">
            {{ t('home.tagline') }}
          </p>
        </div>
      </div>

      <div class="head__actions">
        <button
          v-if="!creating"
          type="button"
          class="head__action"
          @click="openForm"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
            <circle
              cx="9"
              cy="7"
              r="4"
            />
            <path d="M19 8v6M22 11h-6" />
          </svg>
          {{ t('home.addFamily') }}
        </button>
      </div>
    </header>

    <!-- FR-2.1 — create a tree. Opened in place: three fields, and the
         owner is whoever the cookie says is asking (the API reads it from
         the session, so there is no "owned by" field to fill in). -->
    <form
      v-if="creating"
      class="create"
      novalidate
      @submit.prevent="onCreate"
    >
      <h2 class="create__title">
        {{ t('home.addFamily') }}
      </h2>

      <label for="tree-name">{{ t('home.nameLabel') }}</label>
      <input
        id="tree-name"
        v-model="name"
        type="text"
        name="name"
        minlength="2"
        maxlength="120"
        required
        autofocus
      />

      <label for="tree-description">{{ t('home.descLabel') }} <span class="create__optional">{{ t('home.optional') }}</span></label>
      <textarea
        id="tree-description"
        v-model="description"
        name="description"
        rows="2"
        maxlength="2000"
      />

      <p
        v-if="createError"
        class="create__error"
        role="alert"
      >
        {{ createError }}
      </p>

      <div class="create__actions">
        <button
          type="submit"
          :disabled="saving"
        >
          {{ saving ? t('home.creating') : t('home.create') }}
        </button>
        <button
          type="button"
          class="create__cancel"
          :disabled="saving"
          @click="closeForm"
        >
          {{ t('common.cancel') }}
        </button>
      </div>
    </form>

    <!-- FR-3.2 — what is waiting for me. Rendered before the tree list,
         because an invitation to a family you are not yet in is not
         discoverable from that list (FR-3.5 keeps the tree out of it). -->
    <section
      v-if="inbox.invitations.data.length > 0"
      class="banner"
      aria-labelledby="invitations-title"
    >
      <h2
        id="invitations-title"
        class="banner__title"
      >
        {{ t('home.waiting') }}
      </h2>

      <ul class="banner__list">
        <li
          v-for="invitation in inbox.invitations.data"
          :key="invitation.membershipId"
          class="banner__item"
        >
          <i18n-t
            keypath="home.invitedAs"
            tag="span"
            class="banner__text"
          >
            <template #tree>
              <strong>{{ invitation.treeName }}</strong>
            </template>
            <template #role>
              {{ t(`roles.${invitation.role.toLowerCase()}`) }}
            </template>
            <template #by>
              {{ invitation.invitedBy }}
            </template>
            <template #date>
              {{ dayOf(invitation.expiresAt) }}
            </template>
          </i18n-t>

          <span class="banner__actions">
            <button
              type="button"
              class="banner__button banner__button--go"
              :disabled="acting"
              @click="answerInvitation(invitation, true)"
            >
              {{ t('home.accept') }}
            </button>
            <button
              type="button"
              class="banner__button banner__button--quiet"
              :disabled="acting"
              @click="answerInvitation(invitation, false)"
            >
              {{ t('home.decline') }}
            </button>
          </span>
        </li>
      </ul>
    </section>

    <!-- FR-9.1 — a nomination to take a tree over, which only the nominee
         sees: `GET /successorships` is answered per session. -->
    <section
      v-if="inbox.nominations.data.length > 0"
      class="banner"
      aria-labelledby="nominations-title"
    >
      <h2
        id="nominations-title"
        class="banner__title"
      >
        {{ t('home.successorTitle') }}
      </h2>

      <ul class="banner__list">
        <li
          v-for="nomination in inbox.nominations.data"
          :key="nomination.treeId"
          class="banner__item"
        >
          <i18n-t
            keypath="home.nominated"
            tag="span"
            class="banner__text"
          >
            <template #tree>
              <strong>{{ nomination.treeName }}</strong>
            </template>
            <template #owner>
              {{ nomination.ownerName }}
            </template>
            <template #date>
              {{ dayOf(nomination.nominatedAt) }}
            </template>
          </i18n-t>

          <span class="banner__actions">
            <button
              type="button"
              class="banner__button banner__button--go"
              :disabled="acting"
              @click="answerNomination(nomination, true)"
            >
              {{ t('home.acceptOwnership') }}
            </button>
            <button
              type="button"
              class="banner__button banner__button--quiet"
              :disabled="acting"
              @click="answerNomination(nomination, false)"
            >
              {{ t('home.decline') }}
            </button>
          </span>
        </li>
      </ul>
    </section>

    <p
      v-if="bannerError"
      class="banner__error"
      role="alert"
    >
      {{ bannerError }}
    </p>

    <!-- Hidden while the create form is open and there is nothing else to
         show: "you have no trees — use Add a family" is not something to
         read underneath the Add a family form you are already filling in. -->
    <AsyncState
      v-if="!(creating && isEmpty && store.trees.status === 'ready')"
      :state="store.trees"
      :empty="isEmpty"
      art="none"
      @retry="store.fetch()"
    >
      <template #empty>
        <EmptyHero>
          <h2>{{ t('home.emptyTitle') }}</h2>
          <p class="hero__lead">
            {{ t('home.emptyLead') }}
          </p>
          <p>
            {{ t('home.emptyBody') }}
          </p>
          <button
            type="button"
            class="hero__cta"
            @click="openForm"
          >
            {{ t('home.addFamily') }}
          </button>
        </EmptyHero>
      </template>

      <dl class="stats">
        <div class="stat">
          <dt class="stat__label">
            {{ t('home.statTrees') }}
          </dt>
          <dd class="stat__value">
            {{ store.trees.data.length }}
          </dd>
        </div>
        <div class="stat">
          <dt class="stat__label">
            {{ t('home.statPeople') }}
          </dt>
          <dd class="stat__value">
            {{ statValue(countsReady, store.counts.data.people) }}
          </dd>
        </div>
        <div class="stat">
          <dt class="stat__label">
            {{ t('home.statMemories') }}
          </dt>
          <dd class="stat__value">
            {{ statValue(countsReady, store.counts.data.memories) }}
          </dd>
        </div>
      </dl>

      <!-- The list itself is fine, only the totals are not: a compact line
           rather than the full error box, which would suggest the trees
           below had failed too. -->
      <p
        v-if="store.counts.status === 'error'"
        class="counts"
        role="alert"
      >
        {{ t('home.totalsFailed') }}
        <span class="counts__detail">{{ store.counts.error }}</span>
        <button
          type="button"
          class="counts__retry"
          @click="store.fetch()"
        >
          {{ t('common.tryAgain') }}
        </button>
      </p>

      <ul class="trees">
        <li
          v-for="tree in store.trees.data"
          :key="tree.id"
          class="trees__item"
        >
          <RouterLink
            class="tree"
            :to="`/trees/${tree.id}`"
          >
            <span
              class="tree__mark"
              aria-hidden="true"
            >{{ initial(tree.name) }}</span>
            <span class="tree__text">
              <span class="tree__name">{{ tree.name }}</span>
              <span class="tree__note">{{ tree.description }}</span>
            </span>
            <span
              class="tree__arrow"
              aria-hidden="true"
            >→</span>
          </RouterLink>
        </li>
      </ul>
    </AsyncState>
  </section>
</template>

<style scoped>
/* ---- the header: what this screen is ---- */

.head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.1rem;
}

.head__who {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  min-width: 0;
}

.head__text {
  min-width: 0;
}

.head h1 {
  margin-bottom: 0.15rem;
}

.head__tagline {
  font-size: 0.95rem;
  color: var(--text-muted);
}

.head__actions {
  display: grid;
  justify-items: end;
  gap: 0.3rem;
}

.head__action {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  min-height: var(--control-height);
  padding: 0 1.1rem;
  border: var(--hairline) solid var(--primary);
  border-radius: var(--radius-control);
  background: var(--primary);
  color: var(--surface);
  font-size: 0.9rem;
  font-weight: 600;
  cursor: pointer;
}

/* ---- create a tree: three fields, opened in place ---- */

.create {
  display: grid;
  gap: 0.35rem;
  max-width: 34rem;
  margin-bottom: 1.25rem;
  padding: 1rem 1.1rem 1.1rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--primary);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.create__title {
  margin: 0 0 0.35rem;
  font-size: 1.05rem;
}

.create label {
  margin-top: 0.5rem;
  font-size: 0.9rem;
}

.create__optional {
  color: var(--text-muted);
  font-weight: 400;
}

.create input,
.create textarea {
  padding: 0.45rem 0.5rem;
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-control);
  font: inherit;
  resize: vertical;
}

.create__error {
  margin: 0.6rem 0 0;
  padding: 0.5rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-card);
  font-size: 0.88rem;
}

.create__actions {
  display: flex;
  gap: 0.6rem;
  margin-top: 0.75rem;
}

.create__cancel {
  background: var(--surface);
  border: var(--hairline) solid var(--border);
}

/* ---- the two M4 banners: something is waiting for you ---- */

.banner {
  margin-bottom: 1.1rem;
  padding: 0.85rem 1rem 0.95rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--primary);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.banner__title {
  margin: 0 0 0.5rem;
  font-size: 1rem;
}

.banner__list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 0.6rem;
}

.banner__item {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.banner__text {
  flex: 1 1 18rem;
  min-width: 0;
  font-size: 0.92rem;
}

.banner__actions {
  display: flex;
  gap: 0.5rem;
}

.banner__button {
  font: inherit;
  font-size: 0.88rem;
  min-height: var(--control-height);
  padding: 0 0.9rem;
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-control);
  cursor: pointer;
}

.banner__button:disabled {
  opacity: 0.5;
  cursor: default;
}

.banner__button--go {
  border-color: var(--primary);
  background: var(--primary);
  color: var(--surface);
  font-weight: 600;
}

.banner__button--quiet {
  background: var(--surface);
  color: var(--text);
}

.banner__error {
  margin: -0.5rem 0 1.1rem;
  padding: 0.5rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-card);
  background: var(--surface);
  font-size: 0.88rem;
}

/* ---- three counts, the tree view's own cards ---- */

.stats {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
  margin: 0 0 1.25rem;
}

.stat {
  display: flex;
  flex-direction: column;
  /* The label wraps at 390px but not at 1280px. Pushing the value to the
     bottom of each card keeps the three numbers on one line whichever of
     the two is showing. */
  justify-content: space-between;
  padding: 0.6rem 0.85rem 0.7rem;
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.stat__label {
  font-size: 0.75rem;
  color: var(--text-muted);
}

.stat__value {
  margin: 0;
  font-size: 1.5rem;
  font-weight: 700;
  line-height: 1.25;
}

/* ---- the totals failing on their own ---- */

/* A sentence with a button at the end of it, not a box: the trees below are
   fine, and this must not read like they are not. Flows as text, so it
   wraps where the sentence does rather than stacking its parts. */
.counts {
  margin: -0.6rem 0 1.1rem;
  padding: 0.5rem 0.75rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--danger);
  border-radius: var(--radius-card);
  background: var(--surface);
  font-size: 0.85rem;
}

.counts__detail {
  color: var(--text-muted);
  font-family: monospace;
  font-size: 0.8rem;
}

.counts__retry {
  display: inline-flex;
  align-items: center;
  min-height: auto;
  margin-left: 0.35rem;
  padding: 0.15rem 0.7rem;
  font-size: 0.82rem;
  vertical-align: baseline;
}

/* ---- one card per tree, the reference's card treatment ---- */

.trees {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 30rem), 1fr));
  gap: 0.75rem;
}

.trees__item {
  display: flex;
  min-width: 0;
}

.tree {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  flex: 1;
  min-width: 0;
  padding: 0.9rem 1rem;
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text);
  text-decoration: none;
  transition:
    border-color 0.15s ease,
    background-color 0.15s ease;
}

.tree:hover {
  border-color: var(--primary);
  background: var(--primary-soft);
  text-decoration: none;
}

.tree__mark {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 2.4rem;
  height: 2.4rem;
  border-radius: 50%;
  background: var(--primary-soft);
  color: var(--primary);
  font-size: 0.9rem;
  font-weight: 700;
}

.tree:hover .tree__mark {
  background: var(--surface);
}

.tree__text {
  display: grid;
  gap: 0.1rem;
  min-width: 0;
}

.tree__name {
  font-weight: 600;
}

.tree__note {
  font-size: 0.85rem;
  color: var(--text-muted);
}

.tree__arrow {
  margin-left: auto;
  color: var(--primary);
}
</style>
