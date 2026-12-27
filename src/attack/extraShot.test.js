/**
 * @jest-environment jsdom
 */

import { click, getPlayers, playToTheEnd, settle, startGame, unhitShipCells, unhitWaterCells, useGameLifecycle } from '../../tests/helpers/game'
import attackFleet from './attackFleet'
import getAttackLock from './attackLock'
import { getExtraShot } from '../setup/gameOptions'
import { runGameAction } from '../setup/gameActions'
import { LOCAL_TURN_MS, setLocalTurnTimer } from '../setup/localTurnTimer'
import { scansLeft } from './scans'

useGameLifecycle()

const start = async (extraShot, options = {}) => {
  const game = startGame({ humans: 2, extraShot, ...options })
  await settle()
  return game
}
const smallest = player => player.shipFleet.reduce((a, b) => b.parts.length < a.parts.length ? b : a)

describe('the house rule "A hit gives another shot" (CLOA-57)', () => {
  test('off, the default: a hit passes the turn', async () => {
    const { doc, players: [one, two] } = await start()
    expect(getExtraShot(doc)).toBe('off')
    await click(unhitShipCells(two)[0])
    expect([one.attacker, two.attacker]).toEqual([false, true])
  })

  test('one extra shot: a hit gives a second shot, and the turn passes after it even when it hits', async () => {
    const { players: [one, two] } = await start('one')
    await click(unhitShipCells(two)[0])
    expect([one.attacker, one.extraShots, one.turnCnt, one.attacks.hit]).toEqual([true, 1, 1, 1])
    await click(unhitShipCells(two)[0])
    expect([one.attacker, two.attacker, one.attacks.hit]).toEqual([false, true, 2])
    // And again on their next turn
    await click(unhitWaterCells(one)[0])
    await click(unhitShipCells(two)[0])
    expect([one.attacker, one.extraShots, one.turnCnt]).toEqual([true, 1, 2])
  })

  test('until you miss: hits keep the turn, a miss passes it', async () => {
    const { players: [one, two] } = await start('until-miss')
    for (let i = 1; i <= 4; i++) {
      await click(unhitShipCells(two)[0])
      expect([one.attacker, one.extraShots]).toEqual([true, i])
    }
    await click(unhitWaterCells(two)[0])
    expect([one.attacker, two.attacker, one.attacks.hit, one.attacks.miss, one.turnCnt]).toEqual([false, true, 4, 1, 1])
  })

  test('a miss first gives nothing', async () => {
    const { players: [one, two] } = await start('until-miss')
    await click(unhitWaterCells(two)[0])
    expect([one.attacker, two.attacker]).toEqual([false, true])
  })

  test('the hit that wins ends the game', async () => {
    const { players: [, two] } = await start('until-miss')
    while (unhitShipCells(two).length) {
      await click(unhitShipCells(two)[0])
    }
    expect(document.querySelectorAll('.final-scores')).toHaveLength(1)
  })

  test('knocking a player out keeps the turn, and only the boards left can be fired at', async () => {
    const { players: [one, two, three] } = await start('until-miss', { humans: 3 })
    while (unhitShipCells(two).length) {
      await click(unhitShipCells(two)[0])
    }
    expect([one.attacker, two.status]).toEqual([true, 0])
    expect(two.element.className).not.toContain('role-target')
    expect(three.element.className).toContain('role-target')
    await click(unhitWaterCells(three)[0])
    expect([one.attacker, three.attacker]).toEqual([false, true])
  })

  test('the page says it, and the cell just hit is no longer a target', async () => {
    const { players: [one, two] } = await start('one')
    expect(one.playerStats.element.dataset.extraShots).toBe('0')
    const cell = unhitShipCells(two)[0]
    expect(cell.element.className).toContain('valid-target')
    await click(cell)
    expect(one.playerStats.element.dataset.extraShots).toBe('1')
    expect(cell.element.className).not.toContain('valid-target')
    expect(unhitWaterCells(two)[0].element.className).toContain('valid-target')
  })

  test('a limited sensor scan lasts the whole turn, extra shots included, and learns from the hit', async () => {
    const { players: [one, two] } = await start('until-miss', { hints: 'limit-3' })
    const box = one.playerStats.element.querySelector('.player-controls input')
    box.checked = true
    box.dispatchEvent(new Event('change'))
    await settle(1000)
    const shading = () => two.board.element.innerHTML.match(/rgba\(255, 215, 0[^)]*\)/g).join()
    const before = shading()
    await click(smallest(two).parts[0])
    expect([one.showHint, scansLeft(one)]).toEqual([true, 2])
    expect(shading()).not.toBe(before)
    await click(unhitWaterCells(two)[0])
    expect([one.showHint, scansLeft(one)]).toEqual([false, 2])
  })

  test('the turn timer starts afresh for each shot', async () => {
    const { doc, players: [one, two] } = await start('until-miss')
    setLocalTurnTimer(doc, true)
    await settle(LOCAL_TURN_MS - 3000)
    await click(unhitShipCells(two)[0])
    await settle(LOCAL_TURN_MS - 4000)
    expect([one.attacker, one.attacks.hit + one.attacks.miss]).toEqual([true, 1])
    await settle(4000)
    expect(one.attacks.hit + one.attacks.miss).toBe(2)
  })

  test.each(['one', 'until-miss'])('a robot takes its extra shots too, and a whole game ends (%s)', async extraShot => {
    const { doc, players: [human, robot] } = await start(extraShot, { humans: 1, robots: 1 })
    let longest = 0
    while (!document.querySelector('.final-scores')) {
      if (human.attacker) {
        await click(unhitWaterCells(robot)[0], 200)
      }
      await settle(200)
      longest = Math.max(longest, robot.extraShots)
      // Nobody can fire while it is the robot's turn
      if (robot.attacker) {
        const shots = robot.attacks.hit + robot.attacks.miss + human.attacks.hit + human.attacks.miss
        human.element.querySelector('.column:not([data-shot])').click()
        expect(robot.attacks.hit + robot.attacks.miss + human.attacks.hit + human.attacks.miss).toBe(shots)
      }
    }
    expect(human.status).toBe(0)
    expect(extraShot === 'one' ? longest === 1 : longest > 1).toBe(true)
    // Play Again keeps the rule
    runGameAction(doc, 'restart')
    expect([getExtraShot(doc), getPlayers(doc)[0].extraShots]).toEqual([extraShot, 0])
  })

  test('nothing can be fired in the moment between a robot\'s hit and its next shot', async () => {
    const { players: [human, robot] } = await start('until-miss', { humans: 1, robots: 1 })
    await click(unhitWaterCells(robot)[0], 200)
    expect(robot.attacker).toBe(true)
    getAttackLock(robot).isLocked = false
    const [first, second] = unhitShipCells(human)
    attackFleet(first)
    expect([first.isHit, robot.attacker]).toEqual([true, true])
    attackFleet(second)
    expect(second.isHit).toBe(false)
  })

  test('the robot demo never uses it, whatever the hidden choice says', async () => {
    const { doc, players } = startGame({ robots: 2, extraShot: 'until-miss' })
    const robots = [...players]
    expect(getExtraShot(doc)).toBe('off')
    expect(await playToTheEnd()).toBe(true)
    expect(robots.map(robot => robot.extraShots)).toEqual([0, 0])
  })
})
