# Course compliance — what the guideline asks, and where it is met

A map from every requirement in `wind/wind.md` and the week 6–10 practice
handouts to the code, the test or the document that satisfies it. Numbers are
from the last full run (see **Evidence of the last run** at the bottom).

## 1. The project guideline (`wind/wind.md`)

### Must have

| Requirement | Where it is met | Evidence |
|---|---|---|
| ≥ 3 related entities, a 1-N relation, Prisma migrations, a seed | `api/prisma/schema.prisma` (User, Tree, Membership, Person, Relation, Memory, plus account tables); `api/prisma/migrations/`; `api/prisma/seed.ts` | `docs/erd.md`; `migrate deploy` runs in CI and in the container |
| CRUD through the REST API | one module per resource in `api/src/` (trees, people, relations, memories, memberships, uploads, users, auth) | `docs/api.md`; `api/scripts/check-api.cjs` (259 checks) |
| Registration and login, passwords hashed | `auth.service.ts`, `users.service.ts` (bcrypt, cost 10); httpOnly session cookie | `auth.service.spec.ts`; e2e "Session" |
| ≥ 2 roles and ownership checks | OWNER / CONTRIBUTOR / VIEWER (`access.service.ts`, `tree-role.guard.ts`); a contributor edits only what they added (`people.service.ts`, `memories.service.ts`) | `docs/design.md` §2.1 matrix; unit + e2e |
| Validation on the client and the server | DTOs + `ValidationPipe`; `web/src/utils/*Validation.ts` | `docs/api.md` error format; `*Validation.test.ts`; `PersonForm.test.ts` |
| REST design, status codes, one error shape, Swagger | `api-exception.filter.ts`; Swagger at `/api/docs` | e2e "Error contract"; `docs/api.md` |
| Vue 3 + TS SPA: routing, Pinia, route guards, loading / empty / error states | `web/src/router`, `web/src/stores`, `AsyncState.vue` | `AsyncState.test.ts`; `TreeViewView.test.ts`; `PersonView.test.ts` |
| Unit tests for core services; e2e for the main endpoints | `api/src/**/*.spec.ts` (291), `api/test/app.e2e-spec.ts` (97) | `npm run test:cov` enforces **90%** per service |
| Secrets in the environment, CORS, no SQL injection or XSS | `api/.env.example`; `main.ts` (helmet, CORS); no raw SQL; no `v-html` | `docs/security.md`, `docs/AUDIT.md` |
| Deployment: `docker compose up` | `docker-compose.yml`, `web/Dockerfile`, `api/Dockerfile`; TLS variant `docker-compose.tls.yml` | CI "stack" job; browser stories against the containers |
| README: setup, architecture, env vars, test accounts | `README.md`, `api/.env.example` | — |
| Stretch (≥ 1) | search / filter / pagination (`search.service.ts`) and photo upload (`uploads.service.ts`) | e2e + `story 9` |

### Milestones

| | Evidence |
|---|---|
| M0–M5 | Git tags `m0` … `m5` exist; checklists and "explain" answers in `MILESTONES.md`; `PROPOSAL.md` |
| Final (week 15) | see section 3 — the `final` tag is **not** created yet; it belongs at the end of week 15 |

### Rules

| Rule | Status |
|---|---|
| Different domain from the campus-events reference app | a family-tree application |
| Steady Git history, no secrets in Git | 60+ commits; `.env` is gitignored, `.env.example` committed |
| Explainable code | comments explain the decisions in the code; `docs/ANSWERS.md` |

## 2. The practice handouts

| Week | Asked for | Where |
|---|---|---|
| 6 — REST API | modules / controllers / services, DTO validation, 201 / 204 / 400 / 404 | `api/src/*`; `docs/api.md` |
| 7 — Prisma | schema, migrations, seed, a conditional update so two writers cannot both win | `schema.prisma`; `docs/ANSWERS.md` week 7 |
| 8 — auth | hashed passwords, JWT, auth and roles guards, ownership checks, Vue auth store and route guards | `auth/*`, `web/src/stores/session.ts`, `web/src/router/index.ts`; token in an httpOnly cookie (argued in `MILESTONES.md`) |
| 9 — security audit | the ten checks, `AUDIT.md`, `ANSWERS.md` | `docs/AUDIT.md`, `docs/security.md` |
| 10 — testing | fake-database unit tests, a component test of the main page, one rule built test-first, a unique constraint caught as a 409 | below |

### Week 10 in detail

| Handout item | Puong's equivalent | Test |
|---|---|---|
| Unit tests with a fake database | `api/src/testing/prisma-mock.ts`; one spec per service | 291 tests; services ≥ 90% |
| Component test of the most important page | the tree page and the person page | `web/src/views/TreeViewView.test.ts` (27), `web/src/views/PersonView.test.ts` (32) |
| "One booking per student per event" | **one membership per user per tree** — Puong has no bookings | database: `@@unique([treeId, userId])` → `Membership_treeId_userId_key` in the init migration; API: a second invitation is a `409`; both are asserted in the e2e block "One membership per user per tree", and the P2002-is-passed-on behaviour in `memberships.service.spec.ts` |
| P2002 caught | `ApiExceptionFilter` maps P2002 → 409 | e2e "Error contract" |

### Service coverage (lines / statements / functions, each ≥ 90%)

access 100 · account-tokens 100 · account 100 · auth 98.7 / 98.8 / 94.1 · devices 100 ·
login-throttle 96.6 / 97.1 / 100 · two-factor 98.8 / 96.6 / 100 · mail 100 · memberships 100 / 99 / 100 ·
memories 92 / 92.3 / 100 · people 100 · relations 100 · search 98.1 / 98.3 / 100 ·
trees 98.4 / 97 / 93.8 · uploads 97.4 / 97.6 / 100 · users 96 / 96.4 / 100.
The gate is `coverageThreshold` in `api/package.json`; CI fails below 90.

## 3. Week 15 — before tagging `final`

The code is frozen at the end of week 15 and tagged `final`. Do these **then**, in order:

- [ ] CI is green on the commit you are tagging (the **CI** and **CodeQL** workflows).
- [ ] `docker compose up -d --build`, `docker compose run --rm seed`, then the browser stories pass.
- [ ] README test accounts still sign in (`owner@puong.dev` / `Passw0rd!`).
- [ ] No secrets in the tree: `git log -p | grep -i secret` shows only the placeholders in `.env.example`.
- [ ] `docs/deploy.md` checklist read; if you present on a real server, SMTP, HTTPS and the off-site backup are set.
- [ ] Re-read the defence rubric: be able to trace one request (a click on **Add a person**) from `TreeViewView.vue` → `services/api.ts` → `people.controller.ts` → `people.service.ts` → Prisma, and make a small change live (a field, a validation rule, a status check).
- [ ] Then: `git tag final && git push --follow-tags` (not done by anyone yet).

## Evidence of the last run

| Check | Result |
|---|---|
| API unit tests + coverage gate | 291 passed, gate 90% met |
| API e2e (PostgreSQL) | 97 passed |
| API contract check against the built server | 259 passed |
| Web unit / component tests | 130 passed (13 files) |
| Web domain checks (`npm run check`) | passed (Linux container) |
| Lint, typecheck, build (api, web) | clean |
| Browser stories against the Docker stack | 10 passed, 1 skipped (story 8, cut from the MVP) |
| `docker compose config` for both compose files | valid |
