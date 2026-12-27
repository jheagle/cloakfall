import treeloom from 'treeloom'
import startMenu from './startMenu'
import { getExtraShot, getGameMode, getGameSettings, getHintSetting, getNameWhenDestroyed } from './gameOptions'
import { presetForMode } from './gamePresets'
import { showLobby } from './showLobby'
import type { DomItemRoot } from 'treeloom/dist/domItem/types'
import type { DomItem } from 'treeloom/dist/domItem/types'

/**
 * Back to the lobby, with the settings of this page's last game already filled in, so they can be changed before playing
 * again - unlike the main menu button, which goes all the way back to choosing the game type.
 * @param page
 */
export const showLastLobby = (page: DomItemRoot): DomItemRoot => {
  const root = startMenu(page)
  const menu = treeloom.getChildrenByClass('main-menu', root.body)[0]
  showLobby(menu, presetForMode(getGameMode(root)), { ...getGameSettings(root), hints: getHintSetting(root), nameWhenDestroyed: getNameWhenDestroyed(root), extraShot: getExtraShot(root) })
  return root
}

/**
 * The final score's Change Settings button.
 * @param e
 * @param button
 */
const returnToLobby = (e: Event, button: DomItem): DomItemRoot => showLastLobby(treeloom.getTopParentItem(button))

export default returnToLobby
