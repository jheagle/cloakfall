import { getHintSetting, scanLimit } from '../setup/gameOptions'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/**
 * How many sensor scans a player has left in this game, or null when they are not limited (CLOA-10).
 * @param player
 * @param item any item already attached to the game's root, for a player who isn't yet (see playerStats.ts)
 */
export const scansLeft = (player: Player, item: DomItem = player as unknown as DomItem): number | null => {
  const limit = scanLimit(getHintSetting(item))
  return limit === null ? null : Math.max(0, limit - player.scansUsed)
}

/**
 * Use one of a player's scans for the turn they are on. It lasts the whole turn: switching the scan off and on again
 * in the same turn doesn't use another.
 * @param player
 * @returns whether they may scan this turn
 */
export const useScan = (player: Player): boolean => {
  const left = scansLeft(player)
  if (left === null || player.scanning) {
    return true
  }
  if (left === 0) {
    return false
  }
  ++player.scansUsed
  player.scanning = true
  return true
}

/**
 * A player's turn is over: a limited scan ends with it, so the next one is only used when they ask for it again.
 * Without a limit the scan stays on for their next turns, as they left it.
 * @param player
 */
export const endScan = (player: Player): void => {
  player.scanning = false
  if (scansLeft(player) !== null) {
    player.showHint = false
  }
}
