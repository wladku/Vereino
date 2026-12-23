'use client'
// `/club/groups/[id]` — a group's roster on the phone (groups and activities parity spec REQ-A11, J-A01 step 4; D-031
// §3; B-12 `screenGroup`; #274): the memberships as cards — name, role, age and dates, never an e-mail, a phone or a
// PESEL (the roster API carries none) — coaches first, in the views Active / Upcoming / History with their totals and
// "Show more" through every page. With `groups.manage` a section coordinator adds a person, edits a membership, ends it
// on a chosen last day and removes a mistake, each in a bottom sheet with the panel's forms and rules (E10-S02: 409
// overlap, 409 `membership_in_use` with End offered instead, 422 `membership_not_started`, 409 version). A coach reads
// the roster without actions. The group read decides the page: another section's group is "not yours" (403), an
// unknown one "not found". States: loading, error with retry, empty ("This group has no members yet" with Add). The
// coordinator also moves several children to another group in one previewed step (spec L REQ-L15, J-L09 step 6; #383):
// "Move to another group" opens the panel's bulk move as a full-screen sheet; the success notice offers Undo.
// Training outlines and medical expiry spec M-O1 (#682): for a reader holding `people.medical.view` each participant
// carries the medical certificate chip, and "Medical: not valid" narrows the loaded roster to the red ones.
// M-23 squad (D-031 §3; #1548): a writer of medical dates (`people.medical.manage`: a coordinator, the administrator)
// gets "Medical date" per participant, a bottom sheet that saves the date; a coach reads the hint that the coordinator
// enters the dates. M-23 (#1551): the header names the team's age category, level and league when set, and
// "{n} medicals to renew" counts the red and orange chips of the loaded roster; tapping it applies the filter.
import * as React from 'react'
import Link from 'next/link'
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'
import { ErrorMessage } from '@open-mercato/ui/backend/detail'
import { InjectionSpot } from '@open-mercato/ui/backend/injection/InjectionSpot'
import { flash } from '@open-mercato/ui/backend/FlashMessages'
import { apiCall } from '@open-mercato/ui/backend/utils/apiCall'
import { fetchCrudList } from '@open-mercato/ui/backend/utils/crud'
import { Button } from '@open-mercato/ui/primitives/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@open-mercato/ui/primitives/tabs'
import { useLocale, useT } from '@open-mercato/shared/lib/i18n/context'
import { errorCodeOf } from '@vereino/core'
import {
  CLUB_GROUPS_HREF,
  CLUB_INVITATIONS_HREF,
  MedicalStatusTag,
  MemberNotFound,
  MemberSkeleton,
  StatusTag,
  isMedicalNotValid,
  medicalsToRenewCount,
  useClubToday,
  useMemberNavFeatures,
  type MedicalStatusItem,
  SectionVocabularyScope,
  useVocabularyT,
} from '@vereino/ui'
import {
  ROSTER_VIEWS,
  membershipActions,
  placesText,
  type MembershipAction,
  type PeriodStatus,
} from '../../lib/groups-rules'
import { CLUB_GROUP_STAFF_ROW_SPOT } from '../../lib/staff-row-spots'
import {
  OWN_FORBIDDEN_STATE,
  groupClassParts,
  personName,
  roleLabel,
  rowStatus,
  type GroupDetail,
  type MembershipRow,
  medicalsToRenewText,
  type Translate,
} from '../client-helpers'
import { EndMembershipDialog, MembershipDialog } from '../MembershipDialogs'
import { MoveChildrenDialog, MoveChildrenNotice, type MoveChildrenResult } from '../MoveChildrenDialog'
import { StaffRowSpot } from '../StaffRowSpot'
import { useCanManageGroups, useHasFeature } from '../useCanManageGroups'
import { useRemoveMembership } from '../useRemoveMembership'
import { GroupsClubFrame } from './GroupsClubFrame'
import { MedicalDateSheet } from './MedicalDateSheet'
import { useMedicalLabels, useMedicalStatuses } from './useMedicalStatuses'

const PAGE_SIZE = 50

const STATUS_VARIANT: Readonly<Record<PeriodStatus, 'success' | 'info' | 'neutral'>> = {
  active: 'success',
  upcoming: 'info',
  ended: 'neutral',
}

type GroupLoad =
  { status: 'ok'; group: GroupDetail } | { status: 'denied' } | { status: 'unlinked' } | { status: 'not_found' }

class GroupLoadError extends Error {}

function useGroup(id: string) {
  return useQuery({
    queryKey: ['groups-club-group', id],
    queryFn: async (): Promise<GroupLoad> => {
      const call = await apiCall<GroupDetail>(`/api/groups/groups/${encodeURIComponent(id)}`, OWN_FORBIDDEN_STATE)
      if (call.status === 404) return { status: 'not_found' }
      // 403 `scope_unlinked`: the account is not linked to a person of this club (#76).
      if (call.status === 403) {
        return errorCodeOf(call.result) === 'scope_unlinked' ? { status: 'unlinked' } : { status: 'denied' }
      }
      if (!call.ok || !call.result) throw new GroupLoadError(String(call.status))
      return { status: 'ok', group: call.result }
    },
  })
}

/** A calendar day (`YYYY-MM-DD`) in the reader's locale, e.g. "30.11.2026"; the day itself, never shifted by a zone. */
function formatDay(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${day}T00:00:00Z`),
  )
}

function datesLine(t: Translate, row: MembershipRow, locale: string): string {
  if (!row.validFrom) return t('groups.common.empty')
  const from = formatDay(row.validFrom, locale)
  return row.validTo
    ? t('groups.club.roster.dates', { from, to: formatDay(row.validTo, locale) })
    : t('groups.club.roster.since', { from })
}

type Sheets =
  | { kind: 'add' }
  | { kind: 'edit'; row: MembershipRow }
  | { kind: 'end'; row: MembershipRow }
  | { kind: 'moveMany' }
  | { kind: 'medical'; personId: string; name: string }
  | null

function MemberCard({
  row,
  groupId,
  groupKind,
  today,
  canManage,
  onAction,
  medical,
  onMedicalDate,
}: {
  row: MembershipRow
  groupId: string
  groupKind: string | null
  today: string
  canManage: boolean
  onAction: (action: MembershipAction, row: MembershipRow) => void
  /** The participant's medical status, when the reader may see it (M-O1). */
  medical: MedicalStatusItem | null
  /** Opens the medical date sheet, for a writer of medical dates (#1548). */
  onMedicalDate: ((personId: string, name: string) => void) | null
}) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const { labels: medicalLabels, formatDate: medicalDate } = useMedicalLabels()
  const status = rowStatus(row, today)
  const name = personName(row.person) || t('groups.memberships.unknownPerson')
  const age = typeof row.person?.age === 'number' ? t('groups.club.roster.age', { age: String(row.person.age) }) : null
  return (
    <li
      className="bg-card flex min-w-0 flex-col gap-2 rounded-lg border p-3"
      data-testid="club-roster-member"
      data-membership-id={row.id}
      data-person-id={row.personId ?? ''}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-medium break-words" data-testid="club-roster-name">
          {name}
        </span>
        <StatusTag status={STATUS_VARIANT[status]}>{t(`groups.common.status.${status}`)}</StatusTag>
      </div>
      <p className="text-muted-foreground text-sm break-words">
        {[roleLabel(t, row.role, groupKind), age].filter(Boolean).join(' · ')}
      </p>
      {/* What other modules show next to a staff member (#1599); nothing while no widget is registered. */}
      <StaffRowSpot spotId={CLUB_GROUP_STAFF_ROW_SPOT} groupId={groupId} row={row} />
      {medical ? (
        <MedicalStatusTag
          item={medical}
          labels={medicalLabels}
          formatDate={medicalDate}
          personId={row.personId ?? undefined}
          data-testid="club-group-medical"
        />
      ) : null}
      {medical && onMedicalDate && row.personId ? (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="min-h-11 self-start"
          aria-label={t('groups.club.medical.setDateFor', { name })}
          data-testid="club-group-medical-date"
          data-person-id={row.personId}
          onClick={() => {
            if (row.personId) onMedicalDate(row.personId, name)
          }}
        >
          {t('groups.club.medical.setDate')}
        </Button>
      ) : null}
      <p className="text-muted-foreground text-sm tabular-nums" data-testid="club-roster-dates">
        {datesLine(t, row, locale)}
      </p>
      {canManage ? (
        <div className="flex flex-wrap gap-2" data-testid="club-roster-actions">
          {membershipActions(status).map((action) => {
            const label = t(`groups.memberships.actions.${action}`)
            return (
              <Button
                key={action}
                type="button"
                size="sm"
                variant={action === 'remove' ? 'destructive' : 'outline'}
                className="min-h-11"
                aria-label={t('groups.club.roster.actionFor', { action: label, name })}
                data-testid={`club-roster-${action}`}
                onClick={() => {
                  onAction(action, row)
                }}
              >
                {label}
              </Button>
            )
          })}
        </div>
      ) : null}
    </li>
  )
}

/**
 * "n of m joined" next to **Invite families** (family invitations after the import spec phase 2, REQ-FI04, J-FI02;
 * #1847): `GET /api/people/invitations/summary?groupId=`, read only when the link shows (`people.invitations.share`),
 * through the non-throwing client so no refusal reaches react-query; hidden while loading and on any error.
 */
function FamiliesJoinedSubtitle({ groupId }: { groupId: string }) {
  const t = useVocabularyT(useT())
  const summary = useQuery({
    queryKey: ['groups-club-families-joined', groupId],
    queryFn: async () => {
      const call = await apiCall<{ items?: { groupId: string; families: number; joined: number }[] }>(
        `/api/people/invitations/summary?groupId=${encodeURIComponent(groupId)}&pageSize=100`,
      )
      return call.ok ? (call.result?.items ?? []) : null
    },
    retry: false,
  })
  const row = summary.data?.find((item) => item.groupId === groupId)
  if (!row) return null
  return (
    <span className="text-muted-foreground" data-testid="club-group-families-joined">
      {t('groups.club.familiesJoined', { joined: row.joined, families: row.families })}
    </span>
  )
}

function Roster({ group }: { group: GroupDetail }) {
  const t = useVocabularyT(useT())
  const locale = useLocale()
  const today = useClubToday()
  const canManage = useCanManageGroups()
  // #1548: who enters medical dates (a coordinator for the own sections, the administrator); the save decides the scope.
  const canWriteMedical = useHasFeature('people.medical.manage')
  // The families of this group with a pending invitation (`people`, #868), for a coach or coordinator who shares links.
  const canInvite = useMemberNavFeatures(apiCall)?.includes('people.invitations.share') === true
  const queryClient = useQueryClient()
  const [view, setView] = React.useState<PeriodStatus>('active')
  const [sheet, setSheet] = React.useState<Sheets>(null)
  const [moveResult, setMoveResult] = React.useState<MoveChildrenResult | null>(null)

  const list = useInfiniteQuery({
    queryKey: ['groups-club-roster', group.id, view],
    initialPageParam: 1,
    queryFn: ({ pageParam }) =>
      fetchCrudList<MembershipRow>('groups/memberships', {
        groupId: group.id,
        status: view,
        sortField: 'roster',
        page: pageParam,
        pageSize: PAGE_SIZE,
      }),
    getNextPageParam: (last, pages) => (pages.length < (last.totalPages ?? 0) ? pages.length + 1 : undefined),
  })
  // Each view's total for its tab (one row per request; the list counts with the same filter).
  const counts = useQuery({
    queryKey: ['groups-club-roster-counts', group.id],
    queryFn: async () => {
      const totals = await Promise.all(
        ROSTER_VIEWS.map((status) =>
          fetchCrudList<MembershipRow>('groups/memberships', { groupId: group.id, status, page: 1, pageSize: 1 }),
        ),
      )
      return Object.fromEntries(ROSTER_VIEWS.map((status, index) => [status, totals[index]?.total ?? 0])) as Record<
        PeriodStatus,
        number
      >
    },
  })

  const refresh = React.useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['groups-club-roster', group.id] }),
      queryClient.invalidateQueries({ queryKey: ['groups-club-roster-counts', group.id] }),
      queryClient.invalidateQueries({ queryKey: ['groups-club-groups'] }),
      // The header shows the places "x / limit" (sign-up form spec REQ-J01).
      queryClient.invalidateQueries({ queryKey: ['groups-club-group', group.id] }),
    ])
  }, [queryClient, group.id])
  const endInstead = React.useCallback((row: MembershipRow) => {
    setSheet({ kind: 'end', row })
  }, [])
  const { remove, ConfirmDialogElement } = useRemoveMembership({ today, refresh, onEndInstead: endInstead })
  const onAction = (action: MembershipAction, row: MembershipRow) => {
    if (action === 'edit') setSheet({ kind: 'edit', row })
    else if (action === 'end') setSheet({ kind: 'end', row })
    else void remove(row)
  }
  const close = (open: boolean) => {
    if (!open) setSheet(null)
  }
  const openMedicalDate = React.useCallback((personId: string, name: string) => {
    setSheet({ kind: 'medical', personId, name })
  }, [])
  const refreshMedical = React.useCallback(async () => {
    await queryClient.invalidateQueries({ queryKey: ['groups-medical-status'] })
  }, [queryClient])

  const addButton = canManage ? (
    <Button
      type="button"
      className="min-h-11 w-full sm:w-auto"
      data-testid="club-roster-add"
      onClick={() => {
        setSheet({ kind: 'add' })
      }}
    >
      {t('groups.memberships.actions.add')}
    </Button>
  ) : null
  const loadedRows = list.data?.pages.flatMap((page) => page.items) ?? []
  // M-O1: the participants' medical statuses, once the roster is loaded; nothing while unknown or not allowed.
  const participantIds = loadedRows.flatMap((row) => (row.role === 'participant' && row.personId ? [row.personId] : []))
  const medicalStatuses = useMedicalStatuses(participantIds)
  const [notValidOnly, setNotValidOnly] = React.useState(false)
  const medicalOf = (row: MembershipRow): MedicalStatusItem | null =>
    row.role === 'participant' && row.personId ? (medicalStatuses.get(row.personId) ?? null) : null
  const medicalFilterShown = medicalStatuses.size > 0
  const filtering = medicalFilterShown && notValidOnly
  // M-23 (#1551): "{n} medicals to renew" counts red and orange; tapping it applies the filter "Medical: not valid".
  const toRenew = medicalsToRenewCount(medicalStatuses)
  const classParts = groupClassParts(group)
  const rows = filtering
    ? loadedRows.filter((row) => {
        const item = medicalOf(row)
        return item ? isMedicalNotValid(item.status) : false
      })
    : loadedRows
  let body: React.ReactNode
  if (!list.data && list.isFetching) {
    body = <MemberSkeleton shape="rows" label={t('groups.club.loading')} />
  } else if (!list.data) {
    body = (
      <ErrorMessage
        label={t('groups.club.errors.roster')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void list.refetch()}>
            {t('groups.club.retry')}
          </Button>
        }
      />
    )
  } else if (filtering && rows.length === 0 && loadedRows.length > 0) {
    body = (
      <p className="text-muted-foreground" data-testid="club-group-medical-filter-empty">
        {t('groups.club.medical.filterEmpty')}
      </p>
    )
  } else if (rows.length === 0) {
    body = (
      <div className="flex flex-col items-start gap-3" data-testid={`club-roster-empty-${view}`}>
        <p className="text-muted-foreground">
          {view === 'active' ? t('groups.club.roster.empty') : t(`groups.memberships.empty.${view}.title`)}
        </p>
        {view === 'active' ? addButton : null}
      </div>
    )
  } else {
    body = (
      <>
        <ul className="flex flex-col gap-2" data-testid="club-roster">
          {rows.map((row) => (
            <MemberCard
              key={row.id}
              row={row}
              groupId={group.id}
              groupKind={group.kind}
              today={today}
              canManage={canManage}
              onAction={onAction}
              medical={medicalOf(row)}
              onMedicalDate={canWriteMedical ? openMedicalDate : null}
            />
          ))}
        </ul>
        {list.hasNextPage ? (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 w-full"
            disabled={list.isFetchingNextPage}
            data-testid="club-roster-more"
            onClick={() => void list.fetchNextPage()}
          >
            {t('groups.club.roster.more')}
          </Button>
        ) : null}
      </>
    )
  }

  return (
    <>
      <header className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold break-words" data-testid="club-group-name">
          {group.name}
        </h1>
        {classParts.length > 0 ? (
          <p className="text-muted-foreground text-sm break-words" data-testid="club-group-class">
            {classParts.join(' · ')}
          </p>
        ) : null}
        <p className="text-muted-foreground text-sm" data-testid="group-places">
          {t('groups.groups.places', {
            places: placesText(group.participantCount ?? 0, group.placesLimit ?? null),
          })}
        </p>
        {/* The team's PZPN schedule and attendance exports (training outlines spec M-O9, #684), team preselected. */}
        <Link
          href={`/club/reports/pzpn?groupId=${encodeURIComponent(group.id)}`}
          className="text-primary inline-flex min-h-11 items-center self-start text-sm underline"
          data-testid="club-group-pzpn"
        >
          {t('groups.club.pzpnExport')}
        </Link>
        {canInvite ? (
          <span className="inline-flex flex-wrap items-center gap-x-1 self-start text-sm">
            <Link
              href={`${CLUB_INVITATIONS_HREF}?groupId=${encodeURIComponent(group.id)}`}
              className="text-primary inline-flex min-h-11 items-center underline"
              data-testid="club-group-invite-families"
            >
              {t('groups.club.inviteFamilies')}
            </Link>
            <FamiliesJoinedSubtitle groupId={group.id} />
          </span>
        ) : null}
        {/* Actions other modules add to the group, e.g. the sign-up QR code of `enrolment` (#869); `actingRole` is the
            group read's (`coach` first), so the coach's guardian contacts of `activities` show to a coach only (#1801). */}
        <InjectionSpot
          spotId="vereino:club:group:actions"
          context={{ groupId: group.id, actingRole: group.actingRole }}
        />
        {canManage ? null : (
          <p className="text-muted-foreground text-sm" data-testid="club-roster-read-only">
            {t('groups.club.roster.readOnly')}
          </p>
        )}
      </header>
      {moveResult ? (
        <MoveChildrenNotice
          result={moveResult}
          onDismiss={() => {
            setMoveResult(null)
          }}
          onUndone={async () => {
            setMoveResult(null)
            flash(t('groups.memberships.moveMany.undone'), 'success')
            await refresh()
          }}
        />
      ) : null}
      {canManage && loadedRows.length > 0 ? (
        <div className="flex flex-col gap-2 sm:flex-row">
          {addButton}
          {view === 'active' ? (
            <Button
              type="button"
              variant="outline"
              className="min-h-11 w-full sm:w-auto"
              data-testid="club-roster-move-many"
              onClick={() => {
                setSheet({ kind: 'moveMany' })
              }}
            >
              {t('groups.memberships.moveMany.action')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <Tabs
        value={view}
        onValueChange={(value) => {
          setView(ROSTER_VIEWS.find((entry) => entry === value) ?? 'active')
        }}
      >
        <TabsList aria-label={t('groups.memberships.views.label')} className="max-w-full overflow-x-auto">
          {ROSTER_VIEWS.map((status) => (
            <TabsTrigger key={status} value={status} className="min-h-11">
              {typeof counts.data?.[status] === 'number'
                ? t('groups.memberships.views.withCount', {
                    label: t(`groups.memberships.views.${status}`),
                    count: counts.data[status],
                  })
                : t(`groups.memberships.views.${status}`)}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value={view} className="flex flex-col gap-2">
          {medicalFilterShown ? (
            <p className="text-muted-foreground text-sm" data-testid="club-group-medical-hint">
              {t(canWriteMedical ? 'groups.club.medical.hintCoordinator' : 'groups.club.medical.hintCoach')}
            </p>
          ) : null}
          {medicalFilterShown ? (
            <div className="flex flex-wrap gap-2">
              <Button
                type="button"
                size="sm"
                variant={notValidOnly ? 'default' : 'outline'}
                className="min-h-11 rounded-full"
                aria-pressed={notValidOnly}
                data-testid="club-group-medical-filter"
                onClick={() => {
                  setNotValidOnly(!notValidOnly)
                }}
              >
                {t('groups.club.medical.filter')}
              </Button>
              {toRenew > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="h-auto min-h-11 rounded-full px-1"
                  data-testid="club-group-medical-renew"
                  data-count={toRenew}
                  onClick={() => {
                    setNotValidOnly(true)
                  }}
                >
                  <StatusTag status="warning">{medicalsToRenewText(t, locale, toRenew)}</StatusTag>
                </Button>
              ) : null}
            </div>
          ) : null}
          {body}
        </TabsContent>
      </Tabs>
      {sheet?.kind === 'add' || sheet?.kind === 'edit' ? (
        <MembershipDialog
          open
          surface="sheet"
          onOpenChange={close}
          groupId={group.id}
          groupKind={group.kind}
          today={today}
          membership={sheet.kind === 'edit' ? sheet.row : null}
          onSaved={async () => {
            flash(t('groups.memberships.flash.saved'), 'success')
            await refresh()
          }}
          onRefresh={() => void refresh()}
        />
      ) : null}
      {sheet?.kind === 'end' ? (
        <EndMembershipDialog
          open
          surface="sheet"
          onOpenChange={close}
          membership={sheet.row}
          today={today}
          onSaved={async () => {
            flash(t('groups.memberships.flash.ended'), 'success')
            await refresh()
          }}
          onRefresh={() => void refresh()}
        />
      ) : null}
      {sheet?.kind === 'moveMany' ? (
        <MoveChildrenDialog
          open
          surface="sheet"
          onOpenChange={close}
          groupId={group.id}
          today={today}
          initialSelectedIds={[]}
          onMoved={async (result) => {
            setMoveResult(result)
            await refresh()
          }}
        />
      ) : null}
      {sheet?.kind === 'medical' ? (
        <MedicalDateSheet
          open
          onOpenChange={close}
          personId={sheet.personId}
          name={sheet.name}
          onSaved={async () => {
            flash(t('groups.club.medical.dateSaved'), 'success')
            await refreshMedical()
          }}
          onRefresh={() => void refreshMedical()}
        />
      ) : null}
      {ConfirmDialogElement}
    </>
  )
}

function Group({ id }: { id: string }) {
  const t = useVocabularyT(useT())
  const query = useGroup(id)
  const back = (
    <Link href={CLUB_GROUPS_HREF} className="text-primary inline-flex min-h-11 items-center text-sm underline">
      {t('groups.club.back')}
    </Link>
  )
  if (!query.data && query.isFetching) return <MemberSkeleton shape="rows" label={t('groups.club.loading')} />
  if (!query.data) {
    return (
      <ErrorMessage
        label={t('groups.club.errors.group')}
        action={
          <Button type="button" variant="outline" className="min-h-11" onClick={() => void query.refetch()}>
            {t('groups.club.retry')}
          </Button>
        }
      />
    )
  }
  if (query.data.status !== 'ok') {
    const message =
      query.data.status === 'not_found'
        ? t('groups.club.notFound')
        : query.data.status === 'unlinked'
          ? t('foundation.errors.scope_unlinked')
          : t('groups.club.forbidden')
    return (
      <MemberNotFound
        back={back}
        title={t(query.data.status === 'not_found' ? 'groups.club.notFoundTitle' : 'groups.club.forbiddenTitle')}
        message={message}
        data-testid={`club-group-${query.data.status}`}
      />
    )
  }
  return (
    <>
      {back}
      {/* Section vocabulary spec REQ-SV02 (#1680): the roster speaks the group's section's words for people. */}
      <SectionVocabularyScope call={apiCall} sectionId={query.data.group.sectionId}>
        <Roster group={query.data.group} />
      </SectionVocabularyScope>
    </>
  )
}

export function ClubGroupPage({ groupId }: { groupId: string }) {
  return <GroupsClubFrame>{() => <Group id={groupId} />}</GroupsClubFrame>
}
