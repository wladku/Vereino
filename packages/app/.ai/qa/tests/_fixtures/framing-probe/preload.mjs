// The framing probe (ISSUE-1895): a QA-only preload (`node --import`) for the second app process of
// `startClubDomainApp`, standing in for a module that declares embeddable routes from its `di.ts` — no module in this
// repository declares one. It appends one DI registrar to the platform's registrar list (the global slot
// `__openMercatoDiRegistrars__` of `@open-mercato/shared/lib/di/container`), which registers these declarations under
// `clubCore.frameableRoute.<id>` in every request container, exactly as a module's `registerFrameableRoute` would:
//
//   qa_framing.allowed  `/embed/qa-allowed`  → the origins of `QA_FRAMING_ORIGINS` (comma-separated), only when the
//                                              request container resolves (`em`), to prove the container is passed;
//   qa_framing.empty    `/embed/qa-empty`    → [] (keeps `SAMEORIGIN`);
//   qa_framing.invalid  `/embed/qa-invalid`  → a list with a wildcard (refused as a whole);
//   qa_framing.slow     `/embed/qa-slow`     → never answers (the proxy's timeout keeps `SAMEORIGIN`).
//
// If the platform stops keeping its registrars in that slot, the allowed route answers `SAMEORIGIN` and the test fails.
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(path.join(process.cwd(), 'package.json'))
const { asValue } = require('awilix')

const declarations = [
  {
    id: 'qa_framing.allowed',
    pathPrefix: '/embed/qa-allowed',
    frameAncestors: ({ container }) => {
      container.resolve('em')
      return (process.env.QA_FRAMING_ORIGINS ?? '').split(',').filter(Boolean)
    },
  },
  { id: 'qa_framing.empty', pathPrefix: '/embed/qa-empty', frameAncestors: () => [] },
  { id: 'qa_framing.invalid', pathPrefix: '/embed/qa-invalid', frameAncestors: () => ['https://*.example.pl'] },
  { id: 'qa_framing.slow', pathPrefix: '/embed/qa-slow', frameAncestors: () => new Promise(() => {}) },
]

function qaFramingRegistrar(container) {
  container.register(
    Object.fromEntries(
      declarations.map((declaration) => [`clubCore.frameableRoute.${declaration.id}`, asValue(declaration)]),
    ),
  )
}

const SLOT = '__openMercatoDiRegistrars__'
let registrars = null
Object.defineProperty(globalThis, SLOT, {
  configurable: true,
  get: () => registrars,
  set: (value) => {
    registrars = Array.isArray(value) && !value.includes(qaFramingRegistrar) ? [...value, qaFramingRegistrar] : value
  },
})
