# Run: issue #1845 — "Start of the club" payments steps (E54-S04, phase 3)

- **Trigger:** cezar `vereino-issue` run on the `cezar` label (owner decision of 2026-12-22 on #1845: build now; spec PR #1842 and phase 2 PR #1864 merged).
- **Spec:** `.ai/specs/implemented/2026-12-19-vereino-club-start-checklist.md`, phase 3 (Q-CS04; Q-CS10 approved on #1757).
- **Branch:** `feat/issue-1845-start-club-payments`.
- **Duplicate guard:** `GET /api/v1/runs` listed only this run for #1845.

## Steps

1. Claimed #1845 (assignee, `in-progress`, `🤖` claim comment naming the run, worktree and branch).
2. Read the spec and the phase 1–2 code (`@vereino/core` `club-start-steps.ts`, `club_core` service and widget, `people` contributor).
3. `payments/lib/start-steps.ts` (pure rules) + unit tests; `payments/services/start-steps-contributor.ts` (fees count, `readStripeKeys` `configured && enabled`); registered `clubStartSteps.payments` in `payments/di.ts`; `payments` i18n en/pl.
4. Unit test of the `club_core` service: ten lines with `payments` on, which fold while the optional lines are open; eight lines with `payments` off.
5. Integration: new `ISSUE-1845-start-checklist-payments.spec.ts` (TEST-CS04 payments part). Older tests updated for the two new lines: `ISSUE-1843-start-checklist.spec.ts`, `ISSUE-1844-start-checklist-people.spec.ts`, and `ISSUE-1843-start-checklist-widget.spec.ts` (TEST-CS05 rerun, now also asserting the "Optional" tag, the payments links and the fold with both optional lines open).
6. `docs/ops/clubs.md` §4–5 points the administrator to the widget.
7. Spec: last phase, so `Status: Implemented`, the spec moved to `implemented/`, every link fixed, and a changelog file added.

## Decisions

- **`families_invited` not added.** E53 landed before this phase, but the E53 spec (`2026-12-19-vereino-family-invitations-after-import.md`) defines no checklist rule, and this spec says the rule is "defined by E53". Inventing one is out of scope; recorded in the changelog and the PR.
- **Keys stored with the integration off** and **`payments` switched off** are unit tests: the running app has no route that switches off the Stripe integration or the module.
- No `yarn generate`: no discovery file changed (a DI registration and i18n only).

## Results

See the PR body for the commands and results (unit tests, the four integration tests, `yarn verify`).

## Open problems / next steps

- E53 may add `families_invited` later, with a rule in its own spec (catalogue position 5.5, per *Architecture*).

## Follow-up run: PR #1898 gate failure (2026-12-22)

- **Trigger:** cezar `vereino-pr` run; required check `gate` failed and the merge train labelled the PR `merge-train-failed`. Duplicate guard: only this run listed for #1898.
- **Cause:** `yarn verify` step `secrets:check` flagged `ISSUE-1845-start-checklist-payments.spec.ts:106` (`secret-assignment` on the quoted fake `webhookSecret` literal). Every earlier step passed.
- **Fix:** the fake test keys are built from a marker with template literals, as `ISSUE-1147-club-stripe-keys.spec.ts` does; no allowlist entry, no rule change.
- **Steps:** worked on a detached HEAD at `origin/feat/issue-1845-start-club-payments`, merged `origin/main` in (no conflicts), fixed the test, `yarn secrets:check` → "No secrets or real e-mail addresses found", then `yarn verify` → every step pass (exit 0), `yarn test:integration:vereino --filter ISSUE-1845` → 1 passed (2.3m).
