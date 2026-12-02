# Run: record the owner's decisions of 2026-12-02 in the specs

- **Goal and trigger:** cezar quick task (run `085b8a51`), docs-only: record the owner decisions of 2026-12-02 on #1021 (Q-SZ01), #983 / #1027 (Q-PR09) and #671, #787, #918 (lawyer items batched) in the specs.
- **Branch:** `docs/specs-owner-decisions-1202` from `origin/main` (8ab9cb85).

## Steps

1. Duplicate guard: no other queued or running run of this task.
2. Read the owner decision comments on #1021, #1016, #1017, #983, #1027, #671, #787, #918 (all `OWNER`).
3. SZSP spec (`2026-12-02-vereino-szsp-copy-view-and-reminders.md`): Q-SZ01 decided — DD-SZ04 replaced by a club-administrator-editable dictionary table `activities_szsp_event_types` seeded from the provisional versioned default in `activities/lib/szsp-dictionary.ts`; REQ-SZ12, J-SZ06, settings-page widget row, data model, dictionary routes and error codes, seed subscriber, TEST-SZ09, SZ-AC-10; Phase 2 rewritten (no longer blocked); Q-SZ02 and Q-SZ08 rows now record the #1017 decisions that were already on the status line; verdict Ready.
4. Pilot register spec (`2026-12-01-vereino-pilot-register.md`): Q-PR09 decided — Phase 4 written out (operator switch `VEREINO_PILOT_LAPSE_RULE` off by default, lapse stages, guards, notices, deletion only through `club_core delete-club --dry-run` / `--confirm`), DD-PR09 updated, DD-PR11, J-PR05, TEST-PR09, PR-AC-12; status Ready for implementation (phases 1–4).
5. Training outlines, section sign-up form and parent lifts specs: one paragraph each that the lawyer items go into the owner's single lawyer consultation; production-release gates unchanged.
6. One changelog file per spec change under `.ai/specs/changelog/`.

## Decisions

- Phase 4's export window and deletion reuse `club_core`'s existing offboarding notice (`club_core.clubs.offboard`, 90 days), the club administrator's export route and `delete-club` (dry run + `--confirm`), instead of a second deletion path: one tested path, and the owner's "explicit operator CLI with dry run" already exists.
- The SZSP dictionary seeds through a subscriber of the existing `club_core.settings.updated` event plus a lazy seed on first read, and is edited in an `activities` widget on the existing `CLUB_SETTINGS_AFTER_FORM_SPOT`, so `club_core` needs no change.

## Files changed

Five specs and five changelog files under `.ai/specs/`, this run log. No code.

## Commands and results

See the PR body (docs checks).

## Open problems / next steps

- Phase 2 of the SZSP spec (#1021) and phase 4 of the pilot register (#1027) are ready to build.
