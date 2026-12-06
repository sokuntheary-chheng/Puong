# Khmer (ខ្មែរ)

The language button in the header switches the whole application between English
and Khmer. The choice is kept on the person's own device, and — once signed in —
on their account, so the emails follow it.

## ⚠ It has not been read by a Khmer speaker

Every Khmer string was written by an AI assistant. It is meant to be
understandable and consistent, but word choice (especially for technical words —
"authenticator", "recovery code", "owner", "successor"), politeness level and
tone need a native speaker. Until one has read it, treat it as a good first draft,
not as finished text.

## What is translated

- the shell: header, footer, language and theme buttons, notifications, dialogs;
- signing in, registering, two-step login, forgotten and reset passwords, email
  confirmation, **account and security** (including deleting an account);
- the home page, the **family tree** screen, the **person** page, the **memory**
  form, **search**, tree settings and succession, the person and relation forms,
  and every loading / empty / error state;
- the validation messages shown beside the forms;
- **the emails**: subject and body of all six (confirm your email, reset your
  password, password changed, invitation, new sign-in, account deleted), in the
  language saved on the account (`api/src/mail/templates.ts`).

## What is not

- **Messages that come from the server** (for example "Email or password is
  incorrect.", or the explanation of why a link would make a loop) arrive in
  English. A server-side message catalogue would fix that.
- **The privacy policy and terms of use** stay English, on purpose: legal text
  should be translated by a person, not a machine. The pages say so when the
  interface is in Khmer.
- Names, dates and anything a family typed is shown as written.

## How a reviewer corrects it

- Interface: `web/src/i18n/km.ts`. It has the same shape as `en.ts` and is
  **type-checked against it**, so a missing line is a compile error. `{name}`,
  `{count}` … are placeholders: keep them, in any position the sentence needs.
  The unit test `i18n.test.ts` fails if a placeholder is dropped.
- Emails: `api/src/mail/templates.ts` (the `km` branches). `api/src/mail/templates.spec.ts`
  checks every Khmer email carries the name and the links.
- Fonts: no web font is downloaded. Khmer renders with the system's own
  (Khmer UI / Leelawadee UI on Windows, Noto Sans Khmer on Android and Linux,
  Khmer Sangam MN on Apple devices) — see `--font` in `web/src/style.css`.

To add a third language: add `xx.ts` next to `km.ts`, register it in
`web/src/i18n/index.ts`, accept it in `api/src/mail/templates.ts` (`LOCALES`,
`pickLocale`) and in the DTOs that validate `locale`.
