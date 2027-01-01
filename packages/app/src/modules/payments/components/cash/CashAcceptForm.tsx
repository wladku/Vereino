'use client'
// "Accept cash" (UX concept M-15, B-21; payments spec REQ-031; issue #114), the same form in the admin dialog and on the
// phone page: the payer (only payers with something to pay, with their wards and the total due, searchable by name),
// their charges as checkboxes with what remains and the overdue marker (all selected), the amount (the selected sum;
// a lower amount pays the oldest first), the date (today, never later) and "Send the payer an e-mail confirmation"
// (on). After saving, the toast "Received X in cash from … — receipt KP/…" and a fresh form for the next payer.
// One form for every screen (payments parity DD-C03, #292): `payerPersonId` opens it with that payer chosen (B-22) and
// the focus on the amount, `chargeIds` ticks only those charges (a B-32 order row), and `origin` names the screen in
// the audit context. `receiverName` names who receives the cash under the form, before saving (M-15; REQ-C12, #300).
// In the new look on the phone page (new app style spec, phase 3, `coach-cash`; #2164) the payers are option cards,
// the chosen payer a card with the `--primary` border, the charges tick rows on one card, the amounts in the display
// face, and the saved cash a white card with the success band (`DecisionCard` with an outcome, no actions): there is no
// undo (LQ-12). Only `origin="phone"` carries the `refresh:` classes, so the panel dialog keeps its look until phase 4.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { errorMessage, formatMoney, fromGrosz, personName, toGrosz } from '../client-helpers'
import { cashSelection, type CashOrigin } from '../../lib/cash'
import { formatDueDate } from '../../lib/charge-ledger'
import {
  CASH_QUERY_KEY,
  recordCash,
  useCashCharges,
  useCashPayer,
  useCashPayers,
  type CashPayer,
  type CashRecorded,
} from './cash-client'
import {
  clubToday,
  DecisionCard,
  MemberSwitchField,
  StatusTag,
  useClubTimeZone,
  useClubToday,
  useStyleRefresh,
} from '@vereino/ui'

/** The new look's classes of the phone page; the panel dialog (every other origin) gets none. */
const PHONE_CLASS = {
  payerOption:
    'refresh:rounded-card refresh:border-2 refresh:border-border refresh:bg-card refresh:p-4 refresh:gap-1 refresh:min-h-14',
  payerSelected:
    'refresh:rounded-card refresh:border-2 refresh:border-primary refresh:bg-card refresh:p-4 refresh:items-center',
  amount: 'refresh:font-heading refresh:text-lg refresh:font-extrabold',
  charges: 'refresh:gap-0 refresh:overflow-hidden refresh:rounded-card refresh:border refresh:bg-card',
  charge: 'refresh:rounded-none refresh:border-0 refresh:border-b refresh:last:border-b-0 refresh:p-4',
  confirm: 'refresh:h-auto refresh:min-h-14 refresh:w-full refresh:text-lg refresh:whitespace-normal',
} as const

function phoneClass(phone: boolean, key: keyof typeof PHONE_CLASS): string {
  return phone ? ` ${PHONE_CLASS[key]}` : ''
}

function wardsLabel(payer: CashPayer): string {
  return payer.wards.map((ward) => personName(ward)).join(', ')
}

export function CashAcceptForm({
  origin,
  payerPersonId,
  chargeIds,
  focusOnOpen = false,
  formRef,
  receiverName,
  onDone,
  onCancel,
}: {
  origin: CashOrigin
  /** Opens the form with this payer chosen, when they have something to pay. */
  payerPersonId?: string
  /** Ticks only these of the chosen payer's charges. */
  chargeIds?: readonly string[]
  /** Moves the focus to the payer search, or to the amount once a chosen payer loads (the dialog, not the phone). */
  focusOnOpen?: boolean
  /** The form element, so the dialog can submit it on Ctrl/Cmd+Enter. */
  formRef?: React.Ref<HTMLFormElement>
  /** The signed-in collector, shown as "Received by: {name}" under the form. */
  receiverName?: string
  onDone?: (recorded: CashRecorded) => void | Promise<void>
  onCancel?: () => void
}) {
  const t = useT()
  const locale = useLocale()
  const timeZone = useClubTimeZone()
  const today = useClubToday()
  const queryClient = useQueryClient()
  const phone = origin === 'phone'
  const refreshed = useStyleRefresh()
  // The last saved cash, shown as the confirmation card on the phone page in the new look until the next payer.
  const [saved, setSaved] = React.useState<string | null>(null)
  const ids = {
    search: React.useId(),
    amount: React.useId(),
    date: React.useId(),
    problem: React.useId(),
    charges: React.useId(),
  }
  const searchRef = React.useRef<HTMLInputElement>(null)
  const amountRef = React.useRef<HTMLInputElement>(null)
  const [search, setSearch] = React.useState('')
  // The opening screen's payer holds until the collector changes the payer or the cash is saved.
  const [preset, setPreset] = React.useState(Boolean(payerPersonId))
  const presetPayer = useCashPayer(preset && payerPersonId ? payerPersonId : null)
  const [chosen, setChosen] = React.useState<CashPayer | null>(null)
  const payer = chosen ?? (preset ? (presetPayer.data ?? null) : null)
  const presetLoading = preset && presetPayer.isLoading
  // The payer's charges arrive selected (or only the screen's ones): the state holds the ones the collector flipped.
  // The amount follows the selection until the collector types one (null = the selected sum).
  const [toggled, setToggled] = React.useState<string[]>([])
  const [typedAmount, setTypedAmount] = React.useState<string | null>(null)
  const [paidOn, setPaidOn] = React.useState(today)
  const [notify, setNotify] = React.useState(true)
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [invalid, setInvalid] = React.useState<'amount' | 'date' | 'charges' | null>(null)

  const payers = useCashPayers(search, payer === null && !presetLoading)
  const charges = useCashCharges(payer?.payerPersonId ?? null)
  const items = React.useMemo(() => charges.data?.items ?? [], [charges.data])
  const only = preset && chosen === null && chargeIds ? chargeIds : null

  const selected = React.useMemo(
    () =>
      cashSelection(
        items.map((item) => item.id),
        only,
        toggled,
      ),
    [items, only, toggled],
  )
  const selectedSum = React.useMemo(
    () => items.filter((item) => selected.includes(item.id)).reduce((sum, item) => sum + item.remaining, 0),
    [items, selected],
  )
  const amount = typedAmount ?? (selectedSum > 0 ? fromGrosz(selectedSum) : '')

  const payerId = payer?.payerPersonId ?? null
  React.useEffect(() => {
    if (!focusOnOpen || presetLoading) return
    if (payerId === null) searchRef.current?.focus()
    else if (preset && chosen === null) amountRef.current?.focus()
  }, [focusOnOpen, presetLoading, payerId, preset, chosen])

  const reset = () => {
    setChosen(null)
    setPreset(false)
    setToggled([])
    setTypedAmount(null)
    setPaidOn(clubToday(new Date(), timeZone))
    setNotify(true)
    setProblem(null)
    setInvalid(null)
  }

  const submit = async () => {
    if (!payer || pending) return
    if (selected.length === 0) {
      setInvalid('charges')
      setProblem(t('payments.cash.chargesRequired'))
      return
    }
    const grosz = toGrosz(amount)
    if (grosz === null || grosz <= 0) {
      setInvalid('amount')
      setProblem(t('payments.ledger.record.amountInvalid'))
      return
    }
    if (!paidOn) {
      setInvalid('date')
      setProblem(t('payments.ledger.record.dateRequired'))
      return
    }
    setPending(true)
    setProblem(null)
    setInvalid(null)
    setSaved(null)
    try {
      const recorded = await recordCash(
        { payerPersonId: payer.payerPersonId, chargeIds: selected, amount: grosz, paidOn, notify, origin },
        t('payments.cash.error'),
      )
      const done = t('payments.cash.done', {
        amount: formatMoney(recorded.amount, locale),
        payer: personName(payer),
        receipt: recorded.receiptNumber,
      })
      flash(done, 'success')
      reset()
      setSaved(done)
      await queryClient.invalidateQueries({ queryKey: [CASH_QUERY_KEY] })
      await onDone?.(recorded)
    } catch (error: unknown) {
      setProblem(errorMessage(error, t('payments.cash.error')))
      await queryClient.invalidateQueries({ queryKey: [CASH_QUERY_KEY, 'charges'] })
    } finally {
      setPending(false)
    }
  }

  if (presetLoading) {
    return (
      <p className="text-muted-foreground text-sm" role="status" data-testid="cash-payer-loading">
        {t('payments.cash.loading')}
      </p>
    )
  }

  if (!payer) {
    const list = payers.data?.items ?? []
    return (
      <div className="flex flex-col gap-3" data-testid="cash-payer-step">
        {phone && refreshed && saved ? (
          <DecisionCard
            id={`${ids.search}-saved`}
            title={saved}
            outcome={{ kind: 'success', label: t('payments.cash.doneBand') }}
            data-testid="cash-saved"
          />
        ) : null}
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.search}>{t('payments.cash.payer')}</Label>
          <Input
            ref={searchRef}
            id={ids.search}
            type="search"
            data-testid="cash-payer-search"
            placeholder={t('payments.cash.payerSearch')}
            value={search}
            onChange={(event) => {
              setSearch(event.target.value)
            }}
          />
        </div>
        {payers.isLoading ? (
          <p className="text-muted-foreground text-sm" role="status">
            {t('payments.cash.loading')}
          </p>
        ) : payers.error ? (
          <p className="text-destructive text-sm" role="alert">
            {errorMessage(payers.error, t('payments.cash.errors.payers'))}
          </p>
        ) : list.length === 0 ? (
          <p className="text-muted-foreground text-sm" data-testid="cash-payers-empty">
            {t('payments.cash.payersEmpty')}
          </p>
        ) : (
          <ul className="flex flex-col gap-2" aria-label={t('payments.cash.payer')} data-testid="cash-payer-options">
            {list.map((item) => (
              <li key={item.payerPersonId}>
                <button
                  type="button"
                  data-testid="cash-payer-option"
                  className={`hover:bg-muted focus-visible:focus-indicator flex min-h-11 w-full flex-col items-start gap-0.5 rounded-md border p-3 text-left${phoneClass(phone, 'payerOption')}`}
                  onClick={() => {
                    setSaved(null)
                    setChosen(item)
                    setToggled([])
                    setProblem(null)
                  }}
                >
                  <span className="flex w-full flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium">{personName(item)}</span>
                    <span className={`text-sm font-semibold${phoneClass(phone, 'amount')}`}>
                      {formatMoney(item.totalDue, locale)}
                    </span>
                  </span>
                  {item.wards.length > 0 ? (
                    <span className="text-muted-foreground text-sm">
                      {t('payments.cash.wards', { wards: wardsLabel(item) })}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
        {onCancel ? (
          <div className="flex justify-end">
            <Button type="button" variant="outline" className="min-h-11" onClick={onCancel}>
              {t('payments.common.back')}
            </Button>
          </div>
        ) : null}
      </div>
    )
  }

  return (
    <form
      ref={formRef}
      className="flex flex-col gap-4"
      data-testid="cash-form"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <div
        className={`flex flex-wrap items-start justify-between gap-2${phoneClass(phone, 'payerSelected')}`}
        data-testid="cash-payer-card"
      >
        <div className="refresh:min-w-0 refresh:flex-1 flex flex-col">
          <span className="text-muted-foreground text-sm">{t('payments.cash.payer')}</span>
          <span className="font-medium" data-testid="cash-payer-selected">
            {personName(payer)}
          </span>
          {payer.wards.length > 0 ? (
            <span className="text-muted-foreground text-sm">
              {t('payments.cash.wards', { wards: wardsLabel(payer) })}
            </span>
          ) : null}
        </div>
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          disabled={pending}
          data-testid="cash-payer-change"
          onClick={reset}
        >
          {t('payments.cash.changePayer')}
        </Button>
      </div>

      <fieldset className="flex flex-col gap-2" aria-describedby={invalid === 'charges' ? ids.problem : undefined}>
        <legend className={`mb-2 text-sm font-medium${phone ? 'refresh:text-base refresh:font-bold' : ''}`}>
          {t('payments.cash.charges')}
        </legend>
        {charges.isLoading ? (
          <p className="text-muted-foreground text-sm" role="status">
            {t('payments.cash.loading')}
          </p>
        ) : charges.error ? (
          <p className="text-destructive text-sm" role="alert">
            {errorMessage(charges.error, t('payments.cash.errors.charges'))}
          </p>
        ) : items.length === 0 ? (
          <p className="text-muted-foreground text-sm">{t('payments.cash.chargesEmpty')}</p>
        ) : (
          <div className={`flex flex-col gap-2${phoneClass(phone, 'charges')}`}>
            {items.map((item) => {
              const id = `${ids.charges}-${item.id}`
              return (
                <div
                  key={item.id}
                  className={`flex min-h-11 items-start gap-3 rounded-md border p-3${phoneClass(phone, 'charge')}`}
                  data-testid="cash-charge"
                >
                  <Checkbox
                    id={id}
                    className="mt-0.5"
                    checked={selected.includes(item.id)}
                    disabled={pending}
                    onCheckedChange={() => {
                      setToggled((current) =>
                        current.includes(item.id)
                          ? current.filter((chargeId) => chargeId !== item.id)
                          : [...current, item.id],
                      )
                      setTypedAmount(null)
                    }}
                  />
                  <Label htmlFor={id} className="flex flex-1 flex-col gap-1 font-normal">
                    <span className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-medium">{item.description}</span>
                      <span className={`font-semibold${phoneClass(phone, 'amount')}`}>
                        {formatMoney(item.remaining, locale)}
                      </span>
                    </span>
                    <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
                      {item.person ? <span>{personName(item.person)}</span> : null}
                      <span>{t('payments.ledger.dueOn', { date: formatDueDate(item.dueDate, locale) })}</span>
                      {item.remaining < item.amountDue ? (
                        <span>{t('payments.cash.ofAmount', { amount: formatMoney(item.amountDue, locale) })}</span>
                      ) : null}
                      {item.overdue ? <StatusTag status="error">{t('payments.charges.overdue')}</StatusTag> : null}
                    </span>
                  </Label>
                </div>
              )
            })}
          </div>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.amount}>{t('payments.ledger.record.amount')}</Label>
          <Input
            ref={amountRef}
            id={ids.amount}
            inputMode="decimal"
            data-testid="cash-amount"
            required
            aria-required
            aria-invalid={invalid === 'amount' ? true : undefined}
            aria-describedby={problem ? ids.problem : undefined}
            value={amount}
            disabled={pending}
            onChange={(event) => {
              setTypedAmount(event.target.value)
            }}
          />
          <span className="text-muted-foreground text-xs">
            {t('payments.cash.amountHelp', { total: formatMoney(selectedSum, locale) })}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.date}>{t('payments.ledger.record.date')}</Label>
          <Input
            id={ids.date}
            type="date"
            data-testid="cash-date"
            required
            aria-required
            aria-invalid={invalid === 'date' ? true : undefined}
            max={clubToday(new Date(), timeZone)}
            value={paidOn}
            disabled={pending}
            onChange={(event) => {
              setPaidOn(event.target.value)
            }}
          />
        </div>
      </div>

      <MemberSwitchField
        id={`${ids.amount}-notify`}
        label={t('payments.cash.notify')}
        checked={notify}
        disabled={pending}
        onCheckedChange={(checked) => {
          setNotify(checked)
        }}
      />

      {receiverName ? (
        <p className="text-muted-foreground text-sm" data-testid="cash-taken-by">
          {t('payments.cash.takenBy', { name: receiverName })}
        </p>
      ) : null}

      {problem ? (
        <p id={ids.problem} className="text-destructive text-sm" role="alert" data-testid="cash-problem">
          {problem}
        </p>
      ) : null}

      <div className="flex flex-wrap justify-end gap-2">
        {onCancel ? (
          <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onCancel}>
            {t('payments.common.back')}
          </Button>
        ) : null}
        <Button
          type="submit"
          className={`min-h-11${phoneClass(phone, 'confirm')}`}
          data-testid="cash-confirm"
          disabled={pending || items.length === 0}
        >
          {pending ? t('payments.cash.pending') : t('payments.cash.confirm', { amount: amount || '0' })}
        </Button>
      </div>
    </form>
  )
}
