// A plain HTTP request to a local app process with a chosen `Host` header (Google Play spec TEST-GP01, TEST-GP02,
// #1191; TEST-GP06, #1192): club addresses `<slug>.localhost:<port>` reach the process without DNS, and a host the app
// does not know can be tried. Node's `fetch` does not let a test set `Host`.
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

/** Any method with a chosen `Host` header and an optional JSON body (Google Play spec TEST-GP06; #1192). */
export function requestWithHost(
  port: number,
  host: string,
  method: string,
  path: string,
  options: { headers?: Record<string, string>; json?: unknown } = {},
): Promise<HostResponse> {
  const payload = options.json === undefined ? null : JSON.stringify(options.json)
  const headers: Record<string, string> = { ...options.headers, host }
  if (payload !== null) {
    headers['content-type'] = 'application/json'
    headers['content-length'] = String(Buffer.byteLength(payload))
  }
  return new Promise((resolve, reject) => {
    const request = http.request({ host: '127.0.0.1', port, path, method, headers }, (response) => {
      let body = ''
      response.setEncoding('utf8')
      response.on('data', (chunk: string) => {
        body += chunk
      })
      response.on('end', () => {
        resolve({ status: response.statusCode ?? 0, headers: response.headers, body })
      })
    })
    request.on('error', reject)
    request.setTimeout(60_000, () => {
      request.destroy(new Error(`[internal] ${method} ${host}${path} timed out`))
    })
    if (payload !== null) request.write(payload)
    request.end()
  })
}
