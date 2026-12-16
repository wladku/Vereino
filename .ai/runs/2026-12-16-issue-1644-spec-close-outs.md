# Run: issue #1644 — spec close-outs (absence notices, sign-up form, season rentals, Google Play drift, ENG-AC-05)

- **Goal and trigger:** cezar run `6aea300b` (workflow `vereino-issue`, `om-auto-fix-issue`) for #1644, labelled `cezar` after the owner's approval on the issue (2026-12-16). Docs only.
- **Issue / branch:** #1644 (author OWNER, `documentation`, `priority-low`, `risk-low`); branch `docs/issue-1644-spec-close-outs`.
- **Duplicate guard:** `GET /api/v1/runs` showed only this run for #1644.

## Steps

1. Claimed #1644 (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Verified every tick against `main` (3b49769d8): the test files named below exist on `main`, the PRs are merged (`gh pr list --state merged`), the isolation inventories list the new routes, `last_club_admin` answers 422 (`people/lib/account-deletion.ts`, `TEST-GP05` line 185), `android.yml` builds unsigned on pull requests without secrets and signs only in the `google-play` / `google-play-staging` environment, `docs/store/google-play/content-rating.md` declares 18+, #578 is closed with the owner decision of 2026-12-09.
3. Absence notices: status Implemented (production gate Q-AN05/Q-AN06), AC-AN01…AC-AN11 and the general criteria ticked (PR #1424, #1431, #1481, #1477; TEST-AN01…AN13, `ISSUE-1421`, `ISSUE-1438`, `ISSUE-1469`), deviations recorded in J-AN03, J-AN05, the UI table and the phase 2 deliverables; moved to `implemented/`.
4. Section sign-up form: status Implemented (production gate Q-J09); moved to `implemented/`.
5. Season rentals: AC-SR01…SR07 and the general criteria ticked (PR #1294, #1295, #1305, #1327, #1371; TEST-SR01…SR09); status Implemented; moved to `implemented/`.
6. Google Play: GP-AC-02, 04–08, 11, 12 ticked; GP-AC-07 corrected to 422 `last_club_admin`; Q-GP08 names `demo-vereino`; DD-GP12, *Data Models* and the phase 3 deliverables say the Gradle project is generated, not committed, and the origins come from the environment secret. Status stays In progress.
7. Engineering standards: ENG-AC-05 ticked, ENG-TEST-19's Windows half marked dropped, #578 removed from the status line and the open-criteria line.
8. One changelog file per spec under `.ai/specs/changelog/<spec>/2026-12-16-issue-1644-close-out.md`.
9. Links to the three moved specs rewritten to `.ai/specs/implemented/…` everywhere (run logs, security reports, the `enrolment` README, D-059, the product brief, the club spec's Q-027 row).

## Decisions

- **GP-AC-13 stays open** although the issue lists it: its second half ("match what Play Console shows") cannot be verified from the repository. The repository half (length check, 18+) is noted next to it. The issue says a criterion not met stays open.
- The general criteria of the Google Play spec stay open: TEST-GP11 (device) has not run.
- #581 is closed too, but ENG-AC-12 is still unticked; out of scope here, so it stays on the status line (noted in the PR as a suggestion).
- Bare file names of moved specs in frozen changelog rows and an old run log's `ls` output are left as written (they are names, not paths).

## Commands and results

- `git grep` for each moved file name outside `implemented/`: only bare names remain (a frozen changelog row, a run log's `ls` output).
- `yarn verify`: see the PR body.

## Open problems / next steps

- Lawyer items Q-AN05, Q-AN06, Q-J09 (production gates), GP-AC-01/03/09/10/13 (owner, device, Play Console, production).
