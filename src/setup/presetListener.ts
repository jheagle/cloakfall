import treeloom from 'treeloom'
import { gamePresets } from './gamePresets'
import { getGameMode } from './gameOptions'
import { showLobby, showScreen } from './showLobby'
import { track } from '../track'
import type { DomItem } from 'treeloom/dist/domItem/types'

/**
 * The choices on the entry screen. A game type shows its lobby (see showLobby); Multiplayer asks first where to play.
 * Back goes one screen back, Main menu all the way. The buttons are told apart by their class names, so one listener handles all of them.
 * @param e
 * @param target
 */
const presetListener = (e: Event, target: DomItem): void => {
  const className = (e.target as HTMLElement).className
  const menu = treeloom.getChildrenByClass('main-menu', treeloom.getTopParentItem(target).body)[0]
  const preset = Object.keys(gamePresets).find(name => className.includes(name))
  if (preset) {
    track(`menu-${gamePresets[preset].mode}`, `Menu: ${gamePresets[preset].mode}`)
    showLobby(menu, gamePresets[preset])
  } else if (className.includes('lobby-back')) {
    showScreen(menu, getGameMode(menu) === 'multi' ? 'multi-choice' : 'presets')
  } else if (className.includes('choose-multiplayer')) {
    showScreen(menu, 'multi-choice')
  } else if (className.includes('multi-back') || className.includes('to-main-menu')) {
    showScreen(menu, 'presets')
  }
}

export default presetListener
