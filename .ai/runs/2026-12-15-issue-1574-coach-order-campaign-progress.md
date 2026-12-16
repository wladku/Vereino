# Run: issue #1574 — M-18 coach order campaign progress

- **Trigger:** cezar `vereino-issue` run (`issue.labeled` `cezar`), skill `om-auto-fix-issue`.
- **Issue:** #1574 (owner decision 2026-12-13 on #1541, decision item 6: additive response fields approved; build approved 2026-12-15 on the issue).
- **Branch:** `feat/issue-1574-coach-order-campaign`. No spec (mockup, D-031).

## Goal

The coach's open campaign card on M-18 (`/club/coach/payments`) reads the mockup's
`m.screenGroupPayments.campProgress`: "Orders until {date} · {ordered} of {total} children have ordered"
instead of "Orders until {date}; without an order: {count}".

## Steps

1. Duplicate guard: no other queued or running run for #1574. Claimed the issue (assignee, `in-progress`, 🤖 comment).
2. PR #1560 (#1550, the date on the same card) is merged on `main`; this branch starts on top of it.
3. `services/group-charges.ts` `groupCampaigns`: each campaign now carries `ordered` (children of the group with a
   submitted order) and `children` (children of the group), next to `missing` (`children - ordered`).
4. `GET /api/payments/group-charges`: passes both through; `openApi` response schema gains both fields (additive).
5. `coach-client.ts` `CoachCampaign` and `CampaignCard`: the open card renders
   `payments.coach.campaigns.progress.<one|few|many|other>` (plural form of `total`, `pluralFormOf`), date through
   `formatLongDate` as #1550; the stage line got `data-testid="coach-campaign-state"`. The now unused
   `payments.coach.campaigns.collecting` key was replaced. "Remind guardians" still keys off `missing`.
6. TEST-045: the API asserts `ordered: 2, children: 3`; a second open campaign ("Dresy akademii") with 2 of 3 orders is
   checked in the browser ("… 2 of 3 …", reminder enabled), the delivered kit campaign shows its stage, and after the
   third order the card reads "3 of 3" with the reminder disabled.

## Decisions

- `ordered`/`children` are computed from the group's participants in `groupCampaigns` (the same source as `missing`)
  rather than through `campaignKpis`, which counts orders of every group of the campaign; the card is per group.
- Polish wording follows the mockup ("{ordered} z {total} dzieci zamówiło"); the `one` and `other` forms use the
  genitive singular "dziecka".
- No `lib/` function changed, so no new unit tests are required.

## Files

- `packages/app/src/modules/payments/services/group-charges.ts`
- `packages/app/src/modules/payments/api/group-charges/route.ts`
- `packages/app/src/modules/payments/components/club/coach/coach-client.ts`
- `packages/app/src/modules/payments/components/club/coach/CoachPaymentsPage.tsx`
- `packages/app/src/modules/payments/i18n/en.json`, `pl.json`
- `packages/app/.ai/qa/tests/payments/TEST-045-coach-group-payments.spec.ts`

## Commands and results

- `yarn generate` + `yarn typecheck`: clean.
- `yarn test:integration:vereino --filter TEST-045`: `1 passed (1.9m)`.
- `yarn verify`: `[verify] all 27 step(s) passed` (jest 309 suites, 3623 tests).
- `yarn guard`: no blocking findings.

## Open problems / next steps

None. PR opened for review; the merge train merges it.
