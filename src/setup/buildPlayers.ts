import treeloom from 'treeloom'
import treeloomMatrix from 'treeloom-matrix'
import defaultFleet from './defaultFleet'
import playerColour from './playerColours'
import playerSet from '../components/pieces/playerSet'
import playerStats from '../components/pieces/playerStats'
import { orderPick } from './orderPicks'
import pickRobotStyle from '../robot/pickRobotStyle'
import waterTile from '../components/pieces/waterTile'
import { labelBoard, labelBoardTiles } from '../cells/labelTile'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/**
 * Create players and associated properties.
 * Takes an integer for the number of players to generate.
 * Returns an array of players.
 * WARNING: This is a recursive function.
 * @param humans
 * @param root the game's own root, since a player isn't attached to it yet at this point - see playerStats
 * @param robots
 * @param players
 */
const buildPlayers = (humans: number, root: DomItem, robots: number = 0, players: Player[] = []): Player[] => {
  if (humans < 1 && robots < 1) {
    return players
  }
  const player = playerSet({}, `Player ${players.length + 1}`)
  player.isRobot = humans <= 0
  player.robotStyle = player.isRobot ? pickRobotStyle(players) : null
  // Used for the player's own name in their stats panel (playerStats.ts) and their entry in the player bar
  // (view/playerBar.ts) - no longer for any border or glow: only the current attacker is highlighted (updatePlayer.ts).
  player.colour = playerColour(players.length)
  // square() takes single objects here (treeloom-matrix's JSDoc says arrays, but arrays get merged in under a '0' key).
  // navigableGrid makes the board an ARIA grid with keyboard navigation (arrows, Home / End, Enter or Space to click
  // the focused cell, which runs attackListener like a mouse click); each tile is named by its coordinate and what it
  // shows (labelTile), and the board by its player (labelBoard). A remote client re-applies it after each render (see
  // remoteGame.ts), since its listeners are functions and do not survive the trip as json.
  player.board = treeloomMatrix.navigableGrid(labelBoardTiles(treeloomMatrix.updateMatrixPoints(treeloomMatrix.square({
    x: waterTile(),
    matrix: {
      eventListeners: {
        click: [{ listenerFunc: 'attackListener', listenerArgs: {}, listenerOptions: false }]
      }
    }
  }, 10))))
  labelBoard(player)
  // Robots get a random fleet now. Humans place their own during the placement phase (see placement.ts)
  player.shipFleet = player.isRobot ? defaultFleet(player.board, false) : []
  // Completed via createDomItem right here, not left as a plain config for later recursive discovery to pick
  // up: player already carries its own has map (cloakfall.player, set directly in playerSet.ts, not via
  // withTrait), so createCoreItem's "skip children which already look complete" check treats player itself
  // as already done whenever it is found as someone else's child (see boards.ts) - its own children, this one
  // included, would otherwise never get a real id/parentItem/has at all. updatePlayerStats's own later merges
  // depend on this: merging a freshly-built config's ship list onto an already-complete one (same length
  // every time - shipFleet never changes size) updates each <li>'s text in place; merging it onto a list that
  // was never completed in the first place falls back to using the fresh, incomplete items "as is" instead.
  // It is not attached to root yet either, so root is passed in for it to read the game's settings from instead.
  player.playerStats = treeloom.createDomItem(playerStats(player, `${Math.round(player.status * 100) / 100}%`, root)) as unknown as DomItem
  // The name button stands in for the board while the turn order is chosen (orderPicks.ts)
  player.children = [{ nodeName: 'div', attributes: { className: 'turn-badge' } } as unknown as DomItem, orderPick() as unknown as DomItem, player.board, player.playerStats]
  players.push(player)
  return buildPlayers(--humans, root, humans < 0 ? --robots : robots, players)
}

export default buildPlayers
