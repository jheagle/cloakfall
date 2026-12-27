import type { ExtraShotSetting, HintSetting } from './gameOptions'

/** Each sensor-scan setting, in words: the choices for a local game and an online one, and what guests see. */
export const HINT_LABELS: Record<HintSetting, string> = {
  off: 'Off',
  optional: 'Optional (each player chooses)',
  'limit-5': '5 scans each',
  'limit-3': '3 scans each',
  'limit-1': '1 scan each',
  on: 'On for everyone'
}

/** The same for the house rule "Shots each turn". */
export const EXTRA_SHOT_LABELS: Record<ExtraShotSetting, string> = {
  off: 'One',
  one: 'One more after a hit',
  'until-miss': 'Until you miss',
  salvo: 'Salvo: one for each ship you have left',
  'salvo-even': 'Salvo, but only 3 on the first turn'
}

/** What the host of an online room has chosen for its next game, as its form has it. */
export interface RoomSettings {
  hints: HintSetting
  robots: number
  nameWhenDestroyed: boolean
  extraShot: ExtraShotSetting
}

/**
 * A room's settings as lines of text, for the guests in its waiting room.
 * @param settings
 */
export const describeSettings = ({ hints, robots, nameWhenDestroyed, extraShot }: RoomSettings): string[] => [
  `Sensor scans (hints): ${HINT_LABELS[hints]}`,
  `Shots each turn: ${EXTRA_SHOT_LABELS[extraShot]}`,
  ...(nameWhenDestroyed ? ['Ships are named only when destroyed'] : []),
  `Robots: ${robots || 'none'}`
]
