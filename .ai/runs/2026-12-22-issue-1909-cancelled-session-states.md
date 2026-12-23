# Run — #1909 a cancelled session still shows "Expected" and offers lifts

- **Trigger:** Cezar `vereino-issue` run (label `cezar` on #1909), skill `om-auto-fix-issue` with the repo override.
- **Issue:** #1909 (filed by the owner from the phone review #1903). Route: `debugging` + `backend-ui` (member page), `umes` (lifts widget on the activities spot); `direct` delivery (bug fix, no spec).
- **Branch:** `fix/issue-1909-cancelled-session-states`.

## Steps

1. Duplicate guard: no other queued or running run for #1909. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Root cause: `ClubSessionPage.tsx` rendered the declaration-kind chip and each person's declaration chip (`declarationLabel`) whatever `occurrence.status`; the lifts widget `lifts.injection.session-lifts` checked only `liftsEnabled`, so `SessionLifts` showed the no-consent invitation (or its "cancelled" notice) on a cancelled session.
3. Fix:
   - `activities/components/club/ClubSessionPage.tsx`: on a cancelled session each person carries a neutral "Cancelled" chip (`activities.occurrences.status.cancelled`, `data-cancelled="true"`) instead of the declaration state; the kind chip (now wrapped in `data-testid="club-session-kind"`) is hidden.
   - `lifts/widgets/injection/session-lifts/widget.client.tsx`: renders nothing when the spot context's `occurrence.status` is `cancelled` (no lifts read is made).
   - Spec changelog entry for the parent lifts spec (M-P1 on a cancelled session).
4. Integration test `packages/app/.ai/qa/tests/activities/ISSUE-1909-cancelled-session-states.spec.ts` (375 px guardian): before the cancel the kind chip, the per-child state and the lifts invitation show; after it every person's chip reads "Cancelled", no "Expected", no kind chip, no lifts section.

## Decisions

- The issue allows hiding the per-person state or a neutral "Cancelled" chip; the chip keeps the row layout and says why there is nothing to declare.
- Lifts: the issue (owner) asks for nothing on a cancelled session, which supersedes the M-P1 "cancelled" state of the parent lifts spec; recorded in the spec's changelog folder. `SessionLifts`' own cancelled notice stays as a fallback for a context without `status`. Affected families are still notified by the lifts cancel subscriber.
- Duties widget on the same spot left as is (not in the issue).

## Commands and results

See the PR body for the final results of `yarn test:integration:vereino --filter ISSUE-1909` and `yarn verify`.

## Open problems / next steps

None known.
