---
title: "A fix inside an installed platform package is a Yarn patch with a test that fails when it is gone"
modules: ["platform", "foundation"]
areas: ["architecture", "integration"]
topics: ["local-patch", "yarn-patch", "open-mercato-upgrade", "email", "dockerfile"]
---

# A fix inside an installed platform package is a Yarn patch with a test that fails when it is gone

**Context**: #1932. Open Mercato 0.11.0's Resend adapter replaces the caller's `from` with the operator sender inside
`ResendChannelAdapter.sendMessage`, so no app-level seam (a wrapped `EmailTransport`, an interceptor, a second adapter
without its own `resend` dependency) could bring the club display name back. The owner chose a local patch of the
adapter; `node_modules` may never be edited by hand.

**Problem**: `yarn patch-commit -s` rewrites the dependency in `packages/app/package.json` to a `patch:` locator, which
the upgrade scripts that read `@open-mercato/*` versions do not expect. A Docker build that copies only the manifests
before `yarn install` cannot find `.yarn/patches` and fails. And a `patch:` resolution names one exact version, so the
next platform upgrade silently installs the package unpatched.

**Rule**: Patch an installed platform package with `yarn patch <pkg>` (temp folder under the private `$TMPDIR`), edit
both `dist/**/*.js` (what runs) and `src/**/*.ts` (what typechecks), commit it with `yarn patch-commit -s`, then move the
`patch:` entry into the root `resolutions` keyed `<pkg>@npm:<version>` and restore the plain version in the app
manifest. Copy `.yarn/patches` in every Dockerfile stage before its install. Add a `CONTRIBUTING.md` "Local patches" row,
an `.ai/upstream/` record and a unit test that imports the patched module and fails when the patch is missing.

**Applies to**: `.yarn/patches/`, root `package.json` `resolutions`, `Dockerfile`, platform upgrades (#1930 and later).
