# Run: issue #2188 — the author of an announcement sees who has not opened it

- **Trigger:** cezar run `c79d8277-331e-4473-a12b-af89f03d8f65` (workflow `vereino-issue`, label `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #2188 (feature, priority-medium, risk-medium). Ask First (a new read route in `communication`) approved by the owner on the issue, 2027-01-01; no migration.
- **Branch:** `feat/issue-2188-announcement-author-read-visibility`.
- **Spec:** `.ai/specs/implemented/2026-10-27-vereino-foundation-messaging-primitives.md` (DD-M13, route table) + changelog file `2027-01-01-issue-2188-read-status.md`.

## Steps

1. Duplicate guard (`/api/v1/runs`): no other run for #2188. Claimed the issue (assignee, `in-progress`, `🤖` claim comment naming this run).
2. Read `communication`: read markers (`communication_thread_reads`), participants with reasons, `threadDeliveries` (the delivery-status rule), the audience expansion in `@vereino/core` (`expandAudience`: minors without an account are reached through their guardians).
3. Pure rules in `lib/read-status.ts` (newest message for everyone, addressed people, opened, guardian → wards, order) with unit tests at 100 %.
4. Service `threadReadStatus` in `services/threads.ts`, route `GET /api/communication/threads/{id}/read-status` (per-method metadata + openApi), query schema, isolation probe.
5. UI `components/ThreadReadStatus.tsx` on the staff thread page and on the member thread page (the coach's phone), en + pl texts.
6. Integration test `ISSUE-2188-thread-read-status.spec.ts` (API + browser at 375 px in Polish and English).

## Decisions

- **Who may read it:** the delivery-status rule (the thread's author, the coordinator of its section, the club administrator; `canSeeDeliveries` on the thread detail gates the panel). A coach of the same group who is not the author has no staff grant on the thread today; the issue names "a thread they may manage", and the existing rule is what "manage" means for deliveries.
- **Addressed people:** the thread's participants minus its staff (reasons `author`, `coach`, `staff`). Participants are exactly who the messages addressed; a minor without an account is reached through the guardians and is not a participant (an unreachable minor is, and counts as not opened, which is true).
- **Measured since:** the newest message for everyone (`audience = all`) that is not deleted; a member's reply to the staff and edits do not move it.
- **Children shown:** the guardianships among today's members of the thread's built-in audience (the audience provider's members, then `people.personDirectory.activeGuardians`, inverted). A module scope or a staff-started direct thread without a scope id shows no children. Only names leave the service.
- **E-mail:** only an in-app open moves a read marker; the panel says e-mail reads are not tracked.
- **403 on the client:** the panel reads with `OWN_FORBIDDEN_STATE` and hides on 403/404, so no platform access toast.

## Files changed

- `packages/app/src/modules/communication/lib/read-status.ts`, `lib/__tests__/read-status.test.ts`
- `packages/app/src/modules/communication/services/threads.ts`
- `packages/app/src/modules/communication/api/threads/[id]/read-status/route.ts`
- `packages/app/src/modules/communication/data/validators.ts`
- `packages/app/src/modules/communication/components/ThreadReadStatus.tsx`, `ThreadRecord.tsx`, `club/ClubThreadPage.tsx`
- `packages/app/src/modules/communication/i18n/en.json`, `pl.json`, `README.md`
- `packages/app/.ai/qa/tests/_fixtures/isolation/inventory/communication.json`
- `packages/app/.ai/qa/tests/communication/ISSUE-2188-thread-read-status.spec.ts`
- `.ai/specs/implemented/2026-10-27-vereino-foundation-messaging-primitives.md`, `.ai/specs/changelog/2026-10-27-vereino-foundation-messaging-primitives/2027-01-01-issue-2188-read-status.md`

## Commands and results

- `npx jest src/modules/communication/lib/__tests__/read-status.test.ts --coverage` → 12 passed, 100 % statements/branches/functions/lines.
- `yarn generate` → exit 0; `yarn typecheck` → exit 0.
- `yarn test:integration:vereino --filter ISSUE-2188` → first two runs failed in the browser step only: (1) `Expected: "0" Received: "1"` for `data-opened` — Anna opening the thread in her browser correctly counted as an open, the test now expects 1 of 3; (2) `Expected: "Opened by 1 of 3" Received: "Otworzyło 1 z 3"` — a member page speaks the person's own language, so the test sets the coach's `preferredLocale` instead of the `locale` cookie. Third run: 1 passed (2.8m).
- `yarn test:integration:vereino --filter ISSUE-628` (cross-club isolation, new probe) → 1 passed (6.4m).
- `yarn verify` → first run failed at `lint` (2 errors `no-confusing-void-expression` in `ThreadReadStatus.tsx`, fixed); `yarn verify --from lint` → all 23 steps passed (the steps before `lint` passed in the first run).
- `yarn guard` → no blocking findings.

## Open problems / next steps

- Non-blocking (owner): whether showing staff who opened a message needs a line in the privacy notice — on the lawyer list.
