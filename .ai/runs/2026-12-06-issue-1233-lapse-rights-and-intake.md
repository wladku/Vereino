# Run: #1233 — a lapsed club keeps GDPR rights open and stops public intakes (security report M-1, M-2)

- **Trigger:** cezar `vereino-issue` run `dafe02f0`, label `cezar` on #1233 (owner decision of 2026-12-06 on #1223: fix M-1 + M-2; refs #1208).
- **Skill:** `om-auto-fix-issue` (repo override). **Branch:** `fix/issue-1233-lapsed-club-gdpr-rights`.
- **Spec:** `.ai/specs/implemented/2026-12-01-vereino-pilot-register.md` (*Proposed Solution* 8, REQ-PR12), changelog file `2026-12-06-issue-1233-lapse-rights-and-intake.md`.

## Goal

M-1: while the lapse switch is on, a read-only or due-for-deletion club must still honour consent withdrawal, correction and erasure (GDPR art. 7(3), 16, 17). M-2: sessionless public flows must stop taking new people's data into such a club — the report's recommendation ("club unavailable") was taken.

## Steps and decisions

1. Duplicate guard: only this run for #1233. Claimed (assignee, `in-progress`, 🤖 comment).
2. Read the report entries (PR #1226 branch, `docs/compliance/sec-report-since-2026-11-29.md`, unit #1068) and the guards (`pilot_register/lib/lapse.ts`, `services/lapse.ts`, interceptor, page middleware, message page).
3. **M-1 — allow-lists, not a new mechanism.** `DATA_SUBJECT_RIGHTS_COMMANDS` in `lib/lapse.ts` (consents: `people.persons.set_own_consents`, `people.guardianships.set_consents`, `people.persons.photo.remove`; correction: `people.persons.update_self`, `people.persons.update`; leaving/erasure: `people.departure_requests.file|withdraw|record`, `people.persons.depart`, `people.persons.anonymize`, `enrolment.applications.erase_applicant`, `open_events.entries.erase_entrant`). The guard only stops refusing them; each command keeps its own feature/grant/scope checks (none of them runs a nested command). Users without `club_admin` also keep the member routes of those rights (`/people/me`, `/me/consents`, `/me/departure-requests[/id]`, `/guardianships/{id}/consents`, exact patterns) and the pages `/club/profile` and `/club/profile/leave`, linked from a new "Your data" section of `/club/lapsed`. `people.departure_requests.decline` and every other write stay refused.
4. **M-2 — "club unavailable".** The public commands resolve the slug or token inside the command, so a global interceptor cannot know the club. An optional DI service `pilotRegisterPublicIntake` (registered by `pilot_register/di.ts` only while the guards act) is called by `enrolment.applications.submit|confirm`, `open_events.entries.submit|confirm` and `facilities.rentals.submit_request|verify_request` right after they narrow to the club; a restricted club answers 403 `club_unavailable` (new `pilot_register` error code, en/pl). The enrolment and open-event forms show their closed state for it; the facilities form already shows "requests not accepted" for any 403. Invitation-link starts are not refused: they activate an account the administrator created before the lapse (no new person's data), and the user then lands on the message page.
5. AGENTS.md: the pilot register exception sentence names the new reader of the lapse stage (the club an intake already narrowed to). No new system-scope lookup.

## Files changed

- `packages/app/src/modules/pilot_register/{lib/lapse.ts,lib/error-codes.ts,services/lapse.ts,di.ts,commands/interceptors.ts,frontend/club/lapsed/page.tsx,i18n/en.json,i18n/pl.json}` + unit tests `lib/__tests__/{lapse,error-codes}.test.ts`
- `packages/app/src/modules/enrolment/{commands/applications.ts,components/public/public-client.ts}`
- `packages/app/src/modules/open_events/{commands/entries.ts,components/public/public-client.ts}`
- `packages/app/src/modules/facilities/commands/requests.ts`
- `packages/app/.ai/qa/tests/pilot_register/TEST-PR09-lapse-rule.spec.ts`
- `AGENTS.md`, the spec and its changelog file, this log

## Commands and results

- `yarn workspace @vereino/app jest src/modules/pilot_register/lib --coverage=false` — 12 suites, 102 tests passed.
- `yarn generate` + `yarn typecheck` — clean.
- `yarn test:integration:vereino --filter TEST-PR09` — first run failed: `expect(received).toBe(expected) Expected: "club_access_lapsed" Received: undefined` at the guardian's `GET /api/groups/groups` (the platform's feature check answers 403 before the lapse guard, without a code). Fixed the test to use `GET /api/groups/member-groups` (feature `people.self`, which every member holds); also allowed the own ward image-consent history route the profile reads. Second and third runs: `1 passed`.
- `yarn verify` — failed at `lint` (`@next/next/no-html-link-for-pages` on the two new `<a>` links of `/club/lapsed`; now `next/link`), then at `format:check` (an extra blank line in the three command files); resumed from each step, `all 20 step(s) passed`. `yarn guard`: no blocking findings (warning: `AGENTS.md` changed — the pilot register exception sentence).
- Screenshots (local, 375 px, pl): the message page with the new "Twoje dane" section, and the guardian's profile opened from it with no access-denied toast.

## Open problems / next steps

- The admin's read-only banner now says that coaches and parents keep their own data, consents and leaving requests (en/pl).
- Whether the lapse rule as a whole is lawful stays with the owner's lawyer consultation (Q-PR09); the switch stays off until then.
- Note for the operator: `$HOME/tmp` is shared by parallel cezar runs; pick log files by the exact `mktemp` name, never by `ls -t` (this run once read another run's verify log that way).
