---
title: "A new e-mail to an existing recipient breaks older tests that find their mail by a name: look mails up by the template's subject"
modules: ["payments", "foundation"]
areas: ["testing"]
topics: ["integration-tests", "e-mail", "test-capture", "dispatch", "notifications"]
---

# A new e-mail to an existing recipient breaks older tests that find their mail by a name: look mails up by the template's subject

**Context**: #2139 added the "charges issued" notice, sent to each payer after a month's generation. TEST-045 found the
overdue reminder with `awaitEmails(piotrEmail, 'Adam')` (any subject containing the child's name) and took the first
match; the new notice to the same payer also names Adam and can arrive first, so the reminder assertions would read the
wrong e-mail.

**Problem**: `awaitEmails` and `emailsTo` match a subject substring. A name or an amount is shared by every template sent
to that person, so any new e-mail to an existing recipient silently changes what an older test reads; no typecheck or
unit test notices, and the order of the two deliveries decides whether the test fails.

**Rule**: When a change sends a new e-mail to people that older tests already e-mail, grep `packages/app/.ai/qa/tests`
for `awaitEmails(`/`emailsTo(` on those recipients and make each lookup name its template: pass the template's subject as
a pattern, `awaitEmails(address, uiText('<module>.email.<template>.subject', { params: { name } }))` (both fixtures take
a `RegExp` since #2139). A count of e-mails to an address (`toHaveLength`) also needs the subject pattern.

**Applies to**: `packages/app/.ai/qa/tests/_fixtures/communication.ts`, every new dispatch template or subscriber that
e-mails payers, guardians or members.
