import treeloomMatrix from 'treeloom-matrix'
import siFunciona from 'si-funciona'
import filterAdjacentPoints from '../utils/filterAdjacentPoints'
import getAllNonHitCells from '../utils/getAllNonHitCells'
import { densityChoices } from './densityTargets'
import riskyTarget from './riskyTarget'
import type { Player, Tile } from '../types'

/**
 * Choose which coordinate to attack, in layers: the density model first, then the checkerboard over every unattacked
 * cell. Nothing is drawn while choosing: only the shot shows (only the current attacker is highlighted).
 * @param victim
 * @param isRisky take a less likely square now and then (the gambler)
 */
const selectTargetCoordinate = (victim: Player, isRisky: boolean = false): Tile | false => {
  const { heat, targets } = densityChoices(victim)
  const finalTargets = targets.length ? targets : getAllNonHitCells(victim.board).filter(t => filterAdjacentPoints(t))
  const target = isRisky && heat.length ? riskyTarget(heat) : finalTargets[siFunciona.randomInteger(finalTargets.length)]
  return treeloomMatrix.getDomItemFromPoint(target, victim.board) as Tile | false
}

export default selectTargetCoordinate
