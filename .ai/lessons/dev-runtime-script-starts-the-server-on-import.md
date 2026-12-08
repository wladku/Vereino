---
title: "Importing packages/app/scripts/dev-runtime.mjs starts the dev server"
modules: ["platform"]
areas: ["debugging", "testing"]
topics: ["dev-runner", "side-effects", "dependency-smoke-test"]
---

# Importing packages/app/scripts/dev-runtime.mjs starts the dev server

**Context**: #1257 (cross-spawn 7.1.0 → 7.1.2). To check that the dev scripts still load the new `cross-spawn`, a run did `node -e "import('./scripts/dev-runtime.mjs')"` from `packages/app`. The module has top-level side effects: it ran the generators, created `packages/app/.env` from `.env.example` (with a fresh tenant encryption key), and started Next.js on port 3000 plus every queue worker, trying the example `DATABASE_URL` (`localhost:5432`).

**Problem**: The file looks like a library next to `dev-shutdown-utils.mjs`, but it is the dev entry point. An import "just to see it resolves" is a full `yarn dev`: it can bind a port, write an untracked `.env` and reach whatever database the example URL names.

**Rule**: Never import `scripts/dev-runtime.mjs` (or `dev.mjs`) to smoke-test a dependency. Check a dependency with `node -e "require('<pkg>')"` from the workspace, and rely on `yarn verify` (`test:scripts`) for the dev scripts. If you do start it by accident, stop it, check that nothing listens on the port it took, and delete the `.env` it created.

**Applies to**: `packages/app/scripts/dev-runtime.mjs`, `packages/app/scripts/dev.mjs`; dependency-advisory runs that touch packages the dev runner uses (`cross-spawn`).
