# Run: duplicated audience label and duplicated roster "Add" / "Roster" (#1802)

- **Date:** 2026-12-20
- **Trigger:** cezar `vereino-issue` run (label `cezar` on #1802), skill `om-auto-fix-issue`.
- **Issue:** #1802 (bug, priority-low, risk-low)
- **Branch:** `fix/issue-1802-duplicated-roster-labels`
- **Spec:** none (direct bug fix; no contract change)

## Goal

Remove three visual duplicates found in the staging pilot:

1. "New announcement": the label "Kto otrzyma wiadomość" shows twice — the `CrudForm` field label (with `*`) and the
   `AudiencePicker`'s own kind label.
2. Group record › tab "Roster", empty roster: "Add to roster" shows twice (table header and empty state).
3. "Roster" is both the record tab and the roster table's title.

## Steps

1. Duplicate guard (no other run of #1802), claim (assignee, `in-progress`, `🤖` comment).
2. Read `CrudForm` (installed): a `custom` field gets a visible `<label>` not tied to a control and a wrapper
   `role="group" aria-labelledby=<label>`; the id it passes to the component is the field id, so the picker cannot
   point its select at the form's label. The select therefore keeps its own `<label for>`, made `sr-only`.
3. `@vereino/ui` `AudiencePicker`: new optional prop `kindLabelHidden` (default `false`, additive) renders the kind
   label `sr-only`; unit test added (coverage stays 100 %). `ThreadComposer` passes it.
4. `groups/components/RosterPanel.tsx`: the header "Add to roster" is left out while the active view's empty state
   (which carries the button) shows; in every other state the header keeps it. The `DataTable` `title` ("Roster") is
   dropped: the group record's tab already says "Roster" and the view tabs carry the counts; the section keeps its
   `aria-label`.
5. Integration tests extended: `TEST-A04` (an empty group shows one `roster-add`, inside the empty state, and no
   "Roster" heading; a filled roster still one button), `TEST-M05` (one visible audience label with `*`; the kind
   select's accessible name is the label).

## Decisions

- `sr-only` instead of removing the picker's label: the select must keep an accessible name (acceptance: no a11y
  regression); the form label names only the group wrapper.
- Prop rather than changing the default: the picker is a shared primitive; a host without its own label keeps the
  visible one.
- Drop the table title rather than replacing it with counts: the counts are already on the view tabs.

## Files changed

- `packages/ui/src/admin/audience-picker.tsx`, `packages/ui/src/__tests__/audience-picker.test.mjs`
- `packages/app/src/modules/communication/components/ThreadComposer.tsx`
- `packages/app/src/modules/groups/components/RosterPanel.tsx`
- `packages/app/.ai/qa/tests/groups/TEST-A04-roster-ui.spec.ts`
- `packages/app/.ai/qa/tests/communication/TEST-M05-composer-and-delivery-ui.spec.ts`

## Commands and results

- `yarn workspace @vereino/ui test` — pass, coverage 100/100/100.
- `yarn generate && yarn typecheck` — pass.
- `yarn test:integration:vereino --filter TEST-A04` — 1 passed (3.7m).
- `yarn test:integration:vereino --filter TEST-M05` — 1 passed (3.6m).
- Screenshots (pl, 1280 and 375 px) taken with a temporary, uncommitted spec; attached to the PR.
- `yarn verify` — first run failed at `format:check` (two files not formatted); after `prettier --write`,
  `yarn verify --from format:check` — all steps passed (earlier steps passed in the first run).

## Open problems

- None. With no title and no header button, the empty roster's `DataTable` still renders its (empty) header strip;
  that is the platform table's layout, left as is.

## Next steps

- Review and merge through the merge train.
