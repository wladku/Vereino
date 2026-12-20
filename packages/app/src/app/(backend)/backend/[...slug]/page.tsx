import { notFound, redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { findRouteManifestMatch, getBackendRouteManifests, registerBackendRouteManifests } from '@open-mercato/shared/modules/registry'
import { backendRouteFacades } from '@/.mercato/generated/backend-route-shards.generated'
import { bootstrap } from '@/bootstrap'
import { applyBackendPageOverrides } from '@/backend-page-overrides'
import { getAuthFromCookies } from '@open-mercato/shared/lib/auth/server'
import type { AuthContext } from '@open-mercato/shared/lib/auth/server'
import { ApplyBreadcrumb } from '@open-mercato/ui/backend/AppShell'
import { AccessDeniedMessage } from '@open-mercato/ui/backend/detail'
import { AccessDeniedActions } from '@/components/AccessDeniedActions'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { resolveFeatureCheckContext } from '@open-mercato/core/modules/directory/utils/organizationScope'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { ComponentReplacementHandles, resolveRegisteredComponent } from '@open-mercato/shared/modules/widgets/component-registry'
import type { Metadata } from 'next'
import type { AwilixContainer } from 'awilix'
import { resolveLocalizedTitleMetadata } from '@/lib/metadata'
import { resolvePageMiddlewareRedirect } from '@open-mercato/shared/lib/middleware/page-executor'
import { backendMiddlewareEntries } from '@/.mercato/generated/backend-middleware.generated'
import { backendPageGate, tenantPrefixDenied } from '@/modules/foundation'

bootstrap()
applyBackendPageOverrides()
registerBackendRouteManifests(backendRouteFacades)

type Awaitable<T> = T | Promise<T>

type BackendParams = { params: Awaitable<{ slug?: string[] }> }

async function renderAccessDenied() {
  const { translate } = await resolveTranslations()
  return (
    <AccessDeniedMessage
      label={translate('auth.accessDenied.title', 'Access Denied')}
      description={translate('auth.accessDenied.message', 'You do not have permission to view this page. Please contact your administrator.')}
      action={
        <AccessDeniedActions
          homeHref="/backend"
          homeLabel={translate('auth.accessDenied.dashboard', 'Go to Dashboard')}
          signOutLabel={translate('vereino.accessDenied.signOut', 'Sign out and use another account')}
        />
      }
    />
  )
}

export async function generateMetadata(props: BackendParams): Promise<Metadata> {
  const params = await props.params
  const pathname = '/backend/' + (params.slug?.join('/') ?? '')
  const match = findRouteManifestMatch(getBackendRouteManifests(), pathname)
  if (!match) {
    return {}
  }

  return resolveLocalizedTitleMetadata({
    title: match.route.title,
    titleKey: match.route.titleKey,
  })
}

export default async function BackendCatchAll(props: BackendParams) {
  const params = await props.params
  const pathname = '/backend/' + (params.slug?.join('/') ?? '')
  const match = findRouteManifestMatch(getBackendRouteManifests(), pathname)
  if (!match) return notFound()
  let auth: AuthContext = null
  let container: Awaited<ReturnType<typeof createRequestContainer>> | null = null
  const ensureContainer = async () => {
    if (!container) {
      container = await createRequestContainer()
    }
    return container
  }
  // Vereino local patch (#1744, #1822): a registered tenant prefix deny (`registerTenantPrefixDeny` of the foundation)
  // shows the not-found page to a caller its `allows` refuses; with no entry registered nothing is read or created. It
  // runs after sign-in and before the page's role and feature checks (`backendPageGate`), so a club role without a
  // module's features gets "not found" on an operator-only page (such as `/backend/customers`), not "Access denied".
  const accessAllowed = async (signedIn: NonNullable<AuthContext>): Promise<boolean> => {
    const required = match.route.requireRoles || []
    if (required.length) {
      const roles = signedIn.roles || []
      const ok = required.some(r => roles.includes(r))
      if (!ok) return false
    }
    const features = match.route.requireFeatures
    if (features && features.length) {
      const scopeContainer = await ensureContainer()
      const rbac = scopeContainer.resolve('rbacService') as RbacService
      let organizationIdForCheck: string | null = signedIn.orgId ?? null
      const cookieStore = await cookies()
      const cookieSelected = cookieStore.get('om_selected_org')?.value ?? null
      let tenantIdForCheck: string | null = signedIn.tenantId ?? null
      try {
        const { organizationId, allowedOrganizationIds, scope } = await resolveFeatureCheckContext({ container: scopeContainer, auth: signedIn, selectedId: cookieSelected })
        organizationIdForCheck = organizationId
        tenantIdForCheck = scope.tenantId ?? signedIn.tenantId ?? null
        if (Array.isArray(allowedOrganizationIds) && allowedOrganizationIds.length === 0) {
          return false
        }
      } catch {
        organizationIdForCheck = signedIn.orgId ?? null
        tenantIdForCheck = signedIn.tenantId ?? null
      }
      return rbac.userHasAllFeatures(signedIn.sub, features, { tenantId: tenantIdForCheck, organizationId: organizationIdForCheck })
    }
    return true
  }
  const outcome = await backendPageGate({
    requireAuth: Boolean(match.route.requireAuth),
    signIn: async () => (auth = await getAuthFromCookies()),
    prefixDenied: () =>
      tenantPrefixDenied(
        'page',
        pathname,
        async () => auth ?? (await getAuthFromCookies()),
        async () => (await ensureContainer()) as unknown as AwilixContainer,
      ),
    accessAllowed,
  })
  if (outcome === 'sign_in') redirect('/api/auth/session/refresh?redirect=' + encodeURIComponent(pathname))
  if (outcome === 'not_found') return notFound()
  if (outcome === 'access_denied') return renderAccessDenied()
  const middlewareRedirect = await resolvePageMiddlewareRedirect({
    entries: backendMiddlewareEntries,
    context: {
      pathname,
      mode: 'backend',
      routeMeta: {
        requireAuth: match.route.requireAuth,
        requireRoles: match.route.requireRoles,
        requireFeatures: match.route.requireFeatures,
      },
      auth,
      ensureContainer,
    },
  })
  if (middlewareRedirect) redirect(middlewareRedirect)
  const pageHandle = ComponentReplacementHandles.page(pathname)
  const LoadedComponent = await match.route.load()
  const Component = resolveRegisteredComponent(pageHandle, LoadedComponent)

  return (
    <>
      <ApplyBreadcrumb breadcrumb={match.route.breadcrumb} title={match.route.title} titleKey={match.route.titleKey} />
      <div data-component-handle={pageHandle}>
        <Component params={match.params} />
      </div>
    </>
  )
}

export const dynamic = 'force-dynamic'
