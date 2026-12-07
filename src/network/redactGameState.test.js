/**
 * @jest-environment jsdom
 */

import { colours } from '../theme'
import treeloom from 'treeloom'
import treeloomMatrix from 'treeloom-matrix'
import { useGameLifecycle, startGame, settle } from '../../tests/helpers/game'
import { guestOrderingPanel, redactBoard, redactGameBody, redactGameState, redactPlayer } from './redactGameState'
import remoteOrderingPanel from '../components/layout/remoteOrderingPanel'
import { orderingMessage } from '../setup/remotePlacement'
import { deadlineOf } from './remoteGame'
import remoteFinalScore from '../components/layout/remoteFinalScore'

useGameLifecycle()

describe('redacting the game state for a remote viewer', () => {
  const setUp = async () => {
    const { players } = startGame({ humans: 2 })
    await settle()
    return players
  }

  const shipCells = player => player.shipFleet.flatMap(ship => ship.parts.map(part => ({ x: part.point.x, y: part.point.y })))

  const hasShipAt = (board, x, y) => (treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(x, y, 0), board)).hasShip
  const isHitAt = (board, x, y) => (treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(x, y, 0), board)).isHit

  test('a viewer sees their own unattacked ship positions', async () => {
    const [viewer] = await setUp()
    const redacted = redactBoard(viewer.board, true)
    shipCells(viewer).forEach(({ x, y }) => {
      expect(hasShipAt(redacted, x, y)).toBe(true)
    })
  })

  test('a viewer does not see another player\'s unattacked ship positions, but every cell is still there', async () => {
    const [, other] = await setUp()
    const redacted = redactBoard(other.board, false)
    shipCells(other).forEach(({ x, y }) => {
      expect(hasShipAt(redacted, x, y)).toBe(false)
    })
    // every cell is still accounted for: 100 cells, none dropped just because they are hidden
    expect(treeloomMatrix.getAllPoints(redacted).filter(p => p.z === 0)).toHaveLength(100)
  })

  test('a hit cell shows its ship on any board, even one the viewer does not own', async () => {
    const [, other] = await setUp()
    const part = other.shipFleet[0].parts[0]
    treeloomMatrix.getDomItemFromPoint(part.point, other.board).isHit = true
    const redacted = redactBoard(other.board, false)
    expect(isHitAt(redacted, part.point.x, part.point.y)).toBe(true)
    expect(hasShipAt(redacted, part.point.x, part.point.y)).toBe(true)
  })

  test('a miss stays a miss: isHit is true but hasShip is false, on any board', async () => {
    const [, other] = await setUp()
    const miss = treeloomMatrix.getAllPoints(other.board).filter(p => p.z === 0).find(p => !shipCells(other).some(s => s.x === p.x && s.y === p.y))
    treeloomMatrix.getDomItemFromPoint(miss, other.board).isHit = true
    const redacted = redactBoard(other.board, false)
    expect(isHitAt(redacted, miss.x, miss.y)).toBe(true)
    expect(hasShipAt(redacted, miss.x, miss.y)).toBe(false)
  })

  test('an unhit ship\'s baked-in colour is cleared too - not just hasShip, so position never leaks through colour', async () => {
    const [, other] = await setUp()
    // setViewShip bakes a grey backgroundColor onto a ship tile's own attributes the moment it is placed by
    // hand (src/cells/setViewShip.ts) - set directly here, the same way the existing isHit-based tests above set
    // their own scenario directly rather than driving the whole placement UI just to reach one specific state.
    const part = other.shipFleet[0].parts[0]
    const realTile = treeloomMatrix.getDomItemFromPoint(part.point, other.board)
    realTile.attributes.style = { ...realTile.attributes.style, backgroundColor: colours.ship }

    const redacted = redactBoard(other.board, false)
    expect(treeloomMatrix.getDomItemFromPoint(part.point, redacted).attributes.style.backgroundColor).toBeUndefined()
  })

  test('an unhit ship\'s accessible name is redacted with its colour, so a screen reader never hears "ship" either', async () => {
    const [own, other] = await setUp()
    const part = other.shipFleet[0].parts[0]
    const realTile = treeloomMatrix.getDomItemFromPoint(part.point, other.board)
    realTile.attributes.style = { ...realTile.attributes.style, backgroundColor: colours.ship }
    realTile.attributes['aria-label'] = `${String.fromCharCode(65 + part.point.x)}${part.point.y + 1}, ship`

    const redacted = treeloomMatrix.getDomItemFromPoint(part.point, redactBoard(other.board, false))
    expect(redacted.attributes['aria-label']).toBe(`${String.fromCharCode(65 + part.point.x)}${part.point.y + 1}`)
    // the owner still hears their own ship
    const ownPart = own.shipFleet[0].parts[0]
    const ownTile = treeloomMatrix.getDomItemFromPoint(ownPart.point, own.board)
    ownTile.attributes.style = { ...ownTile.attributes.style, backgroundColor: colours.ship }
    ownTile.attributes['aria-label'] = 'kept'
    expect(treeloomMatrix.getDomItemFromPoint(ownPart.point, redactBoard(own.board, true)).attributes['aria-label']).toBe('kept')
  })

  test('a hit cell keeps its own colour untouched when redacted for someone else', async () => {
    const [, other] = await setUp()
    const part = other.shipFleet[0].parts[0]
    const realTile = treeloomMatrix.getDomItemFromPoint(part.point, other.board)
    realTile.attributes.style = { ...realTile.attributes.style, backgroundColor: colours.hit }
    realTile.isHit = true
    const redacted = redactBoard(other.board, false)
    expect(treeloomMatrix.getDomItemFromPoint(part.point, redacted).attributes.style.backgroundColor).toBe(colours.hit)
  })

  test('redacting a board does not change the real board it was redacted from', async () => {
    const [, other] = await setUp()
    redactBoard(other.board, false)
    shipCells(other).forEach(({ x, y }) => {
      expect(hasShipAt(other.board, x, y)).toBe(true)
    })
  })

  test('a player\'s fleet is reduced to name, length and status - never ship part positions', async () => {
    const [viewer] = await setUp()
    const redacted = redactPlayer(viewer, viewer)
    redacted.shipFleet.forEach((ship, i) => {
      expect(Object.keys(ship).sort()).toEqual(['name', 'parts', 'status'])
      expect(ship.parts).toHaveLength(viewer.shipFleet[i].parts.length)
    })
    expect(JSON.stringify(redacted.shipFleet)).not.toMatch(/"point"|"x"|"y"/)
  })

  test('a player\'s public fields pass through unchanged, whoever is viewing', async () => {
    const [viewer, other] = await setUp()
    const redacted = redactPlayer(other, viewer)
    expect(redacted.name).toBe(other.name)
    expect(redacted.colour).toBe(other.colour)
    expect(redacted.isRobot).toBe(other.isRobot)
    expect(redacted.status).toBe(other.status)
    expect(redacted.attacker).toBe(other.attacker)
  })

  test('a redacted player is still a real, renderable tree: the board is one of its children', async () => {
    const [viewer] = await setUp()
    const redacted = redactPlayer(viewer, viewer)
    expect(redacted.children).toHaveLength(4)
    expect(redacted.children[2]).toBe(redacted.board)
  })

  test('redactGameState redacts every player for the given viewer: only the viewer\'s own board keeps its ships', async () => {
    const players = await setUp()
    const [viewer, other] = players
    const redacted = redactGameState(players, viewer)
    expect(redacted).toHaveLength(players.length)
    expect(shipCells(viewer).every(({ x, y }) => hasShipAt(redacted[0].board, x, y))).toBe(true)
    expect(shipCells(other).every(({ x, y }) => !hasShipAt(redacted[1].board, x, y))).toBe(true)
  })

  // The real bug this covers: hintListener.ts resolves whichever player owns the clicked checkbox, regardless
  // of who actually clicked it - left alone, a viewer could see and toggle another player's own hint
  // preference from their own screen, since playerStats was otherwise treated as entirely public.
  test('a viewer keeps their own hint checkbox, but never sees another player\'s', async () => {
    const players = await setUp()
    const [viewer, other] = players

    const ownStats = redactPlayer(viewer, viewer).playerStats
    expect(treeloom.getChildrenFromAttribute('type', 'checkbox', ownStats)).toHaveLength(1)

    const otherStats = redactPlayer(other, viewer).playerStats
    expect(treeloom.getChildrenFromAttribute('type', 'checkbox', otherStats)).toHaveLength(0)
    // Name and ship list are still there - only the control itself is gone, not the whole panel.
    expect(otherStats.children.some(child => child.attributes?.className === 'player-name')).toBe(true)
  })

  describe('the sensor scan\'s shading', () => {
    const shaded = 'rgba(255, 215, 0, 0.5)'
    const borderAt = (board, x, y) => treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(x, y, 0), board).attributes.style?.borderColor
    const shade = (board, x, y) => {
      const tile = treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(x, y, 0), board)
      tile.attributes.style = { ...tile.attributes.style, borderColor: shaded }
    }

    test('stays for the attacker who switched it on', async () => {
      const [attacker, victim] = await setUp()
      attacker.attacker = true
      attacker.showHint = true
      shade(victim.board, 3, 3)
      expect(borderAt(redactPlayer(victim, attacker).board, 3, 3)).toBe(shaded)
    })

    test('is taken off for every other viewer (the victim, other players, the attacker with it off)', async () => {
      const [attacker, victim] = await setUp()
      attacker.attacker = true
      attacker.showHint = true
      shade(victim.board, 3, 3)
      // the victim, on their own board
      expect(borderAt(redactPlayer(victim, victim).board, 3, 3)).toBeUndefined()
      // the same attacker, once the scan is off
      attacker.showHint = false
      expect(borderAt(redactPlayer(victim, attacker).board, 3, 3)).toBeUndefined()
      // the real board keeps it (only the clone sent to a viewer changes)
      expect(borderAt(victim.board, 3, 3)).toBe(shaded)
    })
  })

  describe('redactGameBody and the final-score screen\'s own Play Again button', () => {
    // A stand-in for a game-over push's own body - not a real rendered root, but redactGameBody now also reads
    // remotePlacementStage(body), which walks parentItem up to the root (see remotePlacement.ts) - parentItem:
    // {} makes this object its own root for that walk, same as any real DomItemRoot's own body. No remote
    // placement session is ever registered for it, so the stage correctly resolves to null either way - this
    // is, after all, simulating the final-score screen, well past any placement/ordering stage.
    const bodyWith = (players, finalScore) => ({
      parentItem: {},
      children: [{ attributes: { className: 'boards' }, children: players }, finalScore]
    })

    /** Find a descendant by className anywhere in the tree, regardless of nesting (remote-play-again sits
     * inside its own final-scores-actions wrapper, alongside remote-leave - see remoteFinalScore.ts). */
    const findByClass = (tree, className) => {
      if (tree.attributes?.className === className) {
        return tree
      }
      for (const child of tree.children ?? []) {
        const found = findByClass(child, className)
        if (found) {
          return found
        }
      }
      return undefined
    }

    test('is left enabled for every viewer, host or not - clicking it is never destructive to anyone else', async () => {
      const players = await setUp()
      const body = bodyWith(players, remoteFinalScore(players))

      const hostButton = findByClass(redactGameBody(body, players, players[0]), 'remote-play-again')
      expect(hostButton.attributes.disabled).toBeFalsy()

      const nonHostButton = findByClass(redactGameBody(body, players, players[1]), 'remote-play-again')
      expect(nonHostButton.attributes.disabled).toBeFalsy()
    })

    test('the Leave button is left enabled for every viewer too', async () => {
      const players = await setUp()
      const body = bodyWith(players, remoteFinalScore(players))

      const hostLeave = findByClass(redactGameBody(body, players, players[0]), 'remote-leave')
      expect(hostLeave.attributes.disabled).toBeFalsy()

      const nonHostLeave = findByClass(redactGameBody(body, players, players[1]), 'remote-leave')
      expect(nonHostLeave.attributes.disabled).toBeFalsy()
    })
  })
})

describe('the turn order, as a guest sees it online (CLOA-29)', () => {
  const panelWith = message => {
    const panel = remoteOrderingPanel()
    panel.children[0].attributes.innerHTML = message
    return panel
  }
  const messageOf = panel => panel.children.find(child => child.attributes.className === 'remote-ordering-message').attributes.innerHTML
  const buttonsOf = panel => panel.children.filter(child => child.nodeName === 'button')

  test('while the host chooses, a guest is told everyone is ready and who is choosing, with no buttons of their own', () => {
    const guest = guestOrderingPanel(panelWith(orderingMessage('choosing', [])), 'Josh', 'choosing')
    expect(messageOf(guest)).toBe('All players are ready. Josh is choosing who goes first.')
    buttonsOf(guest).forEach(button => {
      expect(button.attributes.disabled).toBe(true)
      expect(button.attributes.style.display).toBe('none')
    })
    expect(messageOf(guestOrderingPanel(panelWith(orderingMessage('ordering', [])), 'Josh', 'ordering'))).toBe('All players are ready. Josh is setting the order.')
  })

  test('once the order is drawn or set, a guest sees the same message as the host', () => {
    const order = [{ name: 'Josh' }, { name: 'Ann' }]
    const chosen = orderingMessage('chosen', order)
    expect(chosen).toBe('Josh, then Ann will take turns, in that order.')
    expect(messageOf(guestOrderingPanel(panelWith(chosen), 'Josh', 'chosen'))).toBe(chosen)
  })

  test('the host sees the same words as a local game', () => {
    expect(orderingMessage('choosing', [])).toBe('All players are ready. Choose who goes first: Random, or set the order by tapping each player\'s name in turn.')
  })

  test('names are escaped: a name is whatever a player typed, and these messages are HTML on every screen', () => {
    const name = '<img src=x onerror=alert(1)>'
    expect(orderingMessage('chosen', [{ name }, { name: 'Ann' }])).not.toContain('<img')
    expect(messageOf(guestOrderingPanel(panelWith(''), name, 'choosing'))).not.toContain('<img')
    expect(messageOf(guestOrderingPanel(panelWith(''), name, 'choosing'))).toContain('&lt;img')
  })

  test('the countdown says what its deadline is for: placing ships, then choosing the order', () => {
    const body = display => ({
      attributes: { 'data-placement-deadline': '1000' },
      children: [{ attributes: { className: 'remote-ordering', style: { display } } }]
    })
    expect(deadlineOf(body('none'))).toEqual({ kind: 'placement', deadline: 1000 })
    expect(deadlineOf(body(''))).toEqual({ kind: 'ordering', deadline: 1000 })
    expect(deadlineOf({ attributes: { 'data-turn-deadline': '5' }, children: [] })).toEqual({ kind: 'turn', deadline: 5 })
  })

  test('a 20 s turn shows 20 s however far off this device\'s clock is (CLOA-19)', () => {
    const serverNow = 1_000_000
    const push = { attributes: { 'data-turn-deadline': String(serverNow + 20000), 'data-server-now': String(serverNow) }, children: [] }
    ;[-10000, 0, 10000].forEach(offset => {
      const now = serverNow + offset
      expect(deadlineOf(push, now).deadline - now).toBe(20000)
    })
    // No stamp (an older server): the deadline as it is
    expect(deadlineOf({ attributes: { 'data-turn-deadline': '5' }, children: [] }, 999)).toEqual({ kind: 'turn', deadline: 5 })
  })
})
