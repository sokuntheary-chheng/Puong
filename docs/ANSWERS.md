# "Explain it" answers, weeks 6–10, for Puong

The course's weekly practice sheets each end with five short questions about the
reference app (Campus Events). The same ideas are used in this project, so the
answers below are given **in terms of Puong's own code** — each one points at the
file that does the thing, because the final defence asks for exactly that.
(`MILESTONES.md` holds the longer milestone answers M0–M5.)

---

## Week 6 — a REST API with NestJS

**1. `DELETE` returns 204, and the second call returns 404. Is it still idempotent?**
Yes. Idempotent means the *state of the server* after N identical calls equals the
state after one — not that every call returns the same status. After the first
`DELETE /trees/:id` the tree is gone; the second changes nothing, and the 404 just
reports that. (`TreesService.remove` maps Prisma's "record not found" to a 404 with
the id in the message.)

**2. The Vue app on port 5173 calls the API on port 3000. Which program blocks the
response when CORS is not configured, and why can `curl` read it anyway?**
The *browser* blocks it: it fetches the response, sees no `Access-Control-Allow-Origin`
for its origin, and refuses to hand it to the page's JavaScript. `curl` is not a
page running someone else's script, so there is no same-origin policy to enforce.
This project avoids the question in both modes — Vite proxies `/api` in development
and nginx does in production, so the page and the API share one origin
(`vite.config.ts`, `web/app.conf`).

**3. A controller never writes `new Service()`. Who creates it, when, and how many?**
Nest's dependency-injection container. It reads each constructor's parameter types
when the application boots, builds one instance of every provider (the default scope
is a singleton), and passes it in. `PeopleController` receives the one
`PeopleService`, which receives the one `PrismaService` — which is also why a unit
test can build a service by hand with a fake database (`src/testing/prisma-mock.ts`).

**4. A client sends `"booked": 50` / `"ownerId": "u2"`. Which line refuses it?**
The global `ValidationPipe` in `main.ts`, with `whitelist: true` and
`forbidNonWhitelisted: true`: a property no DTO declares is a **400**
("property ownerId should not exist"). Without it the field would either be silently
ignored or — worse, with a spread into `prisma.create` — written. Here it can't be
written either way, because ownership is taken from the session, not the body.

**5. Why is a rule like "last owner can't leave" in the service and not in the
controller or only in the Vue form?**
The service is the one place every caller goes through, and the only place that is
also able to read the rows the rule depends on (`MembershipsService.assertNotLastOwner`
counts the other owners). The Vue form is a convenience — anyone can send the request
without it — and the controller should only translate HTTP into a method call.

## Week 7 — PostgreSQL and Prisma

**1. Why does `Membership` have `treeId` and `userId` columns, while `Tree` has no
`membershipIds` column?**
In a one-to-many relation the "many" side holds the foreign key. A row can have only
one tree, so one column on the child says it all; a list on the parent would have to
be kept in sync on every insert and delete and could disagree with the child.
Prisma's `memberships Membership[]` on `Tree` is a *virtual* relation field.

**2. A value like "booked" could be computed with `COUNT` over rows; why would you ever store it, and what does Puong do?**
The design chooses the other side of this trade: nothing derived is stored. A
profile's "complete" badge (FR-4.3) and a person's generation
(`api/src/common/generations.ts`) are computed from the data every time, so they
cannot drift. (This is the answer to the M0 question about the cut story 8.) Where a
stored counter *is* kept, the code that changes the underlying rows must do both in
one transaction — see `TreesService.create` and `acceptSuccessor`.

**3. `prisma migrate dev` vs `prisma generate`: which changes the database?**
`migrate dev` — it diffs the schema against the migration history, writes SQL into
`prisma/migrations/`, and applies it. `generate` only rebuilds the typed client in
`node_modules` and never touches the database. (In production `migrate deploy` applies
committed migrations only; the Dockerfile runs `prisma generate` too, because the
runtime image has its own `node_modules`.)

**4. A page lists 20 trees with their memberships. One version runs 1 query, another
21. Name the problem.**
The N+1 query problem: one query for the list, then one per row. `include` (or
`select` with a relation) makes Prisma fetch the related rows in the same round-trip
set. `MembershipsService.mine` is the example here — it includes the tree and its
owner's name in one call so rendering the invitation banner costs one request, not one
per invitation.

**5. Two people do the same thing at the same moment. Why can read-check-write fail
where a constraint cannot?**
Between "read" and "write" another request can slip in, so both pass the check. A
unique index is enforced by the database at write time, atomically. Puong uses that
for "already a member" (`@@unique([treeId, userId])`) and for duplicate relations
(`@@unique([treeId, fromId, toId, type])`); the loser gets a `P2002`, which the
exception filter turns into **409**. Multi-write operations that must succeed
together (create tree + owner membership, accept a succession) use `$transaction`.

## Week 8 — login, roles and the real API

**1. One request that returns 401 and one that returns 403. What's the difference?**
`GET /api/trees` with no cookie → **401**: the server doesn't know who you are.
`PATCH /api/trees/:id` as a viewer of that tree → **403**: it knows exactly who you
are and you are not allowed. 401 is about *identity*, 403 about *permission*.

**2. The database leaks. Why can an attacker not log in with a `passwordHash`?**
The login compares a password *typed by the user* with `bcrypt.compare`; the hash
is not a credential, it is the thing a password is checked against, and bcrypt is
one-way. It is salted (a different hash for the same password) and deliberately slow
(cost 10), so guessing offline is expensive per attempt. Unsalted SHA-256 would be
fast to brute-force and the same password would give the same hash everywhere, so a
precomputed table would break every account at once.

**3. A user edits the JWT payload to claim more. Which line refuses it?**
The signature check: `JwtService.verifyAsync` in `AuthGuard` recomputes the HMAC with
`JWT_SECRET`; a changed payload no longer matches, so it throws and the request is
a 401. Beyond that, the token carries no role at all — roles are per tree and are
read from the `Membership` table on each request (`TreeRoleGuard` / `AccessService`).

**4. The router guard hides a page from a viewer. Why must the API check again?**
The browser is the user's machine: they can skip the SPA and call the API directly,
or change the JavaScript. The route guard is a courtesy that keeps people from
clicking into dead ends; the API guards are the security.

**5. Where is the token, and what can an XSS attack do with it?**
In an `httpOnly`, `SameSite=Strict` cookie (`AuthService.cookieOptions`), not in
`localStorage`. Injected script cannot read an `httpOnly` cookie, so it cannot
exfiltrate the session (it could still make requests *as* the user while the page
is open, which is why XSS is prevented in the first place — no `v-html`). The cost is
CSRF, which `SameSite=Strict`, the `Origin` check in `AuthGuard` and having no
state-changing `GET` answer.

## Week 9 — the security audit

**1. Why does a Prisma query stop SQL injection where a hand-built string did not?**
A built string sends the attacker's text *as part of the SQL*, so `' OR '1'='1`
changes the query's meaning. Prisma sends the statement and the values separately
(bind parameters), so the text is only ever data. In Puong the search text doesn't
reach SQL at all — it is matched in JavaScript against rows fetched per tree.

**2. `whitelist: true` did not stop a `role` field in the lab. Why, and what did?**
`whitelist` strips *undeclared* properties; the lab's DTO *declared* `role`, so it
was allowed. The fix is to not declare fields the client must never set. Puong's
DTOs declare no ownership or identity fields, and `forbidNonWhitelisted` makes any
attempt a loud 400.

**3. The token is in a cookie. What does that do to CSRF?**
A cookie is attached automatically, so another site could cause a state-changing
request with the user's session. (A token in an `Authorization` header is not
attached by the browser, which is why the lab's API was safe by construction.) Puong
needs and has three layers: `SameSite=Strict`, an `Origin` vs `Host` comparison on
every unsafe method, and no side effects on `GET`.

**4. The CORS test still gets a 200 from an evil origin. What does CORS protect?**
CORS stops *a browser page from another origin reading a response*. It does not stop
the request being sent, and it does nothing against `curl` or a script. So it is not
authentication, and it is not CSRF protection — those are the cookie flags and the
`Origin` check above.

**5. Behind nginx every request comes from 127.0.0.1. What happens to the rate limit?**
Every visitor shares one counter, so one person's failures lock everyone out.
`TRUST_PROXY=true` makes Express read the client from `X-Forwarded-For`, which nginx
sets (`main.ts`). It is *off* by default, because if the API is reachable directly a
client could write that header itself and choose its own counter.

## Week 10 — testing

**1. Unit tests with a fake `PrismaService` pass. Name two bugs they can never find.**
(a) A wrong query: a typo in a field name or a `where` that returns the wrong rows
— the fake returns whatever the test told it to. (b) Anything the database enforces:
a missing unique index, a cascade that doesn't cascade, a migration that doesn't
match the schema, real concurrency. These are the jobs of the e2e suite against a real
PostgreSQL and `scripts/check-api.cjs`.

**2. Why do e2e tests use their own database, reset before every test, one file at a
time?**
So a test can't depend on what another one left behind, and two files can't write the
same rows at once. Without that, a pass or a failure depends on order and timing —
the definition of a flaky test. (Puong's `pretest:e2e` re-seeds; the stack job in CI
uses a throw-away database.)

**3. A double click sends two requests. Why does "find first, then create" not stop it
but a unique constraint does?**
Both requests can run the *find* before either has run the *create*, so both see
nothing and both create. The constraint makes the second write fail inside the
database, whatever the application did — Puong's "already a member" is a `P2002` → 409,
not an `if`.

**4. 100 % coverage — does that mean no bugs?**
No. Coverage says a line *ran*, not that anything checked its result. A test with no
assertion covers a line; a function that's wrong for an input nobody tried can have
full coverage. This is why `coverageThreshold` in `api/package.json` is a floor
(80 % of every service), not a goal, and why the specs assert on what was asked of the
database and on the error raised.

**5. Why check what the page sent and what the user sees, not the component's
variables?**
Those are what the feature *is*. A refactor that renames a ref or splits a component
should not fail a test, and a bug that leaves the variables right and the screen
wrong should. See `LoginView.test.ts` (fills the form, asserts on the request and the
route) and `PersonForm.test.ts` (asserts the payload and the visible message).
