// Command interceptors of `pilot_register` (UMES). No `registerCommand` here: `di.ts` may never load a command file.
//
// `pilot_register.lapse-read-only` (pilot register spec *Proposed Solution* 8, REQ-PR12; #1027): while the operator
// switch `VEREINO_PILOT_LAPSE_RULE` is on, every command a signed-in user or an API key of a club in the read-only stage
// of a lapsed pilot (`read_only`, `due_for_deletion`) runs is refused with 403 `club_read_only`, except the register's
// own commands, the club administrator's export request, the own profile update and the data-subject rights (#1233,
// `lib/lapse.ts` `DATA_SUBJECT_RIGHTS_COMMANDS`; `services/lapse.ts`). A command
// without a user (a club job, the operator's shell) is not refused. With the switch off it reads nothing.
import type { CommandInterceptor } from '@open-mercato/shared/lib/commands/command-interceptor'
import { readOnlyRefusal } from '../services/lapse'

const lapseReadOnly: CommandInterceptor = {
  id: 'pilot_register.lapse-read-only',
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

export const interceptors: CommandInterceptor[] = [lapseReadOnly]

export default interceptors
