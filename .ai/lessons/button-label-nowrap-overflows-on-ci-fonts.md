---
title: "A long Button label wraps (h-auto whitespace-normal); reproduce CI-only overflow with DejaVu Sans"
modules: ["activities", "platform"]
areas: ["backend-ui", "testing"]
topics: ["responsive", "overflow", "ci-fonts", "button"]
---

# A long Button label wraps (h-auto whitespace-normal); reproduce CI-only overflow with DejaVu Sans

**Context**: PR #1025 (#1022): `TEST-SZ05` failed twice on CI at its 375 px no-horizontal-scroll check and passed locally. The culprit was the phase 1 "Mark all shown as planned" button of `ClubSzspList` (Polish: "Zaznacz wszystkie widoczne jako zaplanowane"): the platform `Button` is `whitespace-nowrap` with a fixed height, so on the CI runner's font (DejaVu Sans, the `sans-serif` fallback of the font stack) it was 401 px wide inside a 343 px column. `TEST-SZ02` never saw it because it clicks the button away before measuring.

Repeated in PR #2114 (#2101): the new "Przypomnij tym, którzy nie odpowiedzieli" button of `ClubAttendancePage` (`min-h-11 self-start`, no wrap) made `ISSUE-136` fail on CI at 320 px (`button[data-testid="club-attendance-remind"] right=337`, page 17 px too wide); the PR's own test passed locally. Promoted to a rule in `AGENTS.md`.

**Problem**: The app's font stack ends in `ui-sans-serif, system-ui, …, sans-serif`, so each machine renders with its own fallback; the CI runner's DejaVu Sans is much wider than most local fallbacks. A layout with no slack passes locally and fails only on CI, and `page.addStyleTag` cannot swap the font because the app's CSP blocks inline styles.

**Rule**: Give every `Button` whose label is a sentence (not one or two words) `h-auto min-h-11 max-w-full whitespace-normal`, as `enrolment/components/public/ApplyButton.tsx` does. To reproduce a CI-only overflow locally, load DejaVu Sans (`dejavu-fonts-ttf` on npm) into the page inside the test with `new FontFace('DJ', arrayBuffer)` plus `document.fonts.add`, and apply it through a constructable stylesheet (`new CSSStyleSheet().replaceSync('*{font-family:DJ !important}')`, `document.adoptedStyleSheets`), which the CSP allows; then list elements whose right edge passes the viewport. Remove the probe before committing.

**Applies to**: `/club/**` and public pages checked at 375 px or 320 px; `packages/app/src/modules/*/components/**` buttons with long i18n labels; related: `datatable-query-time-overflows-320-px`, `header-row-links-keep-their-width-name-truncates`.
