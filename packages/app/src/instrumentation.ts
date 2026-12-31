import { parseBooleanWithDefault } from '@open-mercato/shared/lib/boolean'
import { isTelemetryBackendEnabled } from '@open-mercato/shared/lib/telemetry/runtime'

export async function register(): Promise<void> {
  // Refuse to serve traffic in production with a missing, placeholder, or too-short JWT signing
  // secret: those tokens are forgeable by anyone who has read the published compose files. Skipped
  // during `next build`, which has no need to sign anything and runs where secrets may be absent.
  // Refuse to serve traffic when tenant data encryption is on without a key source.
  if (
    process.env.NEXT_RUNTIME === 'nodejs'
    && process.env.NEXT_PHASE !== 'phase-production-build'
  ) {
    // Vereino local patch (#727): `@open-mercato/cache` loads `ioredis` through `globalThis.__non_webpack_require__`
    // when it is set, else through the bundler. Turbopack's import of ioredis's CommonJS export (the `Redis` class)
    // is a callable wrapper that the cache takes for the constructor, so every `CACHE_STRATEGY=redis` read failed with
    // "Class constructor Redis cannot be invoked without 'new'". Node's own `require` returns the class. Nothing else
    // in the server bundle reads this global (the other readers check `__webpack_require__` first). The server runs
    // in `packages/app`, whose `node_modules` holds ioredis; `scripts/image-smoke.sh` (CI `image-smoke`) checks it.
    const { createRequire } = await import('node:module')
    const { join } = await import('node:path')
    const runtimeGlobal = globalThis as typeof globalThis & { __non_webpack_require__?: NodeJS.Require }
    runtimeGlobal.__non_webpack_require__ ??= createRequire(join(process.cwd(), 'package.json'))
    // Vereino local patch (engineering standards S8.10, issue #462): refuse to start when a required variable is
    // missing or malformed, naming the variables (never their values) on stderr. Same check as the Railway start
    // scripts run before the server (`scripts/vereino-boot-env.mjs`).
    const { findBootEnvProblems, findBootEnvWarnings, formatBootEnvProblems } = await import('../scripts/vereino-boot-env.mjs')
    const bootEnvMessage = formatBootEnvProblems(findBootEnvProblems(process.env))
    if (bootEnvMessage !== null) {
      const nodeProcess = process
      nodeProcess.stderr.write(`${bootEnvMessage}\n`)
      nodeProcess.exit(1)
    }
    for (const warning of findBootEnvWarnings(process.env)) process.stderr.write(`[vereino] Warning: ${warning}\n`)
    // The new app style switch (DD-VS07, #2162): the active value, one of off, member, all.
    const { parseStyleRefresh } = await import('@vereino/core')
    process.stdout.write(`[vereino] VEREINO_STYLE_REFRESH: ${parseStyleRefresh(process.env.VEREINO_STYLE_REFRESH).mode}\n`)
    // Vereino local patch (enterprise package spec DD-E03, #713): refuse to start when the Enterprise build switch,
    // the installed `@vereino/enterprise` package and the generated module registry disagree.
    const { enterpriseBuildFacts } = await import('@/modules/foundation/services/enterprise-build')
    const { enterpriseBuildProblem } = await import('@/modules/foundation/lib/enterprise-build')
    const enterpriseProblem = enterpriseBuildProblem(await enterpriseBuildFacts())
    if (enterpriseProblem !== null) {
      const nodeProcess = process
      nodeProcess.stderr.write(`Refusing to start: ${enterpriseProblem}\n`)
      nodeProcess.exit(1)
    }
    // Vereino local patch (#738): log an outage of the rate limiter's Redis store, which the platform limiter absorbs
    // silently by counting per process.
    const { watchRateLimitStore } = await import('@/modules/foundation/services/rate-limit-store-watch')
    await watchRateLimitStore(process.env)
    const { assertJwtSecretPolicy } = await import('@open-mercato/shared/lib/auth/jwt')
    try {
      assertJwtSecretPolicy()
      const { assertTenantEncryptionKeyConfigured } = await import('@open-mercato/shared/lib/encryption/keyRequirement')
      assertTenantEncryptionKeyConfigured()
    } catch (err) {
      // Next.js reports a throwing instrumentation hook as an unhandled rejection and then leaves
      // the process running, answering 500s — an orchestrator would read that container as healthy
      // and never roll the deployment back. Exit instead, so the misconfiguration is impossible to
      // miss. The message goes straight to stderr because the logger transport may buffer and we
      // are about to terminate.
      const nodeProcess = process
      nodeProcess.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
      nodeProcess.exit(1)
    }
  }

  // dev warmup is handled by the dev runner splash flow.
  // Initialize telemetry (no-op unless TELEMETRY_BACKEND is set). OTEL's NodeSDK
  // is Node-only and incompatible with the edge runtime, so the telemetry
  // bootstrap — which can pull in the SDK — is imported only on the Node.js
  // runtime. The helper owns init + graceful degrade + shutdown flush; a
  // deliberate configuration failure bubbles here so the host exits loudly.
  if (
    process.env.NEXT_RUNTIME === 'nodejs'
    && isTelemetryBackendEnabled()
  ) {
    const { registerTelemetryForNextjs } = await import('@open-mercato/telemetry/nextjs')
    try {
      await registerTelemetryForNextjs()
    } catch (err) {
      const nodeProcess = process
      nodeProcess.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
      nodeProcess.exit(1)
    }
  }

  if (process.env.NEXT_RUNTIME === 'nodejs' && process.env.NEXT_PHASE !== 'phase-production-build') {
    const { initializeQueueProviders } = await import('@open-mercato/queue/driver-runtime')
    try {
      const queueManifest = await import('@/.mercato/generated/queue-providers.generated')
      await initializeQueueProviders(queueManifest.queueProviders, {
        qualifications: queueManifest.queueRouteQualifications,
      })
      const { initializeSchedulerTriggerProviders } = await import('@open-mercato/scheduler/trigger-provider')
      const schedulerManifest = await import('@/.mercato/generated/scheduler-providers.generated')
      await initializeSchedulerTriggerProviders(schedulerManifest.schedulerProviders)
      const { setRateLimitProviderRegistrations, prepareRateLimitProviderSelection } = await import('@open-mercato/shared/lib/ratelimit/provider')
      const rateLimitManifest = await import('@/.mercato/generated/rate-limit-providers.generated')
      setRateLimitProviderRegistrations(rateLimitManifest.rateLimitProviders)
      await prepareRateLimitProviderSelection()
      const {
        prepareRateLimitAdmissionProvider,
        readSelectedRateLimitAdmissionProviderId,
        setRateLimitAdmissionProviderManifestLoader,
      } = await import('@open-mercato/shared/lib/ratelimit/admission')
      if (readSelectedRateLimitAdmissionProviderId()) {
        setRateLimitAdmissionProviderManifestLoader(() => import('@/.mercato/generated/rate-limit-admission-providers.generated'))
        await prepareRateLimitAdmissionProvider()
      }
      const { initializeEventTransports } = await import('@open-mercato/events/transport')
      const eventTransportManifest = await import('@/.mercato/generated/event-transport-providers.generated')
      await initializeEventTransports(eventTransportManifest.eventTransportProviders)
    } catch (error) {
      const nodeProcess = process
      nodeProcess.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
      nodeProcess.exit(1)
    }
    // The 0.11.0 scaffold loads the Enterprise `maintenance` module's DI here when it is enabled; Vereino installs no
    // `@open-mercato/enterprise` (ADR-023), so that step is left out.

    const processContainerEnabled = parseBooleanWithDefault(process.env.OM_PROCESS_CONTAINER_ROOT ?? process.env.OM_REQUEST_CONTAINER_MEMO, false)
    const passwordScheduleConfigured = process.env.OM_PASSWORD_VERIFY_SCHEDULE !== undefined
    if (processContainerEnabled || passwordScheduleConfigured) {
      try {
        const { bootstrap } = await import('./bootstrap-api')
        bootstrap()
        const { initializeProcessContainer, createRequestContainer } = await import('@open-mercato/shared/lib/di/container')
        if (processContainerEnabled) await initializeProcessContainer()
        if (passwordScheduleConfigured) {
          const readinessContainer = await createRequestContainer()
          try {
            const { getPasswordHasher } = await import('@open-mercato/shared/lib/auth/passwordHasher')
            const hasher = getPasswordHasher()
            if (!hasher.prepare) throw new Error('[internal] Configured password verification schedule requires startup preparation support')
            await hasher.prepare()
          } finally {
            await readinessContainer.dispose()
          }
        }
      } catch (error) {
        if (!passwordScheduleConfigured) throw error
        const nodeProcess = process
        nodeProcess.stderr.write('[internal] Password verification startup preparation failed; check configuration and adapter readiness.\n')
        nodeProcess.exit(1)
      }
    }

    // Log-only Vault capability check for the vault+env-fallback mode (D58/D68): web server only,
    // once per process, on its own Vault client, never awaited so it cannot delay readiness. It
    // starts after a delay so the server bundle load does not push its requests past their deadline.
    const { startVaultCapabilityCheck, VAULT_CAPABILITY_CHECK_START_DELAY_MS } = await import('@open-mercato/shared/lib/encryption/kms')
    void startVaultCapabilityCheck({ startDelayMs: VAULT_CAPABILITY_CHECK_START_DELAY_MS })
  }

}
