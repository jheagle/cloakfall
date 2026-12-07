/**
 * @jest-environment jsdom
 */

import treeloom from 'treeloom'
import playerStats from './playerStats'

describe('playerStats', () => {
  // player is a bare object here, not a real DomItem attached to any root (same as buildPlayers' first call), so
  // playerStats needs a real, separately-rooted item to read the game's settings from.
  const root = treeloom.documentDomItem()
  const player = {
    name: 'Player 1',
    colour: '#ff6b6b',
    shipFleet: [
      { name: 'Mothership', status: 80, parts: [1, 2, 3, 4, 5] },
      { name: 'Scout', status: 100 / 3, parts: [1, 2] }
    ]
  }

  const shipList = stats => stats.children.find(child => child.nodeName === 'ul')

  test('shows the player name and status, then a line for every ship', () => {
    const stats = playerStats(player, '90%', root)
    expect(stats.children[0].attributes.innerHTML).toBe('<strong style="color: #ff6b6b">Player 1</strong>: 90%')
    expect(shipList(stats).children).toHaveLength(2)
  })

  test('carries the status and whose turn it is as data, for the player bar', () => {
    const stats = playerStats({ ...player, status: 87.456, attacker: true }, 'ATTACKER', root)
    expect(stats.attributes['data-status']).toBe('87.46')
    expect(stats.attributes['data-turn']).toBe('attacker')
    expect(playerStats({ ...player, status: 40 }, 'WINNER', root).attributes['data-turn']).toBe('winner')
    expect(playerStats({ ...player, status: 40 }, '40%', root).attributes['data-turn']).toBe('')    // The winner fired the last shot, so is still the attacker: it must still read as the winner (CLOA-38)
    expect(playerStats({ ...player, status: 40, attacker: true }, 'WINNER', root).attributes['data-turn']).toBe('winner')
  })

  test('a player name is shown as text, never as markup (names come from other players online)', () => {
    const stats = playerStats({ ...player, name: '<img src=x onerror=a()>' }, '90%', root)
    expect(stats.children[0].attributes.innerHTML).toBe('<strong style="color: #ff6b6b">&lt;img src=x onerror=a()&gt;</strong>: 90%')
  })

  test('each ship line has its name, size and status rounded to two places', () => {
    const lines = shipList(playerStats(player, '', root)).children.map(item => item.attributes.innerHTML)
    expect(lines).toEqual([
      '<strong>Mothership (5):</strong> 80%',
      '<strong>Scout (2):</strong> 33.33%'
    ])
  })

  test('a human has the heat-hint checkbox, a robot does not', () => {
    const hasCheckbox = stats => (stats.children.find(child => child.attributes.className === 'player-controls') || { children: [] }).children.some(child => child.nodeName === 'label')
    expect(hasCheckbox(playerStats({ ...player, isRobot: false }, '', root))).toBe(true)
    expect(hasCheckbox(playerStats({ ...player, isRobot: true }, '', root))).toBe(false)
  })
})
