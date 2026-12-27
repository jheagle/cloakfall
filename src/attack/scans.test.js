/**
 * @jest-environment jsdom
 */

import treeloomMatrix from 'treeloom-matrix'
import { attacker, click, getPlayers, settle, startGame, unhitWaterCells, useGameLifecycle } from '../../tests/helpers/game'
import { getHintSetting } from '../setup/gameOptions'
import { runGameAction } from '../setup/gameActions'
import { scansLeft } from './scans'

useGameLifecycle()

const start = async (hints, options = {}) => {
  const game = startGame({ humans: 2, hints, ...options })
  await settle()
  return game
}

const boxOf = player => player.playerStats.element.querySelector('.player-controls input')
const wordsOf = player => player.playerStats.element.querySelector('.player-controls').textContent.trim()
const tick = async (player, checked) => {
  const box = boxOf(player)
  box.checked = checked
  box.dispatchEvent(new Event('change'))
  await settle(1000)
}
const isShaded = player => treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(4, 4, 0), player.board).element.style.borderColor.includes('255, 215, 0')

/** Whoever's turn it is fires at water, which passes the turn. */
const pass = async players => click(unhitWaterCells(players.find(player => player !== attacker(players)))[0])

describe('a limited number of sensor scans (CLOA-10)', () => {
  test('a scan lasts one turn, and the panel says how many are left', async () => {
    const { players } = await start('limit-3')
    const [one, two] = players
    expect(wordsOf(one)).toBe('Sensor scan for one turn (3 left)')
    await tick(one, true)
    expect(isShaded(two)).toBe(true)
    expect([wordsOf(one), boxOf(one).checked]).toEqual(['Sensor scan for one turn (2 left)', true])
    await pass(players)
    expect([one.showHint, boxOf(one).checked, isShaded(two)]).toEqual([false, false, false])
    await pass(players)
    // Their next turn: nothing is used until they ask again
    expect([attacker(players) === one, isShaded(two), scansLeft(one), scansLeft(two)]).toEqual([true, false, 2, 3])
  })

  test('switching it off and on in the same turn uses one scan, not two', async () => {
    const { players: [one, two] } = await start('limit-3')
    await tick(one, true)
    await tick(one, false)
    expect(isShaded(two)).toBe(false)
    await tick(one, true)
    expect([isShaded(two), scansLeft(one)]).toEqual([true, 2])
  })

  test('switched on before their turn, it is used when the turn starts; switched off again, it is not', async () => {
    const { players } = await start('limit-3')
    const [one, two] = players
    await tick(two, true)
    expect(scansLeft(two)).toBe(3)
    await tick(two, false)
    await pass(players)
    expect(scansLeft(two)).toBe(3)
    await pass(players)
    await tick(two, true)
    await pass(players)
    expect([attacker(players) === two, scansLeft(two), isShaded(one)]).toEqual([true, 2, true])
    expect(wordsOf(two)).toBe('Sensor scan for one turn (2 left)')
  })

  test('the last one can be switched off and on during its turn; after it the box is disabled and a forced change does nothing', async () => {
    const { players } = await start('limit-1')
    const [one, two] = players
    await tick(one, true)
    expect([wordsOf(one), boxOf(one).disabled]).toEqual(['Sensor scan for one turn (0 left)', false])
    await pass(players)
    expect(boxOf(one).disabled).toBe(true)
    await tick(one, true)
    expect([one.showHint, boxOf(one).checked]).toEqual([false, false])
    await pass(players)
    await tick(one, true)
    expect([attacker(players) === one, one.showHint, isShaded(two)]).toEqual([true, false, false])
  })

  test('without a limit it stays on from turn to turn, as before', async () => {
    const { players } = await start('optional')
    const [one, two] = players
    await tick(one, true)
    await pass(players)
    await pass(players)
    expect([one.showHint, isShaded(two), scansLeft(one), wordsOf(one)]).toEqual([true, true, null, 'Show sensor scan on my turn'])
  })

  test('a restart keeps the setting and gives every scan back', async () => {
    const { doc, players } = await start('limit-1', { humans: 1, robots: 1 })
    await tick(players[0], true)
    expect(scansLeft(players[0])).toBe(0)
    runGameAction(doc, 'restart')
    const again = getPlayers(doc)[0]
    expect([again !== players[0], getHintSetting(doc), scansLeft(again)]).toEqual([true, 'limit-1', 1])
  })
})
