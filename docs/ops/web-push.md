# Push notifications (web push)

Issues #1123 (E38-S02, phase 1) and #1124 (E38-S03, phase 2), spec [`2026-12-02-vereino-web-push-notifications.md`](../../.ai/specs/implemented/2026-12-02-vereino-web-push-notifications.md),
decision D-053. Module `web_push`: a person turns push on per device in the installed web app (`/club/profile` →
*Notifications*, or the one-time card on Today in the installed app); Vereino copies allow-listed in-app notifications
(a session cancelled or moved; thread announcements and replies; attendance confirmation requests; lift notices) to the
browsers' own push services with Web Push (RFC 8030, payload encrypted per RFC 8291, VAPID per RFC 8292). E-mail and
in-app notifications do not change.

| | |
|---|---|
| Switch | `VEREINO_WEB_PUSH=on`; anything else is off. Off: nothing can be subscribed or sent, the profile says push is unavailable, stored subscriptions stay |
| Production | **off** until the privacy question Q-WP08 (lawyer) is answered; staging and the integration runner turn it on |
| Keys | one VAPID pair per instance: Vault KV `secret/data/web_push_vapid` (fields `publicKey`, `privateKey`) with `VEREINO_KEY_STORE=vault`, else the sealed variables `VEREINO_WEB_PUSH_VAPID_PUBLIC_KEY` / `_PRIVATE_KEY`; in Vault mode the variables serve until the Vault entry exists. Row in [`key-inventory.md`](../compliance/key-inventory.md) |
| Subject | `VEREINO_WEB_PUSH_SUBJECT` (`mailto:` or `https:`), else `mailto:` `VEREINO_OPERATOR_CONTACT_EMAIL` |
| Pacing | `VEREINO_WEB_PUSH_CLUB_SENDS_PER_SECOND` (default 10) per club and process |
| Per-person cap | 6 non-urgent pushes per device in any rolling hour; the 7th is sent as one collapsed notice (tag and `Topic` `vereino-collapsed`), the rest are settled `collapsed`. Urgent pushes and the test push are never capped (phase 2, #1124) |
| Devices per user | at most 10 per club (`MAX_DEVICES_PER_USER`, #1236): a new subscribe beyond it deletes the person's devices confirmed longest ago, never the new one. A device key that is not a point on P-256 is refused at subscribe (`invalid_subscription`) |
| Categories | session changes, messages, attendance requests, lifts (offered only while the club has lifts on, read through `lifts.clubSwitch`), reminders (medical certificate, SZSP planning, pilot end; phase 3, #1125). Message, attendance, lift and reminder pushes carry the category's fixed text only; the medical reminder names neither the person nor the exam. A person whose accounts in several clubs are linked sees the club's short name in front of every push title ("KS Orzeł: Nowa wiadomość", D-054 §3, #1219) |
| Panel | staff who work in the panel turn push on at `/backend/profile/push` (user menu › "Push notifications"); the same routes and preferences as the member profile. A browser subscribed there is confirmed on every panel page start, but only for the user who owns it: the next person who signs in on that browser neither takes the subscription over nor gets one without turning push on. Signing out through the panel's user menu removes this browser's subscription first, as the member shell's sign-out does (#1170); a session that ends any other way (expiry, a logout call without the menu) leaves it, and the next person's start does not renew it, so the daily cleanup deletes it after 60 days |
| Push services | only `fcm.googleapis.com`, `*.push.apple.com`, `updates.push.services.mozilla.com`, `*.notify.windows.com` over https:443; no redirects, no proxy. `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS=1` admits the integration stub (loopback http) and is refused on a deployed host by the boot check |

## Setup (once per instance)

1. Create the pair:
   - Vault mode: `VAULT_TOKEN=<key-admin token> yarn mercato web_push vapid init` (keeps an existing pair; prints the
     public key). The app token's policy `vereino-app` reads `secret/data/web_push_vapid` (`docker/vault/policies/`).
   - Otherwise: `yarn mercato web_push vapid init` prints the two variable lines; store them as sealed variables of
     app, worker and scheduler, then clear the terminal.
2. `yarn mercato web_push vapid status` shows the switch, where the keys live and the public key (never the private one).
3. Set `VEREINO_WEB_PUSH=on` (staging; production only after Q-WP08) and deploy.

## Rotation (24 months or on a leak)

`VAULT_TOKEN=<key-admin token> yarn mercato web_push vapid init --rotate`: in Vault mode every running process reads
the new pair within 10 minutes (its key cache), no restart needed; with sealed variables, store the new lines and do a
rolling deploy. Every device notices the new public key on its next app start and subscribes again; pushes in between fail and are
retried until their TTL, then dropped.

## Jobs and data

| Job | When | What |
|---|---|---|
| queue `web-push-deliver` (worker `web_push:deliver`) | at once | sends one due row |
| club job `web_push:sweep` | every 5 minutes | rows that waited for quiet hours or a retry (≤ 500 per club and run) |
| club job `web_push:cleanup` | daily 03:40 | deletes subscriptions with 5 failures over 3 days or unconfirmed for 60 days, settles expired rows, deletes settled rows older than 30 days (Q-WP12) |

A 404 or 410 from a push service deletes the subscription at once, and so does a stored device key no push can use
(`keys_invalid`, #1236). Any other refusal before the request (`endpoint_not_allowed`, `request_invalid`, for example
broken VAPID keys) counts as a failure of the subscription, so the 5-failures rule removes it, never all devices at once. A deleted user's devices, preferences and rows
are deleted by the `auth.user.deleted` subscriber. The three tables (`web_push_subscriptions`,
`web_push_preferences`, `web_push_deliveries`) are in `club_core export-club` and `delete-club`. Endpoints, keys and
payloads are encrypted with the club's key. Problems of the club jobs show in `yarn mercato foundation club-jobs status`;
per-row errors in `web_push_deliveries.last_error_code` (`http_<status>`, `no_answer`, `endpoint_not_allowed`, `keys_invalid`, `request_invalid`).

`yarn mercato web_push status --tenant <tenantId> --org <organizationId>` (#1367) prints the counts of one club as one
JSON line: whether push is available on the instance (`push.available`, `push.reason`), its subscriptions
(`confirmed`, and `unconfirmed` = confirmed more than 60 days ago, which the cleanup deletes), its preference rows and
its delivery rows of the last 7 days by state (`queued`, `sent`, `gone`, `failed`, `skipped_*`, `collapsed`). It reads
that club only, prints no endpoint, key or id, and is refused without both options.

## One-off: endpoints and keys in old audit entries (#1287)

Before #1271 the action-log entries of turning push on for a device and removing it kept the command input (the push
endpoint and the `p256dh`/`auth` keys, encrypted with the club's key) as their redo payload. The owner decided on
#1260 (2026-12-07) to clear it; the entries themselves (who, when, which command) stay.

Run once on each environment (staging, production), by the operator only, after a release that contains #1271:

1. `yarn mercato web_push audit-cleanup` — a dry run: prints `{"mode":"dry-run","entries":…,"withPayload":…,"cleared":0}`
   (counts only, never an endpoint or a key) and changes nothing.
2. `yarn mercato web_push audit-cleanup --apply` — clears the payload of those entries in every club of the database
   and prints the same counts with `cleared`.
3. Run the dry run again: `withPayload` is `0`. Running `--apply` again is harmless (idempotent).

Agents never run this against a real or dev database.

## Rollback

Unset `VEREINO_WEB_PUSH`: no new pushes, the profile shows "unavailable", subscriptions stay. Removing the module from
`src/modules.ts` stops everything; the service worker's handlers then simply receive nothing.
