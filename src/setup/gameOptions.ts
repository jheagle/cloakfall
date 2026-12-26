import { getSession } from './gameSession'
import type { DomItem } from 'treeloom/dist/domItem/types'

/**
 * The heat-map hint setting chosen in the lobby. Off hides it, Optional gives each human a checkbox in their panel, and
 * On shows it to every human on their turn.
 */
export type HintSetting = 'off' | 'optional' | 'on'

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
