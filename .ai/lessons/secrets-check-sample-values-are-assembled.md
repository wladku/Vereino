---
title: "Assemble sample secrets and e-mails from parts so secrets:check does not flag them"
modules: ["platform"]
areas: ["testing"]
topics: ["secrets", "gate", "test-fixtures", "personal-data"]
---

# Assemble sample secrets and e-mails from parts so secrets:check does not flag them

**Context**: `yarn verify` step `secrets:check` (`scripts/check-secrets.mjs`, #511) scans every tracked text file — tests, run logs, specs and the checker's own comments included. Its first gate run failed on the PR that added it: the test file, the run log and a code comment quoted a password literal and a Stripe live-key prefix as examples. It happened again on #948 (2026-11-29): the run log, explaining an earlier `secrets:check` failure, quoted the very test literal that had failed, so the gate failed on the run log after the test was fixed. A third time on PR #1562 (2026-12-13): `yarn guard` flagged a test comment, the comment was reworded, and the run log then quoted the flagged comment (a credential word, a colon and a quoted helper name), which `secrets:check` read as `secret-assignment`; the PR left the merge train with `merge-train-failed`.

**Problem**: A test or doc that describes a secret pattern usually writes one out literally, and the scanner cannot tell an example from a leak. Allow-listing every such file grows `scripts/secrets-allowlist.json` with entries nobody re-checks.

**Rule**: In tests, build sample secrets and real-domain e-mails from parts (`join('sk', '_live_', …)`, `` `ann${at}club.pl` ``) so the source never holds the whole pattern. In docs and run logs, describe the value (“the fake Stripe live key”) instead of quoting it; that includes any text a scanner (`secrets:check` or `yarn guard`) flagged, which a run log explaining the finding must paraphrase, never copy. Run `yarn secrets:check` after writing the run log, before the commit. Test e-mails use `example.com` or `*.test`; passwords in fixtures come from env or are computed (`` `Vereino-${uniqueSuffix()}-Aa1!` ``). Add an allow-list entry only for a real file that must hold the literal, with `match` and a reason.

**Applies to**: every tracked file; `scripts/check-secrets.mjs`, `scripts/secrets-allowlist.json`, `packages/app/scripts/__tests__/check-secrets.test.mjs`, integration fixtures under `packages/app/.ai/qa/tests`.
