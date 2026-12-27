import treeloom from 'treeloom'
import queueTimeout from '../queue'
import updatePlayerStats from './updatePlayerStats'
import computerAttack, { ROBOT_NEXT_SHOT_MS, ROBOT_TURN_MS } from '../robot/computerAttack'
import { applyTurnView, countShot } from './updatePlayer'
import { clearHeatHint, showHeatHint, victimsOf } from './heatHint'
import { showValidTargets } from './validTargets'
import { getExtraShot } from '../setup/gameOptions'
import { getSession } from '../setup/gameSession'
import { syncLocalTurnTimer } from '../setup/localTurnTimer'
import type { DomItem, DomItemRoot } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/**
 * Whether the shooter has another shot in the same turn after this one: in Salvo while there are shots left, or for a hit
 * by the house rule for it (CLOA-57).
 * @param shooter
 * @param hitShip whether the shot hit
 */
export const hasAnotherShot = (shooter: Player, hitShip: boolean): boolean => {
  const rule = getExtraShot(shooter as unknown as DomItem)
  return shooter.shotsLeft > 1 || (hitShip && (rule === 'until-miss' || (rule === 'one' && shooter.extraShots === 0)))
}

/**
 * Give the shooter another shot instead of passing the turn: everything a turn's start sets up for the next shot, but
 * it's still the same turn, so it isn't counted again and a limited sensor scan stays on.
 * @param shooter
 * @param hitShip
 * @param sunkShip
 * @param players the players still in the game
 */
export const keepTurn = (shooter: Player, hitShip: boolean, sunkShip: number, players: Player[]): void => {
  countShot(shooter, hitShip, sunkShip)
  if (shooter.shotsLeft) {
    --shooter.shotsLeft
  } else {
    ++shooter.extraShots
  }
  // A player may have just been knocked out, which changes which boards are targets
  applyTurnView(shooter)
  // With a turn timer, each shot gets the full time
  syncLocalTurnTimer(shooter)
  if (shooter.isRobot) {
    // Queued first: the attack lock is on while the robot's shot is drawn (configureHtml), and computerAttack puts it
    // back on, so there is no moment between them for anyone else to fire
    queueTimeout(shooter, computerAttack, 0, shooter, players, shooter.shotsLeft ? ROBOT_NEXT_SHOT_MS : ROBOT_TURN_MS)
  }
  queueTimeout(shooter, () => updatePlayerStats(shooter, 'ATTACKER'), 0)
  if (shooter.isRobot) {
    return
  }
  queueTimeout(shooter, () => victimsOf(shooter).forEach(showValidTargets), 0)
  if (shooter.showHint) {
    // The shot changed where a ship may be
    queueTimeout(shooter, () => victimsOf(shooter).forEach(victim => {
      clearHeatHint(victim)
      showHeatHint(victim)
    }), 0)
  }
  getSession(shooter as unknown as DomItem).onAttackerChanged?.(shooter, treeloom.getTopParentItem(shooter as unknown as DomItem) as DomItemRoot)
}
