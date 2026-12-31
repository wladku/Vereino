import { runInOwnedRequestScope } from '@open-mercato/shared/lib/di/request-scope'
import type { Metadata, Viewport } from 'next'
import { headers } from 'next/headers'
import './globals.css'
import './theme.css'
import '@/lib/i18n/register-dictionary-loader'
import { AppProviders } from '@/components/AppProviders'
import { resolveLocalizedAppMetadata } from '@/lib/metadata'
import { APPLE_TOUCH_ICON_SIZE, WEB_APP_ICON_PATH } from '@/modules/club_core/lib/web-app'
import { requestThemeColor } from '@/modules/club_core/services/request-club'
import {
  EARLY_INSTALL_OFFER_SCRIPT,
  STYLE_SURFACE_HEADER,
  lightDefaultThemeInitScript,
  parseStyleRefresh,
  styleRefreshHtmlAttributes,
  styleSurfaceFromHeader,
} from '@vereino/core'
import { STYLE_FONT_VARIABLE_CLASSES } from './style-fonts'
import { getPasswordPolicy } from '@open-mercato/shared/lib/auth/passwordPolicy'
import { PasswordPolicyBridge } from '@/components/PasswordPolicyBridge'

import { THEME_STORAGE_KEY } from '@open-mercato/ui/theme/theme-init-script'
import { detectLocale, loadDictionary } from '@open-mercato/shared/lib/i18n/server'
import { resolveSupportedLocalesForServerRender } from '@open-mercato/shared/lib/i18n/server-render'
import { resolveForcedLocale } from '@open-mercato/shared/lib/i18n/locale'
import { resolveDevRuntimeLayoutConfig } from '@open-mercato/shared/lib/dev-runtime/layout'
import { DevRuntimeDiagnosticsBanner } from '@open-mercato/ui/backend/dev/DevRuntimeDiagnosticsBanner'
import { DevRuntimeReporter } from '@open-mercato/ui/backend/dev/DevRuntimeReporter'

// The tab says "Vereino" and "{page} — Vereino" in every locale, with the Vereino mark as its icon (#485). The home
// screen icon of an iPhone is the address's app icon (`app-icon/[size]`, D-045, #873); the manifest is linked by
// `manifest.ts`.
export async function generateMetadata(): Promise<Metadata> {
  return {
    ...(await resolveLocalizedAppMetadata()),
    icons: { icon: '/vereino-mark.svg', apple: `${WEB_APP_ICON_PATH}/${String(APPLE_TOUCH_ICON_SIZE)}` },
    appleWebApp: { capable: true, statusBarStyle: 'default' },
  }
}

// The browser bar takes the address's theme colour before the app is installed: the club's colour while the club
// publishes its page, as in its manifest, else Vereino's (#906).
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: await requestThemeColor() }
}

type RootLayoutProps = Readonly<{ children: React.ReactNode }>

export default async function RootLayout(props: RootLayoutProps) {
  return runInOwnedRequestScope(() => renderRootLayout(props))
}

async function renderRootLayout({ children }: RootLayoutProps) {
  const requestHeaders = await headers()
  const nonce = requestHeaders.get('x-nonce') ?? undefined
  // The new app style (`.ai/specs/2026-12-30-vereino-new-app-style.md` DD-VS07, #2162): the class `vr` and
  // `data-surface` on `<html>` switch the scoped token values of `vereino-tokens.css` on, only when
  // `VEREINO_STYLE_REFRESH` covers the surface the proxy named. On `<html>`, so portalled dialogs and the tokens the
  // platform derives at `:root` take the scoped values too; server-rendered, so there is no flash.
  const style = styleRefreshHtmlAttributes(
    parseStyleRefresh(process.env.VEREINO_STYLE_REFRESH).mode,
    styleSurfaceFromHeader(requestHeaders.get(STYLE_SURFACE_HEADER)),
  )
  // Resolved server-side (the tenant's Settings selection needs a container and
  // the app registry) and handed to the client provider, which can read neither.
  const supportedLocales = await resolveSupportedLocalesForServerRender()
  const locale = await detectLocale({ supportedLocales })
  const dict = await loadDictionary(locale)
  const localeLocked = resolveForcedLocale(process.env) !== null
  const noticeBarsEnabled = process.env.OM_INTEGRATION_TEST !== 'true'
  const devRuntime = resolveDevRuntimeLayoutConfig(process.env)
  // The platform's password forms read the policy in the browser, where `OM_PASSWORD_*` is not set (#779).
  const passwordPolicy = getPasswordPolicy()
  return (
    <html
      lang={locale}
      className={[STYLE_FONT_VARIABLE_CLASSES, style.className].filter(Boolean).join(' ')}
      data-surface={style['data-surface']}
      suppressHydrationWarning
    >
      <head>
        {/* Keeps an install offer fired before hydration for the member menu's "Install" (D-045, #873); the CSP admits it by nonce (#498). */}
        <script id="vereino-install-offer" nonce={nonce} dangerouslySetInnerHTML={{ __html: EARLY_INSTALL_OFFER_SCRIPT }} />
        {devRuntime.meta.map((meta) => (
          <meta key={meta.name} name={meta.name} content={meta.content} />
        ))}
      </head>
      <body className="antialiased" suppressHydrationWarning data-gramm="false">
        {/* Light unless this device stored another theme choice, set before paint (#1392); replaces the platform's THEME_INIT_SCRIPT. */}
        <script id="om-theme-init" nonce={nonce} dangerouslySetInnerHTML={{ __html: lightDefaultThemeInitScript(THEME_STORAGE_KEY) }} />
        <AppProviders nonce={nonce} locale={locale} dict={dict} localeLocked={localeLocked} supportedLocales={supportedLocales} noticeBarsEnabled={noticeBarsEnabled}>
          <PasswordPolicyBridge policy={passwordPolicy} />
          {devRuntime.enabled ? <DevRuntimeReporter /> : null}
          {devRuntime.bannerEnabled ? <DevRuntimeDiagnosticsBanner /> : null}
          {children}
        </AppProviders>
      </body>
    </html>
  );
}
