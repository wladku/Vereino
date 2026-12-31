---
number: D-074
date: 2026-12-31
owner: Władek Kuć
source: the owner's approval of the spec `2026-12-30-vereino-new-app-style.md` on issue #2147 (comment "Owner decision (2026-12-31)", https://github.com/wladku/Vereino/issues/2147#issuecomment-8252164403), which confirms the defaults applied the same night; the proposal is PR #2088 (`docs/ux-concept/visual-refresh/`) and the owner's review of it of 2026-12-30
status: confirmed — number confirmed free on `main` and on every remote branch on 2026-12-31 (D-072 is taken in the private repository)
supersedes: the owner's decision of 2026-10-27 "Open Mercato look unchanged" (`docs/ux-concept/references.md`, applied in PR #46; relaxed by D-033 where WCAG fails), for member and public pages and for the panel's colours and type
---
# D-074 The new app style supersedes "Open Mercato look unchanged"

## Context

- On 2026-10-27 the owner decided that colours and tokens stay on the Open Mercato defaults, so Open Mercato upgrades diff cleanly (`docs/ux-concept/references.md`). D-033 (2026-11-20) relaxed it only where a platform value fails WCAG (focus, control contrast) and added the club colour bar.
- The UX audit behind D-033 found a "generic template look". PR #2088 proposed a new look (21 clickable screens): the club colour fills the top of every screen, Today opens with the next session, what waits for the guardian is yellow, every child has a colour, vereino.org's typefaces.
- The spec `.ai/specs/2026-12-30-vereino-new-app-style.md` (issue #2147) takes the app there in five phases behind the instance switch `VEREINO_STYLE_REFRESH`, appearance only. Its Q-VS02 asked whether the new style supersedes the 2026-10-27 decision.

## Decision

1. **Supersede, in part.** The new style replaces "Open Mercato look unchanged" for member and public pages (phases 1–3) and for the panel's colours and type (phase 4). The Open Mercato token values are overridden in a scope on `<html>` (DD-VS01, DD-VS07 of the spec), the same mechanism D-033 §1 used.
2. **What stays Open Mercato's.** The panel keeps the AppShell layout, sidebar and density (R03.2, D-033, DD-VS09). No Open Mercato component is ejected. Status colours keep the existing measured tokens; only the tag shape changes (DD-VS12).
3. **Fonts (Q-VS01, Ask First, approved).** Manrope and Roboto, self-hosted woff2 files under SIL OFL 1.1 with the licence texts and notices committed; no npm package and no third-party font request.
4. **Yellow has one meaning (Q-VS03).** Yellow = "waits for your decision or action", including deadlines and payments due soon. "Late", others' pending payments and child colours are never yellow.
5. **Rollout (Q-VS04, Q-VS05).** Production stays `off` until the owner switches it: `member` after phase 3, `all` after phase 4. The owner makes both switches. Phase 5 removes the old look after four weeks at `all` with no rollback.
6. **One neutral line drawing (Q-VS06)** in the club header for every club; a drawing per discipline waits for LQ-09.
7. **Appearance only.** No behaviour, permission, route, API, event, data or `data-testid` change. The proposal's new functions are later questions LQ-01…LQ-15, filed as triage issues and not built (Q-VS07).

## Not in scope

- A custom admin sidebar or an AppShell ejection.
- A per-club or per-user choice of look.
- Any of LQ-01…LQ-15 (session summary for parents, the instructor's day plan, preschool group drawings, and the other functions of PR #2088 listed in the spec's Non-goals).
- The three preschool "classes" screens of the private Enterprise package, beyond what the shared tokens and components give them.

## Consequences

- Accessibility rules accepted in `docs/ux-concept/tokens.md` and D-033 stay: focus is `--focus-indicator`, selection is `--primary`, text on the club colour is `--club-accent-foreground`.
- Open Mercato upgrades must check the scoped overrides in `vereino-tokens.css` (spec § Risks); TEST-VS03 and TEST-VS07 read computed values.
- Review: after phase 5 has shipped, or earlier if an Open Mercato upgrade breaks the scoped overrides.
