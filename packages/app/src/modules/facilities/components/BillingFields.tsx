'use client'
// The "Invoice details" section of the staff rental form and of the public request form (season rentals spec REQ-SR06,
// the forms row of *UI*; #1244): collapsed by default, all optional — the billing name, the address, the Polish tax id
// (NIP) and "needs an invoice", which asks for a name and an address. Vereino issues no invoices: the details travel
// to the monthly billing list. A 422 `billing_details_invalid` names its field, shown under it.
import * as React from 'react'
import { Checkbox } from '@open-mercato/ui/primitives/checkbox'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { Textarea } from '@open-mercato/ui/primitives/textarea'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { BILLING_ADDRESS_MAX_LENGTH, BILLING_NAME_MAX_LENGTH, BILLING_TAX_ID_MAX_LENGTH } from '../lib/billing'
import type { BillingDraft, BillingField } from './billing-client'

export function BillingFields({
  value,
  onChange,
  disabled,
  errors,
  testIdPrefix,
}: {
  value: BillingDraft
  onChange: (next: BillingDraft, field: BillingField) => void
  disabled?: boolean
  errors?: Partial<Record<BillingField, string>>
  /** `facilities-rental` or `public-request`: the fields' test ids are `<prefix>-billing-<field>`. */
  testIdPrefix: string
}) {
  const t = useT()
  const ids = React.useId()
  const filled = Boolean(value.billingName || value.billingAddress || value.billingTaxId || value.needsInvoice)
  const hasError = Boolean(errors && Object.values(errors).some(Boolean))
  const [expanded, setExpanded] = React.useState(filled)
  // A refused field keeps the section open, so its message is seen.
  const open = expanded || hasError
  const id = (field: BillingField) => `${ids}-${field}`
  const errorId = (field: BillingField) => `${id(field)}-error`
  const invalid = (field: BillingField) =>
    errors?.[field] ? { 'aria-invalid': true as const, 'aria-describedby': errorId(field) } : {}
  const set = (field: BillingField, next: string | boolean) => {
    onChange({ ...value, [field]: next }, field)
  }
  const message = (field: BillingField) =>
    errors?.[field] ? (
      <p id={errorId(field)} className="text-destructive text-xs" role="alert">
        {errors[field]}
      </p>
    ) : null

  return (
    <details
      className="rounded-md border px-3"
      open={open}
      onToggle={(event) => {
        setExpanded(event.currentTarget.open)
      }}
      data-testid={`${testIdPrefix}-billing`}
    >
      <summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium">
        {t('facilities.billing.fields.section')}
      </summary>
      <div className="flex flex-col gap-3 pb-3">
        <p className="text-muted-foreground text-xs">{t('facilities.billing.fields.help')}</p>
        <div className="flex flex-col gap-1">
          <Label htmlFor={id('billingName')}>{t('facilities.billing.fields.name')}</Label>
          <Input
            id={id('billingName')}
            value={value.billingName}
            maxLength={BILLING_NAME_MAX_LENGTH}
            autoComplete="organization"
            disabled={disabled}
            data-testid={`${testIdPrefix}-billing-name`}
            {...invalid('billingName')}
            onChange={(event) => {
              set('billingName', event.target.value)
            }}
          />
          {message('billingName')}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={id('billingAddress')}>{t('facilities.billing.fields.address')}</Label>
          <Textarea
            id={id('billingAddress')}
            rows={2}
            value={value.billingAddress}
            maxLength={BILLING_ADDRESS_MAX_LENGTH}
            autoComplete="street-address"
            disabled={disabled}
            data-testid={`${testIdPrefix}-billing-address`}
            {...invalid('billingAddress')}
            onChange={(event) => {
              set('billingAddress', event.target.value)
            }}
          />
          {message('billingAddress')}
        </div>
        <div className="flex flex-col gap-1">
          <Label htmlFor={id('billingTaxId')}>{t('facilities.billing.fields.taxId')}</Label>
          <Input
            id={id('billingTaxId')}
            value={value.billingTaxId}
            maxLength={BILLING_TAX_ID_MAX_LENGTH}
            inputMode="numeric"
            autoComplete="off"
            disabled={disabled}
            data-testid={`${testIdPrefix}-billing-tax-id`}
            {...invalid('billingTaxId')}
            onChange={(event) => {
              set('billingTaxId', event.target.value)
            }}
          />
          <p className="text-muted-foreground text-xs">{t('facilities.billing.fields.taxId.help')}</p>
          {message('billingTaxId')}
        </div>
        <div className="flex min-h-11 items-center gap-2">
          <Checkbox
            id={id('needsInvoice')}
            checked={value.needsInvoice}
            disabled={disabled}
            data-testid={`${testIdPrefix}-billing-needs-invoice`}
            {...invalid('needsInvoice')}
            onCheckedChange={(next) => {
              set('needsInvoice', next === true)
            }}
          />
          <Label htmlFor={id('needsInvoice')}>{t('facilities.billing.fields.needsInvoice')}</Label>
        </div>
        {message('needsInvoice')}
      </div>
    </details>
  )
}
