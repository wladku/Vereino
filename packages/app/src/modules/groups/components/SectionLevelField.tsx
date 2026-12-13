'use client'
// The level field of the group form (any-discipline spec REQ-AD05, DD-AD05; #1502): a picker of the level entries of
// the chosen section's discipline, on both group kinds. It shows only while the discipline's template has levels
// (football has none, so a football club sees no new field). `LevelRule` follows the section: it keeps the form value
// `levelAllowed`, which the picker's `visibleWhen` reads, and clears a level the new section's discipline does not
// offer, with a notice. The free-text level label stays beside it.
import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { PickerSelect, type PickerFieldRenderProps, type PickerOption } from '@vereino/ui'
import { levelPicker } from './pickers'
import { SECTION_LEVELS_KEY, loadSectionLevels, useSectionLevels } from './section-levels'

/** The form value the level picker's `visibleWhen` reads. */
export const LEVEL_ALLOWED = 'levelAllowed'

type CustomFieldProps = PickerFieldRenderProps & {
  values?: Record<string, unknown>
  setFormValue?: (id: string, value: unknown) => void
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

export function LevelRule({ values, setFormValue }: CustomFieldProps) {
  const t = useT()
  const sectionId = text(values?.sectionId)
  const current = text(values?.levelEntryId)
  const levels = useSectionLevels(sectionId, sectionId !== null)
  const data = sectionId ? levels.data : undefined
  // Without a section nothing is offered; while loading, a group that has a level keeps showing it.
  const allowed = data ? data.hasLevels : sectionId !== null && current !== null
  const initialSection = React.useRef(sectionId)
  const [cleared, setCleared] = React.useState(false)
  React.useEffect(() => {
    if (values?.[LEVEL_ALLOWED] !== allowed) setFormValue?.(LEVEL_ALLOWED, allowed)
  }, [allowed, values, setFormValue])
  React.useEffect(() => {
    if (!data || !current) return
    if (sectionId !== initialSection.current && !data.items.some((item) => item.value === current)) {
      setFormValue?.('levelEntryId', '')
      setCleared(true)
    }
  }, [data, current, sectionId, setFormValue])
  if (!cleared || current) return null
  return (
    <p className="text-muted-foreground text-sm" role="status" data-testid="group-level-cleared">
      {t('groups.groups.fields.level.cleared')}
    </p>
  )
}

/** The picker of the section's levels; a new entry goes to the level dictionary of the section's discipline. */
export function SectionLevelPicker({
  value,
  setValue,
  disabled,
  error,
  values,
  canCreate,
}: CustomFieldProps & { canCreate: boolean }) {
  const t = useT()
  const client = useQueryClient()
  const scopeVersion = useOrganizationScopeVersion()
  const sectionId = text(values?.sectionId)
  const levels = useSectionLevels(sectionId, sectionId !== null)
  const loadOptions = React.useCallback(async (): Promise<PickerOption[]> => {
    if (!sectionId) return []
    const data = await loadSectionLevels(client, sectionId, scopeVersion)
    return data.items.map((item) => ({ value: item.value, label: item.label }))
  }, [client, sectionId, scopeVersion])
  const config = levelPicker(t, canCreate, {
    loadOptions,
    discipline: levels.data?.discipline ?? 'other',
    afterCreate: () => client.invalidateQueries({ queryKey: [SECTION_LEVELS_KEY] }),
  })
  return (
    <PickerSelect
      {...config}
      id="picker-levelEntryId"
      value={typeof value === 'string' ? value : ''}
      onChange={setValue}
      labels={{ ...config.labels, label: t('groups.groups.fields.level') }}
      disabled={disabled}
      error={error}
      testId="picker-levelEntryId"
    />
  )
}
