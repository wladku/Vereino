'use client'
// The shell of the `club_documents` print pages (participation declarations spec *UI* rows
// `/club/documents/confirmations/[id]/print` and `/club/documents/versions/[id]/print`, DD-PD11, REQ-PD08, REQ-PD14;
// #1697), after `training`'s outline print page: an A4 sheet, a toolbar with **Print / Save as PDF** (`window.print()`)
// that, like everything outside the sheet, is hidden in print media, and the loading, error and no-access states. A
// refused (403) or unknown (404) record reads as "no access" — never a toast (the reads resolve both to `null`).
import * as React from 'react'
import Link from 'next/link'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useContentSecurityPolicyNonce } from '@open-mercato/ui/theme/ContentSecurityPolicyProvider'
import { MemberSkeleton } from '@vereino/ui'
import { bodyParagraphs } from '../member/documents-client'

/** Everything but the sheet is hidden in print media; the sheet fills an A4 page. */
const PRINT_CSS = `
@page { size: A4 portrait; margin: 15mm; }
@media print {
  body * { visibility: hidden; }
  [data-print-sheet], [data-print-sheet] * { visibility: visible; }
  [data-print-sheet] { position: absolute; inset: 0 auto auto 0; width: 100%; color: #000; background: #fff; }
  [data-print-sheet] p { break-inside: avoid-page; orphans: 3; widows: 3; }
}
`

export type PrintLoad<T> = {
  data: T | null | undefined
  isLoading: boolean
  isError: boolean
  refetch: () => unknown
}

export function PrintShell<T>({
  load,
  fileName,
  backHref,
  testId,
  children,
}: {
  load: PrintLoad<T>
  /** The document title while the page is open: browsers offer it as the saved PDF's file name. */
  fileName: (data: T) => string
  backHref: string
  testId: string
  children: (data: T) => React.ReactNode
}) {
  const t = useT()
  const nonce = useContentSecurityPolicyNonce()
  const data = load.data ?? null
  React.useEffect(() => {
    if (!data) return
    const previous = document.title
    document.title = fileName(data)
    return () => {
      document.title = previous
    }
  }, [data, fileName])

  let body: React.ReactNode
  if (load.isLoading) {
    body = <MemberSkeleton shape="rows" label={t('club_documents.print.loading')} />
  } else if (load.isError) {
    body = (
      <ErrorMessage
        label={t('club_documents.print.error')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void load.refetch()}>
            {t('club_documents.member.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!data) {
    body = (
      <Alert style="light" status="warning" data-testid={`${testId}-no-access`}>
        <p className="max-w-prose">{t('club_documents.print.noAccess')}</p>
      </Alert>
    )
  } else {
    body = children(data)
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      {/* The production CSP admits an inline <style> element only with the page's nonce (Open Mercato 0.10, #498). */}
      <style nonce={nonce}>{PRINT_CSS}</style>
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden" data-testid={`${testId}-toolbar`}>
        <Link href={backHref} className="text-primary inline-flex min-h-11 items-center text-sm underline">
          {t('club_documents.print.back')}
        </Link>
        <Button
          type="button"
          className="min-h-11"
          disabled={!data}
          onClick={() => {
            window.print()
          }}
          data-testid={`${testId}-button`}
        >
          {t('club_documents.print.print')}
        </Button>
      </div>
      {data ? <p className="text-muted-foreground text-sm print:hidden">{t('club_documents.print.hint')}</p> : null}
      {body}
    </main>
  )
}

/** The body of a version as printed: plain-text paragraphs, never HTML. */
export function PrintBody({ body, testId }: { body: string; testId: string }) {
  const paragraphs = bodyParagraphs(body)
  return (
    <div className="flex flex-col gap-2 text-sm leading-relaxed" data-testid={testId}>
      {paragraphs.map((paragraph, index) => (
        <p key={index} className="break-words whitespace-pre-line">
          {paragraph}
        </p>
      ))}
    </div>
  )
}
