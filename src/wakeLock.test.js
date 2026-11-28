/**
 * @jest-environment jsdom
 */

/** A fresh copy of wakeLock.ts (its state is per module), with or without the Screen Wake Lock API. */
const load = ({ supported = true, fails = false } = {}) => {
  const locks = []
  const request = jest.fn(async () => {
    if (fails) {
      throw new Error('NotAllowedError')
    }
    const lock = { released: false, release: jest.fn(async () => { lock.released = true }) }
    locks.push(lock)
    return lock
  })
  Object.defineProperty(navigator, 'wakeLock', { value: supported ? { request } : undefined, configurable: true })
  let wakeLock
  jest.isolateModules(() => { wakeLock = require('./wakeLock') })
  return { keepAwake: wakeLock.keepAwake, request, locks }
}

const setVisibility = state => {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
  document.dispatchEvent(new Event('visibilitychange'))
}

afterEach(() => {
  setVisibility('visible')
  delete navigator.wakeLock
})

describe('wakeLock: keep the screen awake in a room or a game', () => {
  test('asks for a screen lock and releases it on going back to the menu', async () => {
    const { keepAwake, request, locks } = load()
    await keepAwake(true)
    expect(request).toHaveBeenCalledWith('screen')
    await keepAwake(false)
    expect(locks[0].released).toBe(true)
  })

  test('asks only once while a lock is held', async () => {
    const { keepAwake, request } = load()
    await keepAwake(true)
    await keepAwake(true)
    expect(request).toHaveBeenCalledTimes(1)
  })

  test('takes the lock again when the tab comes back, the browser having dropped it', async () => {
    const { keepAwake, request, locks } = load()
    await keepAwake(true)
    locks[0].released = true
    setVisibility('hidden')
    setVisibility('visible')
    await Promise.resolve()
    expect(request).toHaveBeenCalledTimes(2)
  })

  test('not again once the screen was left', async () => {
    const { keepAwake, request } = load()
    await keepAwake(true)
    await keepAwake(false)
    setVisibility('visible')
    await Promise.resolve()
    expect(request).toHaveBeenCalledTimes(1)
  })

  test('does nothing without the API, and shrugs off a refused request', async () => {
    await expect(load({ supported: false }).keepAwake(true)).resolves.toBeUndefined()
    const { keepAwake, request } = load({ fails: true })
    await expect(keepAwake(true)).resolves.toBeUndefined()
    expect(request).toHaveBeenCalledTimes(1)
  })
})
