---
title: "A negative leak check on a serialized response matches the secret's own shape, never a bare digit run that UUID hex can contain"
modules: ["lifts"]
areas: ["testing"]
topics: ["leak-check", "uuid", "flaky-test", "integration-tests"]
---

# A negative leak check on a serialized response matches the secret's own shape, never a bare digit run that UUID hex can contain

**Context**: `TEST-LF12` checked that a teenager's session view holds no driver phone (`+48 600 300 400`) with `expect(JSON.stringify(view.body)).not.toContain('600')`. On the Renovate PR #1833 (CI run 50765997224, shard 5/10) it failed on both attempts with no phone in the body: the matches were the random request ids `…-b600-ecae…` and `…cdd670600b98`. `TEST-LF06` had the same check twice.

**Problem**: A serialized body carries several random UUIDs; a three-digit substring occurs in one of them on roughly 1–2 % of runs, so the check fails at random on unrelated PRs and looks like a regression of whatever the PR changed.

**Rule**: In `not.toContain` / `not.toMatch` leak checks over `JSON.stringify(body)`, match something a UUID, timestamp or id cannot hold: the whole secret, or a pattern with a non-hex character (`/\+48|600 /` for the seeded phones). A digit-only fragment shorter than about 8 characters is not a valid leak check.

**Applies to**: `packages/app/.ai/qa/tests/**` negative checks on response bodies (phones, amounts, account numbers), first seen in `lifts/TEST-LF12-teen.spec.ts` and `lifts/TEST-LF06-circle-and-phones.spec.ts`.
