import treeloom from 'treeloom'
import { getExtraShot } from '../setup/gameOptions'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/**
 * The shots on the first turn of a Salvo game with the even start. In games between two robots, the player who goes first
 * won 54% with it, and 63% without (CLOA-54).
 */
export const EVEN_START_SHOTS = 3

/**
 * How many shots a player gets for the turn that starts now in Salvo: one for each ship they still have, or
 * EVEN_START_SHOTS on the game's very first turn with the even start. Without Salvo 0, for not counted. It's set once a
 * turn, before the turn is counted.
 * @param player
 */
const salvoShots = (player: Player): number => {
  const rule = getExtraShot(player as unknown as DomItem)
  if (rule !== 'salvo' && rule !== 'salvo-even') {
    return 0
  }
  const ships = player.shipFleet.filter(ship => ship.parts.some(part => !part.isHit)).length
  const players = treeloom.getParentsByClass('boards', player as unknown as DomItem)[0].children as Player[]
  return rule === 'salvo-even' && players.every(other => !other.turnCnt) ? Math.min(EVEN_START_SHOTS, ships) : ships
}

export default salvoShots
