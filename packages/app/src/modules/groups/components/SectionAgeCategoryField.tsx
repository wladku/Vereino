'use client'
// The age category fields of the group form (any-discipline spec REQ-AD04, #1501): the picker offers the categories of
// the discipline of the chosen section, and shows only on the group kinds that discipline allows (football: teams, as
// before; swimming and other: both kinds). `AgeCategoryRule` follows the section and the kind: it keeps the form value
// `ageCategoryAllowed`, which the category fields' `visibleWhen` reads, and clears a category the section's discipline
// does not offer — with a notice when the group moved to a section of another discipline, also when that discipline
// gives no category to the group's kind and the field disappears (#1511).
import * as React from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { useOrganizationScopeVersion } from '@open-mercato/shared/lib/frontend/useOrganizationScope'
import { PickerSelect, type PickerFieldRenderProps, type PickerOption } from '@vereino/ui'
import { AgeCategoryYearsHint } from './AgeCategoryHint'
import { DICTIONARIES_HREF } from './client-helpers'
import { ageCategoryPicker } from './pickers'
import { SECTION_AGE_CATEGORIES_KEY, loadSectionAgeCategories, useSectionAgeCategories } from './section-age-categories'

/** The form value the category fields' `visibleWhen` reads. */
export const AGE_CATEGORY_ALLOWED = 'ageCategoryAllowed'

type CustomFieldProps = PickerFieldRenderProps & {
  values?: Record<string, unknown>
  setFormValue?: (id: string, value: unknown) => void
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.length > 0 ? value : null
}

/** Whether a group of `kind` in the section may carry a category: the template's kinds once known, else a team. */
function allowedFor(groupKinds: string[] | undefined, kind: string | null): boolean {
  return groupKinds ? groupKinds.includes(kind ?? '') : kind === 'team'
}

export function AgeCategoryRule({ values, setFormValue }: CustomFieldProps) {
  const t = useT()
  const sectionId = text(values?.sectionId)
  const kind = text(values?.kind)
  const current = text(values?.ageCategoryEntryId)
  const categories = useSectionAgeCategories(sectionId)
  const data = categories.data
  const allowed = allowedFor(data?.groupKinds, kind)
  const initialSection = React.useRef(sectionId)
  // Why a section move cleared the category: the new discipline lacks it, or gives none to this kind (#1511).
  const [cleared, setCleared] = React.useState<'discipline' | 'kind' | null>(null)
  React.useEffect(() => {
    if (values?.[AGE_CATEGORY_ALLOWED] !== allowed) setFormValue?.(AGE_CATEGORY_ALLOWED, allowed)
  }, [allowed, values, setFormValue])
  React.useEffect(() => {
    if (!data || !current) return
    const moved = sectionId !== initialSection.current
    if (!allowed) {
      setFormValue?.('ageCategoryEntryId', '')
      if (moved) setCleared('kind')
      return
    }
    if (moved && !data.items.some((item) => item.id === current)) {
      setFormValue?.('ageCategoryEntryId', '')
      setCleared('discipline')
    }
  }, [data, allowed, current, sectionId, setFormValue])
  // A category picked after the clearing ends the notice; the kind notice holds only while the field stays hidden.
  if (!cleared || current || (cleared === 'kind' && allowed)) return null
  return (
    <p className="text-muted-foreground text-sm" role="status" data-testid="group-age-category-cleared">
      {t(
        cleared === 'kind'
          ? 'groups.groups.fields.ageCategory.clearedForKind'
          : 'groups.groups.fields.ageCategory.cleared',
      )}
    </p>
  )
}

/** The picker of the section's categories; a new entry goes to the dictionary of the section's discipline. */
export function SectionAgeCategoryPicker({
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
  const categories = useSectionAgeCategories(sectionId)
  const loadOptions = React.useCallback(async (): Promise<PickerOption[]> => {
    const data = await loadSectionAgeCategories(client, sectionId, scopeVersion)
    return data.items.map((item) => ({ value: item.id, label: item.label }))
  }, [client, sectionId, scopeVersion])
  const config = ageCategoryPicker(t, canCreate, {
    loadOptions,
    discipline: categories.data?.discipline,
    afterCreate: () => client.invalidateQueries({ queryKey: [SECTION_AGE_CATEGORIES_KEY] }),
  })
  const label = t('groups.groups.fields.ageCategory')
  return (
    <PickerSelect
      {...config}
      id="picker-ageCategoryEntryId"
      value={typeof value === 'string' ? value : ''}
      onChange={setValue}
      labels={{ ...config.labels, label }}
      disabled={disabled}
      error={error}
      testId="picker-ageCategoryEntryId"
    />
  )
}

/** The birth years of the chosen category among the categories of the section's discipline. */
export function SectionAgeCategoryYears({ values }: CustomFieldProps) {
  const categories = useSectionAgeCategories(text(values?.sectionId))
  return <AgeCategoryYearsHint values={values} discipline={categories.data?.discipline ?? 'football'} />
}

/** The link beside the age category select to the dictionary it comes from (parity spec REQ-A02, #266). */
export function AgeCategoriesLink() {
  const t = useT()
  return (
    <Link
      className="text-sm underline underline-offset-4"
      href={DICTIONARIES_HREF}
      data-testid="group-age-categories-link"
    >
      {t('groups.groups.actions.editAgeCategories')}
    </Link>
  )
}
