# Run: public club page sign-up action (#1447)

- **Goal and trigger:** cezar `vereino-issue` run (om-auto-fix-issue) for #1447: one "Zapisz dziecko" / "Sign up a child" button in the P-01 hero, pinned on the phone, leading to the one open form, to the section list when several sections take sign-ups, absent when none does.
- **Issue / PR / branch:** #1447 / (opened by this run) / `feat/issue-1447-public-club-sign-up-button`.
- **Approval:** owner comment on #1447 (2026-12-11): build as written, public data only, no dependency, no migration, no new public endpoint.

## Steps

1. Duplicate guard: no earlier queued or running run for 1447. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. Traced "takes sign-ups": `enrolment` `publicForm` opens a form when the section's `acceptsApplications` is on and at least one group is offered (public, active, accepting) on the reference date.
3. `club_core` cannot import `enrolment`, so it gets a new optional DI contribution `enrolment.publicSignUp` (`PUBLIC_SIGN_UP_PROVIDER_TOKEN` in `club_core/services/public-blocks.ts`), resolved with `hasRegistration` like `activities.publicEvents`. `club_core` passes only the public sections whose switch is on; `enrolment/services/public-sign-up.ts` keeps those with an offered group and returns each form's path. The result is `blocks.signUp` of the existing `GET /api/club_core/public/{clubSlug}` (additive; no new endpoint, no migration).
4. Pure `signUpTarget` in `club_core/lib/public-page.ts` (unit-tested, 100 %): one form → its path, several → `#sections`, none/malformed → no action.
5. UI `PublicSignUpAction.tsx`: hero button under the club name (on the first screen however long the description), club accent inverted on the hero; below `sm`, a pinned **top** bar (bottom has the cookie notice and footer links) shown once the hero button has scrolled away (IntersectionObserver), 44 px min height. `#sections` gets `scroll-mt-20` on the phone so the heading is not under the bar.
6. Integration test `ISSUE-1447-public-club-sign-up` (none / one / several, en+pl, 375 px and desktop, light+dark axe, no overflow, bar never over the footer).

## Decisions

- Top bar instead of bottom: the platform cookie notice is fixed at the bottom (`GlobalNoticeBars`), so a top bar can never overlap it nor hide the page end; no bottom padding needed.
- The pinned bar follows the hero *button*, not the whole hero: the first local run failed because a long description keeps the hero on screen while its button is long gone.
- "Several" leads to `#sections` (the birth-year finder issue has not landed).

## Commands and results

- `yarn generate`: ok. `yarn typecheck`: ok.
- `npx jest src/modules/club_core/lib/__tests__/public-page.test.ts`: 16 passed; `public-page.ts` 100 % statements/branches/functions/lines.
- `yarn test:integration:vereino --filter ISSUE-1447`, first run: failed — `expect(sticky).toBeVisible()` element not found (hero still in view). Fixed as above; second run: 1 passed (1.8m).
- `yarn verify` first run: `lint` failed (`no-confusing-void-expression` in `PublicSignUpAction.tsx`, the observer cleanup arrow); fixed. Resumed: `ds:check` failed (`[arbitrary-tailwind]` on `supports-[backdrop-filter]:bg-card/80`); replaced by a solid `bg-card` bar.
- Final `yarn verify`: all 27 steps passed. `yarn guard`: no blocking findings. `yarn test:integration:vereino --filter ISSUE-1447` on the final code: 1 passed (1.9m).

## Open problems / next steps

- None known.
