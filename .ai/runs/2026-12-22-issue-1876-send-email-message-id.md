# Run: draft the upstream report that `sendEmail` returns no provider message id (#1876)

- **Trigger:** cezar run `27d780eb-f1ed-4cfe-9803-a796a0a4c7dc` (`vereino-issue`, label `cezar` on #1876), skill `om-auto-fix-issue`.
- **Issue:** #1876 (gap analysis round 2, P16; owner decision on #1859, 2026-12-22: draft only, do not file).
- **Branch:** `docs/issue-1876-sendemail-provider-message-id`.
- **Route:** `direct` (docs); Open Mercato finding → `.ai/upstream/` record (AGENTS.md "Always", SDLC.md "Reporting to Open Mercato").

## Steps

1. Duplicate-run guard: no other queued or running run for #1876. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Checked upstream `main` at `2b41bedf4` (2026-12-22) through `gh api`: `sendEmail` and `EmailTransport.send` return
   `void`; `deliverSystemEmail` drops the adapter's `externalMessageId`; the Resend adapter is outbound-only and invents
   `resend:${Date.now()}` when Resend answers without an id. `SendEmailOptions.headers` already shipped (#9801), so only
   the message-id half of the 2026-10-27 proposal (DD-M17) is still open.
3. Duplicate search (8 queries, listed in the record) found open upstream PR #13025, which adds `sendEmailWithResult`,
   returns the provider id, and handles Resend delivery webhooks — the change Vereino waits for.
4. Wrote `.ai/upstream/2026-12-22-send-email-message-id.md` (status `draft`) as a comment on #13025, following the
   #11923 precedent (`2026-12-20-auth-invite-email-without-club-seam.md`): the club import use case, and one review point
   (the synthetic `resend:<timestamp>` id would reach callers).

## Decisions

- **Comment, not a new issue:** #13025 covers the whole change; a separate issue would be a duplicate.
- **File name kept as the issue asks** (`2026-12-22-send-email-message-id.md`), although the draft is a comment.
- **Nothing posted upstream:** the owner reviews the draft first (#1859 decision).

## Files changed

- `.ai/upstream/2026-12-22-send-email-message-id.md` (new)
- `.ai/runs/2026-12-22-issue-1876-send-email-message-id.md` (this log)

## Checks

Docs only, so the `yarn verify` steps that read these files were run locally; the full gate (with build) runs in CI:
`yarn format:check` (0 unformatted), `yarn secrets:check` (no secrets or real e-mail addresses), `yarn glossary:check`
(0 problems), `yarn lessons:check` (valid), `yarn spec-changelogs:check` (valid). No integration test: no code changed.

## Open problems and next steps

- Owner: review the text and decide whether to post it on #13025.
- After #13025 (or an equivalent) ships in an installed version: the build slice from the record's "Vereino workaround"
  (store the provider id, subscribe to delivery status, "never arrived" mark in the E53 pending list; migration Ask First).
