---
title: "A test that publishes a fixed instance-wide slug switches it off in finally, before deleting the club"
modules: ["club_core"]
areas: ["testing"]
topics: ["integration-tests", "playwright-retry", "test-isolation"]
---

# A test that publishes a fixed instance-wide slug switches it off in finally, before deleting the club

**Context**: PR #1562, `integration (shard 7/9)`: `ISSUE-485` publishes its club under the fixed home slug
`qa-home-club`. Attempt 1 died on a transient `ECONNRESET`; its `finally` ran `club.cleanup()`, and the retry still found
`/` on `/p/qa-home-club` instead of `/login`, so the check went red although the PR touched nothing there.

**Problem**: `club.cleanup()` deletes the tenant's users and organization but not the club's publication settings, so a
slug that every attempt reuses (not one made from a random suffix) stays published after a failed attempt, and the
retry's first expectation ("no club publishes under this slug yet") fails.

Switching the page off was not enough (PR #1679, `integration (shard 8/9)`, merge-train batch 2026-12-16): the
deleted club's settings row keeps `public_slug = 'qa-home-club'` under its unique index, so after another transient
`ECONNRESET` the retry passed the sign-in check and then failed at `publish` with 409 `public_slug_taken`.

**Rule**: A test that writes instance-wide state under a fixed key (the home slug, a fixed host label) tracks whether it
holds it (a flag set once and never cleared, since switching a page off still holds the slug), and in `finally`
releases the key itself, not only its visible effect (`publicSlug: null` with the page off), best effort (a fresh
token from the current password, errors logged, not thrown) before `club.cleanup()`. Prove the retry path by running
the spec twice against one database (with `workers: 1`, a temporary second copy of the spec). Prefer random slugs
wherever the test does not need the fixed one.

**Applies to**: `packages/app/.ai/qa/tests/**` specs that publish `qa-home-club` or another fixed slug.
