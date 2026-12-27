import treeloom from 'treeloom'
import siFunciona from 'si-funciona'
import { setGameMode } from './gameOptions'
import type { GamePreset } from './gamePresets'
import type { ExtraShotSetting, HintSetting } from './gameOptions'
import type { DomItem } from 'treeloom/dist/domItem/types'

/**
 * Update an item's attributes in place on the real element.
 * @param item
 * @param attributes
 */
export const update = (item: DomItem, attributes: object): void => {
  treeloom.updateElement(siFunciona.mergeObjectsMutable(item, { attributes }) as DomItem)
}

/**
 * Show or hide an item by its display style.
 * @param item
 * @param shown
 */
export const show = (item: DomItem, shown: boolean): void => update(item, { style: { display: shown ? '' : 'none' } })

/** The menu's screens: only one shows at a time (mainMenu.ts). */
export type MenuScreen = 'presets' | 'multi-choice' | 'remote-entry' | 'waiting-room' | 'main-menu-form'

const SCREENS: MenuScreen[] = ['presets', 'multi-choice', 'remote-entry', 'waiting-room', 'main-menu-form']

/**
 * Show one of the menu's screens and hide the others.
 * @param menu
 * @param screen
 */
export const showScreen = (menu: DomItem, screen: MenuScreen): void =>
  SCREENS.forEach(name => show(treeloom.getChildrenByClass(name, menu)[0], name === screen))

/** The values a lobby is shown with: a preset's own defaults, unless told otherwise. */
export interface LobbyValues {
  humans?: number
  robots?: number
  firstGoesFirst?: boolean
  hints?: HintSetting
  nameWhenDestroyed?: boolean
  extraShot?: ExtraShotSetting
}

/**
 * Show the lobby for a game type, inside an already-rendered main menu: sets its title and field limits from the
 * preset, fills in the given values (or the preset's own defaults), and reveals it in place of the game types.
 * @param menu
 * @param preset
 * @param values
 */
export const showLobby = (menu: DomItem, preset: GamePreset, values: LobbyValues = {}): void => {
  const form = treeloom.getChildrenByClass('main-menu-form', menu)[0]
  setGameMode(menu, preset.mode)
  const humanInput = treeloom.getChildrenByName('human-players', form)[0]
  const robotInput = treeloom.getChildrenByName('robot-players', form)[0]
  // Limits first: updating an input re-applies its stored value, so the values are set after them
  update(humanInput, { min: preset.humansRange[0], max: preset.humansRange[1] })
  update(robotInput, { min: preset.robotsMin, max: preset.robotsMax })
  ;(humanInput.element as HTMLInputElement).value = String(values.humans ?? preset.humans)
  ;(robotInput.element as HTMLInputElement).value = String(values.robots ?? preset.robots)
  ;(treeloom.getChildrenByName('first-go-first', form)[0].element as HTMLInputElement).checked = values.firstGoesFirst ?? true
  ;(treeloom.getChildrenByName('hint-setting', form)[0].element as HTMLSelectElement).value = values.hints ?? 'optional'
  ;(treeloom.getChildrenByName('name-when-destroyed', form)[0].element as HTMLInputElement).checked = values.nameWhenDestroyed ?? false
  ;(treeloom.getChildrenByName('extra-shot', form)[0].element as HTMLSelectElement).value = values.extraShot ?? 'off'
  update(treeloom.getChildrenByClass('human-group', form)[0], { style: { display: preset.humansShown ? '' : 'none' } })
  update(treeloom.getChildrenByClass('lobby-title', form)[0], { innerHTML: preset.title })
  update(treeloom.getChildrenByClass('first-group', form)[0], { style: { display: preset.firstShown ? '' : 'none' } })
  update(treeloom.getChildrenByClass('hints-group', form)[0], { style: { display: preset.fixedHints === null ? '' : 'none' } })
  // House rules are for people playing, not for watching robots
  treeloom.getChildrenByClass('rules-group', form).forEach((group: DomItem) => update(group, { style: { display: preset.mode === 'robots' ? 'none' : '' } }))
  showScreen(menu, 'main-menu-form')
}
