// Operator commands of `training` (`yarn mercato training <command>`; training outlines spec DD-O10, DD-O14; E24-S05,
// #685). Shell only; each prints one JSON line.
// - `training library-init`: creates the instance's library tenant (idempotent; prints the ids for the configuration).
// - `training library-moderate list`: the entries and shared exercises (exercise library phase 3, #1690) hidden after
//   reports or reported at all, most reported first.
// - `training library-moderate restore --entry <id>` / `--exercise <id>`: lists a hidden entry or shared exercise again
//   (its reports are settled).
// - `training library-moderate remove --entry <id>` / `--exercise <id>`: removes it from the library for good.
// - `training library-disciplines [--dry-run]`: sets the discipline of entries published before the column existed
//   (exercise library spec phase 2, #1723), club by club through the club list service.
// - `training starter-sync [--discipline <id>] [--file <path>] [--dry-run]`: loads Vereino's starter base
//   (`data/starter/<discipline>.<lang>.json`) into the library tenant (exercise library spec phase 4, DD-EX13, #1736).
import { parseArgs } from 'node:util'
import type { ModuleCli } from '@open-mercato/shared/modules/registry'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { TRAINING_LIBRARY, type TrainingLibrary } from './services/library'
import { syncLibraryDisciplines } from './services/library-disciplines'
import { initLibraryTenant } from './services/library-init'
import { syncStarterBase } from './services/starter-sync'

const MODERATE_USAGE =
  'Usage: mercato training library-moderate <list | restore (--entry <id> | --exercise <id>) | remove (--entry <id> | --exercise <id>)>'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** A usage error: the `mercato` runner exits 1 only on a thrown error (lesson `module-cli-exit-code-needs-a-thrown-error`). */
function fail(message: string): never {
  process.stderr.write(`${message}\n${MODERATE_USAGE}\n`)
  throw new Error('[internal] training library-moderate: invalid options')
}

const libraryInit: ModuleCli = {
  command: 'library-init',
  async run() {
    const container = await createRequestContainer()
    const result = await initLibraryTenant(container)
    process.stdout.write(`${JSON.stringify(result)}\n`)
  },
}

const libraryModerate: ModuleCli = {
  command: 'library-moderate',
  async run(argv) {
    const { values, positionals } = parseArgs({
      args: argv,
      options: { entry: { type: 'string' }, exercise: { type: 'string' } },
      strict: false,
      allowPositionals: true,
    })
    const action = positionals[0]
    const entry = typeof values.entry === 'string' ? values.entry : undefined
    const exercise = typeof values.exercise === 'string' ? values.exercise : undefined
    const container = await createRequestContainer()
    const library = container.resolve<TrainingLibrary>(TRAINING_LIBRARY)
    if (!library.config()) fail('The library is not configured (VEREINO_LIBRARY_*)')
    if (action === 'list') {
      const rows = await library.moderation()
      const entries = rows.map((row) => ({
        id: row.id,
        topic: row.topic,
        status: row.status,
        visibility: row.visibility,
        reportCount: row.reportCount,
        publishedAt: row.publishedAt.toISOString(),
      }))
      const exercises = (await library.exerciseModeration()).map((row) => ({
        id: row.id,
        kind: row.kind,
        name: row.name,
        status: row.status,
        visibility: row.visibility,
        reportCount: row.reportCount,
        publishedAt: row.publishedAt.toISOString(),
      }))
      process.stdout.write(`${JSON.stringify({ entries, exercises })}\n`)
      return
    }
    if ((action === 'restore' || action === 'remove') && exercise !== undefined) {
      if (entry !== undefined) fail('Name either --entry or --exercise')
      if (!UUID.test(exercise)) fail('--exercise must be a shared exercise id')
      const row = await library.moderateExerciseNow(exercise, action)
      if (!row) fail(`Unknown exercise ${exercise}`)
      process.stdout.write(`${JSON.stringify({ id: row.id, status: row.status, reportCount: row.reportCount })}\n`)
      return
    }
    if (action === 'restore' || action === 'remove') {
      if (!entry || !UUID.test(entry)) fail('--entry must be an entry id')
      const row = await library.moderateNow(entry, action)
      if (!row) fail(`Unknown entry ${entry}`)
      process.stdout.write(`${JSON.stringify({ id: row.id, status: row.status, reportCount: row.reportCount })}\n`)
      return
    }
    fail(action === undefined ? 'Missing action' : `Unknown action ${action}`)
  },
}

const libraryDisciplines: ModuleCli = {
  command: 'library-disciplines',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: { 'dry-run': { type: 'boolean' } },
      strict: false,
      allowPositionals: true,
    })
    const container = await createRequestContainer()
    const library = container.resolve<TrainingLibrary>(TRAINING_LIBRARY)
    if (!library.config()) {
      process.stderr.write(
        'The library is not configured (VEREINO_LIBRARY_*)\nUsage: mercato training library-disciplines [--dry-run]\n',
      )
      throw new Error('[internal] training library-disciplines: the library is not configured')
    }
    const result = await syncLibraryDisciplines(container, { dryRun: values['dry-run'] === true })
    process.stdout.write(`${JSON.stringify(result)}\n`)
  },
}

const STARTER_USAGE = 'Usage: mercato training starter-sync [--discipline <id>] [--file <path>] [--dry-run]'

const starterSync: ModuleCli = {
  command: 'starter-sync',
  async run(argv) {
    const { values } = parseArgs({
      args: argv,
      options: { discipline: { type: 'string' }, file: { type: 'string' }, 'dry-run': { type: 'boolean' } },
      strict: false,
      allowPositionals: true,
    })
    const container = await createRequestContainer()
    const library = container.resolve<TrainingLibrary>(TRAINING_LIBRARY)
    if (!library.config()) {
      process.stderr.write(`The library is not configured (VEREINO_LIBRARY_*)\n${STARTER_USAGE}\n`)
      throw new Error('[internal] training starter-sync: the library is not configured')
    }
    const discipline = typeof values.discipline === 'string' ? values.discipline : undefined
    const file = typeof values.file === 'string' ? values.file : undefined
    const result = await syncStarterBase(container, { dryRun: values['dry-run'] === true, discipline, file })
    process.stdout.write(`${JSON.stringify(result)}\n`)
  },
}

const commands: ModuleCli[] = [libraryInit, libraryModerate, libraryDisciplines, starterSync]

export default commands
