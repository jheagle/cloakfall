import siFunciona from 'si-funciona'
import { ROBOT_STYLES } from './robotStyles'
import type { RobotStyle } from './robotStyles'
import type { Player } from '../types'

/**
 * A random style for the next robot of a game: one that no other robot in it has, while there are any.
 * @param players the players so far
 */
const pickRobotStyle = (players: Player[]): RobotStyle => {
  const unused = ROBOT_STYLES.filter(style => !players.some(({ robotStyle }) => robotStyle === style))
  const styles = unused.length ? unused : ROBOT_STYLES
  return styles[siFunciona.randomInteger(styles.length)]
}

export default pickRobotStyle
