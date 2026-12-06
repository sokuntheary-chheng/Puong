# Workflows

Two workflows, and only two. Both run on GitHub; neither deploys anything
(this project is deployed with `docker compose up`, and submitted as a Git tag).

| File | Runs on | What it answers |
|---|---|---|
| [`ci.yml`](ci.yml) | every push and pull request | Does the code lint, typecheck, pass its tests and build? Four jobs: **api** (lint, typecheck, build, unit tests with the 90% service-coverage gate, e2e against PostgreSQL), **api-contract** (the built server against `docs/api.md`), **web** (lint, typecheck, domain checks, Vitest, build) and **stack** (`docker compose up`, then the Playwright stories against the containers). |
| [`codeql.yml`](codeql.yml) | pushes and pull requests to `main`, and weekly | CodeQL static analysis of the TypeScript and of the workflow files themselves. |

## Removed: `nextjs.yml` and `node.js.yml`

GitHub added these two templates when the repository was created ("Deploy
Next.js site to Pages" and "Node.js CI"). Neither fits this project — it is not
a Next.js site, and there is no `package.json` at the root for the Node.js
template to install — so earlier they were reduced to a manual-only job that
printed one line. They never ran on a commit and reported nothing, which made
them clutter rather than protection, so they were deleted. Everything they
could have done is done by `ci.yml`. Their history is still in Git
(`git log --follow -- .github/workflows/nextjs.yml`).
