'use client'
// `/club/training/inspection/print` — the inspection pack on paper (season plan and inspection pack spec, phase 1:
// *Printable pack*; #2026): a cover with the club, the group, the month, the counts and the list of sessions (each with
// its outline's topic, "from the series" or "no outline"), then every outline of the month in the layout of the
// single-outline print page (`OutlineSheet`), in session order, each from a new page. The browser's "Print → Save as
// PDF" makes the file, as for one outline (DD-O08). Live data, nothing stored; no created or edited times (gate answer
// Q6) and no claim about what PZPN requires (copy rule). The cover follows the reader's language, each outline its own.
import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { useContentSecurityPolicyNonce } from '@open-mercato/ui/theme/ContentSecurityPolicyProvider'
import { MemberNotFound, MemberSkeleton } from '@vereino/ui'
import { isCalendarMonth } from '../../lib/coverage'
import { inspectionHref, monthLabel, sessionWhen, useInspectionPack, type InspectionPack } from './inspection-client'
import { OutlineSheet, PRINT_CSS, type PrintLabels } from './OutlinePrintPage'

function Cover({ pack }: { pack: InspectionPack & { group: { id: string; name: string } } }) {
  const t = useT()
  const locale = useLocale()
  const cell = 'border-border border p-2 align-top'
  return (
    <section data-print-break className="flex flex-col gap-4 text-sm" data-testid="training-inspection-cover">
      <h1 className="text-center text-lg font-bold">{t('training.inspection.cover.title')}</h1>
      <table className="w-full border-collapse">
        <tbody>
          {(
            [
              [t('training.inspection.cover.club'), pack.clubName ?? ''],
              [t('training.inspection.cover.group'), pack.group.name],
              [t('training.inspection.cover.month'), monthLabel(pack.month, locale)],
              [
                t('training.inspection.counts.coveredLabel'),
                t('training.inspection.counts.covered', {
                  covered: pack.counts.covered,
                  sessions: pack.counts.sessions,
                }),
              ],
              [t('training.inspection.counts.missingLabel'), String(pack.counts.missing)],
              [t('training.inspection.counts.cancelledLabel'), String(pack.counts.cancelled)],
            ] as const
          ).map(([name, value]) => (
            <tr key={name}>
              <th scope="row" className={`${cell} w-1/3 text-left font-semibold`}>
                {name}
              </th>
              <td className={cell}>{value}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {pack.rows.length > 0 ? (
        <table className="w-full border-collapse" data-testid="training-inspection-cover-sessions">
          <thead>
            <tr>
              <th scope="col" className={`${cell} text-left`}>
                {t('training.inspection.cover.session')}
              </th>
              <th scope="col" className={`${cell} text-left`}>
                {t('training.inspection.cover.outline')}
              </th>
            </tr>
          </thead>
          <tbody>
            {pack.rows.map(({ session, outline }) => (
              <tr key={session.id}>
                <td className={cell}>{sessionWhen(session, locale)}</td>
                <td className={cell}>
                  {outline
                    ? `${outline.topic}${outline.source === 'series' ? ` (${t('training.inspection.fromSeries')})` : ''}`
                    : t('training.inspection.noOutline')}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <p>{t('training.inspection.empty')}</p>
      )}
    </section>
  )
}

export function InspectionPrintPage({ labels }: { labels: PrintLabels }) {
  const t = useT()
  const nonce = useContentSecurityPolicyNonce()
  const params = useSearchParams()
  const groupId = params.get('groupId')
  const requestedMonth = params.get('month')
  const month = requestedMonth && isCalendarMonth(requestedMonth) ? requestedMonth : null
  const query = useInspectionPack({ groupId, month, sheets: true })
  const pack = query.data?.status === 'ok' ? query.data.pack : null
  const group = pack?.group ?? null
  React.useEffect(() => {
    if (!pack || !group) return
    const previous = document.title
    document.title = `${t('training.inspection.fileName')}-${group.name}-${pack.month}`
    return () => {
      document.title = previous
    }
  }, [pack, group, t])

  let body: React.ReactNode
  if (!query.data && query.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('training.inspection.loading')} />
  } else if (!query.data) {
    body = (
      <ErrorMessage
        label={t('training.inspection.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('training.club.actions.retry')}
          </Button>
        }
      />
    )
  } else if (!pack || !group) {
    body = (
      <MemberNotFound
        title={t('training.inspection.notFoundTitle')}
        message={t(pack ? 'training.inspection.noGroups' : 'training.inspection.notFound')}
        data-testid="training-inspection-missing"
      />
    )
  } else {
    body = (
      <div data-print-sheet className="bg-background text-foreground flex flex-col gap-8">
        <Cover pack={{ ...pack, group }} />
        {(pack.sheets ?? []).map((sheet) => (
          <OutlineSheet
            key={sheet.session.id}
            outline={sheet}
            clubName={pack.clubName ?? ''}
            labels={labels[sheet.language]}
            standalone={false}
          />
        ))}
      </div>
    )
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4">
      {/* The production CSP admits an inline <style> element only with the page's nonce (Open Mercato 0.10, #498). */}
      <style nonce={nonce}>{PRINT_CSS}</style>
      <div
        className="flex flex-wrap items-center justify-between gap-2 print:hidden"
        data-testid="training-print-toolbar"
      >
        <Link
          href={inspectionHref({ groupId: group?.id ?? groupId, month: pack?.month ?? month })}
          className="text-primary inline-flex min-h-11 items-center text-sm underline"
        >
          {t('training.inspection.backToPack')}
        </Link>
        <Button
          type="button"
          className="min-h-11"
          disabled={!group}
          onClick={() => {
            window.print()
          }}
          data-testid="training-print-button"
        >
          {t('training.print.print')}
        </Button>
      </div>
      {group ? <p className="text-muted-foreground text-sm print:hidden">{t('training.print.hint')}</p> : null}
      {body}
    </main>
  )
}
