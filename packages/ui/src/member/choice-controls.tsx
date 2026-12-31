// Filter chips and option cards of the new app style (new app style spec DD-VS06, phase 1; #2162): selection is neutral,
// never the club colour. A selected chip or card uses `--primary` (the ink), focus is `--focus-indicator` (2 px outline,
// 2 px offset), every target is at least 44 px high and a label that does not fit wraps (DD-VS10). Built on native
// controls: a chip is a toggle `button` with `aria-pressed`, an option card a `label` around a native radio or checkbox,
// so keyboard and screen readers behave as the platform's own controls. A selected chip also shows a check mark, so the
// state never rests on colour alone. Framework-free; every string comes in through props.
import { Check } from 'lucide-react'
import type * as React from 'react'

export type FilterChipProps = {
  pressed: boolean
  onPressedChange: (pressed: boolean) => void
  children: React.ReactNode
  disabled?: boolean
  'data-testid'?: string
}

const CHIP_CLASS =
  'focus-visible:focus-indicator inline-flex min-h-11 max-w-full items-center gap-2 rounded-full border px-4 text-sm font-medium whitespace-normal outline-none disabled:cursor-not-allowed disabled:opacity-50'

export function FilterChip({ pressed, onPressedChange, children, disabled, 'data-testid': testId }: FilterChipProps) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      disabled={disabled}
      className={`${CHIP_CLASS} ${pressed ? 'bg-primary text-primary-foreground border-primary' : 'bg-card text-foreground border-input hover:bg-muted'}`}
      onClick={() => {
        onPressedChange(!pressed)
      }}
      data-testid={testId}
    >
      {pressed ? <Check aria-hidden="true" focusable="false" className="size-4 shrink-0" /> : null}
      {children}
    </button>
  )
}

export type OptionCardProps = {
  /** `radio` (one of several, the default) or `checkbox` (any of several). */
  type?: 'radio' | 'checkbox'
  name: string
  value: string
  checked: boolean
  onChange: (checked: boolean) => void
  label: React.ReactNode
  description?: React.ReactNode
  /** A leading visual (e.g. a `PersonMarker` without its name). */
  leading?: React.ReactNode
  disabled?: boolean
  'data-testid'?: string
}

export function OptionCard({
  type = 'radio',
  name,
  value,
  checked,
  onChange,
  label,
  description,
  leading,
  disabled,
  'data-testid': testId,
}: OptionCardProps) {
  return (
    <label
      className={[
        'rounded-card has-focus-visible:focus-indicator relative flex min-h-11 cursor-pointer items-center gap-3 border-2 p-3',
        checked ? 'border-primary bg-card' : 'border-border bg-card hover:bg-muted',
        disabled ? 'cursor-not-allowed opacity-50' : null,
      ]
        .filter(Boolean)
        .join(' ')}
      data-testid={testId}
      data-checked={checked ? 'true' : 'false'}
    >
      <input
        type={type}
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        className="size-5 shrink-0 focus-visible:outline-none"
        onChange={(event) => {
          onChange(event.currentTarget.checked)
        }}
      />
      {leading}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 break-words">
        <span className="font-medium">{label}</span>
        {description ? <span className="text-muted-foreground text-sm">{description}</span> : null}
      </span>
    </label>
  )
}
