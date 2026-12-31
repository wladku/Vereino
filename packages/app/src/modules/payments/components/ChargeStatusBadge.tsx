'use client'
// The status badge of one charge (`payments.charges.status.*`), shared by the staff tables and the member pages; its
// own file, so a member page takes it without the staff table's `DataTable` (#1547). A part-paid charge is yellow only
// for the payer (`payerView`): yellow means "waits for you"; staff see others' pending payments neutral (DD-VS05, #2162).
import * as React from 'react'
import { StatusTag } from '@vereino/ui'
import type { Translate } from './client-helpers'

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  open: 'info',
  partially_paid: 'neutral',
  paid: 'success',
  cancelled: 'neutral',
  forfeited: 'error',
}

export function ChargeStatusBadge({
  status,
  t,
  payerView = false,
}: {
  status: string | null
  t: Translate
  payerView?: boolean
}) {
  if (!status) return null
  const variant = payerView && status === 'partially_paid' ? 'warning' : (STATUS_VARIANTS[status] ?? 'neutral')
  return <StatusTag status={variant}>{t(`payments.charges.status.${status}`)}</StatusTag>
}
