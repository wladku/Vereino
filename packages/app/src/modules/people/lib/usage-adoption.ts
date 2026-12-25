// The guardian adoption counts of `clubUsageCounts.people` (#1951): of the persons who are a guardian on the club day,
// how many have an active account (`adoption.guardians_with_account.total`) and how many got their account during the
// day (`adoption.guardians_with_account.added`). Each person is counted once. Nothing here reads the database (S3.5).

export type GuardianAccountInput = {
  /** The guardian person ids of the guardianships valid on the day (a person may repeat). */
  guardianPersonIds: Iterable<string>
  /** person id → user id of the club's persons with an account. */
  personUsers: ReadonlyMap<string, string>
  /** The user ids whose account is active. */
  activeUserIds: { has(userId: string): boolean }
  /** The user ids whose account was created during the day. */
  createdUserIds: { has(userId: string): boolean }
}

export function guardianAccountCounts(input: GuardianAccountInput): { total: number; added: number } {
  const withAccount = new Set<string>()
  const added = new Set<string>()
  for (const personId of input.guardianPersonIds) {
    const userId = input.personUsers.get(personId)
    if (!userId) continue
    if (input.activeUserIds.has(userId)) withAccount.add(personId)
    if (input.createdUserIds.has(userId)) added.add(personId)
  }
  return { total: withAccount.size, added: added.size }
}
