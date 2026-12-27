import { getHintSetting, getNameWhenDestroyed, playersChooseScans } from '../../setup/gameOptions'
import { scansLeft } from '../../attack/scans'
import type { DomItem, DomItemConfig } from 'treeloom/dist/domItem/types'
import type { Player, Ship } from '../../types'
import { htmlEscape } from 'si-funciona'

/**
 * The class of a player's own controls (the sensor-scan checkbox today; the in-game control panel later). In online
 * play, controls inside it belong to that player alone: the lobby lets their owner use them at any time, even when it
 * is someone else's turn, and nobody else at all (lobbyServer.ts's gameAction; redactGameState.ts removes them from
 * everyone else's view).
 */
export const PLAYER_CONTROLS_CLASS = 'player-controls'

/**
 * How many of a ship's parts are hit, from its health (status is the share of parts not hit).
 * @param ship
 */
export const shipHits = (ship: Pick<Ship, 'status' | 'parts'>): number => Math.round(ship.parts.length * (100 - ship.status) / 100)

/**
 * One ship's line in a fleet list: its name, then one pip per part, hit ones marked (CLOA-39). A sunk ship's line is
 * crossed out (the is-sunk class). The pips are drawn by CSS, so a screen reader hears the words in the hidden span.
 * @param ship
 * @param nameWhenDestroyed the house rule (gameOptions.ts): a ship that isn't destroyed shows its size, not its hits
 */
export const shipLine = (ship: Pick<Ship, 'name' | 'status' | 'parts'>, nameWhenDestroyed: boolean = false): string => {
  const size = ship.parts.length
  const hidden = nameWhenDestroyed && ship.status > 0
  const hits = hidden ? 0 : shipHits(ship)
  const pips = Array.from({ length: size }, (_, i) => `<span class="ship-pip${i < hits ? ' is-hit' : ''}"></span>`).join('')
  const words = hidden ? `size ${size}, not destroyed` : hits >= size ? 'sunk' : `${hits} of ${size} hit`
  return `<strong>${htmlEscape(ship.name)}</strong> <span class="ship-pips" aria-hidden="true">${pips}</span>` +
    `<span class="visually-hidden">: ${words}</span>`
}

/**
 * The defined attributes for each player. The name and status run across the top; the player's checkboxes are stacked
 * on the left, and the ship list is on the right.
 * @param player
 * @param status
 * @param item any item already attached to the game's root, to read its settings from - defaults to player, which
 * works once the player is rendered, but not for the first call from buildPlayers (before anything is attached)
 */
const playerStats = (player: Player, status: string = '', item: DomItem = player as unknown as DomItem): DomItemConfig => {
  const left = scansLeft(player, item)
  const hintControl = player.isRobot || !playersChooseScans(getHintSetting(item))
    ? []
    : [{
        nodeName: 'label',
        attributes: { className: 'stats-control' },
        children: [
          {
            nodeName: 'input',
            attributes: {
              type: 'checkbox',
              checked: Boolean(player.showHint),
              // The last scan stays switchable for the turn it was used on
              disabled: left === 0 && !player.scanning,
              // For the ☰ menu's own switch (view/controlPanel.ts), which reads the page
              'data-scans-left': left === null ? '' : String(left)
            },
            eventListeners: {
              change: [{ listenerFunc: 'hintListener', listenerArgs: {}, listenerOptions: false }]
            }
          },
          {
            nodeName: 'span',
            attributes: {
              innerHTML: left === null ? ' Show sensor scan on my turn' : ` Sensor scan for one turn (${left} left)`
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
      'data-turn': status === 'WINNER' ? 'winner' : (player.attacker ? 'attacker' : ''),
      // Extra shots this turn, for the turn banner (view/turnBanner.ts)
      'data-extra-shots': String(player.attacker ? player.extraShots : 0),
      // Shots left in Salvo, 0 without it
      'data-shots-left': String(player.attacker ? player.shotsLeft : 0)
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
            className: ship.status <= 0 ? 'ship-line is-sunk' : 'ship-line',
            innerHTML: shipLine(ship, getNameWhenDestroyed(item))
          }
        }))
      }
    ]
  }
}

export default playerStats
