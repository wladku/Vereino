---
title: "Delete the Playwright report of a failed local run before yarn verify"
modules: ["platform"]
areas: ["testing"]
topics: ["yarn-verify", "lint", "playwright", "test-results"]
---

# Delete the Playwright report of a failed local run before yarn verify

**Context**: #1796 (2026-12-20). A local `yarn test:integration:vereino --filter ISSUE-1796` run had one failing test; Playwright wrote its HTML report with the trace viewer bundle to `packages/app/.ai/qa/test-results/html/`. The next `yarn verify` failed at `lint` with 162 errors, every one in `test-results/html/trace/*.js` (minified `react-hooks/rules-of-hooks` hits), none in source.

**Problem**: The folder is gitignored, so CI never has it and `git status` does not show it, but the local lint step reads it. A passing run leaves no trace bundle, so the failure appears only after a failed run and looks like a source lint regression.

**Rule**: Before `yarn verify` in a worktree where an integration run failed, delete `packages/app/.ai/qa/test-results` (it holds only that run's report). When `lint` fails, first check whether the errors sit under `test-results/` before touching code.

**Applies to**: local `yarn verify` after `yarn test:integration:vereino`; `packages/app/.ai/qa/test-results/`.
