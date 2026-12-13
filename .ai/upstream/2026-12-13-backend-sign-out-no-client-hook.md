---
title: "feat(ui): a client hook for modules before the backend sign-out"
status: filed
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/issues/12487"
found: 2026-12-13
open_mercato_version: 0.10.1
---

<!-- Low value: a small extension point; file after the higher-value records. -->

## Upstream evidence

Checked on upstream `main` at `f49ec5126` (2026-12-13).

- `packages/ui/src/backend/ProfileDropdown.tsx:420-432` and `packages/ui/src/backend/UserMenu.tsx:126`: "Sign out" is a plain `<form action="/api/auth/logout" method="POST">` with a submit button. No callback runs in the browser before the navigation.
- The profile menu has an injection spot for extra items (`BACKEND_TOPBAR_PROFILE_MENU_INJECTION_SPOT_ID`), but an injected item cannot wrap or delay the built-in sign-out.
- The server event `auth.logout` (`auth/events.ts:29`, emitted since #5352) lets a module react on the server. Browser-side cleanup still has no hook, e.g.:
  - unsubscribing the device's Web Push subscription (`pushManager.getSubscription().unsubscribe()`);
  - clearing a module's local caches or IndexedDB;
  - telling a service worker.
- The customer portal shell has an `onLogout` prop (`packages/ui/src/portal/PortalShell.tsx:255`). The backend shell has none.

Duplicate search (2026-12-13, `gh search issues --repo open-mercato/open-mercato --include-prs`): "logout hook", "sign out ProfileDropdown", "logout client". Only #6028 (portal navigations, unrelated). No matching request.

## Vereino workaround

#1170 (closed): the member shell runs its own `registerBeforeSignOut` hooks (`@vereino/ui`) before signing out. The backend panel's sign-out is the platform form, so Vereino added a different safeguard (the panel's app-start device confirmation, #1166) instead of a sign-out hook. Once upstream has a hook, register the push unsubscribe there for the backend panel too.

## Text to file

**Title:** feat(ui): a client hook for modules before the backend sign-out

## Proposed solution

The backend "Sign out" in `ProfileDropdown` and `UserMenu` is a plain form POST to `/api/auth/logout`, so a module cannot run browser-side cleanup first. The server-side `auth.logout` event does not help with browser state. Examples: removing the device's Web Push subscription, clearing a module's IndexedDB cache, notifying a service worker. The portal shell already accepts `onLogout`; the backend shell has nothing similar.

Proposal:
- A small registry in `@open-mercato/ui`, e.g. `registerBeforeSignOut(id, handler: () => Promise<void> | void)`, returning an unregister function. Modules register it from their client bootstrap or an injected widget.
- `ProfileDropdown` and `UserMenu` intercept the form's `submit`. They run the registered handlers with a short overall timeout (e.g. 2 s, errors logged and ignored), then submit the form natively. Sign-out never depends on a module succeeding.
- Without JavaScript, or with no handlers, behaviour is unchanged.

## Specification

- [x] Not sure (small UI extension point; may fit the UMES/injection spec)

## Additional context

Test idea: a unit test registers a handler, clicks "Sign out", and asserts the handler ran before `form.submit()`. A second handler that throws, or never resolves, does not block the submit.
