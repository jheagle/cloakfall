/**
 * @jest-environment jsdom
 */

import treeloom from 'treeloom'
import { attacker, click, getPlayers, playToTheEnd, settle, startGame, unhitWaterCells, useGameLifecycle } from '../../tests/helpers/game'
import { redactPlayer } from '../network/redactGameState'
import { getNameWhenDestroyed } from '../setup/gameOptions'
import { runGameAction } from '../setup/gameActions'
import { buildShotState } from '../robot/densityTargets'

useGameLifecycle()

const start = async (nameWhenDestroyed = true) => {
  const game = startGame({ humans: 2, nameWhenDestroyed })
  await settle()
  return game
}

/** Player one hits this many parts of player two's ship; player two only shoots at water. */
const hit = async (players, ship, parts) => {
  for (const part of ship.parts.slice(0, parts)) {
    if (attacker(players) !== players[0]) {
      await click(unhitWaterCells(players[0])[0])
    }
    await click(part)
  }
}

const smallest = player => player.shipFleet.reduce((a, b) => b.parts.length < a.parts.length ? b : a)
const largest = player => player.shipFleet.reduce((a, b) => b.parts.length > a.parts.length ? b : a)

/** Everything about a player that others can see and that isn't a cell: the panel on the page, and what is sent online. */
const publicFacts = (player, viewer) => {
  const sent = redactPlayer(player, viewer)
  return {
    panel: player.playerStats.element.outerHTML,
    status: sent.status,
    fleet: sent.shipFleet.map(({ name, status, parts }) => ({ name, status, size: parts.length })),
    sentPanel: sent.playerStats.children.map(child => child.attributes.innerHTML ?? child.children.map(line => line.attributes))
  }
}

describe('the house rule "Name ships only when destroyed" (CLOA-28)', () => {
  test('a hit names no ship until the last part goes, then every one of its cells does', async () => {
    const { players } = await start()
    const ship = largest(players[1])
    await hit(players, ship, ship.parts.length - 1)
    ship.parts.slice(0, -1).forEach(({ attributes, element }) => {
      expect(Object.keys(attributes).filter(name => name.startsWith('data-ship'))).toEqual([])
      expect(Object.keys(element.dataset).filter(name => name.startsWith('ship'))).toEqual([])
      expect(element.getAttribute('aria-label')).toMatch(/^[A-J]\d+, hit$/)
    })
    await hit(players, { parts: ship.parts.slice(-1) }, 1)
    ship.parts.forEach(({ element }) => {
      expect(element.dataset).toMatchObject({ ship: ship.name, shipHits: String(ship.parts.length), sunk: 'true' })
      expect(element.getAttribute('aria-label')).toContain(`hit, ${ship.name}, sunk`)
    })
  })

  test('nothing else tells which ship was hit: a hit on the smallest looks the same as one on the largest', async () => {
    const facts = []
    for (const pick of [smallest, largest]) {
      const { players } = await start()
      await hit(players, pick(players[1]), 1)
      facts.push(publicFacts(players[1], players[0]))
      treeloom.getChildrenByClass('boards', treeloom.getTopParentItem(players[0]).body)[0].element.remove()
    }
    // The players' colours may differ from game to game
    const plain = JSON.stringify(facts[0]).replace(/color: [^"\\]+/g, '')
    expect(JSON.stringify(facts[1]).replace(/color: [^"\\]+/g, '')).toBe(plain)
    expect(facts[0].status).toBeCloseTo(100 * 16 / 17)
  })

  test('a destroyed ship is crossed out in the fleet list, the others show their size', async () => {
    const { players } = await start()
    const ship = smallest(players[1])
    await hit(players, ship, ship.parts.length)
    const lines = Array.from(players[1].playerStats.element.querySelectorAll('.ship-line'))
    expect(lines.filter(line => line.classList.contains('is-sunk')).map(line => line.querySelector('strong').textContent)).toEqual([ship.name])
    expect(lines.filter(line => line.textContent.includes('not destroyed'))).toHaveLength(lines.length - 1)
  })

  test('the robots and the sensor scan know the hits, but not whose they are, until the ship is destroyed', async () => {
    const { players } = await start()
    const ship = largest(players[1])
    await hit(players, ship, 2)
    const state = buildShotState(players[1])
    expect(state.remaining.every(({ hits }) => hits.length === 0)).toBe(true)
    expect(state.unnamedHits).toHaveLength(2)
    await hit(players, { parts: ship.parts.slice(2) }, 5)
    expect(buildShotState(players[1]).unnamedHits).toEqual([])
    expect(buildShotState(players[1]).hits).toHaveLength(ship.parts.length)
  })

  test('Restart keeps the rule, and a game without it names ships as before', async () => {
    const { doc } = await start()
    runGameAction(doc, 'restart')
    expect(getNameWhenDestroyed(getPlayers(doc)[0])).toBe(true)
    const { players } = await start(false)
    const ship = largest(players[1])
    await hit(players, ship, 1)
    expect(ship.parts[0].attributes['data-ship']).toBe(ship.name)
  })

  test('is off for a robots-only game, whatever the hidden choice says, and its games end', async () => {
    const { doc } = startGame({ robots: 2, nameWhenDestroyed: true })
    expect(getNameWhenDestroyed(doc)).toBe(false)
    expect(await playToTheEnd()).toBe(true)
  })
})
