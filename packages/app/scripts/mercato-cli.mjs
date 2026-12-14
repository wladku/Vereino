// Launcher for `mercato` package scripts. Invoking the bare bin name lets the
// shell resolve it through .cmd shims — under Yarn Berry that is a temp PATH
// wrapper holding an absolute UTF-8 path, which cmd.exe decodes with the OEM
// code page and mangles on non-ASCII checkout paths (MODULE_NOT_FOUND with a
// mojibake path). Importing the CLI's JS entry directly keeps every path in
// process, with no batch files anywhere. Works from the monorepo app workspace
// (entry lives in the repo-root node_modules) and from standalone apps (local
// node_modules) via the ancestor walk.
//
// Vereino: the module hooks let plain Node load the generated bootstrap registry, which reaches `.tsx` sources and
// extensionless package subpaths (#1374, `vereino-cli-module-hooks.mjs`). The import runs before the CLI entry.
import './vereino-cli-module-hooks-register.mjs'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const scriptsDir = path.dirname(fileURLToPath(import.meta.url))
let currentDir = path.resolve(scriptsDir, '..')
let entry = null
for (;;) {
  const candidate = path.join(currentDir, 'node_modules', '@open-mercato', 'cli', 'bin', 'mercato')
  if (fs.existsSync(candidate)) {
    entry = candidate
    break
  }
  const parentDir = path.dirname(currentDir)
  if (parentDir === currentDir) break
  currentDir = parentDir
}

if (!entry) {
  console.error('Could not find @open-mercato/cli in any node_modules above this app. Run `yarn install` first.')
  process.exit(1)
}

// Vereino (#1568): `db rollback --module <id> [--all]` has no platform equivalent; `vereino-cli-db-overlay.mjs` runs it.
const [group, command, ...rest] = process.argv.slice(2)
if (group === 'db' && command === 'rollback') {
  const { runDbRollbackCli } = await import('./vereino-cli-db-overlay.mjs')
  process.exitCode = await runDbRollbackCli({ args: rest })
} else {
  await import(pathToFileURL(entry).href)
}
