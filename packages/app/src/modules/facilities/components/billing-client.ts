'use client'
// The client side of a renter's billing details (season rentals spec REQ-SR06, #1244): the form draft and its request
// body, whether the caller may read and write them (only the club administrator: the route's access probe answers
// `allowed: false` to the facility attendant with a 200, so the attendant's console stays free of a 403, TEST-R13; a
// 403 for a caller without `facilities.rentals.manage` still resolves to "no" without the platform's "Access denied"
// toast, lesson `query-error-with-403-status-raises-platform-toast`), and the prefill of a registered renter.
import { useQuery } from '@tanstack/react-query'
import { readApiResultOrThrow } from '@open-mercato/ui/backend/utils/apiCall'
import { OWN_FORBIDDEN_HEADERS, nullWhenForbidden } from '@vereino/ui'
import type { BillingDetails } from '../lib/billing'

export const RENTER_BILLING_URL = '/api/facilities/renters/billing'

/** What the billing section of a form holds while it is edited. */
export type BillingDraft = { billingName: string; billingAddress: string; billingTaxId: string; needsInvoice: boolean }

export const EMPTY_BILLING_DRAFT: BillingDraft = {
  billingName: '',
  billingAddress: '',
  billingTaxId: '',
  needsInvoice: false,
}

export const BILLING_FIELDS = ['billingName', 'billingAddress', 'billingTaxId', 'needsInvoice'] as const
export type BillingField = (typeof BILLING_FIELDS)[number]

function textOrNull(value: string): string | null {
  return value.trim() ? value.trim() : null
}

/** The request fields of a draft: an empty text is sent as null (it clears the stored value). */
export function billingBody(draft: BillingDraft): BillingDetails {
  return {
    billingName: textOrNull(draft.billingName),
    billingAddress: textOrNull(draft.billingAddress),
    billingTaxId: textOrNull(draft.billingTaxId),
    needsInvoice: draft.needsInvoice,
  }
}

/** A stored snapshot as a draft. */
export function billingDraftOf(details: Partial<BillingDetails> | null | undefined): BillingDraft {
  return {
    billingName: details?.billingName ?? '',
    billingAddress: details?.billingAddress ?? '',
    billingTaxId: details?.billingTaxId ?? '',
    needsInvoice: details?.needsInvoice ?? false,
  }
}

export function billingDraftEmpty(draft: BillingDraft): boolean {
  return !draft.billingName.trim() && !draft.billingAddress.trim() && !draft.billingTaxId.trim() && !draft.needsInvoice
}

const OWN_FORBIDDEN_STATE: RequestInit = { headers: OWN_FORBIDDEN_HEADERS }

/** Whether the caller reads and writes billing details; false while unknown. */
export function useBillingAccess(): boolean {
  const query = useQuery({
    queryKey: ['facilities-billing-access'],
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: () =>
      nullWhenForbidden(() =>
        readApiResultOrThrow<{ billing: null; allowed: boolean }>(RENTER_BILLING_URL, OWN_FORBIDDEN_STATE),
      ),
  })
  return query.data?.allowed === true
}

/** The billing details of a registered renter's latest rental with any, or null. */
export async function renterBillingPrefill(
  renterType: 'institution' | 'person',
  renterId: string,
): Promise<BillingDetails | null> {
  const params = new URLSearchParams({ renterType, renterId })
  const result = await readApiResultOrThrow<{ billing: BillingDetails | null }>(
    `${RENTER_BILLING_URL}?${params.toString()}`,
    OWN_FORBIDDEN_STATE,
  )
  return result.billing
}
