// The module seeds of the cross-club isolation guard (#628), in dependency order. Each adds the records its module's
// inventory probes address (`inventory/<module>.json`) to both clubs, on top of the base seed (`seed.ts`).
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { inModules, ISOLATION_FIXTURES, overlayPackageRoots } from './probe'
import type { ModuleCheck, ModuleSeed } from './seed'
import { seedActivities } from './seed-activities'
import { seedClubCore } from './seed-club_core'
import { seedCommunication } from './seed-communication'
import { seedFacilities } from './seed-facilities'
import { seedFoundation } from './seed-foundation'
import { seedGroups } from './seed-groups'
import { seedPayments } from './seed-payments'
import { seedPaymentsOrders } from './seed-payments-orders'
import { seedEnrolment } from './seed-enrolment'
import { seedLifts } from './seed-lifts'
import { seedDuties } from './seed-duties'
import { seedOpenEvents } from './seed-open_events'
import { seedPeople } from './seed-people'
import { seedTraining, seedTrainingLibrary } from './seed-training'
import { checkTranslations, seedTranslations } from './seed-translations'
import { seedWebPush } from './seed-web_push'
import { seedClubDocuments } from './seed-club_documents'

export const MODULE_SEEDS: Record<string, ModuleSeed> = {
  foundation: seedFoundation,
  club_core: seedClubCore,
  people: seedPeople,
  groups: seedGroups,
  activities: seedActivities,
  communication: seedCommunication,
  facilities: seedFacilities,
  payments: seedPayments,
  'payments-orders': seedPaymentsOrders,
  training: seedTraining,
  'training-library': seedTrainingLibrary,
  enrolment: seedEnrolment,
  lifts: seedLifts,
  duties: seedDuties,
  open_events: seedOpenEvents,
  web_push: seedWebPush,
  club_documents: seedClubDocuments,
  translations: seedTranslations,
}

/** The after-probe checks of the modules whose write probes may answer 2xx for club B's id (`ModuleCheck`). */
export const MODULE_CHECKS: Record<string, ModuleCheck> = {
  translations: checkTranslations,
}

/** The seeds of the given modules (all when `modules` is null; `payments` includes `payments-orders`), in order. */
export function moduleSeedsFor(modules: readonly string[] | null): ModuleSeed[] {
  return Object.entries(MODULE_SEEDS)
    .filter(([id]) => !modules || inModules(id, modules))
    .map(([, seed]) => seed)
}

/** The after-probe checks of the given modules (all when `modules` is null). */
export function moduleChecksFor(modules: readonly string[] | null): ModuleCheck[] {
  return Object.entries(MODULE_CHECKS)
    .filter(([id]) => !modules || inModules(id, modules))
    .map(([, check]) => check)
}

/**
 * The seeds and after-probe checks of the overlaid package roots (#1568; `overlayPackageRoots`), for the given modules
 * (all when `modules` is null). A package keeps one `seed-<key>.ts` per key next to its inventory: the default export
 * is the `ModuleSeed`, an optional `check` export the `ModuleCheck`. They run after the app's seeds, in key order.
 */
export async function overlaySeedsFor(
  modules: readonly string[] | null,
  packageRoots: readonly string[] = overlayPackageRoots(),
): Promise<{ seeds: ModuleSeed[]; checks: ModuleCheck[] }> {
  const seeds: ModuleSeed[] = []
  const checks: ModuleCheck[] = []
  for (const root of packageRoots) {
    const dir = path.join(root, ISOLATION_FIXTURES)
    const files = fs
      .readdirSync(dir)
      .filter((file) => /^seed-[a-z][a-z0-9_-]*\.ts$/.test(file))
      .sort()
    for (const file of files) {
      const key = file.replace(/^seed-/, '').replace(/\.ts$/, '')
      if (modules && !inModules(key, modules)) continue
      const loaded = (await import(pathToFileURL(path.join(dir, file)).href)) as {
        default?: ModuleSeed
        check?: ModuleCheck
      }
      if (typeof loaded.default !== 'function') {
        throw new Error(`[internal] ${path.join(dir, file)} has no default export (the module seed)`)
      }
      seeds.push(loaded.default)
      if (typeof loaded.check === 'function') checks.push(loaded.check)
    }
  }
  return { seeds, checks }
}
