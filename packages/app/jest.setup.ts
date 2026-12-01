import '@testing-library/jest-dom/jest-globals'
import { afterAll, expect } from '@jest/globals'
import { installRssGuard } from '../../scripts/test-rss-guard.mjs'

// RSS guard (#977): the heap cap (`--max-old-space-size`) does not count Buffers, ArrayBuffers or native memory.
// Above `TEST_RSS_LIMIT_MB` the worker prints the file and test that was running and exits. The timers are taken
// now, before any test can install fake ones; the guard of one test file stops when the file ends.
const rssGuard = installRssGuard({
  running: () => {
    const { testPath, currentTestName } = expect.getState()
    return { file: testPath, test: currentTestName }
  },
  timers: { setInterval, clearInterval },
})
afterAll(() => rssGuard.stop())

class ResizeObserverStub implements ResizeObserver {
  disconnect(): void {}

  observe(_target: Element, _options?: ResizeObserverOptions): void {}

  unobserve(_target: Element): void {}
}

if (typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = ResizeObserverStub
}

if (typeof Element !== 'undefined' && typeof Element.prototype.scrollIntoView !== 'function') {
  Element.prototype.scrollIntoView = () => undefined
}

if (typeof Element !== 'undefined' && typeof Element.prototype.hasPointerCapture !== 'function') {
  Element.prototype.hasPointerCapture = () => false
}

if (typeof Element !== 'undefined' && typeof Element.prototype.setPointerCapture !== 'function') {
  Element.prototype.setPointerCapture = () => undefined
}

if (typeof Element !== 'undefined' && typeof Element.prototype.releasePointerCapture !== 'function') {
  Element.prototype.releasePointerCapture = () => undefined
}
