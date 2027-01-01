'use client'
// `/club/coach/payments` — M-18 "My groups' payments" on a phone (UX concept M-18, flow F-14; payments spec REQ-033,
// DD-31, DD-32; issue #117 E07-S10): "Cash with you" with the receipts, the group chips with the number of people to
// pay, the Everyone / To pay filter, the group card, per child the group fees and kit orders (amount, due date, status,
// never the discount reason) with "Accept cash" (several charges at once), "Send reminder" (overdue) and "Hand over
// kit" (after the delivery; an unpaid kit after a warning), and the group's campaigns with "Remind guardians" and the
// text for the group chat. A child without a payer is shown without cash: a matter for the treasurer.
// REQ-C12 (#300): the URL holds the group and the filter (`?group=&due=1`, the Today tile's link), the chips scroll and
// mark a group that is not the caller's own with "(section)", the group card states the club's coach mode, a handed
// over kit shows when, and a group outside the caller's groups shows the 403 state without charges.
// D-042 (#791): "Hand over cash" under "Cash with you" sends a pending handover the treasurer confirms.
// #1800: after "Accept cash" the child's card is highlighted, kept in view and announced in a live region; a partly
// paid charge says "paid X of Y · Z left".
// New app style (spec phase 3, `coach-cash` / M-18; #2164), in `refresh:` classes only, so the old look is unchanged:
// the title in the display face, "Cash with you", the group card, each child and each campaign on a white card, the
// group and filter chips as pills (selected = `--primary`), the amounts in the display face, the cash form's charges
// as tick rows on one card and a full-width confirm button. No undo after the cash (LQ-12).
import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQueryClient } from '@tanstack/react-query'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { Alert } from '@open-mercato/ui/primitives/alert'
import { Button } from '@open-mercato/ui/primitives/button'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { errorMessage, fromGrosz, personName, pluralFormOf, toGrosz, type Translate } from '../../client-helpers'
import { formatDueDate, formatLongDate, formatZloty } from '../../../lib/charge-ledger'
import {
  chargeBadgeShown,
  coachChargeBadge,
  coachChildBadge,
  coachPaymentsHref,
  readCoachPaymentsUrl,
  reminderReachability,
  type CoachBadge,
  type CoachPaymentsUrlState,
} from '../../../lib/group-charges'
import { PaymentsClubFrame } from '../PaymentsClubFrame'
import { CashHandoverSection } from './CashHandoverSection'
import {
  COACH_PAYMENTS_QUERY_KEY,
  GroupChargesLoadError,
  collectCash,
  handOverKit,
  remindCampaign,
  remindPayers,
  useGroupCharges,
  type CoachCampaign,
  type CoachCharge,
  type CoachChild,
  type GroupChargesView,
} from './coach-client'
import {
  clubToday,
  MemberSkeleton,
  MemberSwitchField,
  Notice,
  StatusTag,
  useClubTimeZone,
  useClubToday,
  useClubVocabularyT,
} from '@vereino/ui'

const BADGES: Record<CoachBadge, { status: 'error' | 'success' | 'warning' | 'neutral'; key: string }> = {
  overdue: { status: 'error', key: 'payments.charges.overdue' },
  paid: { status: 'success', key: 'payments.charges.status.paid' },
  partially_paid: { status: 'neutral', key: 'payments.charges.status.partially_paid' },
  open: { status: 'neutral', key: 'payments.charges.status.open' },
}

/** The new look's white card (`refresh:` only). */
const CARD_CLASS = 'refresh:rounded-card refresh:bg-card refresh:p-5'
/** An amount in the display face (`refresh:` only). */
const AMOUNT_CLASS = 'refresh:font-heading refresh:text-lg refresh:font-extrabold'
/** A chip of the group and filter rows: a pill in the new look. */
const CHIP_CLASS = 'refresh:rounded-full refresh:px-4'

/** A charge line's badge, unless its child card already shows the same one (#1466). */
function statusBadge(charge: CoachCharge, childBadge: CoachBadge | null, t: Translate) {
  const badge = coachChargeBadge(charge)
  if (!chargeBadgeShown(badge, childBadge)) return null
  return <StatusTag status={BADGES[badge].status}>{t(BADGES[badge].key)}</StatusTag>
}

function useRefresh() {
  const queryClient = useQueryClient()
  return () => queryClient.invalidateQueries({ queryKey: [COACH_PAYMENTS_QUERY_KEY] })
}

function CashWithYou({ cash, t }: { cash: GroupChargesView['cash']; t: Translate }) {
  const [open, setOpen] = React.useState(false)
  const listId = React.useId()
  return (
    <section
      className={`flex flex-col gap-2 rounded-md border p-4 ${CARD_CLASS}`}
      data-testid="coach-cash"
      aria-label={t('payments.coach.cash.title')}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="refresh:font-heading refresh:text-lg refresh:font-extrabold font-medium">
          {t('payments.coach.cash.summary', {
            amount: formatZloty(cash.total),
            count: cash.paymentCount,
          })}
        </p>
        {cash.items.length > 0 ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-expanded={open}
            aria-controls={listId}
            onClick={() => {
              setOpen((value) => !value)
            }}
          >
            {open ? t('payments.coach.cash.hide') : t('payments.coach.cash.show')}
          </Button>
        ) : null}
      </div>
      <p className="text-muted-foreground text-sm">{t('payments.coach.cash.help')}</p>
      {open ? (
        <ul id={listId} className="flex flex-col gap-1 text-sm">
          {cash.items.map((item) => (
            <li
              key={item.receiptNumber}
              className="refresh:border-b refresh:py-2 refresh:last:border-b-0 flex flex-wrap justify-between gap-2"
              data-testid="coach-cash-receipt"
            >
              <span>
                {item.receiptNumber}
                {item.payer ? ` · ${personName(item.payer)}` : ''}
              </span>
              <span className="font-semibold">{formatZloty(item.amount)}</span>
            </li>
          ))}
        </ul>
      ) : null}
      {/* #2094 (P41): a coach cannot reverse a receipt (owner decision 2026-12-28); the treasurer can. */}
      {open ? (
        <p className="text-muted-foreground text-sm" data-testid="coach-cash-wrong-help">
          {t('payments.coach.cash.wrongHelp')}
        </p>
      ) : null}
    </section>
  )
}

function CashForm({
  child,
  groupId,
  onDone,
  onCancel,
}: {
  child: CoachChild
  groupId: string
  onDone: () => Promise<void>
  onCancel: () => void
}) {
  const t = useClubVocabularyT(useT(), apiCall)
  const timeZone = useClubTimeZone()
  const today = useClubToday()
  const ids = { amount: React.useId(), date: React.useId(), problem: React.useId(), charges: React.useId() }
  const collectible = child.charges.filter((charge) => charge.collectible)
  const [selected, setSelected] = React.useState<string[]>(() => collectible.map((charge) => charge.id))
  const [typedAmount, setTypedAmount] = React.useState<string | null>(null)
  const [paidOn, setPaidOn] = React.useState(today)
  const [notify, setNotify] = React.useState(true)
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const selectedSum = collectible
    .filter((charge) => selected.includes(charge.id))
    .reduce((sum, charge) => sum + charge.remaining, 0)
  const amount = typedAmount ?? (selectedSum > 0 ? fromGrosz(selectedSum) : '')

  const submit = async () => {
    if (selected.length === 0) {
      setProblem(t('payments.cash.chargesRequired'))
      return
    }
    const grosz = toGrosz(amount)
    if (grosz === null || grosz <= 0) {
      setProblem(t('payments.ledger.record.amountInvalid'))
      return
    }
    setPending(true)
    setProblem(null)
    try {
      const recorded = await collectCash(
        { groupId, participantPersonId: child.personId, chargeIds: selected, amount: grosz, paidOn, notify },
        t('payments.cash.error'),
      )
      // #2094 (P41): the success text names who reverses a wrong receipt.
      flash(
        `${t('payments.coach.cash.done', {
          amount: formatZloty(recorded.amount),
          child: personName(child),
          receipt: recorded.receiptNumber,
        })}. ${t('payments.coach.cash.wrongReceipt', { receipt: recorded.receiptNumber })}`,
        'success',
      )
      await onDone()
    } catch (error: unknown) {
      setProblem(errorMessage(error, t('payments.cash.error')))
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      className="refresh:rounded-card refresh:bg-card refresh:p-4 flex flex-col gap-3 rounded-md border p-3"
      data-testid="coach-cash-form"
      onSubmit={(event) => {
        event.preventDefault()
        void submit()
      }}
    >
      <fieldset className="refresh:gap-0 flex flex-col gap-2">
        <legend className="refresh:text-base refresh:font-bold mb-1 text-sm font-medium">
          {t('payments.cash.charges')}
        </legend>
        {collectible.map((charge) => {
          const id = `${ids.charges}-${charge.id}`
          return (
            <div
              key={charge.id}
              className="refresh:border-b refresh:py-3 refresh:last-of-type:border-b-0 flex min-h-11 items-start gap-3"
              data-testid="coach-cash-charge"
            >
              <Checkbox
                id={id}
                className="mt-0.5"
                checked={selected.includes(charge.id)}
                disabled={pending}
                onCheckedChange={(value) => {
                  setSelected((current) =>
                    value === true ? [...current, charge.id] : current.filter((chargeId) => chargeId !== charge.id),
                  )
                  setTypedAmount(null)
                }}
              />
              <Label htmlFor={id} className="flex flex-1 flex-wrap justify-between gap-2 font-normal">
                <span>{charge.description}</span>
                <span className={`font-semibold ${AMOUNT_CLASS}`}>{formatZloty(charge.remaining)}</span>
              </Label>
            </div>
          )
        })}
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.amount}>{t('payments.ledger.record.amount')}</Label>
          <Input
            id={ids.amount}
            inputMode="decimal"
            data-testid="coach-cash-amount"
            required
            aria-describedby={problem ? ids.problem : undefined}
            value={amount}
            disabled={pending}
            onChange={(event) => {
              setTypedAmount(event.target.value)
            }}
          />
          <span className="text-muted-foreground text-xs">
            {t('payments.cash.amountHelp', { total: formatZloty(selectedSum) })}
          </span>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor={ids.date}>{t('payments.ledger.record.date')}</Label>
          <Input
            id={ids.date}
            type="date"
            required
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
        label={t('payments.coach.cash.notify')}
        checked={notify}
        disabled={pending}
        onCheckedChange={setNotify}
      />
      {problem ? (
        <p id={ids.problem} className="text-destructive text-sm" role="alert" data-testid="coach-cash-problem">
          {problem}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" className="min-h-11" disabled={pending} onClick={onCancel}>
          {t('payments.common.back')}
        </Button>
        <Button
          type="submit"
          className="refresh:h-auto refresh:min-h-14 refresh:w-full refresh:text-lg refresh:whitespace-normal min-h-11"
          data-testid="coach-cash-confirm"
          disabled={pending}
        >
          {pending ? t('payments.cash.pending') : t('payments.cash.confirm', { amount: amount || '0' })}
        </Button>
      </div>
    </form>
  )
}

function ChargeRow({
  charge,
  childBadge,
  groupId,
  t,
  locale,
}: {
  charge: CoachCharge
  childBadge: CoachBadge | null
  groupId: string
  t: Translate
  locale: string
}) {
  const refresh = useRefresh()
  const timeZone = useClubTimeZone()
  const [warning, setWarning] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const order = charge.order
  const handOver = async (confirmUnpaid: boolean) => {
    if (!order) return
    if (charge.remaining > 0 && !confirmUnpaid) {
      setWarning(true)
      return
    }
    setPending(true)
    try {
      await handOverKit(order.id, { groupId, confirmUnpaid }, t('payments.coach.handOver.error'))
      flash(t('payments.coach.handOver.done'), 'success')
      setWarning(false)
      await refresh()
    } catch (error: unknown) {
      flash(errorMessage(error, t('payments.coach.handOver.error')), 'error')
    } finally {
      setPending(false)
    }
  }
  return (
    <li
      className="flex flex-col gap-1 border-t pt-2 first:border-t-0 first:pt-0"
      data-testid="coach-charge"
      data-kind={charge.kind}
    >
      <span className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-medium">{charge.description}</span>
        <span className={`font-semibold ${AMOUNT_CLASS}`}>
          {formatZloty(charge.remaining > 0 ? charge.remaining : charge.amountDue)}
        </span>
      </span>
      <span className="text-muted-foreground flex flex-wrap items-center gap-2 text-sm">
        <span>{t('payments.ledger.dueOn', { date: formatDueDate(charge.dueDate, locale) })}</span>
        {statusBadge(charge, childBadge, t)}
        {charge.kind === 'fee' && !charge.collectible && charge.remaining > 0 && charge.payerPersonId ? (
          <span data-testid="coach-charge-view-only">{t('payments.coach.viewOnly')}</span>
        ) : null}
      </span>
      {charge.paid > 0 && charge.remaining > 0 ? (
        // A partly paid charge says what was paid, not only the remainder (#1800).
        <span className="text-muted-foreground text-sm" data-testid="coach-charge-partly-paid">
          {t('payments.coach.chargePartlyPaid', {
            paid: formatZloty(charge.paid),
            total: formatZloty(charge.amountDue),
            remaining: formatZloty(charge.remaining),
          })}
        </span>
      ) : null}
      {order && order.lines.length > 0 ? (
        <span className="text-muted-foreground text-sm">{order.lines.join(', ')}</span>
      ) : null}
      {order?.handedOverAt ? (
        <span data-testid="coach-kit-handed-over">
          <StatusTag status="success">
            {t('payments.coach.handOver.handedOverAt', {
              at: new Intl.DateTimeFormat(locale, {
                dateStyle: 'short',
                timeStyle: 'short',
                timeZone: timeZone ?? undefined,
              }).format(new Date(order.handedOverAt)),
            })}
          </StatusTag>
        </span>
      ) : null}
      {order?.canHandOver ? (
        <div className="flex flex-col gap-2">
          {warning ? (
            <Notice data-testid="coach-hand-over-warning">
              <div className="flex flex-col gap-2">
                <p>{t('payments.coach.handOver.unpaidWarning', { amount: formatZloty(charge.remaining) })}</p>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11"
                    disabled={pending}
                    onClick={() => {
                      setWarning(false)
                    }}
                  >
                    {t('payments.common.back')}
                  </Button>
                  <Button
                    type="button"
                    className="min-h-11"
                    disabled={pending}
                    data-testid="coach-hand-over-confirm"
                    onClick={() => void handOver(true)}
                  >
                    {t('payments.coach.handOver.anyway')}
                  </Button>
                </div>
              </div>
            </Notice>
          ) : (
            <div>
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={pending}
                data-testid="coach-hand-over"
                onClick={() => void handOver(false)}
              >
                {t('payments.coach.handOver.action')}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </li>
  )
}

/** How long the child's card stays highlighted after the coach accepted cash (#1800). */
const CASH_HIGHLIGHT_MS = 6000

function ChildCard({
  child,
  groupId,
  highlighted,
  onCashRecorded,
  t,
  locale,
}: {
  child: CoachChild
  groupId: string
  highlighted: boolean
  onCashRecorded: (child: CoachChild, groupId: string) => void
  t: Translate
  locale: string
}) {
  const refresh = useRefresh()
  const [accepting, setAccepting] = React.useState(false)
  const [reminding, setReminding] = React.useState(false)
  const cardRef = React.useRef<HTMLLIElement>(null)
  const headingRef = React.useRef<HTMLHeadingElement>(null)
  // After cash the form closes, so its button loses the focus: the card keeps it and stays in view (#1800).
  React.useEffect(() => {
    if (!highlighted) return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    headingRef.current?.focus({ preventScroll: true })
    cardRef.current?.scrollIntoView?.({ block: 'nearest', behavior: reduced ? 'auto' : 'smooth' })
  }, [highlighted])
  const canCollect = child.charges.some((charge) => charge.collectible)
  // "Send reminder" goes by e-mail and in the app; payers with neither are named before it is sent (#1799).
  const reachability = reminderReachability(child.charges, child.unreachablePayerIds)
  const canRemind = reachability !== 'none'
  const unreachableNames = child.unreachablePayerIds.flatMap((id) => {
    const payer = child.charges.find((charge) => charge.payerPersonId === id)?.payer
    return payer ? [personName(payer)] : []
  })
  const reachHintId = `coach-remind-hint-${child.personId}`
  const remind = async () => {
    setReminding(true)
    try {
      const result = await remindPayers(
        { groupId, participantPersonId: child.personId },
        t('payments.coach.remind.error'),
      )
      const parts = [
        result.sent > 0 ? t('payments.coach.remind.sent', { count: result.sent }) : t('payments.coach.remind.nobody'),
        result.withoutEmail > 0 ? t('payments.coach.remind.inAppOnly', { count: result.withoutEmail }) : null,
        result.unreachable > 0 ? t('payments.coach.remind.unreachable', { count: result.unreachable }) : null,
      ]
      flash(
        parts.filter((part): part is string => part !== null).join(' '),
        result.sent > 0 && result.unreachable === 0 ? 'success' : 'warning',
      )
    } catch (error: unknown) {
      flash(errorMessage(error, t('payments.coach.remind.error')), 'error')
    } finally {
      setReminding(false)
    }
  }
  return (
    <li
      ref={cardRef}
      className={`flex scroll-mt-28 scroll-mb-24 flex-col gap-3 rounded-md border p-4 motion-safe:transition-colors ${CARD_CLASS} ${
        highlighted ? 'border-primary bg-primary/5 ring-primary ring-2' : ''
      }`}
      data-testid="coach-child"
      data-person-id={child.personId}
      data-highlighted={highlighted ? 'true' : undefined}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3
          ref={headingRef}
          tabIndex={-1}
          className="refresh:font-heading refresh:text-lg refresh:font-extrabold font-semibold focus:outline-none"
        >
          {personName(child)}
        </h3>
        <span className="flex items-center gap-2">
          {child.due > 0 ? (
            <span className={`font-semibold ${AMOUNT_CLASS}`}>{formatZloty(child.due)}</span>
          ) : (
            <StatusTag status="success">{t('payments.coach.paid')}</StatusTag>
          )}
          {child.overdue ? <StatusTag status="error">{t('payments.charges.overdue')}</StatusTag> : null}
        </span>
      </div>
      {child.payerMissing ? (
        <p className="text-muted-foreground text-sm" data-testid="coach-payer-missing">
          {t('payments.coach.payerMissing')}
        </p>
      ) : null}
      <ul className="flex flex-col gap-2">
        {child.charges.map((charge) => (
          <ChargeRow
            key={charge.id}
            charge={charge}
            childBadge={coachChildBadge(child)}
            groupId={groupId}
            t={t}
            locale={locale}
          />
        ))}
      </ul>
      {accepting ? (
        <CashForm
          child={child}
          groupId={groupId}
          onCancel={() => {
            setAccepting(false)
          }}
          onDone={async () => {
            setAccepting(false)
            await refresh()
            onCashRecorded(child, groupId)
          }}
        />
      ) : canCollect || canRemind ? (
        <div className="flex flex-col gap-2">
          {reachability === 'some' || reachability === 'nobody' ? (
            <p className="text-muted-foreground text-sm" id={reachHintId} data-testid="coach-remind-unreachable">
              {reachability === 'nobody'
                ? t('payments.coach.remind.hintNobody', { names: unreachableNames.join(', ') })
                : t('payments.coach.remind.hintSome', { names: unreachableNames.join(', ') })}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            {canCollect ? (
              <Button
                type="button"
                className="min-h-11"
                data-testid="coach-accept-cash"
                onClick={() => {
                  setAccepting(true)
                }}
              >
                {t('payments.coach.acceptCash')}
              </Button>
            ) : null}
            {canRemind ? (
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={reminding || reachability === 'nobody'}
                aria-describedby={reachability === 'some' || reachability === 'nobody' ? reachHintId : undefined}
                data-testid="coach-remind"
                onClick={() => void remind()}
              >
                {t('payments.coach.remind.action')}
              </Button>
            ) : null}
          </div>
        </div>
      ) : null}
    </li>
  )
}

function CampaignCard({
  campaign,
  groupId,
  t,
  locale,
}: {
  campaign: CoachCampaign
  groupId: string
  t: Translate
  locale: string
}) {
  const [showText, setShowText] = React.useState(false)
  const [pending, setPending] = React.useState(false)
  const textId = React.useId()
  const remind = async () => {
    setPending(true)
    try {
      const result = await remindCampaign(campaign.id, groupId, t('payments.coach.campaigns.remindError'))
      flash(t('payments.coach.campaigns.reminded', { count: result.recipients }), 'success')
    } catch (error: unknown) {
      flash(errorMessage(error, t('payments.coach.campaigns.remindError')), 'error')
    } finally {
      setPending(false)
    }
  }
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(campaign.shareText)
      flash(t('payments.orders.share.copied'), 'success')
    } catch {
      flash(t('payments.orders.share.copyFailed'), 'error')
    }
  }
  const collecting = campaign.status === 'open'
  return (
    <li className={`flex flex-col gap-2 rounded-md border p-4 ${CARD_CLASS}`} data-testid="coach-campaign">
      <div className="flex flex-col">
        <span className="font-medium">{campaign.name}</span>
        <span className="text-muted-foreground text-sm" data-testid="coach-campaign-state">
          {collecting
            ? t(`payments.coach.campaigns.progress.${pluralFormOf(campaign.children, locale)}`, {
                date: formatLongDate(campaign.closesOn, locale),
                ordered: campaign.ordered,
                total: campaign.children,
              })
            : t(`payments.orders.stage.${campaign.status}`, campaign.status)}
        </span>
      </div>
      {collecting ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            disabled={pending || campaign.missing === 0}
            data-testid="coach-campaign-remind"
            onClick={() => void remind()}
          >
            {t('payments.coach.campaigns.remind')}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="min-h-11"
            aria-expanded={showText}
            aria-controls={textId}
            data-testid="coach-campaign-share"
            onClick={() => {
              setShowText((value) => !value)
            }}
          >
            {t('payments.coach.campaigns.shareText')}
          </Button>
        </div>
      ) : null}
      {showText ? (
        <div className="flex flex-col gap-2">
          <label htmlFor={textId} className="sr-only">
            {t('payments.coach.campaigns.shareText')}
          </label>
          <Textarea id={textId} readOnly rows={5} value={campaign.shareText} data-testid="coach-campaign-text" />
          <div>
            <Button type="button" className="min-h-11" onClick={() => void copy()}>
              {t('payments.orders.share.copy')}
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  )
}

const MODE_KEYS = {
  collect: 'payments.coach.mode.collect',
  view: 'payments.coach.mode.view',
  none: 'payments.coach.mode.none',
} as const

function CoachPayments() {
  const t = useClubVocabularyT(useT(), apiCall)
  const locale = useLocale()
  const router = useRouter()
  const searchParams = useSearchParams()
  // The URL holds the group and the "To pay" filter, so the Today tile's link and a reload restore them.
  const state = React.useMemo(() => readCoachPaymentsUrl((key) => searchParams.get(key)), [searchParams])
  const { groupId, due } = state
  const navigate = React.useCallback(
    (change: Partial<CoachPaymentsUrlState>) => {
      router.replace(coachPaymentsHref({ ...state, ...change }), { scroll: false })
    },
    [router, state],
  )
  const query = useGroupCharges(groupId, due)
  // The child the coach just accepted cash for: the card is highlighted for a while and the live region says what
  // is left; the text stays after the highlight, so a screen reader that comes late still reads it (#1800).
  const [recent, setRecent] = React.useState<{
    groupId: string
    personId: string
    name: string
    highlighted: boolean
  } | null>(null)
  React.useEffect(() => {
    if (!recent?.highlighted) return
    const timer = window.setTimeout(() => {
      setRecent((current) => (current ? { ...current, highlighted: false } : current))
    }, CASH_HIGHLIGHT_MS)
    return () => {
      window.clearTimeout(timer)
    }
  }, [recent])
  const onCashRecorded = React.useCallback((child: CoachChild, cashGroupId: string) => {
    setRecent({ groupId: cashGroupId, personId: child.personId, name: personName(child), highlighted: true })
  }, [])

  if (!query.data && query.isFetching) return <MemberSkeleton shape="rows" label={t('payments.coach.loading')} />
  if (query.error instanceof GroupChargesLoadError && query.error.status === 403) {
    return (
      <Alert style="light" status="error" data-testid="coach-forbidden">
        <div className="flex flex-col gap-2">
          <p>{t('payments.coach.errors.forbidden')}</p>
          <div>
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => {
                navigate({ groupId: null })
              }}
            >
              {t('payments.coach.showMyGroups')}
            </Button>
          </div>
        </div>
      </Alert>
    )
  }
  if (!query.data) {
    return (
      <ErrorMessage
        label={t('payments.coach.errors.load')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('payments.club.retry')}
          </Button>
        }
      />
    )
  }
  const view = query.data
  const selected = view.groupId
  // Only the shown group's cash is announced; a child the "To pay" filter no longer lists has paid everything.
  const shownRecent = recent && recent.groupId === selected ? recent : null
  const recentDue = shownRecent ? (view.children.find((child) => child.personId === shownRecent.personId)?.due ?? 0) : 0
  let recorded = ''
  if (shownRecent) {
    recorded =
      recentDue > 0
        ? t('payments.coach.cash.recordedDue', { child: shownRecent.name, amount: formatZloty(recentDue) })
        : t('payments.coach.cash.recordedPaid', { child: shownRecent.name })
  }
  return (
    <div className="flex flex-col gap-4">
      <p className="sr-only" role="status" aria-live="polite" data-testid="coach-cash-recorded">
        {recorded}
      </p>
      <CashWithYou cash={view.cash} t={t} />
      <CashHandoverSection />
      {view.groups.length === 0 || !selected ? (
        <p
          className="text-muted-foreground refresh:rounded-card refresh:border refresh:bg-card refresh:p-5"
          data-testid="coach-no-groups"
        >
          {t('payments.coach.noGroups')}
        </p>
      ) : (
        <>
          <div
            className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
            role="group"
            aria-label={t('payments.coach.groups')}
            data-testid="coach-group-chips"
          >
            {view.groups.map((group) => (
              <Button
                key={group.id}
                type="button"
                variant={group.id === selected ? 'default' : 'outline'}
                className={`min-h-11 shrink-0 ${CHIP_CLASS}`}
                aria-pressed={group.id === selected}
                data-testid="coach-group-chip"
                data-own={group.own}
                onClick={() => {
                  navigate({ groupId: group.id })
                }}
              >
                {t('payments.coach.groupChip', {
                  name: group.own ? group.name : `${group.name} ${t('payments.coach.sectionSuffix')}`,
                  count: group.peopleToPay,
                })}
              </Button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('payments.coach.filter')}>
            {[false, true].map((value) => (
              <Button
                key={String(value)}
                type="button"
                variant={due === value ? 'default' : 'outline'}
                className={`min-h-11 ${CHIP_CLASS}`}
                aria-pressed={due === value}
                data-testid={value ? 'coach-filter-due' : 'coach-filter-all'}
                onClick={() => {
                  navigate({ groupId: selected, due: value })
                }}
              >
                {value ? t('payments.coach.filterDue') : t('payments.coach.filterAll')}
              </Button>
            ))}
          </div>
          {view.group ? (
            <section
              className="bg-muted/40 refresh:rounded-card refresh:border refresh:bg-card refresh:p-5 flex flex-wrap gap-x-6 gap-y-1 rounded-md p-4"
              data-testid="coach-group-card"
            >
              <span>
                {t('payments.coach.groupTotal')}{' '}
                <strong
                  className="refresh:font-heading refresh:text-2xl refresh:font-extrabold"
                  data-testid="coach-group-total"
                >
                  {formatZloty(view.group.totalDue)}
                </strong>
              </span>
              <span>{t('payments.coach.groupOverdue', { count: view.group.peopleOverdue })}</span>
              <span className="text-muted-foreground w-full text-sm" data-testid="coach-group-mode">
                {t(MODE_KEYS[view.coachFeeAccess])}
              </span>
            </section>
          ) : null}
          {view.children.length === 0 ? (
            <p
              className="text-muted-foreground refresh:rounded-card refresh:border refresh:bg-card refresh:p-5"
              data-testid="coach-all-paid"
            >
              {t('payments.coach.allPaid')}
            </p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label={t('payments.coach.children')}>
              {view.children.map((child) => (
                <ChildCard
                  key={child.personId}
                  child={child}
                  groupId={selected}
                  highlighted={shownRecent?.highlighted === true && shownRecent.personId === child.personId}
                  onCashRecorded={onCashRecorded}
                  t={t}
                  locale={locale}
                />
              ))}
            </ul>
          )}
          {view.campaigns.length > 0 ? (
            <section className="flex flex-col gap-2" aria-labelledby="coach-campaigns-heading">
              <h2
                id="coach-campaigns-heading"
                className="refresh:font-heading refresh:text-xl refresh:font-extrabold text-lg font-semibold"
              >
                {t('payments.coach.campaigns.title')}
              </h2>
              <ul className="flex flex-col gap-2">
                {view.campaigns.map((campaign) => (
                  <CampaignCard key={campaign.id} campaign={campaign} groupId={selected} t={t} locale={locale} />
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}

export function CoachPaymentsPage() {
  const t = useClubVocabularyT(useT(), apiCall)
  return (
    <PaymentsClubFrame payerOnly={false}>
      {() => (
        <div className="flex flex-col gap-6">
          <div className="flex flex-col gap-1">
            <h1 className="refresh:font-heading refresh:text-3xl refresh:font-extrabold text-xl font-semibold">
              {t('payments.coach.title')}
            </h1>
            <p className="text-muted-foreground text-sm">{t('payments.coach.help')}</p>
          </div>
          {/* `useSearchParams` needs a Suspense boundary in a production build. */}
          <React.Suspense fallback={<MemberSkeleton shape="rows" label={t('payments.coach.loading')} />}>
            <CoachPayments />
          </React.Suspense>
        </div>
      )}
    </PaymentsClubFrame>
  )
}
