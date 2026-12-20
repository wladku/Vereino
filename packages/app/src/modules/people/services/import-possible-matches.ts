// The possible matches of an import's waiting rows (#1796): a row whose participant or guardian has the same first and
// last name and birth date as a live person of the club is left for a manual decision by "Create all" and marked in
// the review queue. Names are encrypted without a lookup hash, so this read narrows the club's persons by the plain
// `birth_date` of the rows, decrypts only those, and leaves the comparison to `lib/import-bulk-decisions.ts`.
import type { EntityManager } from '@mikro-orm/postgresql'
import { findWithDecryption } from '@open-mercato/shared/lib/encryption/find'
import { Person } from '../data/entities'
import { importBirthDates, possibleMatchRowNos } from '../lib/import-bulk-decisions'
import type { NormalizedImportRow } from '../lib/import-rules'
import type { ClubScope } from './club-clock'

/** The row numbers of `rows` with a possible match among the live persons of the club `scope`. */
export async function importPossibleMatches(
  em: EntityManager,
  scope: ClubScope,
  rows: readonly NormalizedImportRow[],
): Promise<Set<number>> {
  const birthDates = importBirthDates(rows)
  if (birthDates.length === 0) return new Set()
  const scoped = { tenantId: scope.tenantId, organizationId: scope.organizationId }
  const persons = await findWithDecryption(
    em,
    Person,
    { ...scoped, deletedAt: null, anonymizedAt: null, birthDate: { $in: birthDates } },
    { fields: ['id', 'firstName', 'lastName', 'birthDate'] },
    scoped,
  )
  return possibleMatchRowNos(
    rows,
    persons.map((person) => ({
      firstName: person.firstName,
      lastName: person.lastName,
      birthDate: person.birthDate ?? null,
    })),
  )
}
