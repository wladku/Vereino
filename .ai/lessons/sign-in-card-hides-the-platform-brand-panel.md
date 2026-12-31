---
title: "The platform sign-in card hides a dark brand panel; a transparent card needs it hidden and a contrast assertion"
modules: ["club_core", "platform"]
areas: ["backend-ui", "testing"]
topics: ["sign-in", "new-app-style", "axe", "contrast"]
---

# The platform sign-in card hides a dark brand panel; a transparent card needs it hidden and a contrast assertion

**Context**: New app style phase 2 (#2163) put the sign-in form straight on the page by making the platform card
(`[data-auth-login] > main`) transparent under `html.vr`. The first screenshot showed the heading and labels dark on a
dark gradient: the platform's `LoginBrandPanel` (`.om-login-brand-panel`, `absolute inset-0`, a forced `dark` gradient)
sits behind the card, which had always covered it. axe passed in both themes all the same: text over a gradient or an
image is "incomplete" for `color-contrast`, not a violation.

**Problem**: A restyle that removes a background (card, panel, overlay) can reveal decorative layers the platform draws
underneath, and the axe scans of `scanInColorSchemes` do not catch unreadable text on a gradient.

**Rule**: When a platform surface becomes transparent, look at a screenshot in both themes before trusting axe, hide the
layer behind it (`html.vr .vereino-login-body .om-login-brand-panel { display: none }`), and assert the contrast of the
key text against the page directly (`contrast(computed(text).text, resolvedColour(page, 'var(--background)'))`), as
`TEST-VS05-sign-in-reset` does.

**Applies to**: `packages/app/src/app/globals.css` (sign-in rules), `packages/app/src/app/login/page.tsx`, platform
`auth/frontend/login.tsx` and `auth/components/LoginBrandPanel.tsx`; any `refresh:` restyle of a platform surface.
