'use client'
// The age category filter of the outline list and the library on the phone (#1693): a select of the club's age
// categories (the groups' dictionary) with "Any age category"; free text only when the club has no categories. A
// value the select does not list (an earlier free-text filter) stays selectable, so the control always shows it.
import * as React from 'react'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useAgeCategories } from './club-client'

const selectClass =
  'border-input bg-background focus-visible:ring-ring min-h-11 rounded-md border px-3 text-base focus-visible:ring-2 focus-visible:outline-none'

export function AgeCategoryFilter({
  id,
  value,
  onChange,
  testId,
}: {
  id: string
  value: string
  onChange: (value: string) => void
  testId: string
}) {
  const t = useT()
  const ages = useAgeCategories()
  const options = React.useMemo(() => Array.from(new Set(ages.data ?? [])), [ages.data])
  const label = <Label htmlFor={id}>{t('training.outline.fields.ageCategory')}</Label>
  if (ages.data && options.length === 0) {
    return (
      <div className="flex flex-col gap-1">
        {label}
        <Input
          id={id}
          className="min-h-11"
          value={value}
          onChange={(event) => {
            onChange(event.target.value)
          }}
          data-testid={testId}
        />
      </div>
    )
  }
  return (
    <div className="flex flex-col gap-1">
      {label}
      <select
        id={id}
        className={selectClass}
        value={value}
        disabled={!ages.data}
        aria-busy={!ages.data}
        onChange={(event) => {
          onChange(event.target.value)
        }}
        data-testid={testId}
      >
        <option value="">{t('training.library.anyAgeCategory')}</option>
        {value && !options.includes(value) ? <option value={value}>{value}</option> : null}
        {options.map((age) => (
          <option key={age} value={age}>
            {age}
          </option>
        ))}
      </select>
    </div>
  )
}
