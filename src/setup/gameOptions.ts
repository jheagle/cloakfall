import { getSession } from './gameSession'
import type { DomItem } from 'treeloom/dist/domItem/types'

/**
 * The heat-map hint setting chosen in the lobby. Off hides it, Optional gives each human a checkbox in their panel, and
 * On shows it to every human on their turn. The limits are Optional with only so many scans each in a game (CLOA-10).
 */
export type HintSetting = 'off' | 'optional' | 'limit-5' | 'limit-3' | 'limit-1' | 'on'

/**
 * How many sensor scans each player gets in a game with this setting, or null for no limit.
 * @param hints
 */
export const scanLimit = (hints: HintSetting): number | null => hints.startsWith('limit-') ? Number(hints.slice(6)) : null

/**
 * Whether each human has their own checkbox for the sensor scan with this setting: Optional, with or without a limit.
 * @param hints
 */
export const playersChooseScans = (hints: HintSetting): boolean => hints === 'optional' || scanLimit(hints) !== null

export const getHintSetting = (item: DomItem): HintSetting => getSession(item).hints

export const setHintSetting = (item: DomItem, hints: HintSetting): void => {
  getSession(item).hints = hints
}

/**
 * The house rule "Name ships only when destroyed" (CLOA-28): a hit says only that it is one, and its ship is named once
 * its last part is hit. Until then nothing may tell which ship was hit: not the fleet list, not the player's
 * percentage, not what the server sends, and the robots and the sensor scan don't know it either.
 * @param item
 */
export const getNameWhenDestroyed = (item: DomItem): boolean => getSession(item).nameWhenDestroyed

export const setNameWhenDestroyed = (item: DomItem, nameWhenDestroyed: boolean): void => {
  getSession(item).nameWhenDestroyed = nameWhenDestroyed
}

/**
 * The house rule "Shots each turn": one, one more after a hit, more until a miss (CLOA-57), or in Salvo one for each ship
 * the player still has, with or without fewer shots on the game's first turn (CLOA-54). One setting, so Salvo and extra shots for a hit can't be combined.
 */
export type ExtraShotSetting = 'off' | 'one' | 'until-miss' | 'salvo' | 'salvo-even'

export const getExtraShot = (item: DomItem): ExtraShotSetting => getSession(item).extraShot

export const setExtraShot = (item: DomItem, extraShot: ExtraShotSetting): void => {
  getSession(item).extraShot = extraShot
}

/** The house rules a game is played with, as the lobby and the waiting room choose them. */
export interface HouseRules {
  nameWhenDestroyed: boolean
  extraShot: ExtraShotSetting
}

/** Every house rule off: the game as it is without them. */
export const NO_HOUSE_RULES: HouseRules = { nameWhenDestroyed: false, extraShot: 'off' }

export const setHouseRules = (item: DomItem, rules: HouseRules): void => {
  setNameWhenDestroyed(item, rules.nameWhenDestroyed)
  setExtraShot(item, rules.extraShot)
}

/**
 * The game type chosen on the entry screen: one player against robots, multiplayer with two to four humans, or a battle
 * of robots only.
 */
export type GameMode = 'solo' | 'multi' | 'robots'

export const getGameMode = (item: DomItem): GameMode => getSession(item).mode

export const setGameMode = (item: DomItem, mode: GameMode): void => {
  getSession(item).mode = mode
}

/**
 * The settings a game was actually started with: how many humans and robots, and who goes first. Set once, when
 * beginRound starts a game from the lobby form; read by playAgain (to start an identical game again) and
 * returnToLobby (to show the lobby pre-filled with them, rather than a preset's defaults).
 */
export interface GameSettings {
  humans: number
  robots: number
  firstGoesFirst: boolean
}

export const getGameSettings = (item: DomItem): GameSettings => getSession(item).settings

export const setGameSettings = (item: DomItem, settings: GameSettings): void => {
  getSession(item).settings = settings
}
