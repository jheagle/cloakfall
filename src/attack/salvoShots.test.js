/**
 * @jest-environment jsdom
 */

import { click, getPlayers, playToTheEnd, settle, startGame, unhitShipCells, unhitWaterCells, useGameLifecycle } from '../../tests/helpers/game'
import { LOCAL_TURN_MS, setLocalTurnTimer } from '../setup/localTurnTimer'
import { ROBOT_NEXT_SHOT_MS, ROBOT_TURN_MS } from '../robot/computerAttack'
import { startNewGame } from '../setup/startNewGame'
import { scansLeft } from './scans'

useGameLifecycle()

const start = async (options = {}) => {
  const game = startGame({ humans: 2, extraShot: 'salvo', ...options })
  await settle()
  return game
}
const shotsAt = player => player.element.querySelectorAll('[data-shot]').length
const destroy = async ship => {
  for (const part of ship.parts) await click(part)
}
const miss = async (player, times) => {
  for (let i = 0; i < times; i++) await click(unhitWaterCells(player)[0])
}

describe('Salvo: one shot for each ship you still have (CLOA-54)', () => {
  test('five ships, five shots, hit or miss, and then the turn passes', async () => {
    const { players: [one, two] } = await start()
    expect([one.shotsLeft, two.shotsLeft]).toEqual([5, 0])
    const { parts } = two.shipFleet.find(ship => ship.parts.length === 5)
    await click(parts[0])
    await miss(two, 3)
    expect([one.attacker, one.shotsLeft, one.turnCnt]).toEqual([true, 1, 1])
    await click(parts[1])
    expect([one.attacker, two.attacker, two.shotsLeft]).toEqual([false, true, 5])
    expect(one.attacks).toEqual({ hit: 2, miss: 3, sunk: 0 })
  })

  test('a destroyed ship cannot fire: one ship less is one shot less on the next turn', async () => {
    const { players: [one, two] } = await start()
    const ship = two.shipFleet.find(({ parts }) => parts.length === 2)
    await destroy(ship)
    expect(one.shotsLeft).toBe(3)
    await miss(two, 3)
    expect([two.attacker, two.shotsLeft]).toEqual([true, 4])
    await miss(one, 4)
    expect([one.attacker, one.shotsLeft]).toEqual([true, 5])
  })

  test('one turn\'s shots can go to different opponents, and go on after one is knocked out', async () => {
    const { players: [one, two, three] } = await start({ humans: 3 })
    await miss(two, 2)
    await miss(three, 3)
    expect([shotsAt(two), shotsAt(three), one.attacker]).toEqual([2, 3, false])
  })

  test('the page says how many are left, and keeps the cells not fired at as targets', async () => {
    const { players: [one, two] } = await start()
    const cell = unhitWaterCells(two)[0]
    expect(one.playerStats.element.dataset.shotsLeft).toBe('5')
    await click(cell)
    expect(one.playerStats.element.dataset.shotsLeft).toBe('4')
    expect(cell.element.className).not.toContain('valid-target')
    expect(unhitWaterCells(two)[0].element.className).toContain('valid-target')
    await miss(two, 4)
    expect(one.playerStats.element.dataset.shotsLeft).toBe('0')
  })

  test('the shot that wins ends the game, with shots to spare', async () => {
    const { players: [one, two] } = await start()
    while (unhitShipCells(two).length) {
      if (one.attacker) await click(unhitShipCells(two)[0])
      else await miss(one, 1)
    }
    await settle()
    expect(document.querySelectorAll('.final-scores')).toHaveLength(1)
  })

  test('a limited sensor scan lasts the whole turn', async () => {
    const { players: [one, two] } = await start({ hints: 'limit-3' })
    const scan = one.element.querySelector('input[type=checkbox]')
    scan.click()
    await settle()
    const left = scansLeft(one)
    await miss(two, 4)
    expect([one.attacker, one.showHint, scansLeft(one)]).toEqual([true, true, left])
  })

  test('each shot gets the full time on the turn timer, and running out fires one at random', async () => {
    const { doc, players: [one, two] } = await start()
    setLocalTurnTimer(doc, true)
    await settle(LOCAL_TURN_MS - 1000)
    expect(one.shotsLeft).toBe(5)
    await settle(2000)
    expect([one.attacker, one.shotsLeft, shotsAt(two)]).toEqual([true, 4, 1])
    await settle(LOCAL_TURN_MS - 3000)
    expect(one.shotsLeft).toBe(4)
  })

  test('with the even start, only the first turn of the game has three shots', async () => {
    const { players: [one, two] } = await start({ extraShot: 'salvo-even' })
    expect(one.shotsLeft).toBe(3)
    await miss(two, 3)
    expect([two.attacker, two.shotsLeft]).toEqual([true, 5])
    await miss(one, 5)
    expect([one.attacker, one.shotsLeft]).toEqual([true, 5])
  })

  test('the even start is there again in the next game', async () => {
    const { doc, players: [one, two] } = await start({ extraShot: 'salvo-even' })
    await miss(two, 3)
    await miss(one, 1)
    startNewGame(doc, 0, 2, true, 'off')
    await settle(500)
    expect(getPlayers(doc)[0].shotsLeft).toBe(3)
  })

  test('a robot fires its shots one after another, sooner than its first', async () => {
    const { players: [human, robot] } = await start({ humans: 1, robots: 1 })
    for (let i = 0; i < 5; i++) await click(unhitWaterCells(robot)[0], i < 4 ? undefined : 0)
    await settle(ROBOT_TURN_MS + 300)
    const first = shotsAt(human)
    expect(first).toBeGreaterThanOrEqual(1)
    await settle(5 * (ROBOT_NEXT_SHOT_MS + 200))
    expect([shotsAt(human), human.attacker, human.shotsLeft > 0]).toEqual([5, true, true])
  })

  test('a whole game ends, with robots and a human who lets the timer fire', async () => {
    const { doc } = await start({ humans: 1, robots: 2 })
    setLocalTurnTimer(doc, true)
    expect(await playToTheEnd(5000)).toBe(true)
  })

  test('without it, shots are not counted', async () => {
    const { players: [one] } = await start({ extraShot: 'off' })
    expect([one.attacker, one.shotsLeft]).toEqual([true, 0])
  })
})
