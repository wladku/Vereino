import { getStaffAuthForServerRender } from '@open-mercato/shared/lib/auth/server-render'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import type { RbacService } from '@open-mercato/core/modules/auth/services/rbacService'
import { resolveFeatureCheckContext } from '@open-mercato/core/modules/directory/utils/organizationScope'
import { DashboardScreen } from '@open-mercato/ui/backend/dashboard'
import { EmptyState } from '@open-mercato/ui/backend/EmptyState'
import { createRequestContainer } from '@open-mercato/shared/lib/di/container'
import { runInOwnedRequestScope } from '@open-mercato/shared/lib/di/request-scope'
import { resolveTranslations } from '@open-mercato/shared/lib/i18n/server'
import { resolveSupportedLocalesForServerRender } from '@open-mercato/shared/lib/i18n/server-render'
import { resolvePageMiddlewareRedirect } from '@open-mercato/shared/lib/middleware/page-executor'
import { backendMiddlewareEntries } from '@/.mercato/generated/backend-middleware.generated'
import { BackendGreeting } from '@/components/BackendGreeting'
import { bootstrap } from '@/bootstrap'
import { clubAccent, type ClubAccent } from '@vereino/core'

type ClubAccentSettings = {
  get(scope: { tenantId: string; organizationId: string }): Promise<{ publicSettings: { accentColor: string | null } }>
}

/**
 * The club colour of the greeting strip (new app style phase 4, DD-VS09; #2165): the colour of the club the session
 * is scoped to, read through the optional `clubCoreSettings` service like the layout's logo. Null (the primary pair)
 * without a scope, without the service or on a failed read: the colour is decoration, never a reason to fail the page.
 */
async function readClubAccent(
  container: Awaited<ReturnType<typeof createRequestContainer>>,
  tenantId: string | null | undefined,
  organizationId: string | null | undefined,
): Promise<ClubAccent | null> {
  if (!tenantId || !organizationId || !container.hasRegistration('clubCoreSettings')) return null
  try {
    const settings = container.resolve<ClubAccentSettings>('clubCoreSettings')
    const snapshot = await settings.get({ tenantId, organizationId })
    return clubAccent(snapshot.publicSettings.accentColor)
  } catch {
    return null
  }
}

export default async function BackendIndex() {
  bootstrap() // idempotent; the first request after a start may land here (#1314)
  return runInOwnedRequestScope(renderBackendIndex)
}

async function renderBackendIndex() {
  const auth = await getStaffAuthForServerRender()
  if (!auth) redirect('/api/auth/session/refresh?redirect=/backend')
  let container: Awaited<ReturnType<typeof createRequestContainer>> | null = null
  const ensureContainer = async () => {
    if (!container) {
      container = await createRequestContainer()
    }
    return container
  }
  const middlewareRedirect = await resolvePageMiddlewareRedirect({
    entries: backendMiddlewareEntries,
    context: {
      pathname: '/backend',
      mode: 'backend',
      routeMeta: { requireAuth: true },
      auth,
      ensureContainer,
    },
  })
  if (middlewareRedirect) redirect(middlewareRedirect)

  const dashboardContainer = await ensureContainer()
  const requiredFeatures = ['dashboards.view']
  const { organizationId, scope, allowedOrganizationIds, outsideScope } = await resolveFeatureCheckContext({
    container: dashboardContainer,
    auth,
    request: { cookies: await cookies(), method: 'GET' },
    requiredFeatures,
  })
  const rbac = dashboardContainer.resolve<RbacService>('rbacService')
  const canViewDashboard = !outsideScope
    && !scope.selectionRejected
    && allowedOrganizationIds?.length !== 0
    && await rbac.userHasAllFeatures(auth.sub, requiredFeatures, {
      tenantId: scope.tenantId ?? auth.tenantId ?? null,
      organizationId,
    })

  if (!canViewDashboard) {
    const supportedLocales = await resolveSupportedLocalesForServerRender()
    const { translate } = await resolveTranslations({ supportedLocales })
    return (
      <div className="p-6">
        <EmptyState title={translate('dashboard.title')} description={translate('dashboard.empty.readonly')} />
      </div>
    )
  }

  const accent = await readClubAccent(dashboardContainer, auth.tenantId, auth.orgId)

  return (
    <div className="p-6 space-y-6">
      {/* B-01 (navigation spec REQ-N04, #260): the greeting above the platform dashboard. */}
      <BackendGreeting accent={accent} />
      {/* One heading above the tiles (#484): the greeting is the page heading; `.vereino-dashboard` (globals.css)
          hides the platform `DashboardScreen` title block and keeps its Customize button on the right. */}
      <div data-testid="backend-dashboard" className="vereino-dashboard">
        <DashboardScreen />
      </div>
    </div>
  )
}
