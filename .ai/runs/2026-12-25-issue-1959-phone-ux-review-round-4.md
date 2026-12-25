# Run: phone UX review round 4 — treasurer and administrator paths (#1959)

- **Trigger**: cezar run `542b8607-8914-4131-b9a2-ed609cedd9a5`, `om-auto-fix-issue` on issue #1959 (filed at the
  owner's request 2026-12-25; follows round 3, #1903 / PR #1912, same method and log shape).
- **Branch**: `docs/issue-1959-phone-ux-review-round-4` (this log only; the issue asked for no code changes).
- **Spec**: none (review issue).

## Goal

Walk the merged `main` at 375 px, in Polish and English, light and dark, along the **treasurer** paths (charges, bank
statement import and exceptions, cash from coaches, reminders, exports) and the **administrator** paths (start
checklist, people import and review, bulk invitation, roles, club settings, sections and groups). The phone-first rule
exempts the administrator, so for that role only blocked, cut-off or misleading screens count. File at most 10 small
issues, one defect or one screen each.

## Steps

1. Duplicate guard: the only other run for #1959 (`ba3f4d40…`) was created after this one, so this run did the work.
   Claimed the issue (assignee, `in-progress`, 🤖 comment); renamed the task branch.
2. The run rules forbid the owners' and family sandboxes, so the walk ran on the Testcontainers app
   (`yarn test:integration:vereino --filter ISSUE-1959`) with an exploratory Playwright spec (not committed; a copy is
   in the run's cezar artifacts, `review/`). It made a club with `club_core create-club`, seeded it with
   `club_core seed-pilot` and a profile with long names (club "KS Victoria Częstochowa-Północ 1926", a place of 86
   characters with a 72-character address, section "Piłka nożna dzieci i młodzieży — Akademia Victoria", groups
   "Żaki Starsze — rocznik 2018/2019 (grupa popołudniowa)" and "Orliki Młodsze — rocznik 2016/2017 (grupa
   rozszerzona)"), then added:
   - a treasurer "Bożena-Magdalena Skarbnikowska-Rachunkowa" (`signedInStaff`, role `treasurer`);
   - a bank statement of five transfers (payer code → recorded automatically, a name transfer and an overpayment → to
     confirm, a donation from a company with a 100-character name and a transfer without a code → unmatched):
     `201 { total: 5, booked: 1, suggested: 2, unmatched: 2 }`;
   - cash the seeded coach took from a family through `POST /api/payments/group-charges/cash`
     (`201`, receipt `KP/2026/12/001`, PLN 120), so "Cash to settle" had a collector;
   - a people import of the `TEST` family sheet waiting for review (`201`, 6 rows: 3 new, 1 to review, 2 errors).
3. Each screen was opened in four combinations: pl 375 px light, pl 375 px dark, en 375 px light, en 375 px dark. The
   language was set both through the `locale` cookie and the person's `preferredLocale` (`PUT /api/people/me`); dark
   through `prefers-color-scheme` (the theme default is `system`). Automatic checks per view: horizontal overflow and
   elements past the right edge (outside scroll containers), clipped text, interactive elements under 44 px, visible
   `h1`–`h3`, raw i18n keys, Polish words on English pages, failed `/api/` responses, console errors and page errors.
   Light combinations also ran one action: the mobile menu on the home page, **Export CSV** on charges, the record
   payment button on a charge (absent: the walked charge was already paid by the coach's cash), and an empty submit on the new section and new group forms.
4. Result: `1 passed (9.5m)`, 144 screenshots and `problems.json`.
5. Read the screenshots and the check output, read the code behind each candidate, searched open and closed issues and
   open PRs, uploaded 11 screenshots to `qa-evidence-issue-1959` and filed six issues.

### Screens walked (33 screens × 4 combinations = 132 views, plus 12 action views)

- **Treasurer (16)**: panel home (four payment widgets, mobile menu), member Today, charges, overdue charges, a charge
  (paid by the coach's cash), bank statements, bank exceptions (unmatched), cash to settle, accept cash (`/club/cash`),
  handovers to confirm (`/club/cash-handovers`), fees, charge generations, payment settings (automatic charging and
  reminders, coaches' access, course leave, online methods), discounts, online payment, order campaigns.
- **Administrator (17)**: panel home with the start checklist and the dashboard widgets, people imports, an import in
  review, bulk invitation (whole club), people, a coach's record, the treasurer's record, club settings, club page
  publication, sections, new section (+ empty submit), places, seasons, groups, a group (roster), new group (+ empty
  submit), member "Invite families" (`/club/invitations`).

## Findings

Automatic checks: **no page overflow** on any view (`scrollWidth` 375 everywhere; long names wrap), no raw i18n key,
no failed `/api/` call and no console error (one `net::ERR_NETWORK_CHANGED` from the container network, not the app),
every page has an `h1`. Polish words on English pages were all seeded names, fee names and statement titles (data).

Filed (`bug`, `quality`, `risk-low`, `cezar` as the owner approved for risk-low fixes; no migration, route, contract or
dependency in any of them):

| Issue | Defect | Persona | Evidence |
|---|---|---|---|
| #1981 | Bank statements: the decision menu of a transfer sits at x ≈ 1071 in a 375 px viewport; deciding exceptions needs a sideways scroll on every row | treasurer | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1959/issue-1959/treasurer-bank-pl-375-light.png) |
| #1982 | Cash to settle: **Accept handover** (the page's only action) is at x ≈ 567; the total line sits outside the card | treasurer | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1959/issue-1959/treasurer-cash-custody-pl-375-light.png) |
| #1983 | Charges: only person and a cut fee name are visible; amount, remaining and status need a sideways scroll | treasurer | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1959/issue-1959/treasurer-charges-pl-375-light.png) |
| #1984 | People imports format dates in the browser's locale ("Import z 12/25/2026, 10:15:39 AM" in Polish; `instantLabel` calls `toLocaleString()` without a locale) | administrator | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1959/issue-1959/admin-people-import-review-pl-375-light.png) |
| #1985 | Invite families (panel): "every family is already invited or joined" while 16 families have no e-mail and 0 of 18 joined (notice keyed on `toInvite === 0` only) | administrator | ![](https://raw.githubusercontent.com/wladku/Vereino/qa-evidence-issue-1959/issue-1959/admin-invitations-bulk-pl-375-light.png) |
| #1986 | Bank statement import: the `w-48` Format select cuts "Rozpoznaj automatycznie" in Polish | treasurer | same screenshot as #1981 |

#1981–#1983 share one fix pattern (a card per row below `md`, as `facilities/components/PhoneCards.tsx` does since
#1309), but each is one screen, so each is its own issue; a shared `PhoneCards` in `@vereino/ui` would be the second
consumer the repository rules ask for before moving it.

Seen and not filed:

- "zł" on the English panel home ("2 610 zł", "Cash with coaches: 120 zł — settle") while the bank and charge pages say
  "PLN 150.00": `formatZloty` writes złoty "the way the club writes them, in every locale" on purpose (#1466).
- "Cash with coaches" sits in the **Order campaigns** card of the panel home: placed there on purpose by #1774 (E57-S01).
- The member "Invite families" button reads "Zaproś rodziny (0)" and stays active: by design since #1934 (the sheet
  explains why nobody can be invited).
- The charge's payments table and the fees, generations, imports, persons, sections, places, seasons and groups tables
  scroll sideways at 375 px too; for the administrator the phone-first rule does not apply, and fees and generations
  are rare treasurer tasks whose names are visible without scrolling.
- Payment settings: the course leave select cuts "Bez zwrotu: wszystkie należności zostają…" (a single-line select with
  a long option; the help text below says the same in full). Not filed to stay with one defect per screen.
- The breadcrumb's collapsed item has the screen-reader text "More" in Polish too: the platform breadcrumb
  (`@open-mercato/ui`); not checked on upstream `main` in this run, so no upstream draft — a candidate for the next
  upstream sweep.
- The import review's filter pill "Wymagają decyzji" wraps to two lines at 375 px (administrator, readable).
- Panel menu: "Bank statements" and "Cash to settle" use the generic list icon (cosmetic).
- Native date and file inputs show `mm/dd/yyyy` and "Choose File" because headless Chromium ignores the page locale (as
  in round 3).
- Interactive elements under 44 px: platform icon buttons, table header sort buttons and checkboxes on panel pages
  (administrator exempt). On the treasurer's member pages only the payer search input of `/club/cash` is reported (20 px
  high; its bordered wrapper is the tap target, as noted in round 3).
- Payment reminders have no treasurer screen of their own: they are the automatic reminder setting on payment settings
  (seen, fine) and the coach's "Send reminder" (#1799); exports are the charges' **Export CSV** button (clicked in both
  languages without an error or a failed call; the downloaded file itself was not checked).

## Larger ideas (not filed)

- **A treasurer home on the phone**: the treasurer's phone work (decide transfers, accept handovers, see who owes) is
  spread over five panel pages built as desktop tables. A member-side treasurer view (like the coach's payments page)
  with the three queues as cards would suit the phone-first rule better than adapting each table; owner decision.
- **Roles tab**: the walk opened the person record on its first tab only; the roles panel (`RolesPanel`) was not
  exercised at 375 px and is worth a look in the next round.

## Decisions

- Testcontainers app instead of a sandbox or staging: run rules (sandboxes are off limits).
- 375 px only (the issue names 375 px; round 3 also used 360 px).
- Six issues, not ten: the other candidates were by design (#1466, #1774, #1934), platform or browser artefacts, or
  administrator screens the phone-first rule exempts.
- `cezar` on all six: each is a risk-low UI fix without a migration, dependency, new contract, money rule or law.

## Files changed

- `.ai/runs/2026-12-25-issue-1959-phone-ux-review-round-4.md` — this log.

## Commands and results

- `yarn test:integration:vereino --filter ISSUE-1959` (exploratory spec, build included): `1 passed (9.5m)`.
- Screenshots, `problems.json`, `notes.json`, `seed.json` and a copy of the spec are in the run's cezar artifacts
  (`review/`); the filed ones are on the evidence branch `qa-evidence-issue-1959`.
- `yarn verify` on this branch: `generate` passed, then `typecheck` was stopped with exit 143 after 53 s and no type
  error printed (SIGTERM, other runs were building on the server); `yarn verify --from typecheck` → `all 27 step(s)
  passed`.
- `yarn guard`: `No blocking findings.`

## Open problems / next steps

- Owner: the treasurer phone home idea above; the platform breadcrumb "More" text for the next upstream sweep.
