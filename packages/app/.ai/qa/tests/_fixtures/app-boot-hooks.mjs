// Module hooks for a QA probe that boots the app in plain Node (#1930). Since Open Mercato 0.11.0 the generated
// bootstrap registry (`bootstrap-registrations.generated.ts`) reaches code that only a Next.js build resolves: the bare
// `next/*` entries (the package has no `exports` map) and the workspace packages (`@vereino/*`), which ship TypeScript
// sources. Without these hooks `bootstrapFromAppRoot` logs "Failed to load generated registry" and the probe runs
// without route manifests, database declarations and attachment access resolvers. Every probe that bootstraps the app
// imports this file first: `next/*` maps to its file, a workspace `.ts`/`.tsx` file (with its extensionless relative
// imports) is transpiled by esbuild on load, and a stylesheet is empty.
import fs from 'node:fs'
import { createRequire, registerHooks } from 'node:module'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const esbuild = createRequire(path.join(process.cwd(), 'package.json'))('esbuild')
const workspaceRoot = path.resolve(process.cwd(), '..')
const isWorkspaceSource = (file) =>
  file.startsWith(workspaceRoot) &&
  !file.includes(`${path.sep}node_modules${path.sep}`) &&
  !file.includes(`${path.sep}.mercato${path.sep}`)

registerHooks({
  resolve(specifier, context, next) {
    if (/^next\/[a-z-]+$/.test(specifier)) return next(`${specifier}.js`, context)
    const parent = context.parentURL?.startsWith('file:') ? fileURLToPath(context.parentURL) : null
    if (parent && isWorkspaceSource(parent) && specifier.startsWith('.') && !path.extname(specifier)) {
      const base = path.resolve(path.dirname(parent), specifier)
      for (const candidate of [
        `${base}.ts`,
        `${base}.tsx`,
        path.join(base, 'index.ts'),
        path.join(base, 'index.tsx'),
      ]) {
        if (fs.existsSync(candidate)) return { url: pathToFileURL(candidate).href, shortCircuit: true }
      }
    }
    return next(specifier, context)
  },
  load(url, context, next) {
    // Stylesheets mean nothing on the server paths a probe calls.
    if (/\.css$/.test(url)) return { format: 'module', source: 'export default {}', shortCircuit: true }
    if (url.startsWith('file:') && /\.tsx?$/.test(url)) {
      const file = fileURLToPath(url)
      if (isWorkspaceSource(file)) {
        const { code } = esbuild.transformSync(fs.readFileSync(file, 'utf8'), {
          loader: file.endsWith('.tsx') ? 'tsx' : 'ts',
          format: 'esm',
          jsx: 'automatic',
          sourcefile: file,
        })
        return { format: 'module', source: code, shortCircuit: true }
      }
    }
    return next(url, context)
  },
})
