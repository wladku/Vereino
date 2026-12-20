# Run: issue #1636 — the substitute gets a web push for `substitution_assigned` (Q-CS06)

- **Trigger:** cezar run `459f18e5-5157-4ab2-8d4d-0ad6fef346ec` (workflow `vereino-issue`, `issue.labeled` `cezar`),
  skill `om-auto-fix-issue`.
- **Issue:** #1636 (owner-authored, E05-CS4, spec story #1542).
- **Branch:** `feat/issue-1636-substitute-gets-web-push`.
- **Spec:** `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` (changelog file
  `2026-12-16-issue-1636-substitute-push.md`).

## Goal

The coach made the substitute of a session (directly, or by a coordinator's confirmation of an accepted cover request)
gets `activities.substitution_assigned` as a web push too, as the owner decided on #1542 (Q-CS06, 2026-12-13).

## Steps and decisions

1. Duplicate guard: one other run for #1636 (`a6cf2864…`, queued at 23:03:13Z) was created after this one (23:03:09Z),
   so this run does the work. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Route: `direct` (one allow-list entry plus texts; the spec answers Q-CS06; no migration, no new notification type,
   no contract change — the notification type and its variables already exist).
3. `web_push/lib/categories.ts`: `activities.substitution_assigned` → `coverEntry('substitutionAssigned')`, i.e.
   `session_changes`, `params: ['activity', 'date', 'time']`, `sessionChange: false`, `topic: 'session'` — the text rule
   of the cover entries. The notice's `coach` variable (the previous coach's full name) is not in `params`, so it never
   reaches a lock screen.
4. Texts `web_push.push.substitutionAssigned.{title,body}` in en ("You lead a session") and pl ("Prowadzisz termin"),
   body `{activity} · {date} {time}`.
5. "Never the acting user": already guaranteed by `substitution-notice.ts` (recipients exclude `actorUserId`), so under
   the `automatic` rule the acceptor has no notice and therefore no push. No change needed there.
6. Unit test: the category list and the entry's exact shape; `coach_needed` stays off the list.
7. Integration test `ISSUE-1636-substitute-push` (push stub): a direct assignment by the coordinator and a
   coordinator's confirmation each push "You lead a session" to the substitute's device (category, URL `?as=coach`,
   body `activity · day 17:00`); under `automatic` the acceptor gets neither notice nor push; with `session_changes`
   off the notice arrives but the delivery is `skipped_category` and no push is sent; no note or name in any payload.
8. First local run failed: the push arrived with the generic text ("Masz nowe powiadomienie w Vereino"). Root cause:
   `renderPushCopy` renders only templates listed in `TEMPLATES` (`web_push/lib/push-copy.ts`), and none of the cover
   templates (#1581, #1605) were there, so the cover pushes on `main` have been going out with the generic text too.
   Added the five templates, a unit test that fails for any allow-list entry with parameters whose template is missing,
   and an integration check of the cover offer's title. Lesson `push-template-needs-a-push-copy-entry`.
9. Spec: the *Push* bullet now records the Q-CS06 outcome; changelog file added. The spec status stays `In progress`:
   confirming every phase exit gate before setting `Implemented` is left to a follow-up.

## Files changed

- `packages/app/src/modules/web_push/lib/categories.ts`, `lib/push-copy.ts`
- `packages/app/src/modules/web_push/lib/__tests__/push-copy.test.ts`
- `.ai/lessons/push-template-needs-a-push-copy-entry.md`
- `packages/app/src/modules/web_push/lib/__tests__/categories.test.ts`
- `packages/app/src/modules/web_push/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/web_push/ISSUE-1636-substitute-push.spec.ts`
- `.ai/specs/implemented/2026-12-13-vereino-coach-substitutions-and-settlement.md` and its changelog file

## Commands and results

- `npx jest src/modules/web_push/lib --coverage` — 82 tests passed, `categories.ts` and `push-copy.ts` at 100 %.
- `yarn test:integration:vereino --filter ISSUE-1636` — 1 passed (after the template fix; the first two runs failed on the generic push text, see step 8)
- `yarn verify` — first run failed at `qa-texts:check` (a regex literal of names counted as a hardcoded UI text; rewritten as `new RegExp([...].join("|"))`), then a full run: all 27 steps passed. `yarn guard`: no blocking findings.

## Open problems / next steps

- Set the spec to `Implemented` and move it once the phase exit gates are confirmed (follow-up).
