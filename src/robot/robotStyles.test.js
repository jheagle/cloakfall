/**
 * @jest-environment jsdom
 */
import { hitCells, playToTheEnd, settle, startGame, useGameLifecycle } from '../../tests/helpers/game'
import getAttackLock from '../attack/attackLock'
import { redactGameState } from '../network/redactGameState'
import computerAttack from './computerAttack'
import pickRobotStyle from './pickRobotStyle'
import riskyTarget from './riskyTarget'
import { ROBOT_STYLES } from './robotStyles'
import victimRuleFor from './victimRuleFor'

useGameLifecycle()

const start = async options => {
  const { players } = startGame(options)
  await settle(0)
  return players
}
const sink = (player, count) => {
  player.shipFleet.slice(0, count).forEach(ship => {
    ship.parts.forEach(part => { part.isHit = true })
    ship.status = 0
  })
  player.status = 100 - 20 * count
}
/** Everyone the rule ever picks. */
const picks = (rule, players) => new Set(Array.from({ length: 60 }, () => rule(players)))

describe('robot styles (CLOA-11)', () => {
  test('robots in one game each have another style, and a human has none', async () => {
    const [human, ...robots] = await start({ humans: 1, robots: 3 })
    expect(human.robotStyle).toBeNull()
    expect(new Set(robots.map(({ robotStyle }) => robotStyle)).size).toBe(3)
    expect(robots.every(({ robotStyle }) => ROBOT_STYLES.includes(robotStyle))).toBe(true)
  })

  test('with every style taken, any of them is picked', () => {
    expect(ROBOT_STYLES).toContain(pickRobotStyle(ROBOT_STYLES.map(robotStyle => ({ robotStyle }))))
  })

  test('each goes for its own kind of player, and never for one who is out', async () => {
    const [robot, leader, middle, weakest] = await start({ humans: 4 })
    sink(middle, 1)
    sink(weakest, 3)
    const targets = (style, others = [leader, middle, weakest]) => picks(victimRuleFor({ ...robot, robotStyle: style }), others)
    expect(targets('hunter')).toEqual(new Set([weakest]))
    expect(targets('rival')).toEqual(new Set([leader]))
    expect(targets('gambler')).toEqual(new Set([leader, middle, weakest]))
    sink(weakest, 5)
    expect(targets('hunter')).toEqual(new Set([middle]))
    expect(targets('gambler')).toEqual(new Set([leader, middle]))
  })

  test('one gets bolder once it has lost two ships', async () => {
    const [robot, leader, weakest] = await start({ humans: 3 })
    sink(weakest, 1)
    const target = () => picks(victimRuleFor({ ...robot, robotStyle: 'bolder' }), [leader, weakest])
    sink(robot, 1)
    expect(target()).toEqual(new Set([weakest]))
    sink(robot, 2)
    expect(target()).toEqual(new Set([leader]))
  })

  test('a risky square is one that may hold a ship, the likely ones far more often', () => {
    const heat = [{ point: 'cold', intensity: 0.5 }, { point: 'hot', intensity: 1 }]
    expect([0, 0.19, 0.21, 0.999].map(random => riskyTarget(heat, random))).toEqual(['cold', 'cold', 'hot', 'hot'])
    expect(riskyTarget(heat, 1)).toBe('hot')
  })

  test('only the gambler leaves a damaged ship now and then', async () => {
    const strays = async style => {
      let count = 0
      for (let game = 0; game < 25; game++) {
        const [victim, robot] = await start({ humans: 1, robots: 1 })
        victim.attacker = false
        robot.attacker = true
        robot.robotStyle = style
        getAttackLock(robot).isLocked = false
        const [part] = victim.shipFleet[0].parts
        part.isHit = true
        victim.shipFleet[0].status = 80
        const before = hitCells(victim)
        computerAttack(robot, [victim, robot])
        await settle(1500)
        const [shot] = hitCells(victim).filter(cell => !before.includes(cell))
        count += Math.abs(shot.point.x - part.point.x) + Math.abs(shot.point.y - part.point.y) > 1 ? 1 : 0
      }
      return count
    }
    expect(await strays('hunter')).toBe(0)
    expect(await strays('gambler')).toBeGreaterThan(0)
  })

  test("what online players are sent doesn't say how a robot plays", async () => {
    const players = await start({ humans: 1, robots: 3 })
    const sent = redactGameState(players, players[0])
    expect(sent.map(({ robotStyle }) => robotStyle)).toEqual([null, null, null, null])
    expect(players[1].robotStyle).not.toBeNull()
  })

  test('a game with every style is played to its end', async () => {
    const players = await start({ robots: 4 })
    expect(new Set(players.map(({ robotStyle }) => robotStyle)).size).toBe(4)
    expect(await playToTheEnd()).toBe(true)
    expect(players.filter(({ status }) => status > 0)).toHaveLength(1)
  })
})
