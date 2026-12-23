// The OAuth fake relay of the integration runner (#1939): it holds the fake's fixed port for the whole run and pipes
// each connection to the port the current fake registered.
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import net from 'node:net'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'
import {
  OAUTH_FAKE_TARGET_FILE_ENV,
  readFakeTarget,
  relayConnection,
  startOAuthFakeRelay,
} from '../vereino-oauth-fake-relay.mjs'

function tempTargetFile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vereino-relay-test-'))
  return { file: path.join(dir, 'oauth-fake-target'), cleanup: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

/** An echo server that prefixes what it answers, so the test sees which server answered. */
async function startEcho(prefix) {
  const server = net.createServer((socket) => {
    socket.on('data', (chunk) => socket.write(`${prefix}:${chunk.toString('utf8')}`))
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { port: server.address().port, close: () => new Promise((resolve) => server.close(resolve)), server }
}

/** Sends `text` to the port and resolves what came back before the connection closed (or after the first answer). */
function exchange(port, text) {
  return new Promise((resolve) => {
    const socket = net.connect(port, '127.0.0.1')
    let answer = ''
    socket.on('connect', () => socket.write(text))
    socket.on('data', (chunk) => {
      answer += chunk.toString('utf8')
      socket.end()
    })
    socket.on('error', () => undefined)
    socket.on('close', () => resolve(answer))
  })
}

test('the target file variable keeps its name', () => {
  assert.equal(OAUTH_FAKE_TARGET_FILE_ENV, 'VEREINO_QA_OAUTH_FAKE_TARGET_FILE')
})

test('readFakeTarget reads a registered port and ignores a missing or broken file', () => {
  const { file, cleanup } = tempTargetFile()
  try {
    assert.equal(readFakeTarget(file), null)
    fs.writeFileSync(file, '40123\n')
    assert.equal(readFakeTarget(file), 40123)
    for (const text of ['', 'abc', '0', '-1', '1.5', '65536']) {
      fs.writeFileSync(file, text)
      assert.equal(readFakeTarget(file), null, text)
    }
  } finally {
    cleanup()
  }
})

test('the relay forwards to the registered fake, follows a new registration and closes without one', async () => {
  const { file, cleanup } = tempTargetFile()
  const first = await startEcho('first')
  const second = await startEcho('second')
  const relay = await startOAuthFakeRelay({ targetFile: file })
  try {
    assert.ok(Number.isInteger(relay.port) && relay.port > 0)
    assert.equal(await exchange(relay.port, 'hello'), '')
    fs.writeFileSync(file, String(first.port))
    assert.equal(await exchange(relay.port, 'hello'), 'first:hello')
    fs.writeFileSync(file, String(second.port))
    assert.equal(await exchange(relay.port, 'again'), 'second:again')
  } finally {
    await relay.stop()
    await first.close()
    await second.close()
    cleanup()
  }
})

test('the relay closes the connection when the registered fake is gone', async () => {
  const { file, cleanup } = tempTargetFile()
  const gone = await startEcho('gone')
  await gone.close()
  fs.writeFileSync(file, String(gone.port))
  const relay = await startOAuthFakeRelay({ targetFile: file })
  try {
    assert.equal(await exchange(relay.port, 'hello'), '')
  } finally {
    await relay.stop()
    cleanup()
  }
})

test('stopping the relay closes open connections and frees nothing else', async () => {
  const { file, cleanup } = tempTargetFile()
  const fake = await startEcho('fake')
  fs.writeFileSync(file, String(fake.port))
  const relay = await startOAuthFakeRelay({ targetFile: file })
  const client = net.connect(relay.port, '127.0.0.1')
  const closed = new Promise((resolve) => client.on('close', resolve))
  client.on('error', () => undefined)
  await new Promise((resolve) => client.on('connect', resolve))
  client.write('ping')
  await new Promise((resolve) => client.once('data', resolve))
  await relay.stop()
  await closed
  await fake.close()
  cleanup()
})

test('relayConnection closes both sides when one fails', () => {
  const socket = new EventEmitter()
  const upstream = new EventEmitter()
  const destroyed = []
  socket.destroy = () => destroyed.push('socket')
  upstream.destroy = () => destroyed.push('upstream')
  socket.pipe = (to) => to
  upstream.pipe = (to) => to
  relayConnection(socket, {
    targetFile: 'unused',
    host: '127.0.0.1',
    readTarget: () => 40123,
    connect: (port, host) => (assert.deepEqual([port, host], [40123, '127.0.0.1']), upstream),
  })
  upstream.emit('error', new Error('ECONNRESET'))
  assert.deepEqual(destroyed, ['socket', 'upstream'])
})

test('startOAuthFakeRelay fails when it cannot listen', async () => {
  const failing = () => {
    const server = new EventEmitter()
    server.listen = () => queueMicrotask(() => server.emit('error', new Error('EACCES')))
    return server
  }
  await assert.rejects(startOAuthFakeRelay({ targetFile: 'unused', createServer: failing }), /EACCES/)
})
