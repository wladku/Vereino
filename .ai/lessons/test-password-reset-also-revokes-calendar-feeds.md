---
title: "Setting a password in a test also revokes that user's calendar feeds: issue a feed after the last sign-in fixture"
modules: ["activities", "account_links", "people"]
areas: ["testing", "module-data"]
topics: ["calendar-feed", "sign-in-browser", "password", "integration-tests"]
---

# Setting a password in a test also revokes that user's calendar feeds: issue a feed after the last sign-in fixture

**Context**: #1954 (2026-12-25) made a personal calendar feed end with its holder's password (calendar subscription feed spec REQ-CF09): `activities` subscribes to `auth.password.changed`, `auth.password.reset.completed` and `account_links.password.copied` and revokes the user's live feeds in that club.

**Problem**: the sign-in fixtures `signInAs` (`_fixtures/club.ts`), `signInBrowser` (`_fixtures/club-structure.ts`), `memberWithPassword` (`_fixtures/account-links.ts`) and `memberAccount` (`_fixtures/attendance.ts`) all set a password through `PUT /api/auth/users`, which emits `auth.password.changed`. A test that issues a feed and then calls one of them for the same user finds the feed revoked: the address answers 404 and the profile section shows "off", which looks like a feed bug. The revocation runs in the subscriber just after the answer, so the failure may also appear only intermittently.

**Rule**: in an integration test, issue a user's calendar feed only after that user's last sign-in fixture (or any password change); when a test must sign the holder in again later, expect the feed to be revoked and issue a new one. To assert a revocation, poll the rows (`feedRows`, `deleted_at` set) before reading the address, as TEST-CF12 does.

**Applies to**: every test under `packages/app/.ai/qa/tests/` that creates calendar feeds (`_fixtures/calendar-feeds.ts`), and any future long-lived personal link that adopts the same revocation rule.
