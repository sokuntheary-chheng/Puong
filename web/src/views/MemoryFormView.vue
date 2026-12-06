<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import BearScene from '../components/BearScene.vue';
import { useStringParam } from '../composables/useRouteString';
import { useToast } from '../composables/useToast';
import { ApiError, uploadPhoto } from '../services/api';
import { useMemoriesStore } from '../stores/memories';
import type { MemoryVisibility } from '../types';
import {
  ALLOWED_IMAGE_LABELS,
  MAX_IMAGE_MB,
  isFormValid,
  validateBody,
  validateHappenedAt,
  validateMemory,
  validatePhoto,
  validateTitle,
} from '../utils/memoryValidation';
import type { FieldName } from '../utils/memoryValidation';
import { localiseValidation } from '../utils/validationText';

/**
 * /trees/:treeId/people/:personId/memories/new — M1 item 4.
 *
 * The M1 checklist's "one form with client-side validation". The rules
 * themselves live in src/utils/memoryValidation.ts so that the M2 service
 * layer can apply the same ones server-side; this component only decides
 * when to show them.
 *
 * Error strategy: nothing is marked invalid until the user has either tried
 * to submit or left a field. Reporting a required title before the user has
 * had a chance to type it is the most common way a form feels like it is
 * scolding you, and it also breaks screen readers that announce on focus.
 */
const treeId = useStringParam('treeId');
const personId = useStringParam('personId');
const memories = useMemoriesStore();
const toast = useToast();
const { t, locale } = useI18n();

const title = ref('');
const body = ref('');
const happenedAt = ref('');
const visibility = ref<MemoryVisibility>('TREE');
const photo = ref<File | null>(null);
const photoName = ref('');

const submitted = ref(false);
const accepted = ref(false);

/**
 * The photograph's own request, and its own way of failing.
 *
 * Kept apart from `memories.created` because the two are different steps:
 * this one happens *before* the memory exists, so a failure here means
 * nothing was saved at all, while a failure there means the photograph went
 * up and the memory did not. Saying which one it was is the whole reason
 * for a separate message.
 */
const uploading = ref(false);
const uploadError = ref<string | null>(null);

type Touched = Record<FieldName, boolean>;
const touched = reactive<Touched>({
  title: false,
  body: false,
  happenedAt: false,
  photo: false,
});

const errors = computed(() =>
  validateMemory({
    title: title.value,
    body: body.value,
    happenedAt: happenedAt.value,
    photo: photo.value,
  }),
);

const isValid = computed(() => isFormValid(errors.value));

/** Show an error once the field has been submitted or left. */
function errorFor(field: FieldName): string | null {
  if (!submitted.value && !touched[field]) return null;
  return localiseValidation(errors.value[field], t, locale.value);
}

function onBlur(field: FieldName): void {
  touched[field] = true;
}

function onFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  const file = input.files?.[0] ?? null;
  photo.value = file;
  photoName.value = file?.name ?? '';
  touched.photo = true;
}

function clearPhoto(): void {
  photo.value = null;
  photoName.value = '';
  touched.photo = true;
}

async function onSubmit(): Promise<void> {
  submitted.value = true;
  accepted.value = false;
  uploadError.value = null;
  memories.clearCreated();

  if (!isValid.value) {
    /* Focus the first field that is wrong, so the keyboard user is taken
       to the problem instead of having to hunt for it. */
    const order: FieldName[] = ['title', 'body', 'happenedAt', 'photo'];
    const firstBad = order.find((f) => errors.value[f] !== undefined);
    if (firstBad) {
      document.getElementById(`memory-${firstBad}`)?.focus();
    }
    return;
  }

  /* FR-6.2 — the photograph goes up first, on its own request, and only its
     url joins the memory. If the upload fails nothing is written: a memory
     that claims a photograph it does not have is worse than no memory, and
     the user is told which of the two went wrong. */
  let photoUrl: string | undefined;
  if (photo.value !== null) {
    uploading.value = true;
    try {
      photoUrl = (await uploadPhoto(photo.value)).url;
    } catch (reason) {
      uploadError.value =
        reason instanceof ApiError
          ? reason.message
          : t('memoryForm.uploadFailed');
      return;
    } finally {
      uploading.value = false;
    }
  }

  accepted.value = await memories.create({
    treeId: treeId.value,
    personId: personId.value,
    title: title.value,
    body: body.value,
    happenedAt: happenedAt.value,
    visibility: visibility.value,
    photoUrl,
  });
  if (accepted.value) {
    toast.show(
      'star',
      t('toast.memoryKept.title'),
      t('toast.memoryKept.text'),
    );
  }
}

function resetForm(): void {
  title.value = '';
  body.value = '';
  happenedAt.value = '';
  visibility.value = 'TREE';
  clearPhoto();
  uploadError.value = null;
  submitted.value = false;
  accepted.value = false;
  for (const key of Object.keys(touched) as FieldName[]) touched[key] = false;
}

/* Live hints, so the rule is visible before the user trips over it. */
const titleHint = computed(
  () =>
    localiseValidation(validateTitle(title.value), t, locale.value) ??
    t('memoryForm.required'),
);
const bodyHint = computed(
  () =>
    localiseValidation(validateBody(body.value), t, locale.value) ??
    t('memoryForm.required'),
);
const dateHint = computed(
  () =>
    localiseValidation(validateHappenedAt(happenedAt.value), t, locale.value) ??
    t('memoryForm.optional'),
);
const photoHint = computed(
  () =>
    localiseValidation(validatePhoto(photo.value), t, locale.value) ??
    t('memoryForm.photoOptional', { types: ALLOWED_IMAGE_LABELS, max: MAX_IMAGE_MB }),
);

const acceptedSummary = computed(() => [
  [t('memoryForm.sumTree'), treeId.value],
  [t('memoryForm.sumPerson'), personId.value],
  [t('memoryForm.sumTitle'), title.value.trim()],
  [t('memoryForm.sumBody'), body.value.trim()],
  [
    t('memoryForm.sumOccurred'),
    happenedAt.value === '' ? t('memoryForm.noDate') : happenedAt.value,
  ],
  [
    t('memoryForm.sumVisibility'),
    visibility.value === 'TREE' ? t('memoryForm.visTree') : t('memoryForm.visPrivate'),
  ],
  [
    t('memoryForm.sumPhoto'),
    photoName.value === '' ? t('memoryForm.none') : photoName.value,
  ],
]);
</script>

<template>
  <section>
    <p class="crumb">
      <RouterLink :to="{ name: 'person', params: { treeId, personId } }">
        {{ personId }}
      </RouterLink>
      / {{ t('memoryForm.crumbNew') }}
    </p>

    <h1>{{ t('memoryForm.heading') }}</h1>

    <form
      novalidate
      class="form"
      @submit.prevent="onSubmit"
    >
      <!-- Title -->
      <div
        class="field"
        :class="{ 'field--invalid': errorFor('title') }"
      >
        <label for="memory-title">{{ t('memoryForm.title') }}</label>
        <input
          id="memory-title"
          v-model="title"
          type="text"
          name="title"
          autocomplete="off"
          :aria-invalid="errorFor('title') ? 'true' : undefined"
          aria-describedby="memory-title-hint"
          @blur="onBlur('title')"
        />
        <p
          id="memory-title-hint"
          class="field__hint"
          :class="{ 'field__hint--error': errorFor('title') }"
        >
          {{ errorFor('title') ?? titleHint }}
        </p>
      </div>

      <!-- Body -->
      <div
        class="field"
        :class="{ 'field--invalid': errorFor('body') }"
      >
        <label for="memory-body">{{ t('memoryForm.body') }}</label>
        <textarea
          id="memory-body"
          v-model="body"
          name="body"
          rows="6"
          :aria-invalid="errorFor('body') ? 'true' : undefined"
          aria-describedby="memory-body-hint"
          @blur="onBlur('body')"
        />
        <p
          id="memory-body-hint"
          class="field__hint"
          :class="{ 'field__hint--error': errorFor('body') }"
        >
          {{ errorFor('body') ?? bodyHint }}
        </p>
      </div>

      <!-- Occurred -->
      <div
        class="field"
        :class="{ 'field--invalid': errorFor('happenedAt') }"
      >
        <label for="memory-happenedAt">{{ t('memoryForm.occurred') }}</label>
        <input
          id="memory-happenedAt"
          v-model="happenedAt"
          type="date"
          name="happenedAt"
          :aria-invalid="errorFor('happenedAt') ? 'true' : undefined"
          aria-describedby="memory-happenedAt-hint"
          @blur="onBlur('happenedAt')"
        />
        <p
          id="memory-happenedAt-hint"
          class="field__hint"
          :class="{ 'field__hint--error': errorFor('happenedAt') }"
        >
          {{ errorFor('happenedAt') ?? dateHint }}
        </p>
      </div>

      <!-- Visibility (FR-6.6) -->
      <fieldset class="field">
        <legend>{{ t('memoryForm.who') }}</legend>
        <label class="choice">
          <input
            v-model="visibility"
            type="radio"
            name="visibility"
            value="TREE"
          />
          <span>
            {{ t('memoryForm.everyone') }}
            <small>{{ t('memoryForm.everyoneHint') }}</small>
          </span>
        </label>
        <label class="choice">
          <input
            v-model="visibility"
            type="radio"
            name="visibility"
            value="PRIVATE"
          />
          <span>
            {{ t('memoryForm.onlyMe') }}
            <small>{{ t('memoryForm.onlyMeHint') }}</small>
          </span>
        </label>
      </fieldset>

      <!-- Photograph (FR-6.2) -->
      <div
        class="field"
        :class="{ 'field--invalid': errorFor('photo') }"
      >
        <label for="memory-photo">{{ t('memoryForm.photo') }}</label>
        <input
          id="memory-photo"
          type="file"
          name="photo"
          accept="image/jpeg,image/png,image/webp"
          :aria-invalid="errorFor('photo') ? 'true' : undefined"
          aria-describedby="memory-photo-hint"
          @change="onFileChange"
        />
        <p
          id="memory-photo-hint"
          class="field__hint"
          :class="{ 'field__hint--error': errorFor('photo') }"
        >
          {{ errorFor('photo') ?? photoHint }}
        </p>
        <p
          v-if="photoName"
          class="field__chosen"
        >
          {{ photoName }}
          <button
            type="button"
            @click="clearPhoto"
          >
            {{ t('memoryForm.remove') }}
          </button>
        </p>
      </div>

      <p
        v-if="uploadError"
        class="form__summary"
        role="alert"
      >
        {{ t('memoryForm.refused', { error: uploadError }) }}
      </p>

      <div class="actions">
        <button
          type="submit"
          :disabled="uploading || memories.created.status === 'loading'"
        >
          {{
            uploading
              ? t('memoryForm.uploading')
              : memories.created.status === 'loading'
                ? t('common.saving')
                : t('memoryForm.save')
          }}
        </button>
        <button
          type="button"
          class="actions__secondary"
          @click="resetForm"
        >
          {{ t('memoryForm.clear') }}
        </button>
      </div>

      <p
        v-if="submitted && !isValid"
        class="form__summary"
        role="alert"
      >
        {{ t('memoryForm.attention', { n: Object.keys(errors).length }) }}
      </p>

      <p
        v-if="memories.created.status === 'error'"
        class="form__summary"
        role="alert"
      >
        {{ t('memoryForm.saveFailed', { error: memories.created.error }) }}
      </p>
    </form>

    <div
      v-if="accepted"
      class="accepted"
      role="status"
    >
      <BearScene
        class="accepted__bear"
        pose="thumbs"
        :size="96"
      />
      <h2>{{ t('memoryForm.saved') }}</h2>
      <p>
        {{ t('memoryForm.written', { id: memories.created.data?.id ?? '' }) }}
      </p>
      <dl>
        <template
          v-for="[label, value] in acceptedSummary"
          :key="label"
        >
          <dt>{{ label }}</dt>
          <dd>{{ value }}</dd>
        </template>
      </dl>
      <RouterLink
        class="accepted__back"
        :to="{ name: 'person', params: { treeId, personId } }"
      >
        {{ t('memoryForm.back') }}
      </RouterLink>
    </div>
  </section>
</template>

<style scoped>
.crumb {
  font-size: 0.9rem;
  color: var(--text-muted);
}

.form {
  display: grid;
  gap: 1.25rem;
  max-width: 34rem;
  margin-top: 1.25rem;
}

.field {
  display: grid;
  gap: 0.3rem;
  border: 0;
  padding: 0;
  margin: 0;
}

.field > label,
.field > legend {
  font-weight: 600;
  font-size: 0.95rem;
}

.field input[type='text'],
.field input[type='date'],
.field textarea {
  width: 100%;
}

.field--invalid input,
.field--invalid textarea {
  border-color: var(--danger);
}

.field__hint {
  font-size: 0.82rem;
  color: var(--text-muted);
}

.field__hint--error {
  color: var(--danger);
  font-weight: 600;
}

.field__chosen {
  font-size: 0.85rem;
}

.choice {
  display: flex;
  gap: 0.5rem;
  align-items: flex-start;
  margin-top: 0.4rem;
  font-weight: 400;
}

.choice small {
  display: block;
  color: var(--text-muted);
  font-weight: 400;
}

.actions {
  display: flex;
  gap: 0.75rem;
}

.actions__secondary {
  background: var(--surface);
  border: var(--hairline) solid var(--border);
}

.form__summary {
  color: var(--danger);
  font-weight: 600;
}

.accepted__bear {
  float: right;
  margin: 0 0 0.5rem 1rem;
}

.accepted {
  margin-top: 1.5rem;
  padding: 1rem 1.1rem;
  border: var(--hairline) solid var(--border);
  border-left: 3px solid var(--success);
  border-radius: var(--radius-card);
  background: var(--surface);
}

.accepted h2 {
  margin: 0 0 0.25rem;
  font-size: 1.05rem;
}

.accepted p {
  margin: 0 0 0.75rem;
  font-size: 0.9rem;
  color: var(--text-muted);
}

.accepted dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.2rem 1rem;
  margin: 0;
  font-size: 0.9rem;
}

.accepted dt {
  color: var(--text-muted);
}

.accepted dd {
  margin: 0;
}

.accepted__back {
  display: inline-flex;
  align-items: center;
  min-height: var(--control-height);
  margin-top: 0.85rem;
  padding: 0 1rem;
  border: var(--hairline) solid var(--border);
  border-radius: var(--radius-control);
  background: var(--surface);
  color: var(--text);
  font-size: 0.9rem;
  font-weight: 600;
  text-decoration: none;
}

.accepted__back:hover {
  border-color: var(--primary);
  color: var(--primary);
  text-decoration: none;
}
</style>
