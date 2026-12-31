// `PersonMarker` (new app style spec REQ-VS04, phase 1; #2162): a guardian's child as the child's initial on the child's
// colour (`--person-1` … `--person-5`, slot from `personMarkerIndex` in @vereino/core), always beside the name, never
// colour alone. A person outside the ward list (slot null) gets a neutral marker. The circle is decorative
// (`aria-hidden`): the name is the accessible text. A coach view shows no child colours, so it does not use this.
import { personInitial, type PersonMarkerIndex } from '@vereino/core'

// Static class names, so Tailwind's source scan of `@vereino/ui` emits them.
const SLOT_CLASS: Readonly<Record<PersonMarkerIndex, string>> = {
  1: 'bg-person-1 text-person-1-foreground',
  2: 'bg-person-2 text-person-2-foreground',
  3: 'bg-person-3 text-person-3-foreground',
  4: 'bg-person-4 text-person-4-foreground',
  5: 'bg-person-5 text-person-5-foreground',
}
const NEUTRAL_CLASS = 'bg-muted text-foreground border border-border'

export type PersonMarkerProps = {
  name: string
  /** The palette slot (`personMarkerIndex`), or null for a neutral marker. */
  index: PersonMarkerIndex | null
  /** `false` when the caller shows the name itself next to the marker (the circle alone is then decorative). */
  showName?: boolean
  size?: 'sm' | 'md'
  className?: string
}

export function PersonMarker({ name, index, showName = true, size = 'md', className }: PersonMarkerProps) {
  const circle = (
    <span
      aria-hidden="true"
      className={[
        'font-heading inline-flex shrink-0 items-center justify-center rounded-full font-extrabold',
        size === 'sm' ? 'size-6 text-xs' : 'size-8 text-sm',
        index === null ? NEUTRAL_CLASS : SLOT_CLASS[index],
      ].join(' ')}
      data-person-marker={index ?? 'none'}
    >
      {personInitial(name)}
    </span>
  )
  if (!showName) return circle
  return (
    <span className={['inline-flex min-w-0 items-center gap-2', className].filter(Boolean).join(' ')}>
      {circle}
      <span className="min-w-0 break-words">{name}</span>
    </span>
  )
}
