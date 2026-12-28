---
title: "comment on #13025: sendEmail returns no provider message id, so a bounce cannot be matched to what was sent"
status: draft
channel: issue
upstream: "https://github.com/open-mercato/open-mercato/pull/13025"
found: 2026-12-22
open_mercato_version: 0.10.1
---

<!-- Draft only (#1876; owner decision on #1859, 2026-12-22): the owner reviews this text before anything is posted
     upstream. `channel: issue` because the text is a comment on an open upstream pull request, not a pull request of ours. -->

## Upstream evidence

Checked on upstream `main` at `2b41bedf4` (2026-12-22).

- `packages/shared/src/lib/email/send.ts:143`: `sendEmail(options): Promise<void>`. It awaits `transport.send(...)` and
  returns nothing; `EmailTransport.send` (`transport.ts`) is typed `Promise<void>` too.
- `packages/core/src/modules/communication_channels/lib/system-email.ts:282-335`: `deliverSystemEmail` gets
  `sendResult` from `adapter.sendMessage(...)`, which carries `externalMessageId`, checks only `status === 'failed'`
  and returns `{ providerKey }`. `sendSystemEmail` (`:337`) returns `void`; in queued mode
  (`OM_SYSTEM_EMAIL_DELIVERY=queued`) the worker `workers/system-email-delivery.ts:93` keeps only `providerKey`.
- `packages/channel-resend/src/modules/channel_resend/lib/adapter.ts`: `sendMessage` returns
  `externalMessageId: sentId || \`resend:${Date.now()}\`` (`:135`), so when Resend answers without an id the adapter
  invents one that no provider event can ever carry; `verifyWebhook` (`:141`) always returns `eventType: 'other'` and
  `getStatus` (`:145`) always `sent`. Nothing on `main` reads a bounce, complaint or suppression
  (tree search `bounce|complaint`: no e-mail match; `suppression` only in `customers` outreach flags).
- The other half of our 2026-10-27 proposal has shipped: `SendEmailOptions.headers` (added by #9801,
  marketing-automation phase 1a, 2026-12-04) and `deliverSystemEmail` passes it to the adapter's `channelMetadata`.
  Vereino runs 0.10.1, which does not have it yet (`dist/lib/email/send.js` has no `headers`).
- Reproduce: register the Resend transport, `await sendEmail({ to, subject, text })` → `undefined`. The Resend id of
  the message is only in the provider's dashboard; a later `email.bounced` webhook names an id the app never saw.

Duplicate search (2026-12-22, `gh search issues --repo open-mercato/open-mercato --include-prs`):
"sendEmail message id" (none), "sendEmail return" (#10453, unrelated), "bounce" (**#13025**, open; #9332 and the
rest unrelated), "email bounce webhook" (none), "provider message id" (#13025; #5327, #5691, #7830, #11164, #6293,
#7923, #8075 unrelated), "externalMessageId system email" (none), "suppression list" (#6749, closed, unrelated),
"deliverSystemEmail" (#13025; #12711 and #8187 unrelated).

**#13025** (pull request, open, from a fork, review required, head `b32df2618`, last update 2026-12-21;
spec `.ai/specs/2026-12-17-system-email-delivery-status.md`) is exactly this change: an additive
`sendEmailWithResult()` → `{ status: 'sent' | 'queued' | 'skipped', providerKey?, externalMessageId?, deliveryId? }`
(`sendEmail` keeps `Promise<void>`), `deliverSystemEmail`/`sendSystemEmail` return the provider id or the queued
delivery id, the queued worker emits `communication_channels.system_email.sent`, the webhook route emits
`communication_channels.message.delivery_status`, and the Resend adapter verifies Svix signatures and maps
`email.delivered|bounced|complained|delivery_delayed|failed|suppressed`. Its diff does not touch the
`resend:${Date.now()}` fallback id. So this is a comment on #13025 that gives a concrete consumer and one review
point, not a new issue.

## Vereino workaround

None in code; the gap is accepted by design. `foundation_deliveries` records send failures only (DD-M09), and bounce,
complaint and suppression handling (S12.5, `communication_email_status`) is deferred until the upstream change ships
(DD-M17, Q14 = C of `.ai/specs/implemented/2026-10-27-vereino-foundation-messaging-primitives.md`; club spec
`.ai/specs/implemented/2026-10-20-vereino-club-management.md`, `communication_email_status` row). The seam that will use it is
`foundation.emailSender` (`packages/app/src/modules/foundation/services/email-sender.ts`, `send(options) → void` over
`sendEmail`).

Once #13025 (or an equivalent) ships in an installed version: switch the default sender to `sendEmailWithResult`, store
`externalMessageId` on the delivery row (a migration, Ask First), subscribe to
`communication_channels.message.delivery_status`, and build the "never arrived" mark of the E53 pending-families list
(a later M with provider credentials and the Resend webhook secret). Also drop the S12.3 amendment once `headers`
reaches the installed version. Set this record to `fixed-upstream` then.

## Text to file

A comment on #13025:

> A concrete consumer for this, from an app with many organizations (sports clubs) on one instance that sends through
> `channel_resend`:
>
> We send every club e-mail through `sendEmail` from our own outbox: one delivery row per recipient, with retries and
> a per-recipient status the staff can see. Today that status can only say "sent" or "send failed", because
> `sendEmail` returns `void` and `deliverSystemEmail` drops the adapter's `externalMessageId`. The case that hurts:
> a club imports its families from a spreadsheet and invites each guardian by e-mail. A mistyped address is accepted
> by Resend, bounces later, and the coach's "not joined yet" list cannot tell "has not opened it" from "never arrived".
> We deferred bounce and complaint handling until the id is returned; this PR is what we were waiting for.
>
> The shape works for us: an additive `sendEmailWithResult` beside the unchanged `sendEmail`, the id in the sync
> result, and for queued delivery the `deliveryId` now and the provider id later in
> `communication_channels.system_email.sent`. The `skipped` status for disabled delivery is welcome too: we record
> such a delivery as skipped ourselves today.
>
> One point the diff leaves open: `channel_resend`'s `sendMessage` still returns
> `externalMessageId: sentId || \`resend:${Date.now()}\``. Once that value is returned to callers, a caller stores an
> id that no `email.*` webhook will ever carry, and cannot tell it from a real one. Could the adapter leave
> `externalMessageId` undefined (or `sendEmailWithResult` drop the synthetic value) when Resend answers without an id,
> so "no id" stays visible?
