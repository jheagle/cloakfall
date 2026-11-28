/**
 * Keep the screen awake while a waiting room or a game is open (CLOA-42), so a phone doesn't lock, and drop its
 * socket, while its player is busy with another device. Uses the Screen Wake Lock API; does nothing where it isn't
 * supported (older browsers, the server, the tests) or isn't allowed (it needs https or localhost).
 *
 * The browser releases the lock whenever the tab is hidden, so it is taken again when the tab is shown, for as long
 * as it is still wanted. Not a fix for reloads or dropped networks: that's CLOA-16.
 */

interface WakeLockSentinelLike {
  released: boolean
  release: () => Promise<void>
}

type WakeLockNavigator = Navigator & {
  wakeLock?: { request: (type: 'screen') => Promise<WakeLockSentinelLike> }
}

let wanted = false
let sentinel: WakeLockSentinelLike | null = null
let listening = false

const wakeLockApi = (): WakeLockNavigator['wakeLock'] | undefined =>
  typeof navigator === 'undefined' ? undefined : (navigator as WakeLockNavigator).wakeLock

/** Take the lock if it is wanted, the tab is showing and we don't hold one already. Failures are ignored. */
const acquire = async (): Promise<void> => {
  const api = wakeLockApi()
  if (!api || !wanted || (sentinel && !sentinel.released) || document.visibilityState !== 'visible') {
    return
  }
  try {
    const lock = await api.request('screen')
    // Let go again if the screen it was for was left while the request was pending
    if (!wanted) {
      await lock.release()
      return
    }
    sentinel = lock
  } catch {
    // Not allowed (low battery, no secure context, a policy): the game works the same, the screen may just sleep
  }
}

const onVisibilityChange = (): void => {
  acquire()
}

/**
 * Say whether the screen should stay awake: true on entering a waiting room or starting a game, false on going
 * back to the menu.
 * @param keep
 */
export const keepAwake = async (keep: boolean): Promise<void> => {
  if (!wakeLockApi()) {
    return
  }
  wanted = keep
  if (!listening) {
    document.addEventListener('visibilitychange', onVisibilityChange)
    listening = true
  }
  if (keep) {
    return acquire()
  }
  const lock = sentinel
  sentinel = null
  if (lock && !lock.released) {
    try {
      await lock.release()
    } catch {
      // Already gone
    }
  }
}
