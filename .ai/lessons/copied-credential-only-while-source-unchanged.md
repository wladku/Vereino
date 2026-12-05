---
title: "Copy a credential across clubs only while its source is unchanged since the owner's own change"
modules: ["account_links", "foundation"]
areas: ["module-data", "testing"]
topics: ["password-sync", "retry", "updated-at", "fingerprint", "events"]
---

# Copy a credential across clubs only while its source is unchanged since the owner's own change

**Context**: #1140 (guardian account spec phase 2) copies the person's own new password hash from one club's user into
their linked club accounts, with a retry by the daily club job for a club that failed. The retry runs hours later and
reads the source user's *current* hash.

**Problem**: Between the person's own change and the retry, the source club's staff may reset that user's password.
A retry that copies "the current hash" then carries a staff-chosen password into another club — exactly the credential
delegation DD-GA06 forbids (club A's administrator signing in as the person at club B). Event payloads carry ids only,
so the retry cannot know which hash the person set.

**Rule**: When the copy is made, keep a fingerprint of the hash the person set (`password_fingerprint`, the SHA-256 of
the hash, never the hash) on the source row, and copy — first time or retry — only while the source user's current hash
still has that fingerprint; otherwise leave the target pending until the next own change. Do not use `users.updated_at`
as the "unchanged since" witness: a sign-in moves it (`authService.updateLastLoginAt` sets `lastLoginAt` on the managed
user and `createSession` then flushes the same entity manager, so the unit of work writes `updated_at` too); the first
attempt at #1140 refused every retry after the person had signed in once. `updated_at` is safe only for the one check
right after the change, before any sign-in. Also: in integration tests the club-domain app runs with
`AUTO_SPAWN_WORKERS=false`, so a `persistent: true` subscriber never runs there; a side effect a test must see at once
belongs in an inline subscriber with its own retry.

**Applies to**: `account_links/commands/password.ts`, `account_links/lib/password-sync.ts`,
`foundation/services/own-password.ts`, any later cross-club copy of a credential (phase 4 merge), and tests started with
`startClubDomainApp`.
