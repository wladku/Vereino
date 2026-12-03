# Run: issue #1035 — light/dark axe scans for the parent lifts Today tile, consent switch and club switch

- **Trigger:** cezar `vereino-issue` run `3051f68a-962e-47e7-8156-b1a63f5348fc` on the `issue.labeled` event of #1035; skill `om-auto-fix-issue` (tests only, direct route).
- **Issue / branch:** #1035 / `test/issue-1035-parent-lift-axe-scans`.
- **Spec:** `.ai/specs/implemented/2026-11-28-vereino-parent-lifts.md` (phase 1 exit gate, surface-states criterion).

## Steps

1. Duplicate guard: no other queued or running run for 1035. Claimed the issue (assignee, `in-progress`, `🤖` comment naming this run).
2. TEST-LF09: the Today tile at 375 px in en and pl (club default locale + `locale` cookie, as TEST-LF14 does), heading text from the catalog, no overflow, `scanInColorSchemes` light and dark, no console errors.
3. TEST-LF02: after the consent is saved, the profile's lifts section at 375 px in en and pl, switch checked, no overflow, light and dark scan, no console errors.
4. TEST-LF01: after lifts are switched on, `/backend/club/settings` in en and pl with the **Parent lifts** checkbox checked, reflow check at 320 px, light and dark scan with the platform baseline (as TEST-J01 scans the same page); the viewport is restored afterwards so the rest of the test runs as before.
5. Spec: ticked the surface-states acceptance criterion; changelog file `2026-12-02-issue-1035-theme-scans.md`.

## Decisions

- Console errors are asserted on the two member pages (the exit gate asks for a clean console on M-P4 and M-P6); B-P1 needs only both themes.
- No lifts behaviour changed (out of scope).

## Results

- `yarn test:integration:vereino --filter TEST-LF09`: 1 passed (1.4m).
- `yarn test:integration:vereino --filter TEST-LF02`: 1 passed (1.5m).
- `yarn test:integration:vereino --filter TEST-LF01`: 1 passed (1.5m).
- `yarn verify`: all 25 steps passed.
- `yarn guard`: no blocking findings.

## Open problems / next steps

- None. Q-LF04 (lawyer batch) stays out of scope.
