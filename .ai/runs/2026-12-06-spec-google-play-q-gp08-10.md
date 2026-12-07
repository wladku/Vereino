# Run: record owner decisions Q-GP08, Q-GP10 in the Google Play spec

- **Trigger:** cezar quick task (owner request), 2026-12-06.
- **Spec / issue / branch:** `.ai/specs/2026-12-03-vereino-google-play-android-app.md`; refs #1194 (comment "Owner decision (2026-12-06)", author association OWNER); branch `docs/spec-google-play-q-gp08-10` from `origin/main`.

## Goal

Docs-only: mark Q-GP08 and Q-GP10 resolved on 2026-12-06 with the owner's answers; leave Q-GP11 and Q-GP12 open; add a changelog entry. The phase 4 build of #1194 is a separate run and is not touched here.

## Steps

1. Read the owner decision comment on #1194 and the spec's Open Questions and DD-GP09.
2. Rewrote the resolution cells of Q-GP08 (runbook `docs/ops/demo-club.md` with fictional data on production, DD-GP09; `seed-pilot` never on production) and Q-GP10 (new release when at least 5 % of live clubs are missing from the trusted-origins list, or monthly, whichever comes first); updated the Open Questions intro sentence that said both stayed open.
3. Added `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-06-issue-1194-owner-decisions.md`.
4. Ran `yarn verify`.

## Decisions

- No dependent text changed: DD-GP01, DD-GP09, BR-GP5 and the phase 4 plan already describe the recommended defaults the owner chose.
- Status line unchanged (lifecycle state only; still `Ready for implementation`).

## Files changed

- `.ai/specs/2026-12-03-vereino-google-play-android-app.md`
- `.ai/specs/changelog/2026-12-03-vereino-google-play-android-app/2026-12-06-issue-1194-owner-decisions.md`
- `.ai/runs/2026-12-06-spec-google-play-q-gp08-10.md`

## Commands and results

- `yarn verify`: all 26 steps passed (exit 0).

## Open problems / next steps

- Q-GP11 and Q-GP12 wait for the lawyer and block the store release only.
