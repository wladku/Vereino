import { expect, test } from '@playwright/test'
import { familyFor } from '../_fixtures/attendance'
import { idsOf, previewBulk } from '../_fixtures/bulk-invitations'
import { assignRole, birthDateTurning, calendarDate, createClub, createPerson } from '../_fixtures/club'
import { addMembership } from '../_fixtures/groups'
import { invitedGuardianOf, pendingFamilies, takeLink } from '../_fixtures/invitation-links'
import { createGuardianship, endGuardianship, getGuardianship } from '../_fixtures/people'

// Personal invitation link spec phase 2 (#868; REQ-IL02, IL-D03, IL-D04; IL-AC-03): TEST-IL03 — who may not take a
// family's link. The pool instructor and the pool coordinator do not see a guardian whose only child plays in Żaki
// and get 404 for the link, as for an unknown id; a guardian without the feature gets 403 from both routes; a group of
// another coach yields an empty list; the administrator of another club gets 404; an active account answers 409.
// The coach and the coordinator of Żaki never reach an invited guardian who holds a staff role, or one with another
// child outside their groups and sections: both are absent from their list and 404, while the administrator takes both.
// The same holds for a guardian with another active child in no group at all, and for a guardian who is a participant
// of a group themself (wards are read from the guardianships; the guardian's own memberships count).
test.describe.configure({ timeout: 420_000 })

test('TEST-IL03 staff outside the child’s group, members and other clubs cannot take a family’s link', async ({
  request,
}) => {
  const club = await createClub(request, 'test-il03')
  const other = await createClub(request, 'test-il03-b')
  try {
    const family = await familyFor(request, club)
    const guardian = await invitedGuardianOf(request, club, family.other.child.personId, {
      firstName: 'Dorota',
      lastName: 'Poza',
    })

    // The pool instructor and the pool coordinator: the family is not listed, and the link is 404 like an unknown id.
    for (const staff of [family.instructor, family.poolCoordinator]) {
      const list = await pendingFamilies(request, staff.token)
      expect(list.status, JSON.stringify(list.body)).toBe(200)
      expect(list.body?.items?.some((item) => item.personId === guardian.personId)).toBe(false)
      const refused = await takeLink(request, staff.token, guardian.personId)
      expect(refused.status, JSON.stringify(refused.body)).toBe(404)
      const unknown = await takeLink(request, staff.token, '00000000-0000-4000-8000-000000000000')
      expect(unknown.status).toBe(refused.status)
    }

    // The coach of Żaki asking for the pool group's families gets an empty list.
    const narrowed = await pendingFamilies(request, family.coach.token, `groupId=${family.poolGroup}`)
    expect(narrowed.status).toBe(200)
    expect(narrowed.body?.items).toEqual([])

    // A guardian (no `people.invitations.share`): 403 from both routes.
    expect((await pendingFamilies(request, family.guardian.token)).status).toBe(403)
    expect((await takeLink(request, family.guardian.token, guardian.personId)).status).toBe(403)

    // The administrator of another club: 404 for this club's person.
    const foreign = await takeLink(request, other.adminToken, guardian.personId)
    expect(foreign.status, JSON.stringify(foreign.body)).toBe(404)

    // An invited guardian of a Żaki child who also holds a staff role (treasurer): not for the coach or the coordinator.
    const withRole = await invitedGuardianOf(request, club, family.other.child.personId, {
      firstName: 'Teresa',
      lastName: 'Skarbnik',
    })
    await assignRole(request, club.adminToken, {
      personId: withRole.personId,
      role: 'treasurer',
      validFrom: calendarDate(),
    })
    // An invited guardian of a Żaki child who also guards a child in the pool group: not for Żaki's staff either.
    const twoSections = await invitedGuardianOf(request, club, family.other.child.personId, {
      firstName: 'Wanda',
      lastName: 'Dwojga',
    })
    await createGuardianship(request, club.adminToken, {
      guardianPersonId: twoSections.personId,
      wardPersonId: family.younger.personId,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })
    // An invited guardian of a Żaki child who also guards a child that is in no group: not for Żaki's staff.
    const ungroupedWard = await invitedGuardianOf(request, club, family.other.child.personId, {
      firstName: 'Zofia',
      lastName: 'Bezgrupy',
    })
    const ungroupedChild = await createPerson(request, club.adminToken, {
      firstName: 'Olek',
      lastName: 'Bezgrupy',
      birthDate: birthDateTurning(9),
    })
    await createGuardianship(request, club.adminToken, {
      guardianPersonId: ungroupedWard.personId,
      wardPersonId: ungroupedChild,
      isPrimaryPayer: false,
      consents: { regulations: true },
      validFrom: calendarDate(-30),
    })
    // An invited guardian of a Żaki child who is a participant of a group themself: not for Żaki's staff, wherever
    // the group is (Żaki itself, or the pool group).
    const ownMemberships = []
    for (const [firstName, groupId] of [
      ['Ewa', family.zaki],
      ['Jan', family.poolGroup],
    ] as const) {
      const participant = await invitedGuardianOf(request, club, family.other.child.personId, {
        firstName,
        lastName: 'Uczestnik',
      })
      await addMembership(request, club.adminToken, {
        groupId,
        personId: participant.personId,
        role: 'participant',
        validFrom: calendarDate(-30),
      })
      ownMemberships.push(participant)
    }
    const refusedTargets = [withRole, twoSections, ungroupedWard, ...ownMemberships]
    for (const staff of [family.coach, family.academyCoordinator]) {
      const list = await pendingFamilies(request, staff.token)
      expect(list.status, JSON.stringify(list.body)).toBe(200)
      for (const target of refusedTargets) {
        expect(list.body?.items?.some((item) => item.personId === target.personId)).toBe(false)
        const refused = await takeLink(request, staff.token, target.personId)
        expect(refused.status, JSON.stringify(refused.body)).toBe(404)
      }
    }
    for (const target of refusedTargets) {
      const allowed = await takeLink(request, club.adminToken, target.personId)
      expect(allowed.status, JSON.stringify(allowed.body)).toBe(200)
    }

    // An active account: 409 `invitation_not_pending`, for the coach as for the administrator.
    const active = await takeLink(request, family.coach.token, family.other.guardian.personId)
    expect(active.status, JSON.stringify(active.body)).toBe(409)
    expect(active.body?.code).toBe('invitation_not_pending')
  } finally {
    await other.cleanup()
    await club.cleanup()
  }
})

// The share scope counts what an account reaches from today on: a guardianship or a participant membership that starts
// later counts like a current one (as a staff role does), an ended one does not. Every guardian below is invited and
// guards the Żaki child; the coach and the coordinator of Żaki's section take a link (and see the guardian in the
// coordinator's bulk plan) only when everything counted lies in Żaki.
test('TEST-IL03 guardianships and memberships that start later count for the share scope, ended ones do not', async ({
  request,
}) => {
  const club = await createClub(request, 'test-il03-later')
  try {
    const family = await familyFor(request, club)
    const admin = club.adminToken
    const later = calendarDate(10)
    const since = calendarDate(-60)
    const ended = calendarDate(-10)
    const child = async (
      firstName: string,
      memberships: { groupId: string; validFrom: string; validTo?: string }[],
    ) => {
      const personId = await createPerson(request, admin, {
        firstName,
        lastName: 'Później',
        birthDate: birthDateTurning(9),
      })
      for (const membership of memberships) {
        await addMembership(request, admin, { ...membership, personId, role: 'participant' })
      }
      return personId
    }
    const guardianOf = async (
      firstName: string,
      extra?: { wardPersonId: string; validFrom: string; endedOn?: string },
    ) => {
      const guardian = await invitedGuardianOf(request, club, family.other.child.personId, {
        firstName,
        lastName: 'Później',
      })
      if (extra) {
        const id = await createGuardianship(request, admin, {
          guardianPersonId: guardian.personId,
          wardPersonId: extra.wardPersonId,
          isPrimaryPayer: false,
          consents: { regulations: true },
          validFrom: extra.validFrom,
        })
        if (extra.endedOn) {
          const link = await getGuardianship(request, admin, id)
          const end = await endGuardianship(request, admin, id, link.body?.updatedAt, extra.endedOn)
          expect(end.status, JSON.stringify(end.body)).toBe(200)
        }
      }
      return guardian
    }

    const poolChild = await child('Piotr', [{ groupId: family.poolGroup, validFrom: since }])
    const zakiChild = await child('Kamil', [{ groupId: family.zaki, validFrom: since }])
    const zakiThenPool = await child('Lena', [
      { groupId: family.zaki, validFrom: since },
      { groupId: family.poolGroup, validFrom: later },
    ])
    const zakiLater = await child('Maja', [{ groupId: family.zaki, validFrom: later }])
    const poolEnded = await child('Natan', [
      { groupId: family.zaki, validFrom: since },
      { groupId: family.poolGroup, validFrom: since, validTo: ended },
    ])

    const outside = [
      // A guardianship that starts later, of a child in the pool group.
      await guardianOf('Adam', { wardPersonId: poolChild, validFrom: later }),
      // A guardianship of a Żaki child who joins the pool group later.
      await guardianOf('Beata', { wardPersonId: zakiThenPool, validFrom: since }),
      // The guardian's own participant membership that starts later.
      await (async () => {
        const guardian = await guardianOf('Cezary')
        await addMembership(request, admin, {
          groupId: family.zaki,
          personId: guardian.personId,
          role: 'participant',
          validFrom: later,
        })
        return guardian
      })(),
    ]
    const inside = [
      // A guardianship that starts later, of a Żaki child.
      await guardianOf('Dorota', { wardPersonId: zakiChild, validFrom: later }),
      // A guardianship of a child whose only membership, in Żaki, starts later.
      await guardianOf('Edyta', { wardPersonId: zakiLater, validFrom: since }),
      // An ended guardianship of a child in the pool group.
      await guardianOf('Feliks', { wardPersonId: poolChild, validFrom: since, endedOn: ended }),
      // A guardianship of a Żaki child whose pool membership has ended.
      await guardianOf('Grażyna', { wardPersonId: poolEnded, validFrom: since }),
    ]

    const plan = await previewBulk(request, family.academyCoordinator.token)
    expect(plan.status, JSON.stringify(plan.body)).toBe(200)
    const invited = idsOf(plan.body?.items?.invited)
    for (const staff of [family.coach, family.academyCoordinator]) {
      const list = await pendingFamilies(request, staff.token)
      expect(list.status, JSON.stringify(list.body)).toBe(200)
      for (const target of outside) {
        expect(list.body?.items?.some((item) => item.personId === target.personId)).toBe(false)
        const refused = await takeLink(request, staff.token, target.personId)
        expect(refused.status, `${target.firstName} ${JSON.stringify(refused.body)}`).toBe(404)
      }
      for (const target of inside) {
        expect(list.body?.items?.some((item) => item.personId === target.personId)).toBe(true)
        const taken = await takeLink(request, staff.token, target.personId)
        expect(taken.status, `${target.firstName} ${JSON.stringify(taken.body)}`).toBe(200)
      }
    }
    for (const target of outside) {
      expect(invited).not.toContain(target.personId)
      const allowed = await takeLink(request, admin, target.personId)
      expect(allowed.status, `${target.firstName} ${JSON.stringify(allowed.body)}`).toBe(200)
    }
    for (const target of inside) expect(invited).toContain(target.personId)
  } finally {
    await club.cleanup()
  }
})
