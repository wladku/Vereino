# Run: guardian ward switcher on one compact row, one child filter on Messages (#1467)

- **Trigger:** cezar `vereino-issue` run, 2026-12-12 (label `cezar`; defaults applied 2026-12-11 and accepted by the owner on the issue, 2026-12-12).
- **Skill:** `om-auto-fix-issue` with the repo-local override `.ai/skills/om-auto-fix-issue/SKILL.md`; route `direct` (UI change, no spec).
- **Issue:** #1467. **Branch:** `feat/issue-1467-guardian-ward-switcher-compact-row`.

## Steps

1. Duplicate guard: no other queued or running run for #1467. Claimed the issue (assignee, `in-progress`, `🤖` claim comment).
2. `MemberShell` (`packages/ui/src/member/member-shell.tsx`): below `sm` each header switcher is one row, label inline with a 44 px select; the switcher strip has `py-1` on the phone. From `sm` up the layout is unchanged (label above a 224 px select, `py-2`).
3. `memberWardFilter` in `packages/ui/src/member/member-context.ts`: the ward a list narrows to by the header's ward choice (a ward id of several, otherwise `null`). Unit tests added.
4. Messages (`communication/components/club/ClubMessagesPage.tsx`): the page's own ward chips (`club-messages-wards`) are removed; the inbox reads the shared member context and narrows by `memberWardFilter`. The unused i18n keys `communication.club.wards.all` and `.label` were removed (en, pl).
5. Integration test `E06-S20` now picks the ward in the header, checks that the chips are gone, that the label sits on the select's row, that the select is at least 44 px high, that the header is at most 92 px at 375 px, and that the choice holds after a reload.

## Decisions

- Default Q (owner accepted): the header switcher wins; the Messages chips are removed. Messages had no URL parameter for the ward, so no deep link changes.
- "Me" and "Everyone" show the whole inbox: the threads route has no filter for the member's own threads only, and adding one would change an API contract.
- The club bar is unchanged (its markup is asserted in the shell unit tests and it is shared by every member page); the switcher strip shrinks instead. Without a logo the header is club bar 36 px + 52 px strip.

## Results

- `yarn workspace @vereino/ui test`: 341 tests passed, coverage 100 % lines, branches and functions.
- `yarn test:integration:vereino --filter E06-S20`: `1 passed (1.9m)`.
- `yarn test:integration:vereino --filter E06-S19`: `1 passed (2.0m)`; `--filter TEST-F11`: `1 passed (1.9m)` (the other specs of the shared header).
- `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings.
- A first background test run was started with a shell `&` and outlived its shell; the second run then failed with "Another next build process is already running". Stopped the orphan by pid and re-ran; the results above are from the clean runs.

## Open problems / next steps

- The PR carries `needs-qa` (auto-decided default; owner check on the phone, pl and en, light and dark).
