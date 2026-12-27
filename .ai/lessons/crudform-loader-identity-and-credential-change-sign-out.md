---
title: "Open Mercato 0.11.0: keep a CrudForm loadOptions function stable, and expect a credential change to end every session"
modules: ["activities", "groups", "payments", "foundation"]
areas: ["backend-ui", "testing"]
topics: ["crudform", "load-options", "sessions", "upgrade", "open-mercato-0-11"]
---

# Open Mercato 0.11.0: keep a CrudForm loadOptions function stable, and expect a credential change to end every session

**Context**: The 0.11.0 upgrade (PR #1937, #1930) turned several integration tests red for platform behaviour changes,
not Vereino bugs. `E06-S11` showed "No options available" in the match's opponent select. `TEST-737` read
`/api/auth/profile` with a token whose session the e-mail change had just ended. `ISSUE-1512` and `ISSUE-1331` lost
the focus to the `CrudForm` error banner. `TEST-L23` and `TEST-J01` waited for a list reload after the organization
switcher's first answer, which no longer comes.

**Problem**: 0.11.0 `CrudForm` keeps a select's options only for the exact `loadOptions` function that loaded them.
`tolerant(loader)` built a new closure each time a form rebuilt its `fields`, so an in-flight load was dropped.
`auth.users.update` now deletes every session of the user when the e-mail or the password changes, and
`useRevealError` focuses `[data-crud-form-error]` one animation frame after a refused save.

**Rule**: Give a `CrudForm` field a `loadOptions` function whose identity is stable across renders. The module
`tolerant()` helpers cache one wrapper per loader; a field that wraps an inline arrow builds it outside the `useMemo`.
After an own e-mail or password change, sign in again before the next API call: the old token answers 401. A custom
field that moves the focus after a refused save waits two animation frames, or the banner takes it back. Do not wait
for a scope reload after the organization switcher's first answer; wait for the switcher's response and
`networkidle`.

**Applies to**: `packages/app/src/modules/*/components/client-helpers.ts` (`tolerant`),
`foundation/api/profile/email/route.ts`, `foundation/components/ProfileSettingsPage.tsx`,
`payments/components/CoursePaymentEditor.tsx`, integration tests that hold `/api/directory/organization-switcher`.
