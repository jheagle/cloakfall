import { getHintSetting } from '../../setup/gameOptions'
import type { DomItem, DomItemConfig } from 'treeloom/dist/domItem/types'
import type { Player } from '../../types'
import { htmlEscape } from 'si-funciona'

/**
 * The class of a player's own controls (the sensor-scan checkbox today; the in-game control panel later). In online
 * play, controls inside it belong to that player alone: the lobby lets their owner use them at any time, even when it
 * is someone else's turn, and nobody else at all (lobbyServer.ts's gameAction; redactGameState.ts removes them from
 * everyone else's view).
 */
export const PLAYER_CONTROLS_CLASS = 'player-controls'

/**
 * The defined attributes for each player. The name and status run across the top; the player's checkboxes are stacked
 * on the left, and the ship list is on the right.
 * @param player
 * @param status
 * @param item any item already attached to the game's root, to read its settings from - defaults to player, which
 * works once the player is rendered, but not for the first call from buildPlayers (before anything is attached)
 */
const playerStats = (player: Player, status: string = '', item: DomItem = player as unknown as DomItem): DomItemConfig => {
  const hintControl = player.isRobot || getHintSetting(item) !== 'optional'
    ? []
    : [{
        nodeName: 'label',
        attributes: { className: 'stats-control' },
        children: [
          {
            nodeName: 'input',
            attributes: {
              type: 'checkbox',
              checked: Boolean(player.showHint)
            },
            eventListeners: {
              change: [{ listenerFunc: 'hintListener', listenerArgs: {}, listenerOptions: false }]
            }
          },
          {
            nodeName: 'span',
            attributes: {
              innerHTML: ' Show sensor scan on my turn'
            }
          }
        ]
      }]
  // Single player's "Show my ships" went away (2026-11-17): the human's own ships always show (startNewGame.ts)
  const controls = [...hintControl]
  return {
    nodeName: 'div',
    attributes: {
      className: 'player-stats',
      // The same facts as data, for the player bar (src/view/playerBar.ts), which runs outside the game's tree and
      // reads the rendered page: a status as a number, and whose turn it is (the text above says "ATTACKER" instead
      // of the status then). Rounded like the text.
      'data-status': String(Math.round((player.status ?? 0) * 100) / 100),
      // The winner first: they fired the last shot, so they are still the attacker too (CLOA-38: read as 'attacker',
      // the bar kept the game in play and left the drawer and banner over the final score)
      'data-turn': status === 'WINNER' ? 'winner' : (player.attacker ? 'attacker' : '')
    },
    children: [
      {
        nodeName: 'span',
        attributes: {
          className: 'player-name',
          innerHTML: `<strong style="color: ${player.colour}">${htmlEscape(player.name)}</strong>: ${status}`
        }
      },
      ...(controls.length
        ? [{
            nodeName: 'div',
            attributes: {
              className: PLAYER_CONTROLS_CLASS
            },
            children: controls
          }]
        : []),
      {
        nodeName: 'ul',
        attributes: {},
        children: player.shipFleet.map(ship => ({
          nodeName: 'li',
          attributes: {
            innerHTML: `<strong>${ship.name} (${ship.parts.length}):</strong> ${Math.round(ship.status * 100) / 100}%`
          }
        }))
      }
    ]
  }
}

export default playerStats
