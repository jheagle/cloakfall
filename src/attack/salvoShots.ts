import { getExtraShot } from '../setup/gameOptions'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/**
 * How many shots a player gets for the turn that starts now in Salvo: one for each ship they still have. Without Salvo 0,
 * for not counted. It's set once a turn, though nobody can lose a ship during their own turn anyway.
 * @param player
 */
const salvoShots = (player: Player): number => getExtraShot(player as unknown as DomItem) === 'salvo'
  ? player.shipFleet.filter(ship => ship.parts.some(part => !part.isHit)).length
  : 0

export default salvoShots
