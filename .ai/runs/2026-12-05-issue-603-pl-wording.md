# Run: apply the owner's Polish wording review (#603, AC-N11)

- **Goal and trigger:** Cezar run (quick-task, run `b693c059`) to apply the owner's native-reader review of the Polish wording, recorded section by section as "Owner review" comments on PR #1189 on 2026-12-05, and to tick AC-N11.
- **Spec / issue / branch:** `.ai/specs/implemented/2026-11-14-vereino-parity-navigation-and-naming.md` (AC-N11, glossary rule 4); issue #603; review sheet PR #1189; branch `fix/issue-603-pl-wording` from `origin/main` at `0dffd03d`.

## Steps

1. Duplicate guard: no other queued or running run for #603. Claimed #603 (assignee, `in-progress`, claim comment).
2. Read every comment on #1189 in order: sections 1, 2–3, 4, the correction of section 1 (1.9 → "Moje jednostki treningowe", 1.18 → "Deklaracje obecności w aplikacji", also 6.4, 6.5, 6.20), 5–6, 7–8, 9–10, 11–13 (rule 4 widened), 14–18. Mapped each row to its keys through the sheet `docs/i18n/pl-review-2026-12.md` of #1189.
3. Applied the changes to the module `pl.json` catalogs only, key by key (225 values in 15 modules), through a key → value map so the file formatting stays as it was:
   - section 1 labels in all 11 copies of the member bar (`*.club.nav`, `facilities.places.nav`, `duties.member.nav`): `myUnits`, `declarationShare`, `context`, `ward`;
   - every "Edycja …" page or dialog title → "Edytuj …" (17 keys, including `activities.szsp.dictionary.editTitle`, which the sheet did not list); audit-log action names ("Edycja wiadomości", "Edycja dyżuru", "Edycja obrazu imprezy klubowej") are not page titles and stay;
   - "przewozy" → "podwózki" in every UI text naming parents' lifts (lifts, club settings, profile consent, web push), with the grammar of the feminine noun; "Transport" stays;
   - "zbiórka (zamówień)" → "zamówienie klubowe" in every payments text about order campaigns; "zbiórka" as the gathering time/point (activities, lifts, communication) stays;
   - the remaining named rows (3.27, 4.17, 4.21, 4.32, 6.6/6.14/6.15, 6.21, 6.44, 8.15, 8.59, 8.64, 9.55, 9.62, 11.16, 12.1, 12.3, 12.27, 13.15, 16.8, 16.10, 16.12).
4. Spec: glossary rule 4 widened (section application, open-event entry; data requests are "Prośba o dane (RODO)"); the review's wording decisions listed under the rules; the retired-term hint for `zamówieni\p{L}* grupow` now says "zamówienie klubowe" (also in `check-glossary.mjs`); AC-N11 ticked with the #1189 link. AC-N11 was the last open criterion, so the status is `Implemented` and the spec moved to `implemented/`; path links fixed in the QA sheet, three implemented specs, D-037 and `docs/ux-concept/README.md` (run logs and changelog rows keep their historical paths, as with earlier moves).
5. Tests: integration tests read texts through `uiText(key)`, so they follow the catalogs. One literal remained: `E06-S14-coach-contracts-units-report` asserted the heading "Moje jednostki"; it now uses `uiTextIn('pl', 'activities.club.units.title')`.

## Decisions

- Neighbouring texts of one dialog or page follow a renamed title so one screen does not use two words: the external place dialog's submit and description ("Dodaj miejsce"), the charges page button to the generations page ("Naliczenia składek"), the second duties counter `duties.open.free`, the lapse error `pilot_register.errors.club_access_lapsed`, and `activities.club.units.forbidden`.
- The body texts of the attendance policy pages ("polityka", "Dodaj politykę") are not renamed: the owner named the three titles only, and "zasady" as one record needs a rewrite of about 15 strings. Left as a suggestion in the PR.
- The `glossary:check` rules are unchanged apart from the replacement hint: rule 4 was never encoded beyond the retired "wnios".
- The built-in consent text `club_core.settings.consentTexts.join_lifts.builtIn` changes wording only; a consent records a change of a club's own text, not of the built-in one, so no consent is invalidated.
- The mockup catalog `docs/ux-concept/mockups/i18n/pl.json` and the historic QA scenario pages are not changed.

## Files changed

- `packages/app/src/modules/{account_links,activities,club_core,communication,duties,enrolment,facilities,groups,lifts,open_events,payments,people,pilot_register,training,web_push}/i18n/pl.json`
- `packages/app/src/modules/pilot_register/frontend/club/lapsed/page.tsx` (comment quoting the title)
- `packages/app/.ai/qa/tests/activities/E06-S14-coach-contracts-units-report.spec.ts`
- `packages/app/scripts/check-glossary.mjs` (replacement hint)
- `.ai/specs/implemented/2026-11-14-vereino-parity-navigation-and-naming.md` (moved), its changelog file, link fixes listed above

## Commands and results

- `yarn verify`: the first run failed at `format:check` (`E06-S14-coach-contracts-units-report.spec.ts is not formatted`); after `prettier --write`, `yarn verify --from format:check` passed; every step passed (exit 0).
- `yarn guard`: no blocking findings.
- `yarn test:integration:vereino --filter E06-S14`: 1 passed (1.7m).
- `yarn glossary:check`: 0 problems; `yarn spec-changelogs:check`: valid.

## Open problems / next steps

- Attendance policy body texts still say "polityka" under the title "Zasady deklaracji obecności" (owner to decide).
