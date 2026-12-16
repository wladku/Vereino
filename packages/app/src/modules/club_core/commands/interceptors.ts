// Command interceptors of `club_core` (UMES). No `registerCommand` here: `di.ts` may never load a command file.
//
// `club_core.access-read-only` (club access state spec REQ-AS04, DD-AS11; #1529; moved from the pilot register's
// `pilot_register.lapse-read-only`, REQ-PR12, #1027): while restrictions are active (`VEREINO_PILOT_LAPSE_RULE=on` on
// an instance that may act), every command a signed-in user or an API key of a restricted club (stage `read_only` or
// `due_for_deletion`) runs is refused with 403 `club_read_only`, except the access state's own command, the club
// administrator's export request, the own profile update and the data-subject rights (`lib/access-guards.ts`). A
// command without a user (a club job, the operator's shell) is not refused. While restrictions are off it reads nothing.
import type { CommandInterceptor } from '@open-mercato/shared/lib/commands/command-interceptor'
import { readOnlyRefusal } from '../services/access-guards'

const accessReadOnly: CommandInterceptor = {
  id: 'club_core.access-read-only',
  targetCommand: '*',
  // Before every other check: a refused write never reaches a module's own validation.
  priority: 1,
  async beforeExecute(input, context) {
    const refusal = await readOnlyRefusal({
      commandId: context.commandId,
      input,
      auth: context.auth,
      container: context.container,
    })
    if (!refusal) return { ok: true }
    return { ok: false, status: refusal.status, body: refusal.body, message: String(refusal.body.error) }
  },
}

export const interceptors: CommandInterceptor[] = [accessReadOnly]

export default interceptors
