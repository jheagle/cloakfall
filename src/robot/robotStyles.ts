/**
 * How a robot plays (CLOA-11). A mix keeps the robots from all turning on the same player: when every one was a hunter,
 * someone who kept another player weaker than themselves won 65% of simulated games against three robots, and 27% against
 * a mix.
 * - hunter: goes for whoever is closest to being out
 * - rival: goes for whoever has the most left
 * - gambler: goes for anyone, and sometimes tries a less likely square
 * - bolder: a hunter that goes for the leader once it has lost two ships
 */
export type RobotStyle = 'hunter' | 'rival' | 'gambler' | 'bolder'

export const ROBOT_STYLES: readonly RobotStyle[] = ['hunter', 'rival', 'gambler', 'bolder']
