import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  VEREINO_ROLES,
  authRolesFor,
  catalogueAuthRoles,
  catalogueRoleFeatures,
  desiredRoles,
  expandImpliedRoles,
  isCatalogueAuthRole,
  isVereinoAuthRole,
  roleCatalogue,
  rolesForAssignments,
  sameRoleSet,
  SECOND_FACTOR_REQUIRED_FEATURE,
  gainsSecondFactorRequirement,
} from '../roles.ts'

const TODAY = '2026-10-27'

test('the catalogue holds the five phase 1 roles (Q17), the facility attendant, the treasurer and the derived maintenance planner', () => {
  assert.deepEqual(catalogueAuthRoles(), [
    'vereino_club_admin',
    'vereino_coach',
    'vereino_coordinator',
    'vereino_facility_operator',
    'vereino_maintenance_planner',
    'vereino_member',
    'vereino_payer',
    'vereino_treasurer',
  ])
  assert.deepEqual(VEREINO_ROLES, [
    'club_admin',
    'coordinator',
    'coach',
    'facility_operator',
    'treasurer',
    'member',
    'payer',
    'maintenance_planner',
  ])
  assert.deepEqual(roleCatalogue.facility_operator.features, [
    'facilities.view',
    'facilities.rentals.manage',
    'facilities.log.write',
    'facilities.incidents.manage',
    'dashboards.view',
  ])
  assert.equal(roleCatalogue.facility_operator.requiresScope, 'place')
  assert.ok(!roleCatalogue.facility_operator.features.includes('facilities.rentals.approve'))
  assert.deepEqual(authRolesFor(['facility_operator']), ['vereino_facility_operator', 'vereino_member'])
  assert.deepEqual(roleCatalogue.maintenance_planner.features, ['facilities.maintenance.manage'])
  assert.equal(roleCatalogue.maintenance_planner.implies, undefined)
  assert.ok(!roleCatalogue.coordinator.features.includes('facilities.maintenance.manage'))
  assert.equal(roleCatalogue.coordinator.requiresScope, 'section')
  assert.equal(roleCatalogue.club_admin.requiresScope, null)
})

test('the club administrator and the treasurer enter the club Stripe keys, nothing more of the gateway (#1147)', () => {
  for (const role of ['club_admin', 'treasurer']) {
    const features = roleCatalogue[role].features
    assert.ok(features.includes('gateway_stripe.view'), role)
    assert.ok(features.includes('gateway_stripe.configure'), role)
    assert.equal(
      features.some((feature) => feature.startsWith('payment_gateways.') || feature.startsWith('integrations.')),
      false,
      role,
    )
  }
})

test('the treasurer holds the finance features only (payments spec DD-33, #245)', () => {
  assert.deepEqual(roleCatalogue.treasurer.features, [
    'payments.view',
    'payments.manage',
    'payments.bank.import',
    'payments.cash.record',
    'payments.cash.settle',
    'payments.orders.manage',
    'payments.course_leaves.manage',
    'gateway_stripe.view',
    'gateway_stripe.configure',
    'dashboards.view',
    'foundation.second_factor.required',
  ])
  for (const prefix of [
    'people.',
    'groups.',
    'activities.',
    'club_core.',
    'facilities.',
    'communication.',
    'payment_gateways.',
    'integrations.',
  ]) {
    assert.equal(
      roleCatalogue.treasurer.features.some((feature) => feature.startsWith(prefix)),
      false,
      prefix,
    )
  }
  assert.equal(roleCatalogue.treasurer.requiresScope, null)
  assert.deepEqual(authRolesFor(['treasurer']), ['vereino_member', 'vereino_treasurer'])
  assert.deepEqual(rolesForAssignments([{ role: 'treasurer', validFrom: '2026-01-01', validTo: null }], TODAY), [
    'vereino_member',
    'vereino_treasurer',
  ])
})

test('catalogueRoleFeatures returns copies keyed by auth role', () => {
  const features = catalogueRoleFeatures()
  assert.deepEqual(features.vereino_payer, ['payments.view_own', 'payments.pay_online', 'payments.orders.place'])
  assert.deepEqual(features.vereino_member, [
    'people.self',
    'foundation.identity.self',
    'activities.attendance.declare',
    'communication.view',
    'lifts.use',
    'duties.use',
    'web_push.use',
    'account_links.use',
    'notifications.view',
    'club_documents.confirm',
  ])
  // In-app notifications (#1665): every assignable role implies `member`, so each of them sees its own notices.
  for (const role of ['club_admin', 'coordinator', 'coach', 'facility_operator', 'treasurer']) {
    assert.ok(expandImpliedRoles([role]).includes('member'), role)
  }
  // Parent lifts (#923): the coach and the coordinator see the Transport tab and the counts; a member does not.
  assert.ok(features.vereino_coach.includes('lifts.transport.view'))
  assert.ok(features.vereino_coordinator.includes('lifts.transport.view'))
  assert.ok(!features.vereino_member.includes('lifts.transport.view'))
  // The administrator holds it too, so it may grant the coach and coordinator roles (TEST-005).
  assert.ok(features.vereino_club_admin.includes('lifts.transport.view'))
  // Volunteer duties (#1126): the coach puts slots on sessions, the coordinator also releases and sees phones.
  assert.ok(features.vereino_coach.includes('duties.manage'))
  assert.ok(!features.vereino_coach.includes('duties.coordinate'))
  assert.ok(features.vereino_coordinator.includes('duties.manage'))
  assert.ok(features.vereino_coordinator.includes('duties.coordinate'))
  assert.ok(features.vereino_club_admin.includes('duties.*'))
  // Bulk family invitation (Q-FI01, #1847): the coordinator sends for the own sections; a coach never does.
  assert.ok(features.vereino_coordinator.includes('people.invitations.bulk'))
  assert.ok(!features.vereino_coach.includes('people.invitations.bulk'))
  assert.ok(!features.vereino_member.includes('people.invitations.bulk'))
  // Club documents (#1697): every member confirms for themself or the wards; only the administrator writes them.
  assert.ok(features.vereino_club_admin.includes('club_documents.*'))
  assert.ok(!features.vereino_coordinator.includes('club_documents.manage'))
  assert.ok(!features.vereino_treasurer.includes('club_documents.manage'))
  // Social sign-in (#566): own identities follow `people.self`; the club administrator manages anyone's.
  assert.ok(features.vereino_coach.includes('foundation.identity.self'))
  assert.ok(features.vereino_club_admin.includes('foundation.identity.manage'))
  assert.ok(features.vereino_club_admin.includes('people.*'))
  assert.ok(features.vereino_club_admin.includes('dashboards.view'))
  // Q-N03 (navigation spec REQ-N04, #260): the coordinator and the attendant open the dashboard; a coach does not.
  assert.ok(features.vereino_coordinator.includes('dashboards.view'))
  assert.ok(features.vereino_facility_operator.includes('dashboards.view'))
  assert.ok(!features.vereino_coach.includes('dashboards.view'))
  assert.ok(!features.vereino_member.includes('dashboards.view'))
  assert.ok(features.vereino_club_admin.includes('dictionaries.*'))
  assert.equal(
    features.vereino_coordinator.some((feature) => feature.startsWith('dictionaries.')),
    false,
  )
  assert.ok(features.vereino_coordinator.includes('communication.cases.manage'))
  assert.ok(features.vereino_coordinator.includes('groups.view'))
  assert.ok(features.vereino_coordinator.includes('groups.manage'))
  assert.ok(features.vereino_coordinator.includes('activities.view'))
  assert.ok(features.vereino_coordinator.includes('activities.manage'))
  // Club events spec REQ-T06 (#377): the coordinator adds an external place, never through `club_core.manage`.
  assert.ok(features.vereino_coordinator.includes('club_core.places.add_external'))
  assert.ok(!features.vereino_coordinator.includes('club_core.manage'))
  assert.ok(!features.vereino_coach.includes('club_core.places.add_external'))
  assert.ok(features.vereino_coach.includes('activities.coach'))
  features.vereino_payer.push('mutated')
  assert.equal(roleCatalogue.payer.features.includes('mutated'), false)
})

test('isVereinoAuthRole recognises the vereino_ prefix only', () => {
  assert.equal(isVereinoAuthRole('vereino_coach'), true)
  assert.equal(isVereinoAuthRole('admin'), false)
  assert.equal(isVereinoAuthRole('vereino'), false)
})

test('implications expand transitively and without duplicates', () => {
  assert.deepEqual(expandImpliedRoles(['coach', 'coordinator', 'coach']), ['coordinator', 'coach', 'member'])
  assert.deepEqual(expandImpliedRoles(['payer']), ['payer'])
  assert.deepEqual(expandImpliedRoles([]), [])
  assert.deepEqual(authRolesFor(['coordinator']), ['vereino_coordinator', 'vereino_member'])
})

test('rolesForAssignments keeps the assignments active today', () => {
  const assignments = [
    { role: 'coordinator', validFrom: '2026-01-01', validTo: '2026-10-26' },
    { role: 'coach', validFrom: '2026-10-27', validTo: null },
    { role: 'club_admin', validFrom: '2026-10-28', validTo: null },
  ]
  assert.deepEqual(rolesForAssignments(assignments, TODAY), ['vereino_coach', 'vereino_member'])
  assert.deepEqual(rolesForAssignments(assignments, '2026-10-28'), [
    'vereino_club_admin',
    'vereino_coach',
    'vereino_member',
  ])
  assert.deepEqual(rolesForAssignments([], TODAY), [])
})

test('desiredRoles keeps roles outside vereino_* and adds the derived roles (DD-F05)', () => {
  const roles = desiredRoles(
    {
      currentRoles: ['admin', 'vereino_coordinator', 'employee', 'vereino_payer'],
      assignments: [{ role: 'coach', validFrom: '2026-01-01', validTo: null }],
      hasAccount: true,
      payerEligible: true,
    },
    TODAY,
  )
  assert.deepEqual(roles, ['admin', 'employee', 'vereino_coach', 'vereino_member', 'vereino_payer'])
})

test('desiredRoles drops every vereino_* role that is no longer earned', () => {
  const roles = desiredRoles(
    {
      currentRoles: ['vereino_coordinator', 'vereino_payer'],
      assignments: [],
      hasAccount: false,
      payerEligible: false,
    },
    TODAY,
  )
  assert.deepEqual(roles, [])
  assert.deepEqual(desiredRoles({ currentRoles: [], assignments: [], hasAccount: true, payerEligible: false }, TODAY), [
    'vereino_member',
  ])
})

test('desiredRoles adds vereino_maintenance_planner only for a place maintainer (DD-36)', () => {
  const base = {
    currentRoles: ['vereino_maintenance_planner'],
    assignments: [],
    hasAccount: true,
    payerEligible: false,
  }
  assert.deepEqual(desiredRoles({ ...base, maintenancePlanner: true }, TODAY), [
    'vereino_maintenance_planner',
    'vereino_member',
  ])
  assert.deepEqual(desiredRoles({ ...base, maintenancePlanner: false }, TODAY), ['vereino_member'])
  assert.deepEqual(desiredRoles(base, TODAY), ['vereino_member'])
})

test('isCatalogueAuthRole recognises the catalogue roles only (#1717)', () => {
  for (const role of VEREINO_ROLES) assert.equal(isCatalogueAuthRole(roleCatalogue[role].authRole), true)
  assert.equal(isCatalogueAuthRole('vereino_referee'), false)
  assert.equal(isCatalogueAuthRole('member'), false)
})

test('desiredRoles keeps a held module-declared role, also with the vereino_ prefix (#1717)', () => {
  const base = { assignments: [], hasAccount: true, payerEligible: false, declaredRoles: ['vereino_referee'] }
  assert.deepEqual(desiredRoles({ ...base, currentRoles: ['vereino_referee', 'vereino_other'] }, TODAY), [
    'vereino_member',
    'vereino_referee',
  ])
  // Declared but not held: the sync grants nothing; the declaring module grants it.
  assert.deepEqual(desiredRoles({ ...base, currentRoles: [] }, TODAY), ['vereino_member'])
  // Without the declaration the same role goes, as before.
  assert.deepEqual(
    desiredRoles({ currentRoles: ['vereino_referee'], assignments: [], hasAccount: true, payerEligible: false }, TODAY),
    ['vereino_member'],
  )
})

test('desiredRoles never keeps a catalogue role a module declares (#1717)', () => {
  const roles = desiredRoles(
    {
      currentRoles: ['vereino_club_admin', 'vereino_payer', 'vereino_referee'],
      assignments: [],
      hasAccount: true,
      payerEligible: false,
      declaredRoles: ['vereino_club_admin', 'vereino_payer', 'vereino_referee'],
    },
    TODAY,
  )
  assert.deepEqual(roles, ['vereino_member', 'vereino_referee'])
})

test('desiredRoles adds no vereino_member for a module-owned account (#1717)', () => {
  const base = {
    currentRoles: ['vereino_member', 'vereino_referee', 'platform-role'],
    assignments: [],
    hasAccount: true,
    payerEligible: false,
    declaredRoles: ['vereino_referee'],
  }
  assert.deepEqual(desiredRoles({ ...base, moduleOwnedAccount: true }, TODAY), ['platform-role', 'vereino_referee'])
  // Only the hasAccount rule is skipped: an assignment and the payer rule still grant their roles.
  assert.deepEqual(
    desiredRoles(
      {
        ...base,
        moduleOwnedAccount: true,
        payerEligible: true,
        assignments: [{ role: 'coach', validFrom: '2026-01-01', validTo: null }],
      },
      TODAY,
    ),
    ['platform-role', 'vereino_coach', 'vereino_member', 'vereino_payer', 'vereino_referee'],
  )
  // Unchanged default: an account not marked as module-owned keeps vereino_member.
  assert.deepEqual(desiredRoles({ ...base, moduleOwnedAccount: false }, TODAY), [
    'platform-role',
    'vereino_member',
    'vereino_referee',
  ])
})

test('sameRoleSet compares as sets', () => {
  assert.equal(sameRoleSet(['b', 'a'], ['a', 'b', 'a']), true)
  assert.equal(sameRoleSet(['a'], ['a', 'b']), false)
  assert.equal(sameRoleSet(['a', 'c'], ['a', 'b']), false)
  assert.equal(sameRoleSet([], []), true)
})

test('the second-factor requirement is seeded on the administrator and the treasurer only (#736, DD-2F02)', () => {
  assert.equal(SECOND_FACTOR_REQUIRED_FEATURE, 'foundation.second_factor.required')
  const features = catalogueRoleFeatures()
  const holders = Object.entries(features)
    .filter(([, list]) => list.includes(SECOND_FACTOR_REQUIRED_FEATURE))
    .map(([role]) => role)
    .sort()
  assert.deepEqual(holders, ['vereino_club_admin', 'vereino_treasurer'])
  assert.ok(features.vereino_club_admin.includes('foundation.second_factor.reset'))
  // No wildcard grants it by accident: no role holds `foundation.*` or `*`.
  for (const list of Object.values(features)) {
    assert.ok(!list.includes('foundation.*') && !list.includes('*'))
  }
})

test('no Vereino role holds an API key feature, so a required user cannot skip the sign-in (#736)', () => {
  for (const [role, list] of Object.entries(catalogueRoleFeatures())) {
    assert.ok(!list.some((feature) => feature.startsWith('api_keys.')), role)
  }
})

test('gainsSecondFactorRequirement: only a new grant of a requiring role counts (#736, DD-2F10)', () => {
  assert.equal(gainsSecondFactorRequirement(['vereino_coach'], ['vereino_coach', 'vereino_treasurer']), true)
  assert.equal(gainsSecondFactorRequirement([], ['vereino_club_admin']), true)
  assert.equal(gainsSecondFactorRequirement(['vereino_treasurer'], ['vereino_treasurer', 'vereino_club_admin']), false)
  assert.equal(gainsSecondFactorRequirement(['vereino_club_admin'], ['vereino_coach']), false)
  assert.equal(gainsSecondFactorRequirement(['vereino_coach'], ['vereino_coach', 'superadmin']), false)
})
