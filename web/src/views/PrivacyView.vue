<script setup lang="ts">
import LegalPage from '../components/LegalPage.vue';

/**
 * What the application actually does with data — written from the code, not
 * from a template. If behaviour changes (a new cookie, a new email, an
 * analytics tool), this page changes in the same commit.
 *
 * The contact is the operator of *this installation*: set `VITE_CONTACT_EMAIL`
 * when building the web image, or the page says "the administrator".
 */
const contact =
  (import.meta.env.VITE_CONTACT_EMAIL as string | undefined)?.trim() || '';
</script>

<template>
  <LegalPage
    pose="lock"
    title="Privacy policy"
    updated="6 December 2026"
  >
    <p>
      Puong is a place for a family to keep its tree and its memories. This
      page says what is stored, who can see it, and what you can ask for. It
      describes this installation of Puong, which is run by
      <template v-if="contact">
        <a :href="`mailto:${contact}`">{{ contact }}</a>
      </template>
      <template v-else>
        its administrator
      </template>
      — the person to write to about anything below.
    </p>

    <h2>What is stored</h2>
    <ul>
      <li>
        <strong>Your account:</strong> your email address, the name you chose to
        show, and your password — kept only as a one-way scrambled value (a
        bcrypt hash) that nobody, including the administrator, can turn back
        into the password.
      </li>
      <li>
        <strong>Two-step login,</strong> if you turn it on: the shared secret,
        stored encrypted, and your recovery codes, stored only as hashes.
      </li>
      <li>
        <strong>What you add to a family tree:</strong> people (names, dates,
        notes), the links between them, memories (text and photographs), and
        who belongs to which tree with what role.
      </li>
      <li>
        <strong>Where you signed in from:</strong> a short label for each
        browser-and-system you have used, such as “Chrome on Windows”, and when
        it was last seen — enough to tell you about a sign-in that looks new.
        Not your address, and not the browser’s full identification.
      </li>
      <li>
        <strong>Your language:</strong> English or Khmer, so the emails come in
        the language you read.
      </li>
      <li>
        <strong>Housekeeping:</strong> when an invitation was sent, when you last
        signed out everywhere, and single-use links for confirming your email or
        resetting your password (stored only as hashes, and deleted or expired
        within a day).
      </li>
    </ul>

    <h2>Emails</h2>
    <p>
      Puong sends email only about your account: confirming your address, a
      password reset you asked for, a notice that someone invited you to a tree,
      an alert when your password changes, and a notice when your account is
      signed in to from a browser or system it has not been used from before.
      No newsletters, no marketing.
    </p>

    <h2>Cookies and your browser</h2>
    <ul>
      <li>
        One cookie, <code>puong_session</code>, keeps you signed in. It cannot be
        read by scripts on the page, is not sent to other websites, and lasts at
        most seven days.
      </li>
      <li>
        Your browser also remembers two preferences on your own device — light or
        dark, and your language. They are never sent to the server.
      </li>
      <li>
        There is <strong>no analytics, no advertising and no third-party
          tracker</strong>, and the pages load nothing from other companies — not
        even fonts.
      </li>
    </ul>

    <h2>Who can see what</h2>
    <ul>
      <li>
        Members of a tree see that tree, according to their role (owner,
        contributor or viewer). People who are not members cannot tell the tree
        exists.
      </li>
      <li>
        A memory marked <em>private</em> is visible only to the person who wrote
        it.
      </li>
      <li>
        The administrator of the server can technically reach the database and
        the stored photographs. Photographs are not encrypted on disk.
      </li>
    </ul>

    <h2>Living relatives and children</h2>
    <p>
      A family tree contains information about people who did not sign up. Add
      details about living relatives only if they would expect it — ask first —
      and think twice before adding photographs or dates of birth of children.
      The owner of a tree is responsible for what is in it.
    </p>

    <h2>Keeping and deleting</h2>
    <ul>
      <li>
        Owners can delete a whole tree, and contributors can delete people and
        memories they added. Deleting is permanent.
      </li>
      <li>
        You can delete your <em>account</em> yourself under
        <em>Account and security</em>. It removes your sign-in details, your
        memberships, and every memory you kept private. People you added and
        memories you shared with a tree are the family’s record, so they stay —
        under the tree’s owner rather than your name. If you own a tree you must
        hand it over or delete it first, so a family is never left without
        someone responsible for it.
      </li>
      <li>
        To see or correct what is stored about you, or to have something
        removed that the button does not reach, write to the contact above.
      </li>
      <li>
        Backups are kept for 14 days by default, so something you delete can
        remain in a backup for that long before it is gone for good.
      </li>
    </ul>

    <h2>Security</h2>
    <p>
      Passwords are hashed, sessions can be revoked, sign-in attempts are rate
      limited, and two-step login is available under <em>Account and security</em>.
      No system is perfectly secure; if you think your account was accessed by
      someone else, change your password and write to the contact above.
    </p>

    <h2>Changes</h2>
    <p>
      If this page changes in a way that matters, the date at the top changes
      and, for something significant, you will be told when you next sign in.
    </p>
  </LegalPage>
</template>
