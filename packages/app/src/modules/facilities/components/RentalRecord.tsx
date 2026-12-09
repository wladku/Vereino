'use client'
// `/backend/facilities/rentals/[id]` — one rental (facilities parity spec REQ-R05, DD-R08, UI row
// `/backend/facilities/rentals/[id]`; #279): the header names the renter, the place, the slot, the status and "to be
// moved"; the sections are Renter and contact (a `CrudForm` that corrects the contact, the purpose and the notes and
// assigns a registered renter to an unregistered one — only the notes once the rental has left its slot), Money (the
// amount, the category, the units, the payment and free-cancellation deadlines, the payee, the charge state) and
// History (how it was taken, rules accepted, e-mail confirmed, the decision's reason; the audit entries open from the
// form's version history). The actions are those of the list (Confirm payment, Cancel, Move, No-show). A stale save opens
// the shared conflict dialog (`CrudForm` optimistic lock), a closed rental answers 409 `rental_closed`. The `phone`
// variant is the attendant's `/club/facility/rentals/[id]` (E11-S08, #282): the same read and actions, the contact,
// purpose and notes only (assigning a register record needs the register, which the attendant cannot read), no version
// history and no "Decide" link (both are the administrator's), and for a rental with a charge its charge state and no
// "Confirm payment": the administrator records the payment (DD-R09). On the administrator's page "Confirm payment" of a
// rental whose charge is unpaid opens that charge on B-22, where the payment is recorded and confirms the rental (#285).
// For the club administrator the form has an "Invoice details" group (season rentals spec REQ-SR06, #1244): the
// renter's billing details, writable in every status (a rental is billed after it ends); never on the phone variant.
// A date of a season series names its series and links to it for everyone who manages rentals (REQ-SR04): the panel's
// series page, or on the phone the attendant's `/club/facility/rentals/series/[id]` (owner decision on #1313). "Make a
// season series" stays in the panel, for the administrator and the attendant alike (the D-029 exception of the spec).
import * as React from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { AccessDeniedMessage, ErrorMessage, LoadingMessage, RecordNotFoundState } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { LookupSelect, type LookupSelectItem } from '@open-mercato/ui/backend/inputs'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { updateCrud } from '@open-mercato/ui/backend/utils/crud'
import { Button } from '@open-mercato/ui/primitives/button'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { BILLING_ADDRESS_MAX_LENGTH, BILLING_NAME_MAX_LENGTH, BILLING_TAX_ID_MAX_LENGTH } from '../lib/billing'
import { CORRECTABLE_RENTAL_STATUSES } from '../lib/rental-record'
import { billingBody, billingDraftOf, useBillingAccess } from './billing-client'
import { UNPAID_EXPIRY_REASON } from '../lib/rentals'
import { RentalBadges } from './RentalsTable'
import { clubSeriesHref, facilityHref } from './club-facility/facility-client'
import { useRentalActions } from './RentalRowActions'
import { formatMoney, formatRentalInstant, formatRentalSlot } from '../lib/display-format'
import { placeLabel, usePlaceOptions, useRentalsManage, type Translate } from './facilities-client'
import {
  RENTALS_HREF,
  RENTALS_KEY,
  RENTALS_URL,
  REQUESTS_HREF,
  chargeAwaitingPayment,
  chargeHref,
  chargeStateVariant,
  payeeLabel,
  rentalActions,
  searchInstitutions,
  searchPersons,
  useRentalTimeZone,
  type RentalCorrection,
  type RentalRow,
} from './rentals-client'
import { StatusTag } from '@vereino/ui'
import { seriesFromRentalHref, seriesHref } from './rental-series-client'

type RentalLoad = { status: 'ok'; rental: RentalRow } | { status: 'not_found' } | { status: 'denied' }

type CorrectionValues = {
  id: string
  updatedAt: string | null
  renterType: '' | 'institution' | 'person'
  renterId: string
  contactName: string
  contactPhone: string
  contactEmail: string
  purpose: string
  notes: string
  billingName: string
  billingAddress: string
  billingTaxId: string
  needsInvoice: boolean
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null
}

/** The `PUT` body of the form values: the renter record only when one was chosen, the billing details when shown. */
function correctionOf(
  values: Partial<CorrectionValues>,
  withContact: boolean,
  withBilling: boolean,
): RentalCorrection | { notes: string | null } {
  const billing = withBilling
    ? billingBody({
        billingName: values.billingName ?? '',
        billingAddress: values.billingAddress ?? '',
        billingTaxId: values.billingTaxId ?? '',
        needsInvoice: values.needsInvoice === true,
      })
    : {}
  if (!withContact) return { notes: text(values.notes), ...billing }
  const renterType = values.renterType
  const renterId = text(values.renterId)
  return {
    ...billing,
    contactName: text(values.contactName),
    contactPhone: text(values.contactPhone),
    contactEmail: text(values.contactEmail),
    purpose: text(values.purpose),
    notes: text(values.notes),
    ...(renterType && renterId ? { renterType, renterId } : {}),
  }
}

/** The search of a registered renter for the type the form names (institutions by default). */
function RenterPicker({
  id,
  value,
  disabled,
  renterType,
  setValue,
  t,
}: {
  id: string
  value: unknown
  disabled?: boolean
  renterType: unknown
  setValue: (value: unknown) => void
  t: Translate
}) {
  const fetchItems = React.useCallback(
    async (query: string): Promise<LookupSelectItem[]> =>
      (renterType === 'person' ? await searchPersons(query) : await searchInstitutions(query)).items,
    [renterType],
  )
  if (renterType !== 'institution' && renterType !== 'person') {
    return <p className="text-muted-foreground text-sm">{t('facilities.rentals.record.renterRecord.none')}</p>
  }
  return (
    <div id={id} data-testid="facilities-rental-record-renter">
      <LookupSelect
        key={renterType}
        value={typeof value === 'string' && value ? value : null}
        disabled={disabled}
        onChange={(next: string | null) => {
          setValue(next ?? '')
        }}
        fetchItems={fetchItems}
        minQuery={0}
        placeholder={t('facilities.rentals.renter.placeholder')}
        searchPlaceholder={t('facilities.rentals.renter.search')}
        emptyLabel={t('facilities.rentals.renter.empty')}
        loadingLabel={t('facilities.common.loading')}
        clearLabel={t('facilities.rentals.renter.clear')}
        selectLabel={t('facilities.rentals.renter.select')}
        selectedLabel={t('facilities.rentals.renter.selected')}
      />
    </div>
  )
}

function billingFields(t: Translate): CrudField[] {
  return [
    {
      id: 'billingName',
      label: t('facilities.billing.fields.name'),
      type: 'text',
      maxLength: BILLING_NAME_MAX_LENGTH,
    },
    {
      id: 'billingAddress',
      label: t('facilities.billing.fields.address'),
      type: 'textarea',
      maxLength: BILLING_ADDRESS_MAX_LENGTH,
    },
    {
      id: 'billingTaxId',
      label: t('facilities.billing.fields.taxId'),
      type: 'text',
      maxLength: BILLING_TAX_ID_MAX_LENGTH,
      description: t('facilities.billing.fields.taxId.help'),
    },
    { id: 'needsInvoice', label: t('facilities.billing.fields.needsInvoice'), type: 'checkbox' },
  ]
}

function useCorrectionForm(t: Translate, withContact: boolean, withRenter: boolean, withBilling: boolean) {
  const renterFields = React.useMemo<CrudField[]>(() => {
    const notes: CrudField = {
      id: 'notes',
      label: t('facilities.rentals.fields.notes'),
      type: 'textarea',
      maxLength: 2000,
    }
    if (!withContact) return [notes]
    return [
      ...(withRenter
        ? ([
            {
              id: 'renterType',
              label: t('facilities.rentals.record.renterRecord.label'),
              type: 'select',
              description: t('facilities.rentals.record.renterRecord.help'),
              options: [
                { value: '', label: t('facilities.rentals.record.renterRecord.keep') },
                { value: 'institution', label: t('facilities.rentals.renterType.institution') },
                { value: 'person', label: t('facilities.rentals.renterType.person') },
              ],
            },
            {
              id: 'renterId',
              label: t('facilities.rentals.record.renterRecord.choose'),
              type: 'custom',
              component: ({ id, value, disabled, values, setValue }) => (
                <RenterPicker
                  id={id}
                  value={value}
                  disabled={disabled}
                  renterType={values?.renterType}
                  setValue={setValue}
                  t={t}
                />
              ),
            },
          ] satisfies CrudField[])
        : []),
      { id: 'contactName', label: t('facilities.rentals.fields.contactName'), type: 'text', maxLength: 200 },
      { id: 'contactPhone', label: t('facilities.rentals.fields.contactPhone'), type: 'text', maxLength: 50 },
      { id: 'contactEmail', label: t('facilities.rentals.fields.contactEmail'), type: 'text', maxLength: 320 },
      { id: 'purpose', label: t('facilities.rentals.fields.purpose'), type: 'text', maxLength: 500 },
      notes,
    ]
  }, [t, withContact, withRenter])
  const invoiceFields = React.useMemo(() => (withBilling ? billingFields(t) : []), [t, withBilling])
  const fields = React.useMemo(() => [...renterFields, ...invoiceFields], [renterFields, invoiceFields])
  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'renter',
        title: t('facilities.rentals.record.sections.renter'),
        column: 1,
        fields: renterFields.map((field) => field.id),
      },
      ...(invoiceFields.length > 0
        ? [
            {
              id: 'billing',
              title: t('facilities.billing.fields.section'),
              description: t('facilities.billing.fields.help'),
              column: 1 as const,
              fields: invoiceFields.map((field) => field.id),
            },
          ]
        : []),
    ],
    [t, renterFields, invoiceFields],
  )
  return { fields, groups }
}

/** One label and value of a read-only section. */
function Fact({ label, children, testId }: { label: string; children: React.ReactNode; testId?: string }) {
  return (
    <div className="flex flex-col gap-1" data-testid={testId}>
      <dt className="text-muted-foreground text-xs">{label}</dt>
      <dd className="text-sm break-words whitespace-pre-wrap">{children}</dd>
    </div>
  )
}

function Section({ title, children, testId }: { title: string; children: React.ReactNode; testId: string }) {
  return (
    <section className="bg-card flex flex-col gap-3 rounded-lg border p-4" aria-label={title} data-testid={testId}>
      <h2 className="text-base font-semibold">{title}</h2>
      <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>
    </section>
  )
}

/** "sob., 12 gru 19:30" in the club zone (#1310). */
function instantLabel(iso: string | null, timeZone: string, locale: string, empty: string): string {
  return formatRentalInstant(iso, timeZone, locale) || empty
}

export function RentalRecord({ id, variant = 'panel' }: { id: string; variant?: 'panel' | 'phone' }) {
  const phone = variant === 'phone'
  const t = useT()
  const locale = useLocale()
  const timeZone = useRentalTimeZone()
  const queryClient = useQueryClient()
  const places = usePlaceOptions()
  const query = useQuery({
    queryKey: [RENTALS_KEY, 'record', id],
    queryFn: async (): Promise<RentalLoad> => {
      const call = await apiCall<{ items?: RentalRow[] }>(`${RENTALS_URL}?id=${encodeURIComponent(id)}`)
      if (call.status === 403) return { status: 'denied' }
      if (!call.ok || !call.result) throw new Error(t('facilities.rentals.record.errors.load'))
      const rental = call.result.items?.at(0)
      return rental ? { status: 'ok', rental } : { status: 'not_found' }
    },
  })
  const refresh = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: [RENTALS_KEY] })
  }, [queryClient])
  const actions = useRentalActions({ places, onDone: refresh })
  // Season series are managed by everyone who manages rentals: the administrator and the attendant (#1313).
  const managesSeries = useRentalsManage()
  const load = query.data
  const rental = load?.status === 'ok' ? load.rental : null
  const withContact = rental ? CORRECTABLE_RENTAL_STATUSES.includes(rental.status) : false
  const withRenter = !phone && withContact && rental?.renterType === 'unregistered'
  const billingAccess = useBillingAccess()
  const withBilling = !phone && billingAccess
  const form = useCorrectionForm(t, withContact, withRenter, withBilling)

  if (query.isLoading) return <LoadingMessage label={t('facilities.rentals.record.loading')} />
  if (query.error) return <ErrorMessage label={t('facilities.rentals.record.errors.load')} />
  if (load?.status === 'denied') return <AccessDeniedMessage label={t('facilities.rentals.record.errors.denied')} />
  if (!rental) {
    return (
      <RecordNotFoundState
        label={t('facilities.rentals.record.errors.notFound')}
        backHref={phone ? facilityHref(null, 'rentals') : RENTALS_HREF}
        backLabel={t('facilities.rentals.record.back')}
      />
    )
  }

  const empty = t('facilities.common.empty')
  const placeName = placeLabel(t, places.names, rental.placeId)
  const awaitsPayment = phone && rental.chargeId !== null
  const available = rentalActions(rental.status).filter((action) => !(awaitsPayment && action === 'confirm'))
  // On the attendant's phone every action is 44 px high (R05.1, #1311; the form's save button via `globals.css`); the
  // panel keeps `sm`.
  const actionClass = phone ? 'min-h-11' : undefined
  return (
    <div className="flex flex-col gap-4" data-testid="facilities-rental-record" data-variant={variant}>
      <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold break-words" data-testid="facilities-rental-record-renter-name">
            {rental.renterDisplayName ?? t('facilities.rentals.record.title')}
          </h1>
          <span className="text-muted-foreground text-sm" data-testid="facilities-rental-record-slot">
            {placeName} · {formatRentalSlot(rental.startsAt, rental.endsAt, timeZone, locale)}
          </span>
          <RentalBadges row={rental} t={t} />
        </div>
        <div className="flex flex-wrap gap-2" data-testid="facilities-rental-record-actions">
          {rental.status === 'pending_approval' && !phone ? (
            <Button asChild size="sm" variant="outline">
              <Link href={REQUESTS_HREF}>{t('facilities.rentals.list.decision')}</Link>
            </Button>
          ) : null}
          {/* Q-SR04: staff turn a one-off request into a season series as the renter asks (#1243). */}
          {!phone && managesSeries && !rental.seriesId ? (
            <Button asChild size="sm" variant="outline">
              <Link href={seriesFromRentalHref(rental.id)} data-testid="facilities-rental-record-make-series">
                {t('facilities.rentalSeries.actions.fromRental')}
              </Link>
            </Button>
          ) : null}
          {available.map((action) => {
            const label =
              action === 'confirm' || action === 'cancel'
                ? t(`facilities.rentals.list.${action}`)
                : t(`facilities.rentals.actions.${action}`)
            const chargeId = action === 'confirm' ? chargeAwaitingPayment(rental) : null
            // A rental with an unpaid charge is confirmed by its payment: the button opens the charge (DD-R09).
            return chargeId ? (
              <Button key={action} asChild size="sm" variant="outline" className={actionClass}>
                <Link href={chargeHref(chargeId)} data-testid={`facilities-rental-record-${action}`}>
                  {label}
                </Link>
              </Button>
            ) : (
              <Button
                key={action}
                type="button"
                size="sm"
                className={actionClass}
                variant={action === 'cancel' || action === 'noShow' ? 'destructive-outline' : 'outline'}
                data-testid={`facilities-rental-record-${action}`}
                onClick={() => {
                  actions.run(rental, action)
                }}
              >
                {label}
              </Button>
            )
          })}
        </div>
      </header>

      {/* REQ-SR04: a date of a season series names its series (#1243). */}
      {rental.seriesId && managesSeries ? (
        <p className="bg-card rounded-lg border p-3 text-sm" data-testid="facilities-rental-record-series">
          {t('facilities.rentalSeries.record.card')}{' '}
          <Link
            className="inline-flex min-h-11 items-center underline sm:min-h-0"
            href={phone ? clubSeriesHref(rental.seriesId) : seriesHref(rental.seriesId)}
            data-testid="facilities-rental-record-series-link"
          >
            {t('facilities.rentalSeries.record.open')}
          </Link>
        </p>
      ) : null}
      {awaitsPayment && rental.status === 'requested' ? (
        <p className="text-muted-foreground text-sm" role="note" data-testid="facilities-rental-record-awaits-payment">
          {t('facilities.facility.rental.awaitsPayment')}
        </p>
      ) : null}
      {/* #286: a live rental without an address gets none of the renter's e-mails or the cancellation link. */}
      {!withContact || rental.contactEmail ? null : (
        <p className="text-muted-foreground text-sm" role="note" data-testid="facilities-rental-record-no-email">
          {t('facilities.rentals.record.noEmail')}
        </p>
      )}
      {withContact ? null : (
        <p className="text-muted-foreground text-sm" role="note" data-testid="facilities-rental-record-closed">
          {t('facilities.rentals.record.closedNotice')}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div className="flex flex-col gap-4">
          {withContact ? null : (
            <Section title={t('facilities.rentals.record.sections.contact')} testId="facilities-rental-record-contact">
              <Fact label={t('facilities.rentals.fields.contactName')}>{rental.contactName ?? empty}</Fact>
              <Fact label={t('facilities.rentals.fields.contactPhone')}>{rental.contactPhone ?? empty}</Fact>
              <Fact label={t('facilities.rentals.fields.contactEmail')}>{rental.contactEmail ?? empty}</Fact>
              <Fact label={t('facilities.rentals.fields.purpose')}>{rental.purpose ?? empty}</Fact>
            </Section>
          )}
          <div className="bg-card rounded-lg border p-4" data-testid="facilities-rental-record-form">
            <CrudForm<CorrectionValues>
              key={rental.updatedAt ?? rental.id}
              embedded
              entityId="facilities:rental"
              fields={form.fields}
              groups={form.groups}
              versionHistory={phone ? undefined : { resourceKind: 'facilities.rental', resourceId: rental.id }}
              initialValues={{
                id: rental.id,
                updatedAt: rental.updatedAt,
                renterType: '',
                renterId: '',
                contactName: rental.contactName ?? '',
                contactPhone: rental.contactPhone ?? '',
                contactEmail: rental.contactEmail ?? '',
                purpose: rental.purpose ?? '',
                notes: rental.notes ?? '',
                ...billingDraftOf(rental),
              }}
              submitLabel={t('facilities.rentals.record.save')}
              onSubmit={async (values) => {
                await updateCrud('facilities/rentals', {
                  id: rental.id,
                  ...correctionOf(values, withContact, withBilling),
                })
                flash(t('facilities.rentals.record.saved'), 'success')
                await refresh()
              }}
            />
          </div>
        </div>
        <div className="flex flex-col gap-4">
          <Section title={t('facilities.rentals.record.sections.money')} testId="facilities-rental-record-money">
            <Fact label={t('facilities.rentals.columns.amount')}>
              {rental.amount === null ? empty : formatMoney(rental.amount, rental.currency, locale)}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.category')}>
              {rental.renterCategory ? t(`facilities.rates.category.${rental.renterCategory}`) : empty}
            </Fact>
            <Fact label={t('facilities.rentals.fields.units')}>
              {t('facilities.rentals.units.label', { units: rental.units, minutes: rental.units * 90 })}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.paymentDeadline')}>
              {instantLabel(rental.paymentDeadline, timeZone, locale, empty)}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.cancellationDeadline')}>
              {instantLabel(rental.cancellationDeadline, timeZone, locale, empty)}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.payee')}>{payeeLabel(t, rental.payee)}</Fact>
            <Fact label={t('facilities.rentals.record.fields.chargeState')} testId="facilities-rental-record-charge">
              <StatusTag status={chargeStateVariant(rental.chargeState)}>
                {t(`facilities.rentals.chargeState.${rental.chargeState}`)}
              </StatusTag>
            </Fact>
          </Section>
          <Section title={t('facilities.rentals.record.sections.history')} testId="facilities-rental-record-history">
            <Fact label={t('facilities.rentals.columns.source')}>
              {rental.requestedVia ? t(`facilities.rentals.requestedVia.${rental.requestedVia}`) : empty}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.regulationsAccepted')}>
              {rental.regulationsAcceptedAt
                ? `${instantLabel(rental.regulationsAcceptedAt, timeZone, locale, empty)}${
                    rental.regulationsAcceptedVia
                      ? ` (${t(`facilities.rentals.requestedVia.${rental.regulationsAcceptedVia}`)})`
                      : ''
                  }`
                : t('facilities.common.no')}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.emailVerified')}>
              {rental.emailVerifiedAt ? instantLabel(rental.emailVerifiedAt, timeZone, locale, empty) : empty}
            </Fact>
            <Fact label={t('facilities.rentals.record.fields.decision')}>
              {rental.decisionReason === UNPAID_EXPIRY_REASON
                ? t('facilities.rentals.record.unpaidAfterDeadline')
                : (rental.decisionReason ?? empty)}
            </Fact>
          </Section>
        </div>
      </div>
      {actions.element}
    </div>
  )
}
