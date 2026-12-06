// A plain HTTP GET to a local app process with a chosen `Host` header (Google Play spec TEST-GP01, TEST-GP02; #1191):
// club addresses `<slug>.localhost:<port>` reach the process without DNS, and a host the app does not know can be
// tried. Node's `fetch` does not let a test set `Host`.
import http from 'node:http'

export type HostResponse = { status: number; headers: http.IncomingHttpHeaders; body: string }

export function getWithHost(
  port: number,
  host: string,
  path: string,
  headers: Record<string, string> = {},
): Promise<HostResponse> {
  return new Promise((resolve, reject) => {
    const request = http.request(
      { host: '127.0.0.1', port, path, method: 'GET', headers: { ...headers, host } },
      (response) => {
        let body = ''
        response.setEncoding('utf8')
        response.on('data', (chunk: string) => {
          body += chunk
        })
        response.on('end', () => {
          resolve({ status: response.statusCode ?? 0, headers: response.headers, body })
        })
      },
    )
    request.on('error', reject)
    request.setTimeout(60_000, () => {
      request.destroy(new Error(`[internal] GET ${host}${path} timed out`))
    })
    request.end()
  })
}
