import type { HeatCell } from './heatCell'
import type { Point } from 'treeloom-matrix/dist/point/types'

/**
 * The gambler's square: any that may hold a ship, where one twice as likely as another is picked four times as often.
 * So it mostly follows up on a hit, but not always.
 * @param heat the squares that may hold a ship, at least one
 * @param random from 0 up to 1
 */
const riskyTarget = (heat: HeatCell[], random: number = Math.random()): Point => {
  const weights = heat.map(({ intensity }) => intensity ** 2)
  let left = random * weights.reduce((sum, weight) => sum + weight, 0)
  const index = weights.findIndex(weight => (left -= weight) < 0)
  return heat[index === -1 ? heat.length - 1 : index].point
}

export default riskyTarget
