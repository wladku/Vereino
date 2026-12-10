---
title: "The Enterprise package enters packages/ only after the immutable install"
modules: ["platform"]
areas: ["testing", "debugging"]
topics: ["enterprise-overlay", "yarn-lockfile"]
---

# The Enterprise package enters packages/ only after the immutable install

**Context**: The first run of the private `wladku/vereino-enterprise` CI (#853, 2026-12-09) checked the package out
straight into `packages/enterprise` and then ran `yarn install --immutable`; Yarn treated it as a new workspace of the
`packages/*` glob, wanted to add its lockfile entry and failed with YN0028. The local proof had passed because there the
package was copied in after the install.

**Problem**: Any build that places the overlay package under `packages/` before the public install changes the public
lockfile; `--immutable` refuses that, and the failure looks like a lockfile drift of the public repository.

**Rule**: Install the public tree first (`yarn install --immutable`), then put the package into `packages/enterprise`
and run `node scripts/enterprise-overlay.mjs`, which does the non-immutable install and the lockfile-diff check. In
GitHub Actions check the package out beside the tree (a path outside `packages/`) and move it after the install. Prove
a CI recipe locally in the same step order the workflow uses. In an overlaid tree the gate is `yarn verify --overlay`.

**Applies to**: the private Enterprise CI, the public `enterprise-overlay` job, any local overlay build;
`scripts/enterprise-overlay.mjs`, `scripts/verify.mjs`.
