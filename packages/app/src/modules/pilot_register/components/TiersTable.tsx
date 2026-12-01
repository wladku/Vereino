'use client'
// `/backend/operator/pilots/tiers` (pilot register spec *UI* → size tiers, REQ-PR07; #994): the operator's size tiers —
// a label and the smallest count of active players it starts at, lowest first; add, edit (dialog) and delete (confirm).
// No price anywhere. Every change sends the tier's `updatedAt`; a 409 `version_conflict` reloads, `tier_duplicate`
// stays in the dialog. States: loading, empty (snapshots then store the count only), load error with retry, no access
// (a session outside the operator tenant) and configuration missing (503).
import * as React from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { DataTable } from '@open-mercato/ui/backend/DataTable'
import { RowActions } from '@open-mercato/ui/backend/RowActions'
import { useConfirmDialog } from '@open-mercato/ui/backend/confirm-dialog'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { Button } from '@open-mercato/ui/primitives/button'
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@open-mercato/ui/primitives/dialog'
import { Input } from '@open-mercato/ui/primitives/input'
import { Label } from '@open-mercato/ui/primitives/label'
import { useT } from '@open-mercato/shared/lib/i18n/context'
import { Notice, TableLoadError } from '@vereino/ui'
import { DialogContent } from '@/components/ui/dialog'
import { TIER_LABEL_MAX } from '../lib/tiers'
import { PILOTS_HREF, errorCode, errorStatus, readTiers, sendTier, type TierView } from './pilot-client'

type Translate = ReturnType<typeof useT>

/** The tier being added (`null` id) or edited, or nothing. */
type Editing = { tier: TierView | null } | null

/** A form's values as a write; null when the label is empty or the threshold is not a whole number ≥ 0. */
export function tierInput(label: string, minActivePlayers: string): { label: string; minActivePlayers: number } | null {
  const trimmed = label.trim()
  const min = Number(minActivePlayers)
  if (trimmed === '' || minActivePlayers.trim() === '' || !Number.isInteger(min) || min < 0) return null
  return { label: trimmed, minActivePlayers: min }
}

function problemText(error: unknown, t: Translate): string {
  const code = errorCode(error)
  return code ? t(`pilot_register.errors.${code}`, t('pilot_register.errors.save')) : t('pilot_register.errors.save')
}

function TierDialog({
  editing,
  onClose,
  onChanged,
}: {
  editing: Editing
  onClose: () => void
  onChanged: () => Promise<unknown>
}) {
  const t = useT()
  const [label, setLabel] = React.useState('')
  const [min, setMin] = React.useState('')
  const [pending, setPending] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)
  const [openedFor, setOpenedFor] = React.useState<Editing>(null)
  if (openedFor !== editing) {
    setOpenedFor(editing)
    setLabel(editing?.tier?.label ?? '')
    setMin(editing?.tier ? String(editing.tier.minActivePlayers) : '')
    setProblem(null)
  }
  if (!editing) return null
  const tier = editing.tier
  const mode = tier ? 'edit' : 'add'

  const submit = async () => {
    const input = tierInput(label, min)
    if (!input) {
      setProblem(t('pilot_register.tiers.invalid'))
      return
    }
    setPending(true)
    setProblem(null)
    try {
      await sendTier(
        tier ? { kind: 'update', id: tier.id, updatedAt: tier.updatedAt, ...input } : { kind: 'create', ...input },
      )
      flash(t(`pilot_register.tiers.${mode}.done`), 'success')
      onClose()
      await onChanged()
    } catch (error: unknown) {
      if (errorCode(error) === 'version_conflict') {
        flash(t('pilot_register.tiers.conflict'), 'error')
        onClose()
        await onChanged()
      } else {
        setProblem(problemText(error, t))
      }
    } finally {
      setPending(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        closeAriaLabel={t('pilot_register.dialog.close')}
        data-testid="tier-dialog"
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            void submit()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>{t(`pilot_register.tiers.${mode}.title`)}</DialogTitle>
          <DialogDescription>{t('pilot_register.tiers.dialogDescription')}</DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="tier-label">{t('pilot_register.tiers.fields.label')}</Label>
            <Input
              id="tier-label"
              maxLength={TIER_LABEL_MAX}
              value={label}
              onChange={(event) => {
                setLabel(event.target.value)
              }}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="tier-min">{t('pilot_register.tiers.fields.minActivePlayers')}</Label>
            <Input
              id="tier-min"
              type="number"
              min={0}
              step={1}
              inputMode="numeric"
              value={min}
              onChange={(event) => {
                setMin(event.target.value)
              }}
            />
          </div>
          {problem ? (
            <p role="alert" className="text-status-error-text text-sm" data-testid="tier-dialog-error">
              {problem}
            </p>
          ) : null}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
            {t('pilot_register.dialog.cancel')}
          </Button>
          <Button type="button" disabled={pending} data-testid="tier-dialog-submit" onClick={() => void submit()}>
            {t(pending ? 'pilot_register.dialog.saving' : `pilot_register.tiers.${mode}.submit`)}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function TiersTable() {
  const t = useT()
  const [editing, setEditing] = React.useState<Editing>(null)
  const { confirm, ConfirmDialogElement } = useConfirmDialog()
  const { data, isLoading, error, refetch } = useQuery({
    queryKey: ['pilot_register-tiers'],
    queryFn: readTiers,
    retry: false,
  })
  const columns = React.useMemo(
    () => [
      {
        accessorKey: 'label',
        header: t('pilot_register.tiers.fields.label'),
        enableSorting: false,
        meta: { priority: 1 },
        cell: ({ row }: { row: { original: TierView } }) => <span className="font-medium">{row.original.label}</span>,
      },
      {
        accessorKey: 'minActivePlayers',
        header: t('pilot_register.tiers.fields.minActivePlayers'),
        enableSorting: false,
        meta: { priority: 1 },
        cell: ({ row }: { row: { original: TierView } }) => (
          <span className="tabular-nums">{row.original.minActivePlayers}</span>
        ),
      },
    ],
    [t],
  )

  if (data === null) {
    return (
      <Notice data-testid="pilots-no-access">
        <p>{t('pilot_register.noAccess')}</p>
      </Notice>
    )
  }
  if (errorStatus(error) === 503) {
    return (
      <Notice data-testid="pilots-configuration-missing">
        <p>{t('pilot_register.errors.configuration_missing')}</p>
      </Notice>
    )
  }

  const remove = async (tier: TierView) => {
    const confirmed = await confirm({
      title: t('pilot_register.tiers.delete.title'),
      text: t('pilot_register.tiers.delete.text', { label: tier.label }),
      confirmText: t('pilot_register.tiers.delete.submit'),
      cancelText: t('pilot_register.dialog.cancel'),
      variant: 'destructive',
    })
    if (!confirmed) return
    try {
      await sendTier({ kind: 'delete', id: tier.id, updatedAt: tier.updatedAt })
      flash(t('pilot_register.tiers.delete.done'), 'success')
    } catch (deleteError: unknown) {
      flash(
        errorCode(deleteError) === 'version_conflict'
          ? t('pilot_register.tiers.conflict')
          : problemText(deleteError, t),
        'error',
      )
    }
    await refetch()
  }

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Link className="text-muted-foreground text-sm underline-offset-4 hover:underline" href={PILOTS_HREF}>
        {t('pilot_register.backToList')}
      </Link>
      <p className="text-muted-foreground text-sm">{t('pilot_register.tiers.description')}</p>
      <DataTable<TierView>
        title={t('pilot_register.tiers.title')}
        titleHeadingLevel={1}
        actions={
          <Button
            type="button"
            data-testid="tier-add"
            onClick={() => {
              setEditing({ tier: null })
            }}
          >
            {t('pilot_register.tiers.add.open')}
          </Button>
        }
        columns={columns}
        data={data?.items ?? []}
        isLoading={isLoading}
        error={
          error ? (
            <TableLoadError
              message={t('pilot_register.tiers.loadError')}
              retryLabel={t('pilot_register.common.retry')}
              onRetry={() => void refetch()}
            />
          ) : null
        }
        emptyState={
          <p className="text-muted-foreground text-sm" data-testid="tiers-empty">
            {t('pilot_register.tiers.empty')}
          </p>
        }
        rowActions={(row: TierView) => (
          <RowActions
            items={[
              {
                id: 'edit',
                label: t('pilot_register.tiers.edit.open'),
                onSelect: () => {
                  setEditing({ tier: row })
                },
              },
              {
                id: 'delete',
                label: t('pilot_register.tiers.delete.submit'),
                destructive: true,
                onSelect: () => {
                  void remove(row)
                },
              },
            ]}
          />
        )}
        onRowClick={(row: TierView) => {
          setEditing({ tier: row })
        }}
      />
      <TierDialog
        editing={editing}
        onClose={() => {
          setEditing(null)
        }}
        onChanged={refetch}
      />
      {ConfirmDialogElement}
    </div>
  )
}
