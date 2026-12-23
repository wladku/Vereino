---
title: "feat(channel-resend): keep a caller's display name in front of the operator sender address"
status: draft
channel: issue
upstream: ""
found: 2026-12-23
open_mercato_version: 0.11.0
---

## Upstream evidence

Checked in the installed 0.11.0 package (`@open-mercato/channel-resend`, `src/modules/channel_resend/lib/adapter.ts:102-110`).

- When the message is sent with the instance key (`RESEND_API_KEY`), the adapter replaces `from` with
  `resolveDefaultEmailFromAddress()` validated as `z.string().email()` (`lib/credentials.ts:5`). A caller's
  `"<Club> via Vereino" <noreply@…>` loses its display name, and an operator value with a display name
  (`Vereino <noreply@…>`) makes every send fail with `Operator email sender is not configured or invalid`.
- The change is upgrade check `operator-backed-email-senders` (#12784): the operator address must win, which Vereino
  accepts; the display name carries no spoofing risk when the address is the operator's.
- Duplicate search (2026-12-23): "operator sender display name" — no results.

## Vereino workaround

None in code: since #1930 e-mails go out from the bare operator address (`docs/ops/email.md` step 3), and
`NOTIFICATIONS_EMAIL_FROM` must be a bare address. The club display name (many clubs spec REQ-M03) comes back with the
follow-up #1932 or with this change upstream.

## Text to file

**Title:** keep a caller's display name in front of the operator sender address

**Is your feature request related to a problem?**
Since 0.11.0 an instance-key Resend send always uses the operator sender and drops the caller's `from`. Multi-tenant
apps that send for several organizations from one operator address put the organization's name in the display name
(`"Club A via App" <noreply@mail.example.org>`); that name is now lost, and a display name in `NOTIFICATIONS_EMAIL_FROM`
itself fails validation.

**Describe the solution you'd like**
Keep the operator address, but take a display name from the caller's `from` (or a `fromName` metadata field), quoted and
stripped of control characters; accept `Name <address>` in `NOTIFICATIONS_EMAIL_FROM` and validate only the address.

**Additional context**
Open Mercato 0.11.0, `channel_resend/lib/adapter.ts:102-110`, `lib/credentials.ts:5`.
