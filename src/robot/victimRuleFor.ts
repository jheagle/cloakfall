import { anyoneRule, eliminationRule, leaderRule } from './victimRules'
import type { VictimRule } from './victimRules'
import type { Player } from '../types'

/** How many ships a bolder robot loses before it goes for the leader. */
const BOLD_AFTER = 2

/**
 * Whom a robot goes for, by its style (robotStyles.ts). It only uses what every player can see, and its own fleet.
 * @param robot
 */
const victimRuleFor = (robot: Player): VictimRule => {
  switch (robot.robotStyle) {
    case 'rival': return leaderRule
    case 'gambler': return anyoneRule
    case 'bolder': return robot.shipFleet.filter(ship => ship.status <= 0).length >= BOLD_AFTER ? leaderRule : eliminationRule
    default: return eliminationRule
  }
}

export default victimRuleFor
