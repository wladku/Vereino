import { expect, test } from '@playwright/test'
import { setRoleAclFeatures } from '@open-mercato/core/helpers/integration/authFixtures'
import { expectOperation, redoByLogId, undoByToken } from '@open-mercato/core/helpers/integration/undoHarness'
import {
  OPTIMISTIC_LOCK_HEADER,
  bootstrapAdmin,
  calendarDate,
  call,
  createClub,
  createPerson,
  getPerson,
} from '../_fixtures/club'
import { signInWithPassword } from '../_fixtures/auth'

// ISSUE-1975 (foundation spec AC-F01): a redo re-checks the current scope like an undo does. The redo replays
// `people.persons.update` through `execute` without a lock token, so `authorizeScoped` runs with the grants the user
// holds at redo time: after the administrator lost `club_admin` the redo answers 403 `scope_denied` and the record
// stays undone; with the grant back, the same redo succeeds (control).
test.describe.configure({ timeout: 300_000 })

type UpdateResult = { ok?: boolean; updatedAt?: string; code?: string }

test('ISSUE-1975 a redo is refused after the user lost the grant, and succeeds once it is back', async ({
  request,
}) => {
  test.setTimeout(300_000)
  const club = await createClub(request, 'issue-1975')
  try {
    // No Vereino role grants redo today, so the administrator's platform role gets the feature (as in TEST-F01).
    await setRoleAclFeatures(request, club.superToken, {
      roleId: club.tenant.roleId,
      features: ['audit_logs.view_self', 'audit_logs.undo_self', 'audit_logs.redo_self'],
    })
    const personId = await createPerson(request, club.adminToken, { firstName: 'Ola', lastName: 'Nowak' })
    const detail = await getPerson(request, club.adminToken, personId)
    expect(detail.status).toBe(200)

    // A scoped command, then its undo, while the grant is held.
    const updated = await call<UpdateResult>(request, 'PUT', '/api/people/persons', club.adminToken, {
      data: { id: personId, firstName: 'Olga' },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(detail.body?.updatedAt) },
    })
    expect(updated.status, JSON.stringify(updated.body)).toBe(200)
    const operation = expectOperation(updated.response, 'update to redo')
    const undone = await undoByToken(request, club.adminToken, operation.undoToken)
    expect(undone.status(), await undone.text()).toBe(200)
    expect((await getPerson(request, club.adminToken, personId)).body?.firstName).toBe('Ola')

    // The administrator loses the club_admin grant.
    const assignments = await call<{ items?: { id: string; role: string; updatedAt: string }[] }>(
      request,
      'GET',
      `/api/people/role-assignments?personId=${club.adminPersonId}`,
      club.adminToken,
    )
    const adminAssignment = assignments.body?.items?.find((item) => item.role === 'club_admin')
    expect(adminAssignment).toBeTruthy()
    const ended = await call(request, 'PUT', '/api/people/role-assignments', club.adminToken, {
      data: { id: adminAssignment?.id, validFrom: '2020-01-01', validTo: calendarDate(-1) },
      headers: { [OPTIMISTIC_LOCK_HEADER]: String(adminAssignment?.updatedAt) },
    })
    expect(ended.status, JSON.stringify(ended.body)).toBe(200)

    // The redo is refused against the current scope.
    const refused = await redoByLogId(request, club.adminToken, operation.logId)
    const refusedText = await refused.text()
    expect(refused.status(), refusedText).toBe(403)
    expect((JSON.parse(refusedText) as { code?: string }).code).toBe('scope_denied')

    // Control: the grant is back (the idempotent bootstrap adds an active club_admin assignment and syncs the roles).
    // The refused redo wrote nothing, and the same redo now succeeds.
    // Regaining club_admin brings the second-factor requirement, which ends the user's sessions (DD-2F10), so the same
    // user signs in again uncached, with the second factor (a redo is `redo_self`: the same user).
    bootstrapAdmin(club.tenant, club.adminUserId)
    const adminToken = await signInWithPassword(request, club.tenant.email, club.tenant.password)
    const stillUndone = await getPerson(request, adminToken, personId)
    expect(stillUndone.status, JSON.stringify(stillUndone.body)).toBe(200)
    expect(stillUndone.body?.firstName).toBe('Ola')
    const redone = await redoByLogId(request, adminToken, operation.logId)
    expect(redone.status(), await redone.text()).toBe(200)
    expect((await getPerson(request, adminToken, personId)).body?.firstName).toBe('Olga')
  } finally {
    await club.cleanup()
  }
})
