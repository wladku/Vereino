---
title: "An app-start write on a panel page touches only the signed-in user's own device record: the panel's sign-out runs no hook"
modules: ["web_push", "platform"]
areas: ["architecture", "backend-ui"]
topics: ["sign-out", "app-start", "shared-device", "web-push", "privacy"]
---

# An app-start write on a panel page touches only the signed-in user's own device record: the panel's sign-out runs no hook

**Context**: PR #1166 (web push phase 3, #1125) let `WebPushClient` also confirm this browser's push subscription on `/backend` pages. The confirm is `POST /api/web_push/subscriptions`, an upsert that creates the row or moves it to the caller. On `/club` pages that is safe because the member shell's sign-out runs `registerBeforeSignOut` hooks (`@vereino/ui`), and the push hook deletes the subscription first. The panel's sign-out is the platform's plain `<form action="/api/auth/logout">` in `@open-mercato/ui` `ProfileDropdown`, and it runs no hook. On a shared office computer, the next person to sign in into the panel took over the previous user's subscription, or got a new one in another club, without turning push on. The fresh-eyes review of #1166 found this; TEST-WP08 failed with `Expected: 0, Received: 1` once the fix was switched off.

**Problem**: A browser-side "renew on app start" call written for the member shell assumes that sign-out cleaned the device. The assumption holds only where the member shell's hooks run. Nothing in the panel shows that its sign-out skips them.

**Rule**: On a panel (`/backend`) page, a device-bound write made on app start (renew, confirm, re-register) must first prove that the device belongs to the signed-in user. Check an id stored in the browser at opt-in against the caller's own list, the way `mayConfirmOnPanel` in `web_push/lib/client-state.ts` does. The write must never create a row or move one to the caller. Removing device state at panel sign-out needs a change outside the module (#1170), which is Ask First. A test for such a write signs in a second user on the same browser context, persists the mocked browser state across navigations (e.g. in `localStorage`), and asserts the second user owns nothing.

**Applies to**: `web_push/components/WebPushClient.tsx`, `web_push/components/push-client.ts` (`confirmThisDevice({ ownOnly })`), and any future module that keeps per-browser state for a user (push, device tokens, offline caches) and runs on `/backend`.
