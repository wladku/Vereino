'use client'
// The status badge of one charge (`payments.charges.status.*`), shared by the staff tables and the member pages; its
// own file, so a member page takes it without the staff table's `DataTable` (#1547).
import * as React from 'react'
import { StatusTag } from '@vereino/ui'
import type { Translate } from './client-helpers'

const STATUS_VARIANTS: Record<string, 'success' | 'warning' | 'error' | 'info' | 'neutral'> = {
  open: 'info',
  partially_paid: 'warning',
  paid: 'success',
  cancelled: 'neutral',
  forfeited: 'error',
}

export function ChargeStatusBadge({ status, t }: { status: string | null; t: Translate }) {
  if (!status) return null
  return <StatusTag status={STATUS_VARIANTS[status] ?? 'neutral'}>{t(`payments.charges.status.${status}`)}</StatusTag>
}
