'use client'
// Small parts shared by the organiser's entries pages (open tournaments spec M-OE3, B-OE1; #1112): the state word as a
// status tag (never the `brand` variant), the claimed fee tier, the fee state as a status tag (#1113), the role-based
// tabs New, Waiting list, Accepted and Closed (arrow keys move between them), and a debounced search text.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag, type StatusTagStatus } from '@vereino/ui'
import type { FeeState } from '../../lib/fees'
import { ENTRY_TABS_ORDER, type EntryState, type EntryTab, type FeeTier } from './entries-client'

const STATE_TAG: Readonly<Record<EntryState, StatusTagStatus>> = {
  unconfirmed: 'neutral',
  new: 'info',
  waiting: 'warning',
  accepted: 'success',
  rejected: 'canceled',
  withdrawn: 'declined',
  cancelled: 'canceled',
}

const FEE_TAG: Readonly<Record<FeeState, StatusTagStatus>> = {
  none: 'neutral',
  due: 'warning',
  paid: 'success',
  cancelled: 'canceled',
}

/** The fee state of an entry (DD-OE09): to pay, paid or cancelled; nothing for an entry without a fee. */
export function FeeStateTag({ state }: { state: FeeState }) {
  const t = useT()
  if (state === 'none') return null
  return (
    <span data-testid="open-entry-fee-state" data-fee-state={state}>
      <StatusTag status={FEE_TAG[state]}>{t(`open_events.entries.feeState.${state}`)}</StatusTag>
    </span>
  )
}

export function EntryStateTag({ state }: { state: EntryState }) {
  const t = useT()
  return (
    <span data-testid="open-entry-state" data-state={state}>
      <StatusTag status={STATE_TAG[state]}>{t(`open_events.entries.states.${state}`)}</StatusTag>
    </span>
  )
}

export function tierLabel(t: (key: string) => string, tier: FeeTier): string {
  return t(`open_events.entries.tier.${tier}`)
}

export function EntryTabs({
  tab,
  onChange,
  panelId,
  idPrefix,
}: {
  tab: EntryTab
  onChange: (tab: EntryTab) => void
  panelId: string
  idPrefix: string
}) {
  const t = useT()
  const refs = React.useRef<Partial<Record<EntryTab, HTMLButtonElement | null>>>({})
  const move = (from: EntryTab, step: number) => {
    const index = ENTRY_TABS_ORDER.indexOf(from)
    const next = ENTRY_TABS_ORDER[(index + step + ENTRY_TABS_ORDER.length) % ENTRY_TABS_ORDER.length]
    onChange(next)
    refs.current[next]?.focus()
  }
  return (
    <div role="tablist" aria-label={t('open_events.entries.list.tabs')} className="flex flex-wrap gap-2">
      {ENTRY_TABS_ORDER.map((value) => {
        const selected = tab === value
        return (
          <button
            key={value}
            ref={(element) => {
              refs.current[value] = element
            }}
            id={`${idPrefix}-tab-${value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={panelId}
            tabIndex={selected ? 0 : -1}
            className={`focus-visible:ring-ring inline-flex min-h-11 items-center rounded-md border px-4 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none ${
              selected ? 'bg-primary text-primary-foreground border-primary' : 'bg-background hover:bg-muted'
            }`}
            onClick={() => {
              onChange(value)
            }}
            onKeyDown={(event) => {
              if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
                event.preventDefault()
                move(value, 1)
              } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
                event.preventDefault()
                move(value, -1)
              } else if (event.key === 'Home') {
                event.preventDefault()
                move(ENTRY_TABS_ORDER[0], 0)
              } else if (event.key === 'End') {
                event.preventDefault()
                move(ENTRY_TABS_ORDER[ENTRY_TABS_ORDER.length - 1], 0)
              }
            }}
          >
            {t(`open_events.entries.tabs.${value}`)}
          </button>
        )
      })}
    </div>
  )
}

/** The value after it stopped changing for `delay` ms (the name search). */
export function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = React.useState(value)
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(value)
    }, delay)
    return () => {
      clearTimeout(timer)
    }
  }, [value, delay])
  return debounced
}

export const FIELD_CLASS =
  'border-input bg-background focus-visible:ring-ring min-h-11 w-full rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none aria-invalid:border-destructive'
