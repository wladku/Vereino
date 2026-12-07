// The renter's e-mails of a season series (season rentals spec REQ-SR03, REQ-SR05, DD-SR08; #1243): one confirmation
// per series listing every date with its amount and its own cancellation link (a fresh P-10 link per date, issued in
// the e-mail's transaction as for the one-off summary, DD-R13), and one e-mail per "cancel from date" listing the dates
// it cancelled, each free or late. Each is enqueued once (dispatch key per series, or per cancel action) to the
// series' contact address in the renter's language; nothing without an address. The raw tokens travel only as the
// delivery's encrypted secret (DD-44).
import type { EntityManager } from '@mikro-orm/postgresql'
import { findOneWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import type { AwilixContainer } from 'awilix'
import { calendarDateInZone } from '@vereino/core'
import { bareAddressKey } from '@/modules/foundation'
import { Rental, RentalSeries } from '../data/entities'
import { rentalCancellable } from '../lib/rental-links'
import { paymentDeadlineDays } from '../lib/rentals'
import { clubRequestSettings, findPlaces, placePayee, type FacilitiesScope } from './directory'
import { dispatchService, reissueCancelLink } from './rental-links'
import { rentalAgreement } from './rental-slot'
import { requestLocale } from './requests'

/** Thrown inside the e-mail transaction when the dispatch key is taken: rolls the new links back. */
class AlreadySent extends Error {}

export function seriesConfirmedKey(seriesId: string): string {
  return `facilities:rental_series:${seriesId}:confirmed`
}

export function seriesCancelledKey(seriesId: string, cancelId: string): string {
  return `facilities:rental_series:${seriesId}:cancelled:${cancelId}`
}

type SeriesMail = {
  template: string
  params: Record<string, unknown>
  idempotencyKey: string
  /** The rentals whose cancellation links are re-issued and sent (none for the cancellation e-mail). */
  linkRentals: readonly Rental[]
}

/** Enqueues the series e-mail with its links (if any) in one transaction and publishes it; false when sent before. */
async function sendSeriesMail(
  container: AwilixContainer,
  scope: FacilitiesScope,
  series: RentalSeries,
  locale: string,
  mail: SeriesMail,
): Promise<boolean> {
  const email = series.contactEmail as string
  const em = container.resolve<EntityManager>('em').fork()
  let dispatchId: string
  try {
    dispatchId = await em.transactional(async (tx) => {
      const links: Record<string, string> = {}
      for (const row of mail.linkRentals) {
        const token = await reissueCancelLink(container, tx, row)
        if (token) links[row.id] = token
      }
      const enqueued = await dispatchService(container).enqueue(
        tx,
        {
          template: mail.template,
          params: mail.params,
          addresses: [{ email, locale }],
          ...(Object.keys(links).length > 0 ? { secrets: new Map([[bareAddressKey(email), { links }]]) } : {}),
          source: { module: 'facilities', type: 'facilities:rental_series', id: series.id },
          idempotencyKey: mail.idempotencyKey,
          actor: { userId: null, actingRole: 'system' },
        },
        { ...scope, scope: [{ kind: 'system_job' }], em: tx },
      )
      if (!enqueued.created) throw new AlreadySent()
      return enqueued.dispatchId
    })
  } catch (error: unknown) {
    if (error instanceof AlreadySent) return false
    throw error
  }
  await dispatchService(container).publish(dispatchId, scope)
  return true
}

async function loadSeries(container: AwilixContainer, scope: FacilitiesScope, seriesId: string) {
  const em = container.resolve<EntityManager>('em').fork()
  const series = await findOneWithDecryption(em, RentalSeries, { id: seriesId, ...scope, deletedAt: null }, {}, scope)
  return { em, series }
}

/**
 * The series confirmation (REQ-SR05): the dates still holding their slot, each with its amount and — while the club
 * has a public slug — its own cancellation link; the total, the payee's account, the payment deadline rule and the
 * cancellation rule. Nothing without an address or without a date left.
 */
export async function sendSeriesConfirmedMail(
  container: AwilixContainer,
  scope: FacilitiesScope,
  seriesId: string,
): Promise<boolean> {
  const { em, series } = await loadSeries(container, scope, seriesId)
  if (!series?.contactEmail) return false
  const rentals = (
    await em.find(
      Rental,
      { ...scope, deletedAt: null, seriesId: series.id },
      { orderBy: { startsAt: 'asc', id: 'asc' } },
    )
  ).filter((row) => rentalCancellable(row.status))
  if (rentals.length === 0) return false
  const settings = await clubRequestSettings(container, scope)
  const place = (await findPlaces(container, scope, [series.placeId], em)).get(series.placeId)
  const payee = await placePayee(container, scope, series.placeId, em)
  const agreement = await rentalAgreement(
    container,
    em,
    scope,
    series.placeId,
    calendarDateInZone(series.createdAt, settings.timeZone),
  )
  return sendSeriesMail(container, scope, series, requestLocale(series.contactLocale, settings.locale), {
    template: 'facilities.rental_series_confirmed',
    params: {
      seriesId: series.id,
      placeName: place?.name ?? '—',
      timeZone: settings.timeZone,
      clubSlug: settings.publicSlug,
      currency: settings.currency,
      dates: rentals.map((row) => ({
        rentalId: row.id,
        startsAt: row.startsAt.toISOString(),
        endsAt: row.endsAt.toISOString(),
        amount: row.amount,
      })),
      total: rentals.reduce((sum, row) => sum + row.amount, 0),
      payeeName: payee?.bankAccount ? payee.name : null,
      bankAccount: payee?.bankAccount ?? settings.bankAccount,
      paymentDeadlineDays: paymentDeadlineDays(agreement),
      rulesUrl: settings.rulesUrl,
      clubPhone: settings.contactPhone,
    },
    idempotencyKey: seriesConfirmedKey(series.id),
    linkRentals: settings.publicSlug !== null ? rentals : [],
  })
}

/** The e-mail of one "cancel from date" (REQ-SR03): the dates it cancelled, each free or late. */
export async function sendSeriesCancelledMail(
  container: AwilixContainer,
  scope: FacilitiesScope,
  seriesId: string,
  cancelId: string,
  rentalIds: readonly string[],
): Promise<boolean> {
  const { em, series } = await loadSeries(container, scope, seriesId)
  if (!series?.contactEmail || rentalIds.length === 0) return false
  const rentals = await em.find(
    Rental,
    { ...scope, deletedAt: null, seriesId: series.id, id: { $in: [...rentalIds] } },
    { orderBy: { startsAt: 'asc', id: 'asc' } },
  )
  const dates = rentals.flatMap((row) =>
    row.status === 'cancelled_free' || row.status === 'cancelled_late'
      ? [
          {
            rentalId: row.id,
            startsAt: row.startsAt.toISOString(),
            endsAt: row.endsAt.toISOString(),
            amount: row.amount,
            outcome: row.status === 'cancelled_free' ? ('free' as const) : ('late' as const),
          },
        ]
      : [],
  )
  if (dates.length === 0) return false
  const settings = await clubRequestSettings(container, scope)
  const place = (await findPlaces(container, scope, [series.placeId], em)).get(series.placeId)
  return sendSeriesMail(container, scope, series, requestLocale(series.contactLocale, settings.locale), {
    template: 'facilities.rental_series_cancelled',
    params: {
      seriesId: series.id,
      placeName: place?.name ?? '—',
      timeZone: settings.timeZone,
      clubSlug: settings.publicSlug,
      currency: settings.currency,
      dates,
    },
    idempotencyKey: seriesCancelledKey(series.id, cancelId),
    linkRentals: [],
  })
}
