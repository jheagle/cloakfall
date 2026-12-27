import findNextAttacker from './findNextAttacker'
import updatePlayer from './updatePlayer'
import type { Player } from '../types'

/**
 * Based on the current attacker and list of players, return the next attacker.
 * @param attacker
 * @param players
 * @param hitShip
 */
const getNextAttacker = (attacker: Player, players: Player[], hitShip: boolean): Player => {
  return updatePlayer(findNextAttacker(attacker, players, players.indexOf(attacker)), hitShip)
}

export default getNextAttacker
