'use client'
// `/backend/payments/online` — Finance › Online payment (club payments spec REQ-012b, DD-43; owner decision of
// 2026-12-03 on #1147): the club administrator and the treasurer enter and rotate the club's own Stripe keys. The
// stored keys are write-only: the page shows their mode and last four characters, and every save enters all three
// keys again. The server checks them against Stripe before storing; a refused key is marked on its field. The steps
// in Stripe (the keys of one mode, the webhook endpoint with the pinned API version) are listed beside the form.
import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CrudForm, type CrudField, type CrudFormGroup } from '@open-mercato/ui/backend/CrudForm'
import { ErrorMessage, LoadingMessage } from '@open-mercato/ui/backend/detail'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCallOrThrow, readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { createCrudFormError } from '@open-mercato/ui/backend/utils/serverErrors'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { StatusTag } from '@vereino/ui'
import { STRIPE_KEY_FIELDS, type StripeKeyField, type StripeMode } from '../lib/stripe-keys'
import { errorCode, errorMessage } from './client-helpers'

const STRIPE_KEYS_API = '/api/payments/stripe-keys'
/** The platform's Stripe webhook route; one endpoint for every club, the session tells the club apart. */
const WEBHOOK_PATH = '/api/payment_gateways/webhook/stripe'
const QUERY_KEY = ['payments-stripe-keys']

type StripeKeysResponse = {
  configured: boolean
  mode: StripeMode | null
  publishableKeyLast4: string | null
  secretKeyLast4: string | null
  webhookSecretLast4: string | null
  enabled: boolean
  apiVersion: string
  updatedAt: string | null
}

type FormValues = Record<string, unknown> & { updatedAt: string | null }

/** The response field with a stored key's last four characters, e.g. `secretKeyLast4`. */
const lastFourOf = (field: StripeKeyField) => `${field}Last4` as const

function isKeyField(value: unknown): value is StripeKeyField {
  return STRIPE_KEY_FIELDS.includes(value as StripeKeyField)
}

function StoredKeys({ keys }: { keys: StripeKeysResponse }) {
  const t = useT()
  const status = keys.configured && keys.enabled ? (keys.mode ?? 'unknown') : 'none'
  const variant = status === 'live' ? 'success' : status === 'test' ? 'warning' : 'neutral'
  return (
    <dl className="space-y-2 text-sm" data-testid="stripe-keys-stored" data-status={status}>
      <div className="flex flex-wrap items-center gap-2">
        <dt className="text-muted-foreground">{t('payments.stripeKeys.stored.status')}</dt>
        <dd>
          <StatusTag status={variant}>{t(`payments.stripeKeys.stored.status.${status}`)}</StatusTag>
        </dd>
      </div>
      {STRIPE_KEY_FIELDS.map((field) => {
        const tail = keys[lastFourOf(field)]
        return (
          <div key={field} className="flex flex-wrap items-center gap-2">
            <dt className="text-muted-foreground">{t(`payments.stripeKeys.fields.${field}`)}</dt>
            <dd className="font-mono" data-testid={`stripe-keys-last4-${field}`}>
              {typeof tail === 'string' ? `••••${tail}` : t('payments.stripeKeys.stored.missing')}
            </dd>
          </div>
        )
      })}
    </dl>
  )
}

function StripeSteps({ apiVersion }: { apiVersion: string }) {
  const t = useT()
  // Rendered only after the client read the keys (never on the server), so `window` is there.
  const webhookUrl = `${window.location.origin}${WEBHOOK_PATH}`
  return (
    <ol className="list-decimal space-y-2 ps-5 text-sm">
      <li>{t('payments.stripeKeys.steps.keys')}</li>
      <li>
        {t('payments.stripeKeys.steps.webhook')}{' '}
        <code className="bg-muted rounded px-1 break-all" data-testid="stripe-keys-webhook-url">
          {webhookUrl}
        </code>
      </li>
      <li>
        {t('payments.stripeKeys.steps.apiVersion')}{' '}
        <code className="bg-muted rounded px-1" data-testid="stripe-keys-api-version">
          {apiVersion}
        </code>
      </li>
      <li>{t('payments.stripeKeys.steps.events')}</li>
      <li>{t('payments.stripeKeys.steps.secret')}</li>
    </ol>
  )
}

export function StripeKeysForm() {
  const t = useT()
  const queryClient = useQueryClient()
  const { data: keys, error } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () => readApiResultOrThrow<StripeKeysResponse>(STRIPE_KEYS_API),
  })

  const fields = React.useMemo<CrudField[]>(
    () =>
      STRIPE_KEY_FIELDS.map((field) => ({
        id: field,
        label: t(`payments.stripeKeys.fields.${field}`),
        type: field === 'publishableKey' ? 'text' : 'password',
        required: true,
        placeholder: t(`payments.stripeKeys.placeholders.${field}`),
        description: t(`payments.stripeKeys.help.${field}`),
      })),
    [t],
  )
  const groups = React.useMemo<CrudFormGroup[]>(
    () => [
      {
        id: 'stored',
        title: t('payments.stripeKeys.groups.stored'),
        column: 1,
        component: () => (keys ? <StoredKeys keys={keys} /> : null),
      },
      {
        id: 'keys',
        title: keys?.configured ? t('payments.stripeKeys.groups.rotate') : t('payments.stripeKeys.groups.enter'),
        description: t('payments.stripeKeys.groups.keysHelp'),
        column: 1,
        fields: [...STRIPE_KEY_FIELDS],
      },
      {
        id: 'steps',
        title: t('payments.stripeKeys.groups.steps'),
        column: 2,
        component: () => (keys ? <StripeSteps apiVersion={keys.apiVersion} /> : null),
      },
    ],
    [t, keys],
  )

  if (error) return <ErrorMessage label={errorMessage(error, t('payments.stripeKeys.errors.load'))} />
  if (!keys) return <LoadingMessage label={t('payments.stripeKeys.loading')} />
  return (
    <CrudForm<FormValues>
      // A new version empties the fields: a stored key is never sent back to the page.
      key={keys.updatedAt ?? 'none'}
      title={t('payments.stripeKeys.title')}
      titleHeadingLevel={1}
      fields={fields}
      groups={groups}
      initialValues={{ publishableKey: '', secretKey: '', webhookSecret: '', updatedAt: keys.updatedAt }}
      submitLabel={keys.configured ? t('payments.stripeKeys.submit.rotate') : t('payments.stripeKeys.submit.save')}
      onSubmit={async (values) => {
        const body = Object.fromEntries(
          STRIPE_KEY_FIELDS.map((field) => [field, typeof values[field] === 'string' ? values[field].trim() : '']),
        )
        try {
          await apiCallOrThrow(
            STRIPE_KEYS_API,
            { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) },
            { errorMessage: t('payments.stripeKeys.errors.save') },
          )
        } catch (failure: unknown) {
          const field = (failure as { field?: unknown } | null)?.field
          const code = errorCode(failure)
          if (code && code.startsWith('stripe_') && isKeyField(field)) {
            const message = errorMessage(failure, t('payments.stripeKeys.errors.save'))
            throw createCrudFormError(message, { [field]: message })
          }
          throw failure
        }
        flash(t('payments.stripeKeys.flash.saved'), 'success')
        await queryClient.invalidateQueries({ queryKey: QUERY_KEY })
        await queryClient.invalidateQueries({ queryKey: ['payments-settings'] })
      }}
    />
  )
}
