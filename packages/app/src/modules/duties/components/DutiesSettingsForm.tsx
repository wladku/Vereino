'use client'
// `/backend/duties/settings` (volunteer duty spec B-D1, REQ-VD01, VD-D02; phase 1, #1126): the club administrator's
// switch "Volunteer duties" and the withdrawal cut-off (0–168 hours, default 24) in one `CrudForm`, with the note that
// the volunteer notice needs the lawyer's approval before real use (Q-VD04). The lock token is the settings'
// `updatedAt`. Switching duties off first reads `GET /api/duties/impact` and asks for a confirmation naming the future
// slots it cancels and the volunteers it tells; a 409 offers a reload. The form's own save button carries the test id
// (the platform footer has none), so the form is embedded without its header and footer actions. Without the instance
// switch `VEREINO_DUTIES` (`available: false`, #1263, Q-VD04) the switch is hidden, a notice says why and shows the
// club's saved setting, and a save sends only the cut-off.
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { createCrudFormError } from '@open-mercato/ui/backend/utils/serverErrors'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import {
  CUTOFF_HOURS_MAX,
  CUTOFF_HOURS_MIN,
  DEFAULT_CUTOFF_HOURS,
  DUTIES_SETTINGS_QUERY_KEY,
  IMPACT_API,
  SETTINGS_API,
  type DutiesImpact,
  type DutiesSettings,
} from './duties-client'
import { pluralForm } from './slot-parts'

const FORM_ID = 'duties-settings-form'
const labelIdOf = (field: string) => `${FORM_ID}-field-${field}-label`

type FormValues = Record<string, unknown> & { enabled: boolean; withdrawCutoffHours: string; updatedAt: string | null }

/** The impact of switching off, or null when it cannot be read (the confirmation then shows no numbers). */
async function readImpact(): Promise<DutiesImpact | null> {
  const call = await apiCall<DutiesImpact>(IMPACT_API)
  return call.ok && call.result ? call.result : null
}

type OffQuestion = { impact: DutiesImpact | null; answer: (yes: boolean) => void }

export function DutiesSettingsForm() {
  const t = useT()
  const locale = useLocale()
  const queryClient = useQueryClient()
  const [question, setQuestion] = React.useState<OffQuestion | null>(null)
  const [conflict, setConflict] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const { data: settings, error } = useQuery({
    queryKey: [DUTIES_SETTINGS_QUERY_KEY],
    queryFn: async (): Promise<DutiesSettings> => {
      const call = await apiCall<DutiesSettings>(SETTINGS_API)
      if (!call.ok || !call.result) throw new Error(String(call.status))
      return call.result
    },
  })

  const fields = React.useMemo<CrudField[]>(
    () => [
      {
        id: 'enabled',
        label: t('duties.settings.fields.enabled'),
        type: 'custom',
        description: t('duties.settings.fields.enabled.description'),
        component: ({ value, setValue, disabled }) => (
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 text-sm">
            <input
              type="checkbox"
              role="switch"
              className="size-5"
              aria-checked={value === true}
              aria-labelledby={labelIdOf('enabled')}
              checked={value === true}
              disabled={disabled}
              data-testid="duties-settings-enabled"
              onChange={(event) => {
                setValue(event.target.checked)
              }}
            />
            <span aria-hidden="true">{t(value === true ? 'duties.settings.on' : 'duties.settings.off')}</span>
          </label>
        ),
      },
      {
        id: 'withdrawCutoffHours',
        label: t('duties.settings.fields.cutoff'),
        type: 'custom',
        required: true,
        description: t('duties.settings.fields.cutoff.description', {
          min: CUTOFF_HOURS_MIN,
          max: CUTOFF_HOURS_MAX,
          default: DEFAULT_CUTOFF_HOURS,
        }),
        component: ({ value, setValue, disabled, error: fieldError }) => (
          <input
            type="number"
            inputMode="numeric"
            min={CUTOFF_HOURS_MIN}
            max={CUTOFF_HOURS_MAX}
            className="border-input bg-background focus-visible:ring-ring h-9 w-full max-w-40 rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none"
            aria-labelledby={labelIdOf('withdrawCutoffHours')}
            aria-invalid={fieldError ? true : undefined}
            value={typeof value === 'string' || typeof value === 'number' ? String(value) : ''}
            disabled={disabled}
            data-testid="duties-settings-cutoff"
            onChange={(event) => {
              setValue(event.target.value)
            }}
          />
        ),
      },
    ],
    [t],
  )

  const available = settings?.available !== false
  const shownFields = React.useMemo(
    () => (available ? fields : fields.filter((field) => field.id !== 'enabled')),
    [available, fields],
  )

  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'duties',
        title: t('duties.settings.groups.duties'),
        column: 1,
        fields: available ? ['enabled', 'withdrawCutoffHours'] : ['withdrawCutoffHours'],
      },
    ],
    [available, t],
  )

  if (error) return <ErrorMessage label={t('duties.settings.errors.load')} />
  if (!settings) return <LoadingMessage label={t('duties.settings.loading')} />

  const askOff = (impact: DutiesImpact | null) =>
    new Promise<boolean>((resolve) => {
      setQuestion({ impact, answer: resolve })
    })

  const answer = (yes: boolean) => {
    question?.answer(yes)
    setQuestion(null)
  }

  const reload = async () => {
    setConflict(false)
    await queryClient.invalidateQueries({ queryKey: [DUTIES_SETTINGS_QUERY_KEY] })
  }

  const offText = (impact: DutiesImpact | null) => {
    if (!impact) return t('duties.settings.offConfirm.textUnknown')
    return [
      t(`duties.settings.offConfirm.slots.${pluralForm(locale, impact.futureSlots)}`, { count: impact.futureSlots }),
      t(`duties.settings.offConfirm.volunteers.${pluralForm(locale, impact.volunteers)}`, { count: impact.volunteers }),
    ].join(' ')
  }

  return (
    <div className="flex flex-col gap-4" data-testid="duties-settings">
      <h1 className="text-2xl font-semibold">{t('duties.settings.title')}</h1>
      {available ? null : (
        <Notice data-testid="duties-settings-unavailable">
          <div className="flex max-w-prose flex-col gap-1">
            <p className="font-medium">{t('duties.settings.unavailable.title')}</p>
            <p>{t('duties.settings.unavailable.text')}</p>
            <p>
              {t('duties.settings.unavailable.stored', {
                state: t(settings.enabled ? 'duties.settings.on' : 'duties.settings.off'),
              })}
            </p>
          </div>
        </Notice>
      )}
      <Notice data-testid="duties-settings-legal-note">
        <p className="max-w-prose">{t('duties.settings.legalNote')}</p>
      </Notice>
      {conflict ? (
        <div className="flex flex-wrap items-center gap-3" role="alert" data-testid="duties-settings-conflict">
          <p className="text-status-error-text text-sm">{t('duties.settings.errors.conflict')}</p>
          <Button type="button" variant="outline" onClick={() => void reload()}>
            {t('duties.settings.reload')}
          </Button>
        </div>
      ) : null}
      <div className="bg-card rounded-lg border p-4">
        <CrudForm<FormValues>
          key={settings.updatedAt ?? 'defaults'}
          formId={FORM_ID}
          embedded
          hideFooterActions
          fields={shownFields}
          groups={groups}
          initialValues={{
            enabled: settings.enabled,
            withdrawCutoffHours: String(settings.withdrawCutoffHours),
            updatedAt: settings.updatedAt,
          }}
          onSubmit={async (values) => {
            const hours = Number(values.withdrawCutoffHours)
            if (!Number.isInteger(hours) || hours < CUTOFF_HOURS_MIN || hours > CUTOFF_HOURS_MAX) {
              const message = t('duties.settings.errors.cutoff', { min: CUTOFF_HOURS_MIN, max: CUTOFF_HOURS_MAX })
              throw createCrudFormError(message, { withdrawCutoffHours: message })
            }
            const enabled = values.enabled
            if (available && settings.enabled && !enabled) {
              const confirmed = await askOff(await readImpact())
              if (!confirmed) return
            }
            setSaving(true)
            try {
              const call = await apiCall<{ error?: string; code?: string }>(SETTINGS_API, {
                method: 'PUT',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({
                  ...(available ? { enabled } : {}),
                  withdrawCutoffHours: hours,
                  ...(settings.updatedAt ? { updatedAt: settings.updatedAt } : {}),
                }),
              })
              if (call.status === 409 && call.result?.code !== 'duties_unavailable') {
                setConflict(true)
                throw createCrudFormError(t('duties.settings.errors.conflict'), {}, { status: 409 })
              }
              if (!call.ok) {
                throw createCrudFormError(
                  call.result?.error ?? t('duties.settings.errors.save'),
                  {},
                  {
                    status: call.status,
                  },
                )
              }
            } finally {
              setSaving(false)
            }
            flash(t('duties.settings.flash.saved'), 'success')
            await queryClient.invalidateQueries({ queryKey: [DUTIES_SETTINGS_QUERY_KEY] })
          }}
        />
        <div className="mt-4 flex justify-end">
          <Button type="submit" form={FORM_ID} disabled={saving} data-testid="duties-settings-save">
            {t('duties.settings.save')}
          </Button>
        </div>
      </div>
      <Dialog
        open={question !== null}
        onOpenChange={(next) => {
          if (!next) answer(false)
        }}
      >
        <DialogContent closeAriaLabel={t('duties.club.close')} data-testid="duties-settings-off-confirm">
          <DialogHeader>
            <DialogTitle>{t('duties.settings.offConfirm.title')}</DialogTitle>
            <DialogDescription>{question ? offText(question.impact) : ''}</DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                answer(false)
              }}
            >
              {t('duties.settings.offConfirm.cancel')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="duties-settings-off-confirm-yes"
              onClick={() => {
                answer(true)
              }}
            >
              {t('duties.settings.offConfirm.confirm')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
