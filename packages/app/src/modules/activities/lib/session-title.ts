/**
 * The title of a session on lists and calendars: the activity's name, followed by " · {group}" only when the name
 * does not already name the group (#1465). Clubs often name activities after the group ("Trening: Żaki",
 * "Żaki – trening"), and "Trening: Żaki · Żaki" repeated it. The group counts as named when it appears in the
 * activity name as a whole word or phrase, whatever the case (Polish letters included); "U1" is not named by "U12".
 *
 * Returns an empty string when there is neither a name nor a group, so a caller keeps its own fallback.
 */
export function sessionTitle(activityName: string | null | undefined, groupName: string | null | undefined): string {
  const name = activityName?.trim() ?? ''
  const group = groupName?.trim() ?? ''
  if (!group) return name
  if (!name) return group
  return namesGroup(name, group) ? name : `${name} · ${group}`
}

const REGEX_SPECIAL = /[.*+?^${}()|[\]\\]/g

function namesGroup(name: string, group: string): boolean {
  const fold = (text: string) => text.normalize('NFC').toLocaleLowerCase('pl')
  const escaped = fold(group).replace(REGEX_SPECIAL, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}($|[^\\p{L}\\p{N}])`, 'u').test(fold(name))
}
