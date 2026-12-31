# Vereino — The new app style, in phases (from the proposal in PR #2088)

**Date**: 2026-12-30
**Status**: Ready for implementation — approved by the owner on 2026-12-31 ([owner decision on #2147](https://github.com/wladku/Vereino/issues/2147#issuecomment-8252164403): Q-VS01…Q-VS07 answered as recommended; decision record D-074)

> Use `om-spec-writing` for every new application, multi-module feature, or other non-trivial business slice. Keep every section below; write `N/A — {reason}` when a section does not apply. Change the status to `Ready for implementation` only after every blocking open question is resolved and the traceability table covers every requirement.

## TLDR

PR #2088 proposes a new look for the app: 21 clickable screens in `docs/ux-concept/visual-refresh/` on the branch `docs/propozycja-stylu`. The owner reviewed it (comment on PR #2088, 2026-12-30) and decided that it goes ahead as a specification first. This spec takes the app from today's look to that one in the four phases the owner named, plus a short fifth phase that removes the old look. It is **appearance only**:

1. **Colours, type and shared components.** New token values, the club header with a line drawing, the decision card, child colours, the tab bar and typography. They sit behind one instance switch, so production does not change until the owner switches it on.
2. **Guardian screens**, plus sign-in and password reset.
3. **Coach screens.** When phase 3 ends, the owner can switch on the new look for all member pages at once.
4. **Administrator screens.** The panel gets the new type and colours and a restyled dashboard, inside the Open Mercato shell.
5. **Retire the old look** once the new one has run in production.

No behaviour, permission, route, data or event changes. Where a mockup shows something the app does not do today, this spec restyles what exists. Examples: the month grid, counts of who is coming for guardians, and undo after accepting cash. The proposal's three new functions (a session summary for parents, the instructor's day plan with travel time, drawings for preschool groups) and every other element that needs new data or behaviour are listed as **later questions** (§ Non-goals) and are not built here. The fonts are the one Ask First item: Q-VS01 asks the owner to approve them.

The three points of the owner's review are resolved by rules, not just by fixing the mockup:

- **Yellow** means only "waits for your decision or action" (DD-VS05).
- **Clipped labels** are not allowed: a label that does not fit wraps (DD-VS10).
- **Mockup data stays consistent** with itself (DD-VS11).

## Problem Statement

- **Today's look.** The app uses the Open Mercato defaults: system fonts, a white page, near-black text and grey borders. A thin club-colour bar sits on member pages (D-033 §3, built in #486). The owner's decision of 2026-10-27 ("Open Mercato look unchanged", `docs/ux-concept/references.md`) kept it that way on purpose, so Open Mercato upgrades would diff cleanly. D-033 later relaxed it only where a platform value fails WCAG.
- **What clubs see.** The UX audit of 2026-11-20 (D-033) found a "generic template look". The club colour reduced that, but guardians and coaches still see a plain admin-style app on their phones.
- **The proposal (PR #2088).** It shows what the app could feel like:
  - the club's colour fills the top of every screen, with a drawing that fits the activity;
  - Today opens with the next session;
  - what waits for the guardian is yellow;
  - every child has a colour;
  - it uses vereino.org's typefaces.
- **What the proposal does not cover.** By its own README, it leaves out dark mode, English, and the empty, loading and error states. It does not handle a light club colour: its header text is always white, which is 1.43:1 on yellow. It uses the club colour for focus rings, selected options, tab labels and statuses, which breaks rules the owner accepted in `docs/ux-concept/tokens.md` and D-033. Yellow carries four meanings in it: Ola's colour, "waits for decision", "late" and "payment waiting". The owner's review names three points to correct.
- **Why a spec.** Without one, the style would land screen by screen. Members would see half-changed screens, and the accepted contrast, focus and status rules would erode.

## Overview and Success Measures

- **Primary outcome:** every member and panel screen listed in § UI and Interaction Contracts has the new look, with the switch on in production. No accessibility rule gets worse: zero new axe violations above the platform baseline, in light and dark, `pl` and `en`, at 375 px and 320 px.
- **Leading indicators:**
  - at the end of each phase, the phase's screens pass their integration tests with the switch on, in staging;
  - the owner signs off each phase on staging against the mockup;
  - the yellow decision token appears only in the allowed components (`ds:check`, DD-VS05).
- **Baseline:** today 0 of the listed screens have the new look. The existing appearance guards are 249 specs with `expectNoPageOverflow`, 166 with `scanInColorSchemes`, and the touch-target and focus specs (`E20-S12`, `ISSUE-1268`, `ISSUE-481`). They keep running on the new look, as § Integration Coverage explains.
- **Market / product reference:**
  - **Adopted from the proposal:** a coloured app header carrying the club's identity, common in club apps such as Spond, TeamSnap and Heja; a "next event" hero; a yellow "needs your answer" card, which Spond uses for unanswered invitations.
  - **Rejected:** the brand colour as the focus ring and as the selected-state fill. Material and Apple HIG keep focus and selection in a contrast-safe neutral or a checked tint, because a light brand colour fails WCAG 1.4.11.
  - **Rejected:** a fully custom admin sidebar. The panel stays on Open Mercato's AppShell, as R03.2 and D-033 decided.

## Goals

- **REQ-VS01** — The new token values from the proposal apply to member and public pages behind the instance switch `VEREINO_STYLE_REFRESH`. Production does not change while the switch is `off`. The values are page and card surfaces, ink, muted text, borders, radii and the Manrope/Roboto typography.
- **REQ-VS02** — The club header fills the top of member and public pages with `--club-accent` and a neutral line drawing. Its text, icons and line art use `--club-accent-foreground`, which is black or white by contrast. It stays readable for any club colour, including light ones such as yellow (#ffd400) or sky (#6ec6ff), in light and dark.
- **REQ-VS03** — Yellow (the `--awaiting-*` tokens) means only "waits for your decision or action". Inside the scope the warning kind of `StatusTag` and `Alert` uses these tokens. Every existing warning use is either such a signal or moves to the neutral or info kind (the phase 1 inventory). No child colour, attendance state, chart segment or category is yellow, amber or orange. `ds:check` enforces it.
- **REQ-VS04** — Every child of a guardian has a colour taken from a fixed palette with no yellow, green or red. It is derived at display time, never stored, and always shown with the child's initial or name. It appears on the guardian's calendar entries, on Today and on the session page.
- **REQ-VS05** — The guardian screens have the new look in `pl` and `en`, light and dark, at 375 px and 320 px, with their empty, loading and error states. They are Today, calendar, session/match, ward, orders, messages, new message, payments, profile and More, plus sign-in and password reset.
- **REQ-VS06** — The coach screens have the new look under the same conditions: coach Today parts, attendance list, attendance groups, places/booking, cash and the payments of the coach's groups.
- **REQ-VS07** — The panel (`/backend`) uses the new typography and colour values. The dashboard has the new greeting header and widget cards. The AppShell layout, sidebar and density stay Open Mercato's.
- **REQ-VS08** — No behaviour, permission, route, API, event, data or `data-testid` changes in any phase. Existing integration tests pass with the switch on. The only assertions that may change are those that check a computed colour, font or radius this spec changes. Each phase PR lists them by file and line, with the reason (for example `E20-S07`'s header colour check).
- **REQ-VS09** — Accessibility does not get worse. The focus indicator stays `--focus-indicator`. Text reaches 4.5:1 and non-text 3:1. Touch targets stay at least 44 px (R05.1). There is no horizontal overflow at 320 px. A status is always a word and an icon.
- **REQ-VS10** — Once the new look has run in production, the old token values, the switch and the `refresh:` variant are removed. The code then has one look again.

## Non-goals

- **Behaviour, permissions, contracts:** no change to routes, APIs, commands, events, entities, migrations, features, menus (href, label, group, order) or `data-testid` (REQ-VS08).
- **New functions in the proposal: later questions, not built here.** Each needs its own issue and, where it adds data or behaviour, its own spec:

| ID | Proposal element (screen) | Why it is a function, not appearance |
|---|---|---|
| LQ-01 | Summary of the last class for parents, written by the instructor, with a drawing of what was built (`classes-guardian-today`, `classes-instructor-group` "Podsumowanie dla rodziców → Zapisz i wyślij") | new record, new write path, new notification |
| LQ-02 | Instructor's day grouped by venue, with travel time to the next one (`classes-instructor-day`) | travel time needs map data or a stored value; grouping by preschool belongs to the Enterprise `host_venue` / `venue_partner` modules |
| LQ-03 | A drawing for each preschool group (`classes-*`) | per-group asset and its data |
| LQ-04 | "Mark everyone who declared attendance as present" button (`coach-attendance`) | new bulk action; the attendance page has none today |
| LQ-05 | Admin "Do załatwienia" triage list with inline actions: substitute dialog, rental-request stepper, payment reminder to 7 families (`admin-dashboard`) | new aggregation and new inline write paths; today separate dashboard widgets link to their pages |
| LQ-06 | Monthly dues progress bar (70 %, stacked) and the "Dziś na obiektach" timeline on the dashboard (`admin-dashboard`) | new aggregations; facilities already has a `today-at-facility` widget, which phase 4 restyles but does not replace |
| LQ-07 | Garment drawings for kit products (`guardian-kit-order`) | product images are data and assets per campaign item |
| LQ-08 | "Ola chce zagrać w meczu" wording, a request the child makes (`guardian-today`) | the app has no request that starts from the child; phase 2 shows the existing declaration with today's wording |
| LQ-09 | A line drawing per discipline: pitch markings for football, bricks for robotics (all screens' header) | the member shell, `/login` and the public frames do not know the club's disciplines today (the shell's brand is `{ name, logoUrl, accent }`); choosing a drawing needs a new field on the member profile and the public club frame, which is a contract change. This spec ships one neutral drawing (DD-VS03) |
| LQ-10 | A month grid with per-child time chips, and child filter chips (`guardian-calendar`) | the calendar has the upcoming list (default), Day, Week and Month, and the month is a list of the days that have sessions, with no grid (owner, Q1 of #100; E20-S14 #493). A grid and a child filter are new views |
| LQ-11 | "Who's coming" counts (9/2/3) for guardians (`guardian-match`) | guardians get only their own declarations today; the summary comes only from the coach's read (`ClubSessionPage`). Showing counts to guardians is a permission change |
| LQ-12 | Undo after accepting cash (`coach-cash`) | the cash page has no undo today; it is a new write path |
| LQ-13 | One "Club" card on Today that combines amounts due and unread messages (`guardian-today`) | the parts come from injection widgets of `payments` and `communication`; merging them means a new cross-module composition. Phase 2 keeps separate tiles |
| LQ-14 | A count of unread messages per thread (`guardian-messages`) | threads carry only an unread flag |
| LQ-15 | The inbox as an accordion that opens a message in place (`guardian-messages`) | the thread is its own page today; opening it in place changes navigation |

- **The three preschool "classes" screens:** they live in the private `@vereino/enterprise` package, not in this repository. The tokens and shared components of phase 1 reach them, because they render inside the same member shell. Any restyle of their own layout is work for the Enterprise repository, under its own issue.
- **Custom admin sidebar** (`admin-dashboard`): rejected. The panel keeps the AppShell (R03.2, D-033), DD-VS09.
- **A per-club or per-user style choice:** no. One look per instance, switched by the operator (DD-VS07).
- **New brand assets:** no new logo, no logo for any club, no illustrations beyond the line drawings of DD-VS03.
- **Pushing to the PR #2088 branch or un-drafting it:** not done. That PR stays the draft source (issue #2147).

## Proposed Solution

The look changes in four layers. Each is described once and reused by every screen:

1. **Token values under a scope** (`vereino-tokens.css`). A scoped override of Open Mercato tokens, the same mechanism D-033 §1 used for `--input` and `--ring`, plus the few new Vereino tokens of § Domain Vocabulary. The scope is a class and a `data-surface` attribute on `<html>`, written by the root layout from the switch and the request path (DD-VS07). While the switch is `off`, no scoped value applies and the app looks exactly as today.
2. **Typography.** Manrope (700, 800) for headings, buttons and big numbers; Roboto (400, 500, 700) for text. The fonts are self-hosted with `next/font/local` from woff2 files in the repository (latin and latin-ext for Polish), with no npm package (DD-VS02, Q-VS01).
3. **Shared components** in `@vereino/ui` (phase 1):
   - the club header with the neutral line drawing (`ClubHeader`, extending the `club-header-bar` of `MemberShell`);
   - the hero slot for the next session;
   - the decision card (`DecisionCard`: yellow while it waits, white with a status band after the answer);
   - the child marker (`PersonMarker`: initial on the child's colour);
   - the restyled `BottomBar`;
   - filter chips and option cards on the existing primitives;
   - the restyled `StatusTag`.
4. **Screens** (phases 2–4). Each screen swaps its markup to the shared components and the new layout of its mockup. Its data, actions, routes and test ids stay unchanged. Layout changes that tokens cannot express use a Tailwind variant `refresh:`, defined like the existing `dark:` variant (`&:is(html.vr *)`). While the switch is `off`, a `refresh:` class does nothing.

Until phase 5 the old look is the default, and the new look runs on staging and in CI. The owner switches production to `member` after phase 3 and to `all` after phase 4. Phase 5 removes the old values. That is how no member ever sees a half-changed screen (DD-VS08).

### Design Decisions and Alternatives

| ID | Decision | Rationale | Alternative considered | Why rejected / deferred |
|---|---|---|---|---|
| DD-VS01 | The proposal's colours become **overrides of the existing semantic tokens** inside the scope (`--background` #F2F4F7, `--card` #FFFFFF, `--foreground` #131A26, `--muted-foreground` #566070, `--primary` #131A26, `--border` #DDE2E9, `--input` #7C8696), not a second palette | screens and Open Mercato components pick up the look without class changes; the D-033 §1 mechanism is already approved; `--input` #7C8696 is 3.68:1 on white, better than today's 3.36 | a separate `--vr-*` palette used by new classes | every component would need new classes, and Open Mercato components (fields, dialogs) would keep the old look on the same page |
| DD-VS02 | **Manrope + Roboto, self-hosted** with `next/font/local` from the woff2 files of PR #2088 (SIL OFL 1.1; licence texts committed beside them), latin + latin-ext only; preload Roboto 400 and Manrope 800, `font-display: swap`, metric-adjusted system fallback | they are vereino.org's typefaces, which is the proposal's point; self-hosting means no third-party request (privacy, CSP, offline web app) and no npm dependency; about 158 KB for all weights, of which the preloaded two are about 60 KB | `@fontsource/*` packages; keep system fonts; Google Fonts | packages are a new dependency for the same files; system fonts lose the brand link; Google Fonts sends every member's IP address to Google. **Ask First: Q-VS01** |
| DD-VS03 | **Club header line art**: one neutral drawing (a loose pattern of court and field lines), an inline SVG drawn only in `currentColor` (= `--club-accent-foreground`) at 17 % opacity, the same for every club and page | gives the header the proposal's texture with no new data: the shell, `/login` and the public frames know only the club's name, logo and colour; `currentColor` keeps it visible on light and dark club colours (no colour literal in the SVG; reviewed in the PR, because `svg-colour-outside-tokens` checks only `public/*.svg`) | a drawing per discipline, as in the mockup | needs the club's disciplines on every frame, a new field on the member profile and the public club frame, so a contract change: LQ-09 |
| DD-VS04 | **Text on the club colour** is always `--club-accent-foreground`, black or white by contrast (`accentForeground`, at least 4.58:1). The header button is `--club-accent-foreground` with `--club-accent` text. The fallback logo is a shield in `--club-accent-foreground` with the club's initial in `--club-accent` | the proposal's fixed white is 1.43:1 on yellow and 4.17:1 on green #1b8f3a; this rule is in `tokens.md` and already built | fixed white text | fails WCAG 1.4.3 for light colours (owner review: "Klub z jasnym kolorem") |
| DD-VS05 | **Yellow has one meaning: "waits for your decision or action".** It is the new `--awaiting-*` tokens: the decision card (an unanswered declaration or confirmation), and inside the scope the warning kind of `StatusTag` and of `Alert`, so there is one yellow, not two. Phase 1 makes an inventory of every warning use (about 170 `'warning'` occurrences across the modules, and the `Alert` warnings). Each one is either a signal that the viewer must decide or act before a deadline ("Confirm by Fri 18:00", "Due soon"), which stays warning, or it moves to the neutral or info kind. The inventory table goes into the phase 1 PR. "Late" uses the neutral kind with its own icon `Timer`, and others' pending payments are neutral. Child colours exclude yellow, amber and orange. `ds:check` gets a rule `awaiting-token-outside-decision`: the `--awaiting-*` and `--status-warning-*` tokens may appear only in `DecisionCard`, `StatusTag` and the `Alert` wrapper, and a warning kind outside the inventory's allow-list fails the check | the owner's review point 3: on a yellow card a yellow child marker disappears; one meaning lets a guardian scan Today for yellow and find exactly what needs them | a darker yellow for the child; an outline around the marker on yellow cards | the meaning would still be split between "child" and "decision" |
| DD-VS06 | **Focus and selection stay neutral.** Focus is `--focus-indicator` (2 px outline in `--foreground`, 2 px offset; D-033 §1). Selected chips, option cards, checkboxes and radios use `--primary`, which is the proposal's ink #131A26. The club colour marks only the header, the hero, the logo and the active tab's 4 px indicator, and the indicator falls back to `--foreground` when the accent is under 3:1 against `--background`. The active tab label is `--foreground`, weight 700, never the accent | the accent fails 3:1 on the page for light club colours (yellow 1.30:1 on #F2F4F7); D-033 §1 and §6 decided this, and the proposal itself already uses ink for its segmented control | the accent for focus and selection, as in the mockup | breaks D-033 §1 and §6 and WCAG 1.4.11 for light club colours |
| DD-VS07 | **One instance switch** `VEREINO_STYLE_REFRESH` = `off` (default) \| `member` \| `all`, **applied on `<html>` only**. `src/proxy.ts`, which already passes `x-nonce` to the root layout, adds a request header `x-vereino-surface`: `panel` for `/backend/**`, `member` for every other page. The root layout reads it with the switch and writes `data-surface` and the class `vr` on `<html>` only when the switch covers that surface (`member` → member pages; `all` → both). Scoped values are written as `html.vr[data-surface="member"]:not(.dark)`, `html.vr[data-surface="member"].dark` (and the same for `panel`). The platform's `.light` subtrees get the same scoped light values | on `<html>`, the scope reaches the content that dialogs, sheets and toasts portal into `body`. Tokens the platform derives at `:root` (`--om-radius-*`, `--focus-indicator`, `--focus-ring-outer`, `--focus-ring-inner`, `--club-accent`'s default, `--font-sans`) are declared on the same element, so they resolve with the scoped values. Server-rendered, so there is no flash. The same env pattern as `VEREINO_DUTIES` / `VEREINO_ACCOUNT_LINKS`. No data, so switching back is instant | per-club opt-in; a user preference; a `data-surface` on each frame's root element | per-club needs a setting (data and contract); a user preference doubles the support surface; the look is a product decision, not a member's; a marker on a frame's root misses portalled dialogs and the `:root`-derived tokens, so one page would show two looks |
| DD-VS08 | **No half-changed screens in production.** Production stays `off` until phase 3 has passed. Then the owner sets `member`, and every member screen changes at once. After phase 4 the owner sets `all`. Staging and the CI integration environment run `all` from phase 1 on. Each screen PR is complete for that screen: all states, both locales, both themes | phases 2 and 3 share `/club` (Today carries guardian and coach parts, and many coaches are also guardians), so turning on only the guardian part would mix looks on one page | switch on per phase (guardian after phase 2) | a coach who is also a parent would see a half-new Today; the proposal's guardian and coach screens share the shell |
| DD-VS09 | **The panel keeps the AppShell.** Phase 4 changes the scoped token values, the typography, the dashboard greeting (`BackendGreeting`: club colour strip, date as title in Manrope) and the widget card look. No custom sidebar, no density change | R03.2 and D-033 keep the panel on Open Mercato components so upgrades diff cleanly; the custom sidebar of `admin-dashboard` would mean ejecting or replacing the AppShell | the mockup's custom sidebar | an ejection (Ask First) for no change in function |
| DD-VS10 | **No clipped labels.** A label never relies on `overflow: hidden` with `nowrap`: it wraps (`whitespace-normal`, `min-h-11`), or, in a fixed-size block (a timeline or chart), it is shortened only with the full text in the accessible name and a tooltip | the owner's review point 1 ("Początkujący" cut off in the facility plan); the AGENTS.md rule on sentence-length button labels already exists for the same reason | none | — |
| DD-VS11 | **Mockup data is one consistent set.** The acceptance mockup for a phase uses the PR #2088 screens with these corrections. Trampkarze train on Monday and Wednesday, so the message about the coach change speaks of Wednesday's training. Ola's colour is the palette's second colour (blue-violet), not yellow. In the app the texts come from real records, so this kind of inconsistency cannot arise there | the owner's review point 2 (Thursday message against a Monday/Wednesday group); this spec does not push to the PR #2088 branch (issue #2147), so the corrections are recorded here and in the phase's acceptance notes | correcting the mockup files first | the issue forbids pushing to PR #2088; the owner can correct the mockup there independently |
| DD-VS12 | **Status colours keep the existing tokens** (`--status-*-bg/text/icon`), not the proposal's slightly different values. Inside the scope only the tag shape changes: radius 6 px, 14 px text, icon + word | the existing values are contrast-checked in both themes (tokens.md); the proposal's values differ by a few percent and have no dark versions | the proposal's status values | no visible gain, dark values would have to be invented, and the table would have to be re-measured |
| DD-VS13 | **Dark mode:** scoped dark values. The page keeps Open Mercato dark (`--background` #0a0a0a, `--card` #171717); ink and muted text keep their dark tokens; the new tokens have dark pairs (§ Domain Vocabulary). The club header uses the same accent pair in both themes (the existing rule) | the proposal has no dark theme; the existing dark tokens are measured; the club colour already uses one pair in both themes | inventing a blue-tinted dark palette | unmeasured values, and the dark theme is opt-in today (#1392) |

## Domain Vocabulary and Business Rules

| Term / invariant | Precise meaning or rule | Source of truth | Failure behavior |
|---|---|---|---|
| New look / scope | The token values and `refresh:` classes active under `html.vr[data-surface="member"]` or `html.vr[data-surface="panel"]`, in light (`:not(.dark)`) and dark (`.dark`) | `VEREINO_STYLE_REFRESH`, `x-vereino-surface` from `src/proxy.ts`, root layout | unknown value → `off`, with a warning in the server log on start |
| `--awaiting-bg` / `--awaiting-foreground` / `--awaiting-border` (*new*) | yellow "waits for your decision or action". Light: #FFE9A8 / #131A26 (14.52:1) / #8A6100 (5.03:1 on the page #F2F4F7, 4.61:1 on #FFE9A8). Dark: #3D2E00 / #FFE9A8 (10.99:1) / #C99A1F (7.66:1 on #0a0a0a, 6.94:1 on #171717). Phase 1 re-measures these with the final values | `vereino-tokens.css` | allowed only in `DecisionCard` and `StatusTag` (`ds:check` rule `awaiting-token-outside-decision`) |
| Decided state | after the viewer answers, the decision card turns `--card` with a band at the bottom in the status's kind: success "Attending / Approved", neutral "Not attending" (never error: "Not attending" is not an error, tokens.md), with icon, word and a "Change" action while the deadline allows | existing declaration state | the band text is the existing status word; nothing new is stored |
| `--person-1` … `--person-5` + `-foreground` (*new*) | child colour palette, light theme (marker / letter): navy #1B4B9B / white (8.31:1; 7.54:1 as a shape on #F2F4F7), blue-violet #5B3FB8 / white (7.37; 6.69), teal #0F6E74 / white (6.00; 5.44), magenta #A3237A / white (6.82; 6.19), slate #44546A / white (7.71; 7.00). Dark theme: lighter tints with an ink letter, because the light values fall under 3:1 on #0a0a0a: #8DB2F2, #B4A2F5, #5FC9CF, #EE97CF, #A7B4C8 / #131A26 (letter at least 7.83:1; at least 8.05:1 as a shape on `--background` and `--card`). Hues 184°–319° only: no yellow or amber (40°–70°), orange, green or red | `vereino-tokens.css` | — |
| Child colour | the guardian's wards in their existing display order (`member-context` ward list): the 1st gets `--person-1`, the 2nd `--person-2`, …, the 6th starts again at 1. Always shown together with the initial or name, never colour alone. A coach view shows no child colours | pure function `personMarkerIndex(wardIds, personId)` in `@vereino/core` | a person not in the list → no colour, a neutral marker |
| `--club-pattern-opacity` (*new*) | 0.17, the line art's stroke opacity on the header | `vereino-tokens.css` | — |
| Club drawing | one neutral drawing for every club (DD-VS03); a drawing per discipline is LQ-09 | `@vereino/ui` inline SVG | — |
| Radii (scoped) | cards 14 px, buttons and fields 10 px, tags 6 px, chips are pills | `--radius` scale in the scope | — |
| Typography (scoped) | `--font-geist-sans` (behind `--font-sans`) = Roboto in the scope, new `--font-display` = Manrope; body 17 px / 1.35 on member pages (panel: platform sizes); headings Manrope 800, letter spacing −0.5 px; smallest text 13 px (tab labels); 12 px only for calendar month chips, which repeat information that has an accessible name | root layout + `globals.css` mapping | font fails to load → metric-adjusted system fallback (minimal shift). `next/font` preloads the files on every page whatever the switch says; the switch changes the computed `font-family`, not the bytes downloaded |

## Users, Permissions, and Scope

| Actor | Allowed outcomes | Scope rule | Required feature IDs |
|---|---|---|---|
| Guardian, coach, member | see the same screens with a different look | unchanged | unchanged |
| Club administrator, staff | see the panel with the new type and colours | unchanged | unchanged |
| Operator (instance) | sets `VEREINO_STYLE_REFRESH` | instance environment | none (deploy configuration) |

No tenant or organization logic changes. The switch is instance-wide and holds no data. Nothing new is read: the drawing is the same for every club, and the child order comes from the ward list the member context already holds.

## Reuse and Ownership Map

| Capability | Reuse / extend / app-own | Existing module or new module | Integration seam | Why |
|---|---|---|---|---|
| Token values | extend | `packages/app/src/app/vereino-tokens.css` (+ mapping in `globals.css`) | scoped token override (D-033 §1 mechanism) | C4: Vereino tokens live in their own file |
| Club colour + foreground | reuse | `@vereino/core` `accentForeground`, `@vereino/ui` `clubAccentStyle` | existing | already built (#486) |
| Club header, hero slot, decision card, person marker, bottom bar | extend | `@vereino/ui` `member/` | shared components | the header and bottom bar already live in `member-shell.tsx` |
| Status tag | extend | `@vereino/ui` `status/status-tag.tsx` | shape only, same props | lint already requires `StatusTag` |
| Child colour index, switch parser | app-own pure logic | `@vereino/core` | pure functions with 100 % unit coverage | framework-free, used by several modules |
| Fonts | app-own assets | `packages/app/src/app/fonts/` | `next/font/local` in `layout.tsx` | no package (Q-VS01) |
| Switch | app-own | `packages/app/src/proxy.ts` (surface header), `packages/app/src/app/layout.tsx`, a small reader in `foundation/lib` | env, server-side | same pattern as `VEREINO_DUTIES` |
| Panel shell, dashboard | reuse | Open Mercato `AppShell`, `DashboardScreen`, existing widgets | tokens + `BackendGreeting` | R03.2, DD-VS09 |

## Architecture and Data Flow

```text
request ─► src/proxy.ts ─► header x-vereino-surface = panel (/backend/**) | member (else)
env VEREINO_STYLE_REFRESH + that header ─► root layout (server) ─► <html class="vr" data-surface="member|panel">  (only when the switch covers it)
vereino-tokens.css: html.vr[data-surface=member]:not(.dark) { light values }  html.vr[data-surface=member].dark { dark values }  (same for panel; .light subtrees too)
Tailwind:  @custom-variant refresh (&:is(html.vr *))
screens ─► shared @vereino/ui components ─► semantic tokens  (no new data, same API calls)
```

- **Module boundaries:** none change. The shared components are in `@vereino/ui` and the pure logic in `@vereino/core`. Screens stay in their modules.
- **Extension points:** Open Mercato token values (as D-033), the existing member injection spots on Today (their widgets restyle themselves with the shared components), and `BackendGreeting` on the dashboard.
- **Alternatives considered:** a new theme package, or ejecting the AppShell. Both are rejected (DD-VS01, DD-VS09).
- **Compatibility:** with the switch `off` the rendered CSS and DOM are as today, except for the inert `refresh:` classes. Routes, testids, menus and APIs are unchanged (REQ-VS08). See `BACKWARD_COMPATIBILITY.md`: the only new surface is the env variable (additive config). It is removed in phase 5, which is announced in the phase 4 release note.

## User Journeys

### Journey J-VS01 — A guardian opens Today (new look)

1. The guardian opens `/club` on a phone (375 px). The club header shows the club colour, the line art, the logo and the club name. The next session is in the hero: its name, time, place, the child's marker, and the existing "Report absence" action.
2. A declaration that waits for an answer is a yellow decision card with the two existing actions. After the answer, the card turns white with a green "Attending" band or a neutral "Not attending" band and a "Change" action, through the existing declaration command.
3. A failed answer shows the existing error message inside the card. The card stays yellow, and focus moves to the message.
4. With a yellow club colour, the header text and icons are black. In the dark theme the cards are dark, the header keeps the club colour, and the decision card uses the dark yellow pair.

### Journey J-VS02 — A coach takes attendance (new look)

1. The coach opens `/club/occurrences/{id}/attendance`. The header shows the session and the counts. The rows keep the existing present/late/absent control, 46 px high: present uses success, absent uses error, and late uses neutral with the `Timer` icon, never yellow.
2. Saving works as today. The sticky save bar sits on `--member-nav-height`.

### Journey J-VS03 — An administrator opens the panel

1. `/backend` shows the AppShell with the new type. The greeting strip carries the club colour and the date as its title. The widgets look like the new cards, with the same content and links.

### Journey J-VS04 — The operator switches the look

1. Staging runs `VEREINO_STYLE_REFRESH=all`. After phase 3 the owner asks for `member` in production, and after phase 4 for `all`. Any problem → set `off` and redeploy. Nothing needs to be migrated back.

## UI and Interaction Contracts

References: `.ai/guides/backend-ui.md`, `docs/ux-concept/tokens.md`, `docs/ux-concept/README.md` (screen ids M-xx, B-xx), the proposal screens `docs/ux-concept/visual-refresh/screens/*.html` on `origin/docs/propozycja-stylu` (PR #2088), with the corrections of DD-VS11. Every screen keeps its components: `MemberShell`, platform primitives, `StatusTag`, `Notice`, `ErrorSummary`, `member-skeleton`, `member-not-found`; `DataTable` and `CrudForm` in the panel. Only their look changes.

**What every changed screen must cover (the "state set"):**

- **Locales and themes:** `pl` and `en`; light and dark.
- **Widths:** 375 px, with no overflow at 320 px (`expectNoPageOverflow`).
- **States:** loading (`member-skeleton` in the new card shape), empty (localized text and the existing next action, on a card), error (the existing message on a card, with `Notice` or `ErrorSummary`).
- **Accessibility:** keyboard order unchanged; `--focus-indicator` visible on every control; touch targets of at least 44 px; axe clean above the baseline.
- **Club colour:** the header checked with a dark club colour (#0b2a5b) and a light one (#ffd400).

### Phase 1 — tokens and shared components (no screen layout changes yet)

| Element | Replaces (tokens.md / mockup) | Size |
|---|---|---|
| Scoped values of `--background`, `--card`, `--foreground`, `--muted-foreground`, `--primary`, `--border`, `--input`, radii (DD-VS01) | tokens.md rows of the same names (values only, in the scope) | S |
| `--awaiting-*`, `--person-1…5`, `--club-pattern-opacity`, `--font-display` (new) | — (tokens.md gains rows; "What Vereino adds" goes from nine to the new count) | S |
| Fonts (DD-VS02) | system stack in `--font-geist-sans` | S |
| `ClubHeader` with the neutral line drawing and the logo shield (DD-VS03, DD-VS04) | the thin `club-header-bar` (R06.1, R06.2) | M |
| `ClubHeaderHero` slot | — (mockup `guardian-today`, `coach-today`) | S |
| `DecisionCard` (DD-VS05) | today's declaration block on a plain card (R02.2) | M |
| `PersonMarker` + `personMarkerIndex` (REQ-VS04) | — (today a calendar entry names the child in text; the marker adds the initial on the child's colour beside the name) | S |
| `BottomBar` restyle (DD-VS06) | today's bar (R01.6), same tabs, same height token | S |
| `StatusTag` shape (DD-VS12); warning kind of `StatusTag` and `Alert` on `--awaiting-*`; the warning-use inventory and its moves to neutral or info (DD-VS05); late → neutral + `Timer` | tokens.md status icons table (adds `Timer` under neutral); the warning row of tokens.md | M |
| Filter chips, option cards (selected = `--primary`) | today's chips/radios | S |

### Phase 2 — guardian screens

| Screen (id) | Route | Main files | What changes (mockup) | What it replaces | Size |
|---|---|---|---|---|---|
| Sign in (M-01) | `/login` | `app/login/page.tsx`, `club_core/components/SignInClubHeader.tsx`, `.vereino-login-body` in `globals.css` | tall club header with line art and shield, 52 px fields (`sign-in`) | the centred card on a white page | M |
| Password reset | `/reset`, `/reset/[token]` | `(frontend)/reset/*`, `foundation/components/ResetTenantHint.tsx`, `people/components/club/InvitedPasswordPage.tsx` | the same header with a back arrow, then the success card (`password-reset`) | today's plain page | S |
| Today (M-02), guardian parts | `/club` | `people/components/club/ClubTodayPage.tsx`; widgets `activities/widgets/injection/club-today`, `communication/.../club-messages`, `payments/.../club-today-payments`, `club-today-order` | hero with the next session; decision cards; "Tomorrow" rows; the payments and messages tiles stay separate widgets in the new card look (`guardian-today`; the merged "Club" card is LQ-13). At most three tiles, as R01.5 requires | R01.5 tiles on plain cards | L |
| Calendar (M-03) | `/club/calendar` | `activities/components/club/ClubCalendarPage.tsx`, `ui/member/calendar-list.tsx`, `calendar-range-switch.tsx` | the existing views (upcoming list as default, Day, Week, Month as a list of days) restyled: the range switch as a segmented control with the same entries; more space between days; day headings in Manrope; each entry carries the child's marker beside the name (`guardian-calendar`, without its month grid and child filter chips, LQ-10) | R01.1, R01.7 | M |
| Session / match (M-04) | `/club/occurrences/[id]` | `ClubSessionPage.tsx`, `SessionCardFacts.tsx`, `MatchSquad.tsx`, `ReportAbsence.tsx` | decision card; gathering, place and what to bring as rows (`guardian-match`). "Who's coming" keeps today's content per role: the coach's summary in the new card look, the guardian's own declarations only (counts for guardians are LQ-11) | R02.3, R02.5 layout | M |
| Ward (child) | `/club/wards/[personId]` | `people/components/club/ClubWardPage.tsx` | header carries the child's marker; groups with schedule and coach; consent switches as rows (`guardian-child-*`) | today's sections | M |
| Orders (M-16, M-17, M-19) | `/club/orders`, `/club/orders/[campaignId]`, `/club/o/[token]` | `payments/components/club/orders/*` | child picker as option cards, size chips, the sent state (`guardian-kit-order`), **without** garment drawings (LQ-07) | today's form | M |
| Messages (M-06, M-07), new message | `/club/messages`, `/[threadId]`, `/new` | `communication/components/club/ClubMessagesPage.tsx`, `ClubThreadPage.tsx`, `ClubNewMessagePage.tsx` | inbox rows with initials and an unread dot in `--destructive` with the word "Unread" for screen readers (no per-thread count, LQ-14); recipient option cards; the sent state. The thread stays its own page (inline expansion is LQ-15) | today's list | M |
| Payments (M-08, M-09) | `/club/payments`, `/return` | `payments/components/club/ClubPaymentsPage.tsx`, `ClubPaymentReturnPage.tsx`, `ChargeSpot.tsx` | big total in the header hero; the existing charge selection as tick rows; payer code panel; paid list (`guardian-payments`) | R02.4 layout | M |
| Profile (M-10) | `/club/profile` (+ subpages) | `ClubProfilePage.tsx`, `ThemeSection.tsx`, `ProfileJumpList.tsx` | rows and switches in cards (`guardian-profile`) | today's sections | S |
| More | popover of `BottomBar` | `ui/member/member-shell.tsx`, `member-nav.ts` | children with markers on top, then destinations (`guardian-more`); same entries, same order, same hrefs | today's list | S |

### Phase 3 — coach screens

| Screen (id) | Route | Main files | What changes | What it replaces | Size |
|---|---|---|---|---|---|
| Today (M-02), coach parts | `/club` | `activities/components/club/CoverRequestsToday.tsx`, `AttendanceStatsTodayPart.tsx`, `payments/.../club-coach-payments`, `club-today-cash-handovers` | hero with the declared counts; "Later" row; "My groups' payments" card (`coach-today`), with the figures the widgets already compute | today's tiles | M |
| Attendance list (M-05), groups | `/club/occurrences/[id]/attendance`, `/club/attendance` | `ClubAttendancePage.tsx`, `AttendanceGroupsPage.tsx`, `GuardianContacts.tsx` | counter in the header; 46 px present/late/absent (late is neutral, DD-VS05); sticky save bar (`coach-attendance`), **without** the bulk button (LQ-04) | R07.2 layout | M |
| Places / booking (M-11, M-12) | `/club/places`, `/[placeId]` | `facilities/components/club-places/*`, `day-axis/*` | option cards for group and place; day and hour grid with busy slots marked by word and pattern, not colour alone (`coach-booking`) | today's day axis | M |
| Cash (M-15), coach payments (M-18) | `/club/cash`, `/club/coach/payments` | `ClubCashPage.tsx`, `coach/CoachPaymentsPage.tsx`, `CashHandoverSection.tsx` | payer option cards and the confirmation card (`coach-cash`, without its undo, LQ-12) | today's form | M |

### Phase 4 — administrator screens

| Screen (id) | Route | Main files | What changes | What it replaces | Size |
|---|---|---|---|---|---|
| Panel shell | `/backend/**` | `(backend)/backend/layout.tsx`, `globals.css` panel rules | scoped token values and typography under `vr-panel`; AppShell layout, sidebar and density unchanged (DD-VS09) | OM defaults | S |
| Dashboard (B-01) | `/backend` | `components/BackendGreeting.tsx`, `.vereino-dashboard` in `globals.css`, the existing `widgets/dashboard/*` | greeting strip in the club colour with the date as title (Manrope); widget cards with 14 px radius on the `#F2F4F7` page; existing widgets restyled through tokens only, labels wrap (DD-VS10). **Not** the triage list, dues bar or timeline (LQ-05, LQ-06) | today's greeting and widget cards | M |
| Panel lists and forms | `/backend/**` (`DataTable`, `CrudForm`) | none (tokens only) | colour and type through tokens, no markup change | OM defaults | S |

### UI architecture

| Role | Navigation groups in order | Dashboard / injected widgets | Login-to-primary-task flow |
|---|---|---|---|
| Guardian | unchanged (`member-nav.ts`) | the existing Today spots, restyled | `/login` → Today → decision card answer: unchanged, 2 taps |
| Coach | unchanged | the existing coach Today parts, restyled | `/login` → Today → attendance: unchanged |
| Administrator | unchanged (AppShell menu) | the existing dashboard widgets, restyled | unchanged |

| Surface / widget | Empty state guidance and action | Responsive behavior | Keyboard / focus behavior |
|---|---|---|---|
| Today hero | no next session → the existing empty text on the hero, with the calendar link | the hero stacks at 320 px; a long session name wraps | the hero action is the first control after the header |
| Decision card | (none: it appears only while a decision waits) | buttons in two columns at ≥ 360 px, stacked below | answered → focus stays on the "Change" action; the status band is announced (`role="status"`) |
| Calendar | the existing empty texts of each view | day sections stack at 320 px; the child marker never replaces the name | tab order unchanged |

## Data Models

N/A — appearance only: no entity, field, migration, encryption map or snapshot changes. The child colour and the club drawing are derived at display time from data the member profile already reads (REQ-VS04, DD-VS03).

## API, Command, and Error Contracts

N/A — no route, method, command, schema, error code or OpenAPI change (REQ-VS08). No inventory change in `_fixtures/isolation/inventory`.

## Events, Jobs, Notifications, and Cross-Module Flows

N/A — no events, jobs or notifications.

## Security, Privacy, and Compliance

- **Authorization / tenant isolation:** unchanged. No new read: the drawing is the same for every club, and the child order comes from the ward list already in the member context.
- **Privacy:** fonts are self-hosted, so no request goes to a third party (DD-VS02). No new personal data. A child colour is not data: it is computed from the ward order, and an exported or printed page carries the name with it.
- **Licences:** Manrope and Roboto are SIL OFL 1.1. The licence texts ship beside the files, and the root `NOTICE` file gains the two entries. This is part of the Ask First item Q-VS01.
- **Accessibility as compliance:** WCAG 2.2 AA (S7.4) is a release condition. The contrast tables in `tokens.md` are recomputed for the scoped values in phase 1 and attached to its PR.

## Integration Coverage

Existing guards keep running. From phase 1, the CI integration environment (`packages/app/scripts/vereino-ephemeral.mjs`) starts the app with `VEREINO_STYLE_REFRESH=all`. Every existing spec then runs against the new look: the 249 overflow checks, the 166 light/dark axe scans, the touch-target, focus and theme specs (`E20-S12`, `ISSUE-1268`, `ISSUE-481`, `ISSUE-1153`, `ISSUE-1392`, `E20-S07`) and the role specs named in § UI and Interaction Contracts. A spec may not be weakened to pass. A testid, href or text it asserts stays unchanged (REQ-VS08). The only assertions that may change are those REQ-VS08 allows: a computed colour, font or radius this spec changes, listed in the phase PR. Any other failure is a regression in the look.

| Test ID | Level | Setup / fixture | Actions | Assertions | Requirement IDs |
|---|---|---|---|---|---|
| TEST-VS01 | unit | — | `personMarkerIndex`, the switch parser and surface mapping, the contrast of every new token pair (`@vereino/core`, 100 % coverage) | wrap-around after 5; unknown person → no colour; unknown switch value → `off`; `/backend/**` → `panel`, other paths → `member`; every pair at or above its threshold in both themes; no palette entry in the yellow, amber or orange hue range (40°–70°) | REQ-VS03, REQ-VS04, REQ-VS09 |
| TEST-VS02 | unit (tooling) | fixture files | `ds:check` rule `awaiting-token-outside-decision`; `ds:check` extended to scan `packages/ui/src` (a named phase 1 deliverable: it scans only `packages/app/src` today) | fails on `bg-awaiting` or `status-warning` outside `DecisionCard`, `StatusTag` and the `Alert` wrapper, and on a warning kind outside the inventory allow-list; passes inside | REQ-VS03 |
| TEST-VS03 | integration UI | two clubs: accent #0b2a5b and #ffd400; app with `VEREINO_STYLE_REFRESH=all` | open `/login`, `/club`, `/club/calendar` in light and dark, `pl`/`en`, 375/320 px | header text colour equals the computed foreground (white / black); header contrast ≥ 4.5:1; the focus outline colour equals the scoped `--foreground` (read from `<html>`) on chips and tabs; Manrope applied to `h1`; an opened dialog (`ReportAbsence`) shows the scoped `--card` and radius; dark mode shows the dark page value, not #F2F4F7; axe clean; no overflow | REQ-VS01, REQ-VS02, REQ-VS09 |
| TEST-VS04 | integration UI | same app, `VEREINO_STYLE_REFRESH=off` (`startClubDomainApp` with env) | open `/club` and `/backend` | no `vr` class and no `data-surface` on `<html>`; computed `--background` and `font-family` equal the platform values | REQ-VS01, REQ-VS08 |
| TEST-VS05 | integration UI | guardian with two wards, one pending declaration, one due charge, one unread message | every phase 2 screen in the state set, including the empty (no ward sessions), loading (delayed route) and error (route answering 500) states | decision card yellow then white with a band after answering; ward markers distinct, never yellow, always with the name; the calendar keeps its upcoming/Day/Week/Month entries; a guardian sees no attendance counts; existing actions work; axe clean in both themes | REQ-VS03, REQ-VS04, REQ-VS05, REQ-VS09 |
| TEST-VS06 | integration UI | coach with a group session that has declarations, cash to accept, a place to book | every phase 3 screen in the state set | late uses the neutral tag with `Timer`; attendance buttons ≥ 44 px; save bar not covered by the tab bar; axe clean | REQ-VS03, REQ-VS06, REQ-VS09 |
| TEST-VS07 | integration UI | administrator, club with every dashboard widget populated, one with a long section name ("Początkujący zaawansowani") | `/backend` and one `DataTable` and one `CrudForm` page in light and dark, `pl`/`en`, 1440 and 768 px | greeting in the club colour with the computed foreground; no label clipped (each widget label's `scrollWidth` ≤ `clientWidth` or wrapped); AppShell structure unchanged (sidebar testids); axe clean above the baseline | REQ-VS07, REQ-VS09 |
| TEST-VS08 | integration | app with `all`, after phase 5 | the TEST-VS03 checks without the switch | the new look is the only look; no `refresh:` class and no `html.vr` selector remain (`ds:check` rule `no-refresh-variant`) | REQ-VS10 |

## Implementation Phases

Phases are dependency ordered. Only the current phase may be implemented. Each phase leaves production unchanged until the owner flips the switch (DD-VS08).

### Phase 1 — Colours, type and shared components

- **Depends on:** owner approval of this spec, and Q-VS01 for the fonts (both given on 2026-12-31).
- **Outcome:** with the switch on, every member, public and panel page shows the new colours, type and radii; the club header with line art; the new bottom bar and status tags. Screens keep their layout. With the switch off, nothing changes.
- **Why this order / value delivered:** every later phase builds on these tokens and components. The owner sees the new look on staging across the whole app at once.
- **Deliverables:**
  - the switch reader, the `x-vereino-surface` header in `src/proxy.ts` and the `<html>` class and attribute;
  - the scoped token values (light, dark and `.light` subtrees) and new tokens in `vereino-tokens.css`, the list of `:root`-derived tokens checked to resolve in the scope, and the `refresh:` variant in `globals.css`;
  - fonts in `packages/app/src/app/fonts/` with their licences, and `--font-display`;
  - `ClubHeader` (+ hero slot), `DecisionCard`, `PersonMarker`, the `BottomBar` restyle, the `StatusTag` shape, chips and option cards in `@vereino/ui`;
  - `personMarkerIndex` and the switch parser in `@vereino/core`;
  - the neutral line drawing (inline SVG component, `currentColor` only);
  - the warning-use inventory (a table in the PR) and the moves to neutral or info;
  - `ds:check` scanning `packages/ui/src`, and its rule `awaiting-token-outside-decision`;
  - `VEREINO_STYLE_REFRESH=all` in the integration environment and on staging;
  - `docs/ux-concept/tokens.md` updated with the new rows and recomputed contrast.
- **Independent slices / estimated commits:**
  - (a) switch, scope and tokens;
  - (b) fonts;
  - (c) header and line art;
  - (d) decision card, person marker, chips;
  - (e) bottom bar and status tag;
  - (f) the warning inventory and its moves;
  - (g) `ds:check` and the tokens.md update.
  - About 7 commits, one or two PRs (the inventory may ship as its own PR), size **L**.
- **Requirements closed:** REQ-VS01, REQ-VS02, REQ-VS03 (tokens and rule), REQ-VS09 (for the shared parts).
- **Tests:** TEST-VS01, TEST-VS02, TEST-VS03, TEST-VS04, and every existing spec with the switch at `all`.
- **Validation:** `yarn verify`; `yarn test:integration:vereino --filter TEST-VS03`, then `--filter TEST-VS04`; the existing `E20-S07`, `ISSUE-481`, `E20-S12`, `E06-S19` and `E20-S03` specs, run locally.
- **Exit gate:**
  - CI is green with the switch at `all`;
  - TEST-VS03 shows a yellow club with black header text in light and dark;
  - the owner signs off on staging;
  - production is still `off`.

### Phase 2 — Guardian screens

- **Depends on:** Phase 1 exit gate.
- **Outcome:** every guardian screen of § Phase 2 matches its mockup (with the DD-VS11 corrections) in the full state set.
- **Why this order / value delivered:** guardians are most of the users and see the app most often. Sign-in and reset come first, because they are every member's first screen.
- **Deliverables:** the screens in the phase 2 table, each swapped to the shared components with `refresh:` classes for its layout.
- **Independent slices / estimated commits:** one slice per row, disjoint files, about 11 commits. Two to three PRs, each complete for its screens: (sign-in, reset), (Today, calendar, session, ward), (orders, messages, payments, profile, More). Size **L**. The fixtures for TEST-VS05 need two wards with sessions, so the empty state uses a guardian with no sessions in range.
- **Requirements closed:** REQ-VS04, REQ-VS05.
- **Tests:** TEST-VS05; the existing `ISSUE-493`, `E06-S16`, `E06-S18`, `E06-S22`, `TEST-N16`, `TEST-M10`, `TEST-M13`, `TEST-C11`, `TEST-C12`, `ENG-TEST-16`, `ISSUE-1268`, `ISSUE-1384` and `ISSUE-1907` with the switch at `all`.
- **Validation:** `yarn verify`; `yarn test:integration:vereino --filter TEST-VS05` and the specs above, one id per run.
- **Exit gate:**
  - TEST-VS05 is green;
  - the owner signs off each screen on staging against the mockup, in dark and with a yellow club;
  - production is still `off`.

### Phase 3 — Coach screens

- **Depends on:** Phase 2 exit gate.
- **Outcome:** every coach screen of § Phase 3 has the new look. The member surface is complete.
- **Why this order / value delivered:** coaches share `/club` with guardians. When this phase ends, production can switch to `member` without half-changed screens (DD-VS08).
- **Deliverables:** the screens in the phase 3 table.
- **Independent slices / estimated commits:** four slices, about 4 commits, one or two PRs. Size **M**.
- **Requirements closed:** REQ-VS06.
- **Tests:** TEST-VS06; the existing `E03-S04`, `ISSUE-1464`, `TEST-083`, `TEST-C13`, `TEST-045`, `TEST-R02` and `TEST-R03` with the switch at `all`.
- **Validation:** `yarn verify`; `yarn test:integration:vereino --filter TEST-VS06` and the specs above.
- **Exit gate:**
  - TEST-VS06 is green;
  - the owner signs off;
  - the owner decides when to set `VEREINO_STYLE_REFRESH=member` in production. That is an operator change, not part of the PR.

### Phase 4 — Administrator screens

- **Depends on:** Phase 3 exit gate.
- **Outcome:** the panel uses the new type and colours, and the dashboard has the new greeting and cards. The AppShell is unchanged.
- **Why this order / value delivered:** few people use the panel, and they use it on desktop. It comes last because the member pages carry the club's identity. It depends on phase 1 alone: if the owner keeps the panel on the Open Mercato look (Q-VS02), this phase is dropped without touching phases 2 and 3.
- **Deliverables:** the rows in the phase 4 table.
- **Independent slices / estimated commits:** about 2 commits, one PR. Size **S–M**.
- **Requirements closed:** REQ-VS07.
- **Tests:** TEST-VS07; the existing `ISSUE-1375` and `TEST-N04`, and the panel axe specs, with the switch at `all`.
- **Validation:** `yarn verify`; `yarn test:integration:vereino --filter TEST-VS07`.
- **Exit gate:**
  - TEST-VS07 is green;
  - the owner signs off;
  - the owner decides when to set `all` in production.

### Phase 5 — Retire the old look

- **Depends on:** `all` has run in production for the period Q-VS05 sets, without a rollback.
- **Outcome:** the new values become the only values. The switch, the classes, `data-surface` and the `refresh:` variant are removed.
- **Deliverables:**
  - the scoped values move to the plain `:root` and `.dark` blocks;
  - every `refresh:` class becomes a plain class and the old classes go;
  - the env reader and the `x-vereino-surface` header go, along with the integration env line;
  - the `ds:check` rule `no-refresh-variant` is added;
  - tokens.md describes one look.
- **Independent slices / estimated commits:** a mechanical change per module, about 5 commits, one PR. Size **M**.
- **Requirements closed:** REQ-VS10.
- **Tests:** TEST-VS08 and the full integration suite.
- **Validation:** `yarn verify`; the full `yarn test:integration:vereino`.
- **Exit gate:** no `html.vr` scope and no `refresh:` remain; CI is green; the env variable is documented as removed.

## Requirement Traceability

| Requirement | Journey / surface | Data/API/event contracts | Phase | Tests | Acceptance criterion |
|---|---|---|---|---|---|
| REQ-VS01 | all member/public surfaces | `VEREINO_STYLE_REFRESH`, scoped tokens | Phase 1 | TEST-VS03, TEST-VS04 | AC-VS01 |
| REQ-VS02 | J-VS01, club header | `--club-accent(-foreground)` | Phase 1 | TEST-VS03 | AC-VS02 |
| REQ-VS03 | J-VS01, J-VS02, decision card, status tags | `--awaiting-*`, `ds:check` rule | Phases 1–3 | TEST-VS01, TEST-VS02, TEST-VS05, TEST-VS06 | AC-VS03 |
| REQ-VS04 | calendar, Today, session, ward | `personMarkerIndex`, `--person-*` | Phases 1–2 | TEST-VS01, TEST-VS05 | AC-VS04 |
| REQ-VS05 | J-VS01, phase 2 screens | none | Phase 2 | TEST-VS05 | AC-VS05 |
| REQ-VS06 | J-VS02, phase 3 screens | none | Phase 3 | TEST-VS06 | AC-VS06 |
| REQ-VS07 | J-VS03, panel | none | Phase 4 | TEST-VS07 | AC-VS07 |
| REQ-VS08 | all | none changed | Phases 1–5 | TEST-VS04, all existing specs | AC-VS08 |
| REQ-VS09 | all | `--focus-indicator`, R05.1 | Phases 1–4 | TEST-VS01, TEST-VS03, TEST-VS05, TEST-VS06, TEST-VS07 | AC-VS09 |
| REQ-VS10 | all | removal of the switch | Phase 5 | TEST-VS08 | AC-VS10 |

## Rollout, Migration, and Rollback

- **No migration, no seed.**
- **Rollout:**
  - phases 1–4 merge with production at `off`;
  - staging and CI run `all`;
  - after the phase 3 exit gate, the owner sets `member` in production (`.env` on the VPS, then redeploy, as for `VEREINO_DUTIES`);
  - after phase 4, the owner sets `all`;
  - phase 5 follows the period of Q-VS05.
- **Rollback:**
  - before phase 5: set `off` and redeploy. The app is back to today's look and no data is touched;
  - after phase 5: revert the phase 5 PR, which brings the switch back, then set `off`.
- **Observability:** the server logs the active value on start. An unknown value logs a warning and falls back to `off`.

## Risks and Tradeoffs

| Risk / tradeoff | Impact | Mitigation / detection | Residual risk |
|---|---|---|---|
| Scoped overrides of Open Mercato tokens drift on an Open Mercato upgrade (a renamed token) | a part of the panel or a primitive keeps the old look | overrides only for tokens named in tokens.md; the upgrade skill diffs `globals.css`; TEST-VS03 and TEST-VS07 read computed values | low |
| Two looks in the code until phase 5 (`refresh:` classes) | longer class lists, reviewer load | phases are short; phase 5 removes them mechanically; `ds:check` keeps `refresh:` only on member/panel files | accepted until phase 5 |
| A screen PR lands with a state missed (for example empty in dark) | a broken state on staging only | the state set is the PR checklist; TEST-VS05/06/07 cover it; production stays `off` until the exit gate | low |
| Fonts add weight and a layout shift | slower first paint on a slow phone; the files load on every page from phase 1 even with the switch `off` | woff2 subsets, two preloaded files of about 60 KB, metric-adjusted fallback, `swap` | low |
| A light club colour on the active-tab indicator | the indicator is invisible | DD-VS06 fallback to `--foreground` below 3:1, tested with #ffd400 | none |
| Child colours read as meaning (for example "blue = good") | confusion | always with the initial or name; never green or red | low |
| A colour-blind guardian cannot tell two child markers apart | wrong child assumed | the marker always shows the initial; filter chips show the name | low |
| Existing specs fail on the new look because they assert computed colours of the old look (`E20-S07`) | CI red in phase 1 | REQ-VS08's exception: phase 1 changes only assertions of values this spec changes, listed by file in the PR; testids, hrefs and texts stay | low |
| A scoped token misses a platform token derived at `:root` | one control keeps the old radius or focus colour | the scope sits on `<html>`, the same element as `:root`; phase 1 lists the derived tokens and TEST-VS03 reads the computed focus colour and the dialog radius | low |
| The warning inventory moves a status that really asks the viewer to act | a "waits for you" signal loses its yellow | the inventory table is reviewed by the owner in the phase 1 PR; each move names the screen | low |
| Coaches who are also guardians see the new look only after phase 3 | slower visible progress | intended (DD-VS08) | accepted |

## Acceptance Criteria

- [ ] **AC-VS01** — With `VEREINO_STYLE_REFRESH=off`, `/club`, `/login` and `/backend` render the platform token values and the system font stack (TEST-VS04). With `all`, member and public pages use the scoped values and Manrope/Roboto (TEST-VS03).
- [ ] **AC-VS02** — For club colours #0b2a5b and #ffd400, the header text and icons reach at least 4.5:1, in light and dark (TEST-VS03).
- [ ] **AC-VS03** — The `--awaiting-*` and `--status-warning-*` tokens appear only in `DecisionCard`, `StatusTag` and the `Alert` wrapper, and every warning use is on the inventory's allow-list (`ds:check`). No child colour, attendance state or chart segment is in the 40°–70° hue range (TEST-VS01, TEST-VS05, TEST-VS06).
- [ ] **AC-VS04** — A guardian with two wards sees two different markers, each with an initial and the name, on calendar entries, on Today and on the session page; neither is yellow, green or red (TEST-VS05).
- [ ] **AC-VS05** — Every phase 2 screen passes the state set (TEST-VS05) and the owner signs it off on staging.
- [ ] **AC-VS06** — Every phase 3 screen passes the state set (TEST-VS06) and the owner signs it off.
- [ ] **AC-VS07** — The panel shows the new type and the dashboard greeting in the club colour; the AppShell structure is unchanged; no label is clipped (TEST-VS07).
- [ ] **AC-VS08** — No route, API, command, event, entity, feature, menu entry or `data-testid` changed in any phase (diff review; `route-isolation:check` and the existing specs unchanged).
- [ ] **AC-VS09** — There are zero new axe violations above the baseline, and focus is `--focus-indicator` on every control. Touch targets are at least 44 px and there is no overflow at 320 px, on every listed screen in light and dark, `pl` and `en`.
- [ ] **AC-VS10** — After phase 5, no `html.vr` scope, `refresh:` class or `VEREINO_STYLE_REFRESH` reader remains (TEST-VS08).
- [ ] Every listed surface uses the canonical shell and components and semantic tokens, and covers the loading, empty, error, keyboard, accessibility, responsive, light and dark states.
- [ ] Every affected UI path has self-contained integration coverage, and `yarn verify` passes.

## Final Compliance Report

| Check | Status | Evidence / resolution |
|---|---|---|
| Applicable `AGENTS.md` files and routed guides/skills reviewed | pass | `AGENTS.md`, `.ai/guides/spec-delivery.md`, `docs/ux-concept/tokens.md`, D-033, `references.md` (OM-look decision of 2026-10-27), `BACKWARD_COMPATIBILITY.md` (env variable additive) |
| Data models, APIs, events, UI, and tests are internally consistent | pass | traceability rows; no data, API or event change |
| Every workflow completes end to end without a catch-all integration phase | pass | each phase closes whole screens; phase 5 is a named removal, not polish |
| Platform-native reuse and extension points were chosen before custom code | pass | token overrides (D-033 mechanism), AppShell kept, existing widgets and primitives restyled |
| UI contracts identify references, canonical components, and theme/state coverage | pass | the per-phase tables and the state set |
| Every phase has dependencies, bounded slices, tests, value, and an observable exit gate | pass | § Implementation Phases |

Verdict: `Ready for implementation — the owner approved the spec on 2026-12-31 and resolved every open question (Q-VS01 Ask First: fonts and licences approved; Q-VS02 recorded as D-074)`.

## Open Questions

| ID | Question | Owner | Blocking? | Resolution / decision date |
|---|---|---|---|---|
| Q-VS01 | **Ask First:** may the app ship the fonts Manrope (700, 800) and Roboto (400, 500, 700)? They would be self-hosted woff2 files taken from PR #2088 (latin and latin-ext, about 158 KB), loaded with `next/font/local` and licensed under SIL OFL 1.1, with the licence texts and third-party notices committed. No npm package is added. **Recommended: yes, self-hosted as described** (DD-VS02). Alternative: keep system fonts and take only the colours, header and components. | Władek Kuć | phase 1 | resolved (owner, 2026-12-31): **yes** — Manrope and Roboto, self-hosted woff2 files, SIL OFL 1.1 with the licence texts and notices committed, no npm package |
| Q-VS02 | The owner's decision of 2026-10-27, "Open Mercato look unchanged" (`references.md`; relaxed by D-033 only where WCAG fails), keeps the Open Mercato token values. This spec changes them in a scope. Does the new style supersede that decision, for member and public pages in phases 1–3 and for the panel's colours and type in phase 4, with the AppShell layout and density kept? **Recommended: yes.** A superseding decision record D-074 is written when the spec is approved. | Władek Kuć | phases 1, 4 | resolved (owner, 2026-12-31): **yes** — the new style supersedes "Open Mercato look unchanged" (2026-10-27) for member and public pages and for the panel's colours and type; the AppShell layout and density stay. Recorded as `research/decisions/D-074-new-app-style.md` |
| Q-VS03 | Does "yellow = waits for your decision or action" also cover the existing warning statuses that ask the viewer to act before a deadline ("Confirm by Fri 18:00", "Due soon" on a payment), or only the decision card? **Recommended: yes, both.** They are the same "waits for you" signal, and tokens.md already puts them on the warning colour. "Late", others' pending payments and every child colour are not yellow (DD-VS05). | Władek Kuć | phase 1 | resolved (owner, 2026-12-31): **yes, both** — yellow = "waits for your decision or action", also for deadlines and payments due soon |
| Q-VS04 | When does production switch on? **Recommended:** `member` after phase 3, then `all` after phase 4, so no member sees a half-changed `/club` (DD-VS08). Alternative: guardians after phase 2, which means mixed looks on Today for coaches who are also parents. | Władek Kuć | no | resolved (owner, 2026-12-31): **yes** — production `member` after phase 3, `all` after phase 4; the owner makes both switches |
| Q-VS05 | How long should the new look run in production before phase 5 removes the old one? **Recommended: four weeks at `all`, with no rollback.** | Władek Kuć | phase 5 | resolved (owner, 2026-12-31): **yes** — four weeks at `all`, with no rollback, before phase 5 |
| Q-VS06 | Is one neutral line drawing for every club enough for now? A drawing per discipline (pitch markings, bricks) needs the club's disciplines on every frame, which is a contract change, so it would wait for LQ-09. **Recommended: yes.** It keeps this spec free of contract changes. | Władek Kuć | no | resolved (owner, 2026-12-31): **yes** — one neutral line drawing for now; per-discipline drawings wait for LQ-09 |
| Q-VS07 | Should the later questions LQ-01 … LQ-15 each be filed as their own issue for a later product decision, labelled for triage and not for building? **Recommended: yes, after this spec is approved,** so the ideas of PR #2088 are not lost when that PR is closed. | Władek Kuć | no | resolved (owner, 2026-12-31): **yes** — LQ-01…LQ-15 filed as triage issues, not for building |

## Changelog

Each change is its own file in `.ai/specs/changelog/2026-12-30-vereino-new-app-style/` (`YYYY-MM-DD-<slug>.md`, one `| date | change |` row), so parallel PRs never conflict here; `cat .ai/specs/changelog/2026-12-30-vereino-new-app-style/*.md` lists them in date order. Never add rows to this section; the first entry is `2026-12-30-initial-draft.md`.
