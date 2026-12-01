# Run: issue #997 — neutral invitation link texts, pending account label

- **Trigger:** cezar `vereino-issue` run (label `cezar` on #997), run id `ce3fd240-217d-4b00-8201-2e57590eb89c`.
- **Issue:** #997 (owner-authored, `bug`, `priority-medium`, `risk-low`).
- **Branch:** `fix/issue-997-invitation-link-texts-pending`.
- **Route:** `debugging` (copy bug) → `direct` delivery; i18n catalogs only.

## Goal

1. The personal invitation link dialog and landing page (#888) spoke only to a parent, though any pending account (e.g. a coach) can get a link.
2. A pending account was labelled "Zaproszenie wysłane" although the pilot seed creates accounts with no e-mail sent.

## Steps

1. Duplicate guard: no other queued/running run for #997. Claimed the issue (assignee, `in-progress`, `🤖` comment).
2. Rewrote in `people/i18n/pl.json` and `en.json`:
   - `people.invitationLink.description`, `.warning`, `.validity`, `.notPending`, `.page.validBody` → neutral ("tej osobie", "dopóki osoba nie ustawi hasła", "aby widzieć swoje zajęcia w klubie").
   - `people.account.state.invited` → "Czeka na aktywację" / "Awaiting activation".
   - `people.staffSetup.account.invited` ("Zaproszenie wysłane, jeszcze nieprzyjęte.") had the same false claim on the staff setup checklist → "Konto czeka na aktywację." / "The account is awaiting activation.".
3. `people.invitationLink.list.*` (coach's "Zaproś rodziny") kept as is, per the issue.

## Decisions

- Neutral wording rather than role-based variants: copy only, no new props or API, and it reads naturally for a parent too.
- Neutral pending label rather than a stored "e-mail sent" flag: the flag would be a migration (Ask First), the issue allows the neutral label.
- Integration tests read these texts by key through `uiText`, so no spec changes; no `data-testid` or visibility changed.

## Files changed

- `packages/app/src/modules/people/i18n/pl.json`, `packages/app/src/modules/people/i18n/en.json`
- this run log

## Commands and results

- `yarn verify`: all 25 steps passed.
- `yarn test:integration:vereino --filter TEST-IL01`: 1 passed (1.2m).

## Open problems / next steps

None.
