'use client'
// The invitation e-mail as a guardian receives it (#1899), opened from **Preview the e-mail** on the bulk invitation
// page before **Send**: the sender, the subject and the body in the club's language, with a fictional recipient and an
// inactive button. The words come from `GET /api/people/invitations/bulk` (`email`), which renders the same copy and
// sender as the real e-mail; opening it creates no account, link or delivery.
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { useLocale } from '@open-mercato/shared/lib/i18n/context'
import { DialogContent } from '@/components/ui/dialog'
import type { Translate } from './client-helpers'

export type InvitationEmail = {
  locale: string
  senderName: string
  from: string | null
  subject: string
  preview: string
  title: string
  body: string
  cta: string
  hint: string
}

/** The sender as a mail app shows it: the display name and, when the instance has one, the address. */
function senderLine(email: InvitationEmail): string {
  const address = email.from?.match(/<([^<>]+)>\s*$/)?.[1] ?? email.from
  return address && address !== email.senderName ? `${email.senderName} <${address}>` : email.senderName
}

/** The language of the e-mail in the reader's language ("Polish"), or its code when the browser cannot name it. */
function languageName(code: string, uiLocale: string): string {
  try {
    return new Intl.DisplayNames([uiLocale], { type: 'language' }).of(code) ?? code
  } catch {
    return code
  }
}

export function InvitationEmailPreviewDialog({
  email,
  open,
  onOpenChange,
  t,
}: {
  email: InvitationEmail
  open: boolean
  onOpenChange: (open: boolean) => void
  t: Translate
}) {
  const uiLocale = useLocale()
  const rows: { key: string; label: string; value: string }[] = [
    { key: 'from', label: t('people.invitations.bulk.emailPreview.from'), value: senderLine(email) },
    {
      key: 'to',
      label: t('people.invitations.bulk.emailPreview.to'),
      value: t('people.invitations.bulk.emailPreview.exampleRecipient'),
    },
    { key: 'subject', label: t('people.invitations.bulk.emailPreview.subject'), value: email.subject },
  ]
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeAriaLabel={t('people.invitations.bulk.emailPreview.close')}
        className="max-h-screen overflow-y-auto sm:max-w-xl"
        data-testid="people-bulk-email-dialog"
      >
        <DialogHeader>
          <DialogTitle>{t('people.invitations.bulk.emailPreview.title')}</DialogTitle>
          <DialogDescription>
            {t('people.invitations.bulk.emailPreview.description', {
              language: languageName(email.locale, uiLocale),
            })}
          </DialogDescription>
        </DialogHeader>
        <dl className="flex flex-col gap-1 text-sm">
          {rows.map((row) => (
            <div key={row.key} className="flex min-w-0 gap-3">
              <dt className="text-muted-foreground w-16 shrink-0">{row.label}</dt>
              <dd className="min-w-0 break-words" data-testid={`people-bulk-email-${row.key}`}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>
        <article
          lang={email.locale}
          aria-label={t('people.invitations.bulk.emailPreview.bodyLabel')}
          className="bg-muted/40 flex min-w-0 flex-col gap-3 rounded-lg border p-4 text-sm break-words"
          data-testid="people-bulk-email-body"
        >
          <p className="text-base font-semibold" data-testid="people-bulk-email-heading">
            {email.title}
          </p>
          <p data-testid="people-bulk-email-text">{email.body}</p>
          <p>
            {/* Inactive on purpose: the real e-mail's link is personal and made only when the invitation is sent. */}
            <span
              role="link"
              aria-disabled="true"
              className="bg-foreground text-background inline-block cursor-not-allowed rounded-md px-3 py-2 text-sm"
              data-testid="people-bulk-email-cta"
            >
              {email.cta}
            </span>
          </p>
          <p className="text-muted-foreground text-xs" data-testid="people-bulk-email-hint">
            {email.hint}
          </p>
        </article>
        <p className="text-muted-foreground text-xs">{t('people.invitations.bulk.emailPreview.linkNote')}</p>
        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              onOpenChange(false)
            }}
          >
            {t('people.invitations.bulk.emailPreview.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
