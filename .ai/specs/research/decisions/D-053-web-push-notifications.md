---
number: D-053
date: 2026-12-02
owner: Władek Kuć
source: the owner's decision session of 2026-12-02 with Claude Code, recorded on epic #1076 (E38) and story #1081
status: confirmed (direction and rules) / open (push library, data model, migrations and the exact first set of categories, settled in the E38 spec)
supersedes: N02 (for the installed web app only); narrows D-045 §2 (push is no longer out)
---
# D-053 Push notifications in the installed web app

## Context

- Since D-045 Vereino is an installable web app (PWA): a manifest per club origin, icons and a minimal service worker. Push stayed out (N02: "no push in 1.0", to return with a native app).
- Browsers now deliver standard Web Push to an installed web app: Chrome on Android, desktop browsers, and Safari on iOS and iPadOS 16.4 and later when the app is added to the home screen.
- Today Vereino reaches people in the app and by e-mail. A cancelled session, a new message or a call-up reaches a parent only when they open the app or read their e-mail, and guardians keep using the group chat because it rings (D09, A01).
- Each club runs on its own origin `{club}.vereino.org` (D-036), so each club's installed app has its own service worker and its own push subscriptions.
- VAPID keys are a secret the server signs with; the key store (#740) already holds the instance's keys.

## Decision

1. **Push in the installed web app, not a native app.** N02 changes for the web app only; a native app stays out (N12).
2. **Opt-in per device.**
   - A person turns push on for one device, after installation or from the profile, with a short explanation of what they will get.
   - It works on Android Chrome and on iOS 16.4+ installed web apps; elsewhere the profile explains why it is not available.
3. **What is pushed (first set):**
   - a session cancelled or moved;
   - a new message in a thread;
   - a call-up or attendance request;
   - lifts and duty updates, where those modules are on;
   - reminders that today go only by e-mail: medical expiry, SZSP deadlines, pilot reminders to the club administrator.
4. **Preferences.**
   - Per category, in the profile.
   - Quiet hours, default 21:00–7:00; an urgent cancellation is still pushed.
   - E-mail stays the fallback: nothing that is e-mailed today stops being e-mailed.
5. **Content minimisation.** The lock-screen text has no child's surname and no health data. Details appear only after opening the app.
6. **Delivery.**
   - Standard Web Push (RFC 8030, 8291, 8292) with VAPID keys from the key store.
   - Rate limits per club.
   - Dead subscriptions (gone or expired) are cleaned up.
7. **A push library is a new dependency.** The spec names the candidate and asks the owner; the epic's pre-approval does not cover it.
8. **Core, not Enterprise. Phone first** for every role except the club administrator (D29).

## Why

- A cancelled training is useful only if it reaches the parent before they leave home; e-mail is read too late, and the group chat rings. Push in the installed app is the one channel that competes with the chat without a native app.
- The PWA from D-045 already gives each club an installed app; Web Push adds delivery without app stores, review or a second code base.
- Opt-in per device and per category keeps control with the family. Quiet hours protect evenings. E-mail as the fallback keeps every existing promise.
- Lock screens are seen by others; leaving out children's surnames and health data keeps the push channel within data minimisation.

## Not decided here (for the E38 spec)

| Item | Note |
|---|---|
| Push library | candidate(s) with licence, size and maintenance status; a new dependency is Ask First for the owner |
| Data model | a new module for push subscriptions, preferences and delivery log; additive migrations (pre-approved for this epic) |
| Categories | the exact mapping from today's notification types and events to push categories, and which are urgent |
| Rate limits | numbers per club and per person |
| Legal | whether push needs its own consent text or information clause: ⚠ lawyer, blocks only production enablement |

## Applied in

- The product brief: row D53; N02 superseded for the web app; D45 summary.
- Epic E38 (#1076) and its spec story #1081.

**To change:** a superseding record approved by the owner.

**Revisit:** after the first pilot club has used push for a month (opt-in rate, complaints), or when a native app is reconsidered.
