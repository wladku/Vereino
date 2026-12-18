---
title: "Test fixtures name @vereino/enterprise through ENTERPRISE_PACKAGE, never as a literal"
modules: ["platform"]
areas: ["testing", "architecture"]
topics: ["enterprise-modules", "forbidden-packages", "test-fixtures", "verify"]
---

# Test fixtures name @vereino/enterprise through ENTERPRISE_PACKAGE, never as a literal

**Context**: PR #1730 (#1729) added `packages/app/scripts/__tests__/enterprise-switch.test.mjs`, whose fixture `modules.ts` text held `enabledModules.push({ id: 'skills', from: '@vereino/enterprise' })`. The unit tests passed locally with 100 % coverage, but the required `gate` failed at `forbidden-packages:check`, and the merge train skipped the PR.

**Problem**: The DD-E10 rule of `scripts/check-forbidden-packages.mjs` scans every source file under `packages/` and `scripts/`, tests included, and matches `from '<pkg>'`, `from: '<pkg>'`, `import`, `import()` and `require()` of `@vereino/enterprise` outside the two enterprise switches. A fixture string that looks like a module registration is indistinguishable from a real one, and only the full `yarn verify` (not the test run) notices.

**Rule**: In tests and scripts, build any text that names the private package from `ENTERPRISE_PACKAGE` (exported by `scripts/check-forbidden-packages.mjs` and `scripts/enterprise-overlay.mjs`), e.g. `` `from: '${ENTERPRISE_PACKAGE}'` ``, as `enterprise-overlay.test.mjs` does. Run `node scripts/check-forbidden-packages.mjs` before pushing any file that mentions the package. The same PR met a second scanner: a script the `Dockerfile` runs is followed by `scripts/ci-scope.mjs`, and a literal `packages/app/src/...` file path in it makes `image-smoke` a heavy job for every change of that file (`ci-scope.test.mjs` fails); a script the public image does not need for that file names it through a joined directory (`path.posix.join('packages/app/src', 'modules.ts')`).

**Applies to**: `packages/app/scripts/__tests__/*.test.mjs`, `scripts/*.mjs`, any fixture text of `modules.ts`, `package.json` or `yarn.lock` that names `@vereino/enterprise`.
