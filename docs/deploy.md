# Before this goes on a real server

The compose stack runs as-is on a laptop. Putting it where a family can reach it
adds five jobs. None is hard; each is something the repository cannot do for you,
because the answer is yours.

## 1. Real email

Without it nobody can confirm an address or reset a password: a production build
with no SMTP **sends nothing and prints nothing** (on purpose — a reset link in a
log is a working password).

Set these in the root `.env` (they are passed through by `docker-compose.yml`):

| Variable | Example | Notes |
|---|---|---|
| `SMTP_HOST` | `smtp.example.com` | setting this is what turns real sending on |
| `SMTP_PORT` | `587` | `465` with `SMTP_SECURE=true` for implicit TLS |
| `SMTP_SECURE` | `false` | `true` only for port 465 |
| `SMTP_USER`, `SMTP_PASS` | | leave both empty for a relay that needs no login |
| `MAIL_FROM` | `Puong <no-reply@your-domain>` | must be an address your provider lets you send as |
| `APP_URL` | `https://puong.your-domain` | where the links in the emails point — **the web app**, not the API |
| `MAIL_MODE` | *(unset)* | leave unset in production; `console` prints mail to the log and is for laptops |

Any provider that speaks SMTP works (your host, Mailgun, Postmark, SES, Brevo, a
Gmail app password for a family of five). Then check, in this order:

1. `docker compose up -d --build`, then register a test account → the confirmation
   email arrives. If not, `docker compose logs api` says why (`Could not send …`).
2. **Forgot password** → the reset email arrives, the link opens `APP_URL/reset-password`.
3. For the address's reputation, add SPF and DKIM records for the sending domain
   (your provider's dashboard lists them); without them the mail goes to spam.

## 2. Backups off the machine

`./backups/` is on the same disk as the database. Set `OFFSITE_COMMAND` so every
backup is also copied elsewhere, and test it — see [backup.md](backup.md).
**Rehearse a restore** on a spare database before you need one; a backup nobody
has restored is a hope.

## 3. Secrets

- `JWT_SECRET`: long and random (`openssl rand -base64 48`). Changing it signs
  everybody out.
- `TOTP_SECRET_KEY`: set it once and keep it. Two-step login seeds are encrypted
  with it; if it is lost or changed, every enrolled authenticator stops working.
  (If unset it falls back to `JWT_SECRET`, which is why rotating that one is
  dangerous.)
- `POSTGRES_PASSWORD`: not the demo one.
- The root `.env` is gitignored. Keep it that way, and back it up *separately*
  from the data.

## 4. TLS and the cookie

Serve the site over HTTPS (a reverse proxy such as Caddy or nginx with a
certificate), then set `COOKIE_SECURE=true` and `TRUST_PROXY=true` so the session
cookie is marked `Secure` and the rate limiter sees the visitor's address rather
than the proxy's. Over plain `http` a `Secure` cookie is dropped, which is why
the demo has it off.

Also for production: hide the demo footer and the seeded-password hint (they
exist so a lecturer can click around), and do not run the `seed` service — it
**replaces all data**.

## 5. A legal review

`/privacy` and `/terms` are written from what the application actually does, and
they are a good first draft. They are **not legal advice**. Before real people
use it, have somebody qualified check, for your country and your family:

- [ ] **Who is the controller** — the person or organisation that runs this
      installation — and is the contact address (`VITE_CONTACT_EMAIL`) one that
      is read? Put it in the root `.env` and rebuild the web image.
- [ ] **Your law.** Cambodia has no comprehensive data-protection statute at the
      time of writing; if relatives live in the EU/UK (GDPR), California (CCPA),
      Singapore (PDPA) or elsewhere, their rights may apply to their data.
- [ ] **Living relatives and children.** The tree holds names, birth dates, photos
      and stories of people who never created an account. The policy says only add
      what you would be comfortable with the person reading; check that this is
      enough where you are, and what you will do when a relative asks for removal.
- [ ] **Retention.** Backups keep deleted data for `BACKUP_KEEP_DAYS` (14). The
      policy says so; make sure the number is one you can stand behind.
- [ ] **Account deletion.** The button removes the account and private memories;
      shared people and memories stay under the tree owner (the policy says so).
      Decide whether that matches your promises, and whether you also want an
      "export my data" button.
- [ ] **Languages.** The legal pages are English-only on purpose. If your family
      reads Khmer, have a person translate them — do not machine-translate legal
      text.
- [ ] **Terms.** The disclaimers, the limits on what you promise ("as is"), and
      the rules on what may be uploaded.

## Checklist

- [ ] SMTP works (confirmation, reset, invitation, password-changed, new sign-in).
- [ ] An off-site backup ran, and a restore was rehearsed.
- [ ] `JWT_SECRET`, `TOTP_SECRET_KEY`, `POSTGRES_PASSWORD` are real and stored safely.
- [ ] HTTPS, `COOKIE_SECURE=true`, `TRUST_PROXY=true`.
- [ ] `VITE_CONTACT_EMAIL` set; privacy and terms reviewed.
- [ ] Demo footer and password hint hidden; the `seed` service not run.
- [ ] Khmer text read by a native speaker ([khmer.md](khmer.md)).
