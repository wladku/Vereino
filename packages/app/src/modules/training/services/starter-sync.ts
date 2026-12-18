// `yarn mercato training starter-sync` (exercise library spec phase 4, DD-EX13, BR-EX5; REQ-EX07; E52-S05, #1736):
// loads Vereino's starter base — the repository's files `data/starter/<discipline>.<lang>.json` — into the library
// tenant through `trainingLibrary.syncStarter`. Shell only; idempotent by the unique pair `(starter_key, language)`;
// `dryRun` prints the plan without writing. `file` syncs one file of another path (its name still gives the discipline
// and language), so a test or an operator can check a changed set without touching the repository's files.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import type { AwilixContainer } from 'awilix'
import { checkStarterFile, parseStarterFileName, type StarterPlan } from '../lib/starter'
import { TRAINING_LIBRARY, type TrainingLibrary } from './library'

/** The starter files' directory, from the app's root (`packages/app`) or the repository's. */
const STARTER_DIR = path.join('src', 'modules', 'training', 'data', 'starter')

export function starterDirectory(cwd: string = process.cwd()): string {
  const candidates = [path.join(cwd, STARTER_DIR), path.join(cwd, 'packages', 'app', STARTER_DIR)]
  const found = candidates.find((candidate) => existsSync(candidate))
  if (!found) throw new Error(`[internal] starter-sync: no starter directory under ${cwd}`)
  return found
}

export type StarterSyncFileResult = {
  file: string
  discipline: string
  language: string
  exercises: number
  added: number
  changed: number
  restored: number
  removed: number
  unchanged: number
  /** The keys of each action (the dry run's diff). */
  keys: Pick<StarterPlan, 'add' | 'change' | 'restore' | 'remove'>
}

export type StarterSyncResult = { dryRun: boolean; files: StarterSyncFileResult[] }

export async function syncStarterBase(
  container: AwilixContainer,
  options: { dryRun: boolean; discipline?: string; file?: string },
): Promise<StarterSyncResult> {
  const library = container.resolve<TrainingLibrary>(TRAINING_LIBRARY)
  await library.requireScope()
  const paths = options.file
    ? [path.resolve(options.file)]
    : readdirSync(starterDirectory())
        .filter((name) => name.endsWith('.json'))
        .sort()
        .map((name) => path.join(starterDirectory(), name))
  const files: StarterSyncFileResult[] = []
  for (const filePath of paths) {
    const name = path.basename(filePath)
    const target = parseStarterFileName(name)
    if (!target) throw new Error(`[internal] starter-sync: bad starter file name ${name} (discipline.language.json)`)
    if (options.discipline && target.discipline !== options.discipline) continue
    const checked = checkStarterFile(JSON.parse(readFileSync(filePath, 'utf8')) as unknown, target)
    if (!checked.ok) throw new Error(`[internal] starter-sync: ${name}: ${checked.problems.join('; ')}`)
    const plan = await library.syncStarter(checked.set, { dryRun: options.dryRun })
    files.push({
      file: name,
      discipline: target.discipline,
      language: target.language,
      exercises: checked.set.rows.length,
      added: plan.add.length,
      changed: plan.change.length,
      restored: plan.restore.length,
      removed: plan.remove.length,
      unchanged: plan.unchanged,
      keys: { add: plan.add, change: plan.change, restore: plan.restore, remove: plan.remove },
    })
  }
  return { dryRun: options.dryRun, files }
}
