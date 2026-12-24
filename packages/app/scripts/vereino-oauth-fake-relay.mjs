// The OAuth fake's fixed address for one integration run (#1939). The app reads its Google and Facebook endpoints at
// boot, so `VEREINO_QA_OAUTH_FAKE_PORT` cannot change during a run; the specs that need the fake start it much later
// (TEST-S0x, `seedFoundation` of ISSUE-628, about 45 minutes into a CI shard). A port the runner only picked and
// released could be taken by then on a shared machine (EADDRINUSE). This relay listens on that port from the start of
// the run to its end and pipes every connection to the port the current fake registered in the target file
// (`VEREINO_QA_OAUTH_FAKE_TARGET_FILE`); the fake itself listens on any free port
// (`.ai/qa/tests/foundation/identity/_fixtures/google-fake.ts`). With no fake registered a connection is closed at once.
import fs from 'node:fs'
import net from 'node:net'

export const OAUTH_FAKE_TARGET_FILE_ENV = 'VEREINO_QA_OAUTH_FAKE_TARGET_FILE'

/** The port the running fake registered, or null when none is registered (no file, or not a port). */
export function readFakeTarget(targetFile, { readFileSync = fs.readFileSync } = {}) {
  let text
  try {
    text = readFileSync(targetFile, 'utf8')
  } catch {
    return null
  }
  const port = Number(text.trim())
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null
}

/** Pipes one accepted connection to the registered fake; either side closing or failing closes the other. */
export function relayConnection(socket, { targetFile, host, connect = net.connect, readTarget = readFakeTarget }) {
  const target = readTarget(targetFile)
  if (target === null) {
    socket.destroy()
    return
  }
  const upstream = connect(target, host)
  const closeBoth = () => {
    socket.destroy()
    upstream.destroy()
  }
  socket.on('error', closeBoth)
  upstream.on('error', closeBoth)
  socket.on('close', closeBoth)
  upstream.on('close', closeBoth)
  socket.pipe(upstream)
  upstream.pipe(socket)
}

/**
 * Starts the relay on a free port of 127.0.0.1 (the operating system picks it) and keeps it until `stop()`.
 * Resolves `{ port, stop }`.
 */
export function startOAuthFakeRelay({
  targetFile,
  host = '127.0.0.1',
  createServer = net.createServer,
  connect = net.connect,
}) {
  return new Promise((resolve, reject) => {
    const sockets = new Set()
    const server = createServer((socket) => {
      sockets.add(socket)
      socket.on('close', () => sockets.delete(socket))
      relayConnection(socket, { targetFile, host, connect })
    })
    server.once('error', reject)
    server.listen(0, host, () => {
      const { port } = server.address()
      resolve({
        port,
        stop: () =>
          new Promise((done) => {
            for (const socket of sockets) socket.destroy()
            server.close(() => done())
          }),
      })
    })
  })
}
