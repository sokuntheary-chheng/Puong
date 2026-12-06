<script setup lang="ts">
import LegalPage from '../components/LegalPage.vue';

const contact =
  (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || '';
</script>

<template>
  <LegalPage
    title="Terms of use"
    updated="6 December 2026"
  >
    <p>
      By creating an account or using Puong you agree to these terms. They are
      short on purpose. Puong is run by
      <template v-if="contact">
        <a :href="`mailto:${contact}`">{{ contact }}</a>
      </template>
      <template v-else>
        the administrator of this installation
      </template>
      (“we”).
    </p>

    <h2>Your account</h2>
    <ul>
      <li>Give a real email address you can read — it is how you get back in.</li>
      <li>
        Keep your password to yourself, and turn on two-step login if you can.
        What happens under your account is your responsibility.
      </li>
      <li>One person, one account.</li>
    </ul>

    <h2>What you put in</h2>
    <ul>
      <li>
        What you add is yours. You allow us to store it and show it to the
        people you chose to share the tree with — nothing more.
      </li>
      <li>
        Add only what you have the right to add. Photographs and stories about
        living people should be shared with their agreement.
      </li>
      <li>
        No unlawful, abusive or hateful content, and nothing that exposes
        someone to harm.
      </li>
    </ul>

    <h2>Trees and roles</h2>
    <p>
      The owner of a tree decides who may view it and who may add to it, and may
      hand it to a successor. Deleting a tree deletes everything in it for
      everyone, permanently. Be sure before you do.
    </p>

    <h2>Using the service fairly</h2>
    <p>
      Do not try to break in, overload the service, collect other people's
      information, or use Puong to send spam. We may suspend an account that
      does.
    </p>

    <h2>No guarantees</h2>
    <p>
      Puong is provided as it is. We take backups and do our best to keep it
      running, but we cannot promise it will always be available or that nothing
      will ever be lost. Keep your own copies of what matters most — especially
      photographs.
    </p>

    <h2>Ending</h2>
    <p>
      You can stop using Puong at any time and ask for your account to be
      removed (see the privacy policy). We may end the service or change these
      terms; if the change matters, you will be told before it applies to you.
    </p>

    <h2>Questions</h2>
    <p>
      Write to
      <template v-if="contact">
        <a :href="`mailto:${contact}`">{{ contact }}</a>.
      </template>
      <template v-else>
        the administrator of this installation.
      </template>
    </p>
  </LegalPage>
</template>
