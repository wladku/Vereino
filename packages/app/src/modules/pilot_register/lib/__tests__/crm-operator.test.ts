// The operator's CRM features and pipeline (operator CRM spec DD-CR02, DD-CR06, Q-CR01, Q-CR04; #1444).
import { describe, expect, it } from '@jest/globals'
import {
  OPERATOR_DASHBOARD_FEATURE,
  OPERATOR_USER_LIST_FEATURE,
  VEREINO_PILOTS_PIPELINE_NAME,
  operatorCrmFeatures,
  vereinoPilotStages,
} from '../crm-operator'

describe('operatorCrmFeatures', () => {
  it('keeps every customers feature except the mailbox, adds the dashboard feature, sorted and unique', () => {
    expect(
      operatorCrmFeatures([
        'customers.people.view',
        'customers.deals.manage',
        'customers.email.compose',
        'customers.email.view_private',
        'customers.*',
        'customers.people.view',
        'dashboards.view',
        'sales.orders.view',
      ]),
    ).toEqual(['auth.users.list', 'customers.deals.manage', 'customers.people.view', OPERATOR_DASHBOARD_FEATURE])
  })

  it('holds only the dashboard and user-list features when no customers feature is installed', () => {
    expect(operatorCrmFeatures([])).toEqual([OPERATOR_USER_LIST_FEATURE, 'dashboards.view'])
  })
})

describe('the Vereino pilots pipeline', () => {
  it('has one name in every language and seven stages in order', () => {
    expect(VEREINO_PILOTS_PIPELINE_NAME).toBe('Vereino pilots')
    expect(vereinoPilotStages('en')).toEqual(['Contact', 'Demo', 'Pilot', 'Deciding', 'Paid', 'Refused', 'Silent'])
    expect(vereinoPilotStages('pl')).toEqual(['Kontakt', 'Demo', 'Pilotaż', 'Decyzja', 'Płaci', 'Odmowa', 'Cisza'])
  })

  it('falls back to English for another language and returns a fresh list', () => {
    expect(vereinoPilotStages('de')).toEqual(vereinoPilotStages('en'))
    const stages = vereinoPilotStages('pl')
    stages.pop()
    expect(vereinoPilotStages('pl')).toHaveLength(7)
  })
})
