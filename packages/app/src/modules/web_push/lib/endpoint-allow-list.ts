// The push-service allow-list (web push spec DD-WP06, REQ-WP08; #1123). The server POSTs to a URL the browser
// supplied, so only the browsers' own push services are accepted, over https on port 443: without the list the
// subscription would be a server-side request forgery path. The integration runner's stub (plain http on a loopback
// address) is accepted only with `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS=1`, which the boot check refuses on a deployed
// host (`scripts/vereino-boot-env.mjs`).

/** Exact hosts and `*.` suffixes of the push services of Chrome/Edge (FCM), Safari, Firefox and Windows. */
export const PUSH_SERVICE_HOSTS: readonly string[] = [
  'fcm.googleapis.com',
  '*.push.apple.com',
  'updates.push.services.mozilla.com',
  '*.notify.windows.com',
]

export const ENDPOINT_MAX_LENGTH = 1024

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])

export function hostAllowed(host: string, patterns: readonly string[] = PUSH_SERVICE_HOSTS): boolean {
  const name = host.toLowerCase()
  return patterns.some((pattern) =>
    pattern.startsWith('*.') ? name.endsWith(pattern.slice(1)) && name.length > pattern.length - 1 : name === pattern,
  )
}

/** Whether `endpoint` may be sent to; `allowTest` admits the loopback stub of the integration runner. */
export function endpointAllowed(endpoint: string, allowTest: boolean): boolean {
  if (endpoint.length === 0 || endpoint.length > ENDPOINT_MAX_LENGTH) return false
  let url: URL
  try {
    url = new URL(endpoint)
  } catch {
    return false
  }
  if (url.username !== '' || url.password !== '') return false
  if (url.protocol === 'https:' && (url.port === '' || url.port === '443') && hostAllowed(url.hostname)) return true
  return allowTest && url.protocol === 'http:' && LOOPBACK_HOSTS.has(url.hostname)
}

/** `VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS`: only `1` or `true` turn the stub on. */
export function testEndpointsAllowed(env: Record<string, string | undefined>): boolean {
  const value = (env.VEREINO_WEB_PUSH_ALLOW_TEST_ENDPOINTS ?? '').trim().toLowerCase()
  return value === '1' || value === 'true'
}
