'use client'
// The "Overdue" marker of one charge, shared by the B-21 table, its phone cards (#1983) and the charge record (B-22).
import * as React from 'react'
import { StatusTag } from '@vereino/ui'
import type { Translate } from './client-helpers'

export function OverdueBadge({ t }: { t: Translate }) {
  return (
    <span data-testid="charge-overdue">
      <StatusTag status="error">{t('payments.charges.overdue')}</StatusTag>
    </span>
  )
}
