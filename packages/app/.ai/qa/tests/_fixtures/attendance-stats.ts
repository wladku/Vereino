import { withClient } from '@open-mercato/core/helpers/integration/dbFixtures'
import { addDays } from './activities'
import type { Club } from './club'

// Attendance statistics (E51, #1687, #1706): sessions moved into the past and marked straight in the database, so a
// test builds a season of settled trainings without walking every attendance list.

/** Moves a session to 17:00–18:30 club time on `date` with `status`. */
export async function placeSession(id: string, date: string, status: 'planned' | 'done' | 'cancelled'): Promise<void> {
  await withClient((client) =>
    client.query(
      `update activities_occurrences
          set start_at = (($1::date + '17:00'::time) at time zone 'Europe/Warsaw'),
              end_at = (($1::date + '18:30'::time) at time zone 'Europe/Warsaw'),
              status = $2
        where id = $3`,
      [date, status, id],
    ),
  )
}

export type StatsMark = { personId: string; actual: 'present' | 'late' | 'absent'; excused?: boolean }

/** The coach's marks on a session of `date` (an excused absence: a final "no" declared the day before). */
export async function markSession(
  club: Club,
  occurrenceId: string,
  date: string,
  marks: readonly StatsMark[],
): Promise<void> {
  await withClient(async (client) => {
    for (const mark of marks) {
      await client.query(
        `insert into activities_attendances (id, tenant_id, organization_id, occurrence_id, person_id, declared,
           declaration_status, declared_at, source, actual, marked_by_person_id, marked_as_role, created_at, updated_at)
         values (gen_random_uuid(), $1, $2, $3, $4, $5, 'final', $6, 'staff', $7, $8, 'coach', now(), now())`,
        [
          club.tenant.tenantId,
          club.tenant.organizationId,
          occurrenceId,
          mark.personId,
          mark.excused ? 'no' : 'unknown',
          mark.excused ? `${addDays(date, -1)}T12:00:00Z` : null,
          mark.actual,
          club.adminPersonId,
        ],
      )
    }
  })
}

/** Gives a group a `groups` season. */
export async function setSeason(groupId: string, seasonId: string): Promise<void> {
  await withClient((client) =>
    client.query(`update groups_groups set season_id = $1 where id = $2`, [seasonId, groupId]),
  )
}
