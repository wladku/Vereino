// Installs the CLI module hooks in this process (#1374): imported by `mercato-cli.mjs` and preloaded through
// `NODE_OPTIONS` (`--import`) into the processes the CLI spawns. See `vereino-cli-module-hooks.mjs`.
import fs from 'node:fs'
import { registerHooks } from 'node:module'
import { installCliModuleHooks } from './vereino-cli-module-hooks.mjs'

installCliModuleHooks({
  registerHooks,
  env: process.env,
  preloadUrl: import.meta.url,
  readFile: (filePath) => fs.readFileSync(filePath, 'utf8'),
})
