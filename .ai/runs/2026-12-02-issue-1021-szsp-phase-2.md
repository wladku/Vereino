# Run: issue #1021 — SZSP copy view, phase 2 (PZPN event type and subtype, rejection warnings)

- **Trigger:** cezar `vereino-issue` task `926f87ee` (`om-auto-fix-issue 1021`, label `cezar` added 2026-12-02).
- **Issue / spec / branch:** #1021 (epic #1016, story #1017) /
  `.ai/specs/2026-12-02-vereino-szsp-copy-view-and-reminders.md` phase 2 / `feat/issue-1021-pzpn-event-type-subtype`.
- **Approvals:** Q-SZ01 resolved by the owner on #1021 (`## Owner decision`, 2026-12-02): a club-level SZSP event
  type/subtype dictionary edited by the club administrator, seeded with a provisional default; the additive
  `activities` migration for the dictionary table and the phase 2 columns is approved there (and Q-SZ08 on #1017).

## Steps

1. Duplicate guard: no other queued or running run for #1021. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Route: feature with a covering spec (reuse-spec) → phase 2 built in this session, adapted to the owner decision.
3. Pure `activities/lib/szsp-dictionary.ts`: the provisional default (`SZSP_DICTIONARY_VERSION`), the kind defaults and
   kind topics, the effective pair (session → series → kind default, pair set together), proposed topic, billable,
   `szspWarnings` (`match_as_training`, `over_two_hours`, `unknown_type`), write checks, picker choices, entry checks;
   `lib/szsp-fingerprint.ts` versioned (`v2:` adds type and subtype labels; `v1` marks compared on `v1`).
4. Data: entity `SzspEventType` (`activities_szsp_event_types`, joined to `lib/club-tables.ts`), `szsp_event_type` /
   `szsp_event_subtype` on series and sessions; `Migration20261202081735_activities` (generated with `yarn db:generate`,
   reviewed, `lock_timeout` and a full `down` added; not applied to any database).
5. Dictionary: `services/szsp-dictionary.ts` (read, default fallback, idempotent seed with `on conflict do nothing`,
   write check), subscriber `activities:seed-szsp-dictionary` on `club_core.settings.updated`, commands
   `activities.szsp_event_types.create|update` (club administrator, versioned, update undoable),
   `GET, POST /api/activities/szsp/event-types`, `PUT /api/activities/szsp/event-types/{id}`, widget on
   `club_core:settings:after-form`.
6. Writes: activity create/update and session update accept the pair (400 `szsp_type_unknown`); a session edit that
   only sets the pair does not detach the session from its series; snapshots and undo carry it.
7. Reads: `szsp` block on `GET /api/activities/occurrences/{id}` and on the staff `GET /api/activities/calendar/{id}`
   (with the dictionary: a coach holds no `activities.view`), the series detail carries its pair and the dictionary;
   the Do SZSP list carries type, subtype, labels, source, billable, warnings; topic falls back to the proposed topic.
8. UI: shared `SzspTypeFields`; panel series edit group, panel session card (`SzspSessionCard`), coach session edit
   fieldset, list cards with copy buttons for type and subtype, "not billable", warnings; i18n en/pl.
9. Isolation probes (GET read, POST exempt, PUT foreign-id) with a seeded entry; TEST-SZ04; TEST-SZ02 updated
   (the type is now copyable).

## Decisions

- Owner decision on #1021 supersedes DD-SZ04 (code-only dictionary): club table + provisional default; the kind
  defaults and kind topics stay in the versioned default in code (they change with the default set).
- A club not seeded yet reads the default (no failure mode if the subscriber missed); the first edit seeds first.
- The editor lives on the settings page's existing spot below the form, so `club_core` imports nothing of `activities`.
- The pair travels together (a session type set → its subtype from the same level).
- Not built: the type on the panel series **create** form (the kind default applies until edited), and the one-off
  "update to the new default" action (comes with SZSP's real set, per the owner decision).

## Commands and results

- `npx jest src/modules/activities` — 39 suites, 488 passed; `lib/szsp*.ts` 100 % lines/branches/functions.
- `yarn test:integration:vereino --filter TEST-SZ04` — first run failed in the browser part (`strict mode violation:
  getByTestId('club-edit-szsp') resolved to 2 elements`: the picker root reused the fieldset's test id); renamed to
  `…-szsp-fields`; rerun 1 passed (1.3m).
- `--filter TEST-SZ02` 1 passed (1.3m); `--filter ISSUE-628-cross-club-isolation` 1 passed (3.1m).
- `yarn verify` — failed at `lint` (`@mikro-orm` imported in a route and a subscriber; void-returning arrow shorthands);
  moved the reads into the service, `eslint --fix`; `yarn verify --from lint` — all steps passed; `yarn typecheck` 0.
- `yarn guard` — no blocking findings.

## Open problems / next steps

- Exit gate of phase 2 (owner): the pilot club confirms the values against SZSP's picker; then refresh the default
  set and add the "update to the new default" action.
- The spec text (DD-SZ04, data model) is updated by the separate docs PR the owner queued.
