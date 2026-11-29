---
title: "Repeated clicks on a link whose href comes from the shown state wait for the new state between clicks"
modules: ["activities", "platform"]
areas: ["testing", "debugging"]
topics: ["playwright", "flaky-test", "calendar", "navigation", "next-link"]
---

# Repeated clicks on a link whose href comes from the shown state wait for the new state between clicks

**Context**: PR #940 (2026-11-29). TEST-W05 clicked the member calendar's `club-calendar-previous` arrow twice in a row to go back two days, then expected the training card. The arrow is a Next.js `<Link replace>` in `CalendarRangeSwitch` (`packages/ui/src/member/calendar-range-switch.tsx`) whose `href` is computed from the day shown. The second click hit the link before the page re-rendered, so both clicks opened the same day (one back, an empty day) and the card never appeared. It failed on both attempts in CI shard 2 with "Received: 0", on a PR that does not touch the calendar.

**Problem**: Playwright's `click()` returns once the click is dispatched, not when the client navigation has re-rendered. Two clicks back to back can both read the old `href`. Whether they do depends on how fast the runner is, so the test passes for weeks and then fails on both attempts.

**Rule**: Between two clicks on a link or button whose target depends on the state it is leaving (previous/next arrows, pagers, steppers), assert the new state first, for example `await expect(switcher).toHaveAttribute('data-date', …)`, and only then click again. Never fire a sequence of such clicks without a wait in between.

**Applies to**: integration tests under `packages/app/.ai/qa/tests` that move calendars (`club-calendar-*`, `calendar-range-*`), pagers or wizards by repeated clicks.
