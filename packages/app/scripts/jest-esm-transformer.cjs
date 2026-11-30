'use strict'

// Jest transformer for the repository's own ES module scripts (`.mjs`) that a jest setup file loads, such as the
// RSS guard `scripts/test-rss-guard.mjs` (#977). Jest runs without `--experimental-vm-modules`, and TypeScript
// always emits an `.mjs` file as an ES module, so ts-jest cannot turn it into CommonJS. This compiles it under a
// `.js` name, where `module: commonjs` applies.

const crypto = require('node:crypto')
const ts = require('typescript')

module.exports = {
  process(sourceText, sourcePath) {
    const { outputText } = ts.transpileModule(sourceText, {
      fileName: sourcePath.replace(/\.mjs$/, '.js'),
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, allowJs: true },
    })
    return { code: outputText }
  },
  getCacheKey(sourceText, sourcePath) {
    return crypto.createHash('sha256').update(`esm-v1\0${ts.version}\0${sourcePath}\0${sourceText}`).digest('hex')
  },
}
