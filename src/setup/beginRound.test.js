/**
 * @jest-environment jsdom
 */

import presetListener from './presetListener'
import remoteListener from './remoteListener'
import treeloom from 'treeloom'
import { useGameLifecycle, startGame, getPlayers } from '../../tests/helpers/game'
import beginRound from './beginRound'
import startMenu from './startMenu'

useGameLifecycle()

describe('setup: choosing the players', () => {
  test.each([
    // humans, robots -> [humans expected, robots expected]
    // The lobby's limits per game type are enforced by the form itself, so only the valid combinations start a game
    [2, 0, 2, 0],
    [1, 1, 1, 1],
    [0, 2, 0, 2],
    [0, 3, 0, 3],
    [3, 2, 3, 2]
  ])('%i humans and %i robots start a game of %i humans and %i robots', (humans, robots, expectedHumans, expectedRobots) => {
    // Alone, the name is the one remembered on the device, or a random one
    localStorage.setItem('cloakfall-name', 'Player 1')
    const { players } = startGame({ humans, robots })
    expect(players).toHaveLength(expectedHumans + expectedRobots)
    expect(players.filter(player => !player.isRobot)).toHaveLength(expectedHumans)
    expect(players.filter(player => player.isRobot)).toHaveLength(expectedRobots)
    expect(players.map(player => player.name)).toEqual(players.map((player, i) => `Player ${i + 1}`))
    // Humans always come first
    expect(players.map(player => player.isRobot)).toEqual([...Array(expectedHumans).fill(false), ...Array(expectedRobots).fill(true)])
  })

  test.each([[101, 0], [0, 101], [-1, 2], [2, -1]])('%i humans and %i robots is refused and leaves the menu showing', (humans, robots) => {
    const { doc, players } = startGame({ humans, robots })
    expect(players).toHaveLength(0)
    expect(treeloom.getChildrenByClass('main-menu', doc.body)).toHaveLength(1)
  })

  test('starting the game removes the menu', () => {
    const { doc } = startGame({ humans: 2 })
    expect(treeloom.getChildrenByClass('main-menu', doc.body)).toHaveLength(0)
    expect(getPlayers(doc)).toHaveLength(2)
  })
})

describe('setup: who goes first', () => {
  test('with "first player starts" ticked, player 1 attacks first, every time', () => {
    for (let i = 0; i < 10; i++) {
      const { players } = startGame({ humans: 3, firstGoesFirst: true })
      expect(players.map(player => player.attacker)).toEqual([true, false, false])
      expect(players[0].turnCnt).toBe(1)
    }
  })

  test('with several players, the order they set decides: the first player picked goes first, and only one does', () => {
    for (let i = 0; i < 10; i++) {
      const { players } = startGame({ humans: 3, firstGoesFirst: false })
      expect(players.filter(player => player.attacker)).toHaveLength(1)
      expect(players[0].attacker).toBe(true)
    }
  })
})

describe('setup: beginRound', () => {
  test('ignores a submit which is not aimed at the form itself (an event which only bubbled through)', () => {
    const doc = startMenu(treeloom.documentDomItem({ beginRound, presetListener, remoteListener }))
    const form = treeloom.getChildrenByClass('main-menu-form', doc.body)[0]
    const preventDefault = jest.fn()
    expect(beginRound({ eventPhase: 3, type: 'submit', preventDefault }, form)).toBe(false)
    expect(beginRound({ eventPhase: 1, type: 'submit', preventDefault }, form)).toBe(false)
    expect(preventDefault).not.toHaveBeenCalled()
    expect(treeloom.getChildrenByClass('main-menu', doc.body)).toHaveLength(1)
    expect(getPlayers(doc)).toHaveLength(0)
  })
})
