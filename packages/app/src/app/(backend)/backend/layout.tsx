import { getRequestScopeContainer, runInOwnedRequestScope } from '@open-mercato/shared/lib/di/request-scope'
import { createRequestContainer, type AppContainer } from '@open-mercato/shared/lib/di/container'
import { cookies, headers } from 'next/headers'
import { backendRouteMetadata } from '@/.mercato/generated/backend-route-metadata.generated'
import { findRouteManifestMatch } from '@open-mercato/shared/modules/registry'
import { getStaffAuthForServerRender } from '@open-mercato/shared/lib/auth/server-render'
import {
  projectTenantBrandingToChromeBrand,
  resolveTenantBranding,
  type TenantBranding,
} from '@open-mercato/shared/lib/branding/tenantBranding'
import { TenantBrandStyle } from '@open-mercato/ui/theme/TenantBrandStyle'
import { AppShell } from '@open-mercato/ui/backend/AppShell'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { resolveSupportedLocalesForServerRender } from '@open-mercato/shared/lib/i18n/server-render'
import { resolveForcedLocale } from '@open-mercato/shared/lib/i18n/locale'
import { I18nProvider } from '@open-mercato/shared/lib/i18n/context'
import { profilePathPrefixes } from '@open-mercato/core/modules/auth/lib/profile-sections'
import { APP_VERSION } from '@open-mercato/shared/lib/version'
import { parseBooleanWithDefault } from '@open-mercato/shared/lib/boolean'
import { PageInjectionBoundary } from '@open-mercato/ui/backend/injection/PageInjectionBoundary'
import { reportTelemetryError } from '@open-mercato/shared/lib/telemetry/runtime'
import { BrowserTelemetry } from '@open-mercato/telemetry/browser'
import { resolveBrowserTelemetryConfig } from '@open-mercato/telemetry/browser/server'
import { DemoFeedbackWidget } from '@/components/DemoFeedbackWidget'
import { BackendHeaderChrome } from '@/components/BackendHeaderChrome'
import { ClubTimeZone } from '@/components/ClubTimeZone'
import { PlatformA11yRepairs } from '@/components/PlatformA11yRepairs'
import { StaffSessionActivity } from '@/components/StaffSessionActivity'
import { readStaffIdleMinutes } from '@vereino/core'
import { isStaffSessionForAuth } from '@/modules/foundation'
import { bootstrap } from '@/bootstrap'
import { redirect } from 'next/navigation'
import { requestHost } from '@/modules/club_core/lib/club-host'
import { sameOriginUrl } from '@/modules/club_core/lib/files'
import { requestClub, sessionRedirectForHost } from '@/modules/club_core/services/request-club'

type ClubChromeSettings = {
  get(scope: { tenantId: string; organizationId: string }): Promise<{
    values: { timezone: string }
    publicSettings: { logoUrl: string | null }
  }>
}

type ClubChrome = {
  logo: { src: string; alt: string; preserveAspectRatio: boolean } | undefined
  /** The club time zone the pages compute "today" in (#231); null leaves the browser's. */
  timeZone: string | null
}

/**
 * The club logo for the AppShell header (Vereino club spec REQ-028, issue #29) and the club time zone of the pages
 * (#231): read through the optional `clubCoreSettings` DI service of the `club_core` module. The platform's
 * organization branding (`Organization.logoUrl` in the backend chrome) and a brand style still take precedence when an
 * organization configures them.
 */
async function resolveClubChrome(
  auth: Awaited<ReturnType<typeof getStaffAuthForServerRender>>,
  alt: string,
): Promise<ClubChrome> {
  const none: ClubChrome = { logo: undefined, timeZone: null }
  if (!auth?.tenantId || !auth.orgId) return none
  try {
    const container = await createRequestContainer()
    if (!container.hasRegistration('clubCoreSettings')) return none
    const settings = container.resolve<ClubChromeSettings>('clubCoreSettings')
    const snapshot = await settings.get({ tenantId: auth.tenantId, organizationId: auth.orgId })
    const logoUrl = snapshot.publicSettings.logoUrl
    // Absolute on the request's origin, so the shell skips the `next/image` optimizer for this authenticated image (#1930).
    const headerStore = await headers()
    const src = logoUrl
      ? sameOriginUrl(logoUrl, {
          host: headerStore.get('host'),
          forwardedProto: headerStore.get('x-forwarded-proto'),
          appUrl: process.env.APP_URL,
        })
      : null
    return { logo: src ? { src, alt, preserveAspectRatio: true } : undefined, timeZone: snapshot.values.timezone }
  } catch {
    return none
  }
}

function collectStaticSettingsPathPrefixes(): string[] {
  const prefixes = new Set<string>()
  for (const route of backendRouteMetadata) {
    if (route.pageContext !== 'settings') continue
    const href = route.pattern ?? route.path ?? ''
    if (!href || href.includes('[')) continue
    const parts = href.split('/')
    const lastSegment = parts[parts.length - 1]
    if (parts.length > 3 && lastSegment !== 'settings') {
      prefixes.add(parts.slice(0, -1).join('/'))
    }
    prefixes.add(href)
  }
  return Array.from(prefixes)
}

type BackendLayoutProps = {
  children: React.ReactNode
  params: Promise<{ slug?: string[] }>
}

export default async function BackendLayout(props: BackendLayoutProps) {
  return runInOwnedRequestScope(() => renderBackendLayout(props))
}

async function renderBackendLayout({ children, params }: BackendLayoutProps) {
  // The layout reads through the DI container and renders beside the page: it bootstraps itself, so the first request
  // after a start finds the registrars (idempotent; #1314).
  bootstrap()
  const auth = await getStaffAuthForServerRender()
  // The staff idle timeout (S8.5, #737); a staff role in a linked club counts too (guardian account spec BR-GA7, #1139).
  const staffSession = await isStaffSessionForAuth(auth)
  const cookieStore = await cookies()
  const headerStore = await headers()
  const nonce = headerStore.get('x-nonce') ?? undefined
  const host = headerStore.get('host') ?? null

  let tenantBranding: TenantBranding | null = null
  if (auth?.tenantId) {
    try {
      const ownedContainer = getRequestScopeContainer() as AppContainer | null
      const container = ownedContainer ?? await createRequestContainer()
      tenantBranding = await resolveTenantBranding(container, {
        tenantId: auth.tenantId,
        organizationId: auth.orgId ?? null,
        surface: 'backend',
        host,
      })
    } catch (error) {
      reportTelemetryError(error, { module: 'branding', code: 'branding.backend_resolve_failed' })
    }
  }
  const initialBrand = projectTenantBrandingToChromeBrand(tenantBranding)

  let path = headerStore.get('x-next-url') ?? ''
  if (path.includes('?')) path = path.split('?')[0]
  let resolvedParams: { slug?: string[] } = {}
  try {
    resolvedParams = await params
  } catch {
    resolvedParams = {}
  }
  if (!path) {
    const slug = resolvedParams.slug ?? []
    path = '/backend' + (Array.isArray(slug) && slug.length > 0 ? `/${slug.join('/')}` : '')
  }

  // Many clubs spec phase 3 (#631): on a club's address only that club's sessions stay; another club's session goes to
  // its own club's address (fail closed). Without `VEREINO_CLUB_DOMAIN` this reads nothing.
  if (auth && requestHost(headerStore.get('host'), process.env).kind === 'club') {
    const elsewhere = await sessionRedirectForHost(await requestClub(), auth, path)
    if (elsewhere) redirect(elsewhere)
  }

  // This layout mounts its own `I18nProvider` inside the root layout's, so it has
  // to resolve the served set itself: detecting against the process-wide set would
  // let the admin subtree render a locale the root layout already rejected.
  const supportedLocales = await resolveSupportedLocalesForServerRender()
  const { translate, locale, dict } = await resolveTranslations({ supportedLocales })
  const embeddingConfigured = Boolean(
    process.env.OPENAI_API_KEY ||
    process.env.GOOGLE_GENERATIVE_AI_API_KEY ||
    process.env.MISTRAL_API_KEY ||
    process.env.COHERE_API_KEY ||
    process.env.AWS_ACCESS_KEY_ID ||
    process.env.OLLAMA_BASE_URL,
  )
  const missingConfigMessage = translate(
    'search.messages.missingConfig',
    'Search requires configuring an embedding provider for semantic search.',
  )

  const match = findRouteManifestMatch(backendRouteMetadata, path)
  const currentTitle = match?.route.titleKey
    ? translate(match.route.titleKey, match.route.title)
    : (match?.route.title ?? '')
  const rawBreadcrumb = match?.route.breadcrumb
  const breadcrumb = rawBreadcrumb?.map((item) => ({
    ...item,
    label: item.labelKey ? translate(item.labelKey, item.label || item.labelKey) : item.label,
  }))

  const collapsedCookie = cookieStore.get('om_sidebar_collapsed')?.value
  const initialCollapsed = collapsedCookie === '1'
  const demoModeEnabled = parseBooleanWithDefault(process.env.DEMO_MODE, false)
  const hideBackendFooter = parseBooleanWithDefault(process.env.OM_HIDE_BACKEND_FOOTER, false)
  const deployEnv = process.env.DEPLOY_ENV
  const baseProductName = translate('appShell.productName', 'Vereino')
  const productName =
    deployEnv && deployEnv !== 'local'
      ? `${baseProductName} (${deployEnv.charAt(0).toUpperCase() + deployEnv.slice(1)})`
      : baseProductName

  const injectionContext = {
    path,
    userId: auth?.sub ?? null,
    tenantId: auth?.tenantId ?? null,
    organizationId: auth?.orgId ?? null,
  }

  // Resolved per request (this layout is force-dynamic), so browser RUM can be
  // toggled per environment without a rebuild. Null keeps the SDK chunk from
  // ever being requested.
  const browserTelemetryConfig = resolveBrowserTelemetryConfig({ cookieHeader: cookieStore.toString() })

  const clubChrome = await resolveClubChrome(auth, translate('club_core.logo.headerAlt', 'Club logo'))

  return (
    <I18nProvider
      locale={locale}
      dict={dict}
      localeLocked={resolveForcedLocale(process.env) !== null}
      supportedLocales={supportedLocales}
    >
      <TenantBrandStyle branding={tenantBranding} nonce={nonce} />
      <AppShell
        productName={productName}
        initialBrand={initialBrand}
        // Without a club logo the shell shows the neutral Vereino mark in `--primary` (#485), never the platform logo.
        logo={clubChrome.logo ?? { src: '/vereino-mark.svg', alt: productName, preserveAspectRatio: true }}
        email={auth?.email}
        groups={[]}
        currentTitle={currentTitle}
        breadcrumb={breadcrumb}
        sidebarCollapsedDefault={initialCollapsed}
        rightHeaderSlot={
          <BackendHeaderChrome
            email={auth?.email}
            userId={auth?.sub ?? null}
            embeddingConfigured={embeddingConfigured}
            missingConfigMessage={missingConfigMessage}
            tenantId={auth?.tenantId ?? null}
            organizationId={auth?.orgId ?? null}
          />
        }
        adminNavApi="/api/auth/admin/nav"
        version={APP_VERSION}
        hideFooter={hideBackendFooter}
        settingsPathPrefixes={collectStaticSettingsPathPrefixes()}
        settingsSections={[]}
        settingsSectionTitle={translate('backend.nav.settings', 'Settings')}
        profileSections={[]}
        profileSectionTitle={translate('profile.page.title', 'Profile')}
        profilePathPrefixes={profilePathPrefixes}
      >
        <ClubTimeZone timeZone={clubChrome.timeZone}>
          <PageInjectionBoundary path={path} context={injectionContext}>
            {children}
          </PageInjectionBoundary>
        </ClubTimeZone>
        {demoModeEnabled ? <DemoFeedbackWidget demoModeEnabled={demoModeEnabled} /> : null}
        <BrowserTelemetry config={browserTelemetryConfig} />
        <PlatformA11yRepairs />
        {/* The staff idle timeout (S8.5, ENG-Q-12; #737). */}
        {staffSession ? (
          <StaffSessionActivity idleMinutes={readStaffIdleMinutes(process.env)} />
        ) : null}
      </AppShell>
    </I18nProvider>
  )
}

export const dynamic = 'force-dynamic'
