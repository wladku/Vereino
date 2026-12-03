'use client'
// The PZPN (SZSP) event type and subtype pickers of a school session or series (SZSP copy view spec phase 2, REQ-SZ05,
// REQ-SZ06; #1021), shared by the panel series form, the panel session record and the coach's session edit: the type
// and subtype from the club's dictionary (the first choice inherits — the series' pair, else the session kind's
// default — and names what it inherits), whether the effective type counts for coach pay, and the warnings for an
// entry SZSP would reject. Warnings never block saving. Controlled: the parent sends the pair with its own save.
import * as React from 'react'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Label } from '@open-mercato/ui/primitives/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@open-mercato/ui/primitives/select'
import {
  effectiveSzspSelection,
  szspBillable,
  szspIndex,
  szspSubtypeChoices,
  szspTypeChoices,
  szspWarnings,
  type SzspEntry,
  type SzspSelection,
} from '../lib/szsp-dictionary'

const INHERIT = '__inherit'

export type SzspTypeFieldsProps = {
  /** The club's dictionary. */
  dictionary: readonly SzspEntry[]
  /** The pair being edited (null codes inherit). */
  value: SzspSelection
  onChange: (next: SzspSelection) => void
  /** The pair a null value inherits from (the series' pair for a session; none for a series). */
  inherited: SzspSelection
  /** The session kind (`training`, `match`, …), for the kind's default and the warnings. */
  kind: string
  /** The session's length in minutes, for the "longer than 2 hours" warning; null when unknown. */
  durationMinutes: number | null
  /** The pair already stored, so a deactivated entry stays selectable where it is stored. */
  stored: SzspSelection
  disabled?: boolean
  idPrefix: string
}

function pairLabel(dictionary: readonly SzspEntry[], pair: SzspSelection): string {
  const index = szspIndex(dictionary)
  const label = (code: string | null) => (code ? (index.get(code)?.label ?? code) : null)
  return [label(pair.type), label(pair.subtype)].filter(Boolean).join(' — ')
}

export function SzspTypeFields({
  dictionary,
  value,
  onChange,
  inherited,
  kind,
  durationMinutes,
  stored,
  disabled,
  idPrefix,
}: SzspTypeFieldsProps) {
  const t = useT()
  const index = React.useMemo(() => szspIndex(dictionary), [dictionary])
  const effective = effectiveSzspSelection(index, { session: value, series: inherited, kind })
  const fallback = effectiveSzspSelection(index, { session: { type: null, subtype: null }, series: inherited, kind })
  const types = szspTypeChoices(dictionary, stored.type === value.type ? value.type : null)
  const subtypes = szspSubtypeChoices(dictionary, value.type, stored.subtype === value.subtype ? value.subtype : null)
  const start = new Date(0)
  const warnings =
    durationMinutes === null
      ? szspWarnings(index, { ...effective, kind, startAt: start, endAt: start })
      : szspWarnings(index, { ...effective, kind, startAt: start, endAt: new Date(durationMinutes * 60_000) })
  const billable = szspBillable(index, effective)
  const inheritText = fallback.type
    ? t(`activities.szsp.fields.inherit.${fallback.source === 'series' ? 'series' : 'default'}`, {
        value: pairLabel(dictionary, fallback),
      })
    : t('activities.szsp.fields.inherit.none')
  const typeId = `${idPrefix}-type`
  const subtypeId = `${idPrefix}-subtype`
  return (
    <div className="flex flex-col gap-3" data-testid={`${idPrefix}-szsp-fields`}>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={typeId}>{t('activities.szsp.fields.type')}</Label>
        <Select
          value={value.type ?? INHERIT}
          disabled={disabled}
          onValueChange={(next) => {
            onChange({ type: next === INHERIT ? null : next, subtype: null })
          }}
        >
          <SelectTrigger id={typeId} data-testid={`${idPrefix}-szsp-type`}>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={INHERIT}>{inheritText}</SelectItem>
            {types.map((item) => (
              <SelectItem key={item.code} value={item.code}>
                {item.isActive ? item.label : t('activities.szsp.fields.inactive', { label: item.label })}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {value.type && subtypes.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={subtypeId}>{t('activities.szsp.fields.subtype')}</Label>
          <Select
            value={value.subtype ?? INHERIT}
            disabled={disabled}
            onValueChange={(next) => {
              onChange({ type: value.type, subtype: next === INHERIT ? null : next })
            }}
          >
            <SelectTrigger id={subtypeId} data-testid={`${idPrefix}-szsp-subtype`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={INHERIT}>{t('activities.szsp.fields.noSubtype')}</SelectItem>
              {subtypes.map((item) => (
                <SelectItem key={item.code} value={item.code}>
                  {item.isActive ? item.label : t('activities.szsp.fields.inactive', { label: item.label })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      {effective.type ? (
        <p className="text-muted-foreground text-sm" data-testid={`${idPrefix}-szsp-effective`}>
          {t('activities.szsp.fields.effective', { value: pairLabel(dictionary, effective) })}
          {billable === false ? ` · ${t('activities.szsp.notBillable')}` : ''}
        </p>
      ) : null}
      {warnings.length > 0 ? (
        <ul className="flex flex-col gap-1" data-testid={`${idPrefix}-szsp-warnings`}>
          {warnings.map((warning) => (
            <li
              key={warning}
              className="text-status-warning-text flex items-start gap-1.5 text-sm"
              data-testid={`${idPrefix}-szsp-warning`}
              data-warning={warning}
            >
              <span aria-hidden="true">⚠</span>
              <span>{t(`activities.szsp.warnings.${warning}`)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
