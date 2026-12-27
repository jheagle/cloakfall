/**
 * @jest-environment jsdom
 */
import treeloom from 'treeloom'
import treeloomMatrix from 'treeloom-matrix'
import attackListener from '../attack/attackListener'
import hintListener from '../attack/hintListener'
import placementListener from './placementListener'
import shipsListener from '../attack/shipsListener'
import remotePlacementListener from './remotePlacementListener'
import { startNewGame } from './startNewGame'
import { setGameMode } from './gameOptions'
import {
  PLACEMENT_TIMEOUT_MS,
  handleRemoteBoardClick,
  isHostOnlyStage,
  isRemoteSessionActive,
  readyRemotePlayer,
  randomiseRemoteShips,
  clearRemoteShips,
  startRemotePlacement,
  chooseOrderRandom,
  beginOrderSet
} from './remotePlacement'

/** A fresh root with `count` human players, placed remotely - exactly how a room's own game is built. */
const setUp = (count, done = () => {}) => {
  const root = treeloom.documentDomItem({ attackListener, hintListener, placementListener, remotePlacementListener, shipsListener })
  setGameMode(root, 'multi')
  let players = []
  startNewGame(root, count, 0, true, 'optional', (builtPlayers, body, onDone) => {
    players = builtPlayers
    startRemotePlacement(builtPlayers, body, order => { done(order); onDone(order) })
  })
  return { root, players }
}

const tile = (player, x, y) => treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(x, y, 0), player.board)
const place = (player, from, to) => {
  handleRemoteBoardClick(tile(player, ...from), player.board)
  handleRemoteBoardClick(tile(player, ...to), player.board)
}
const fullFleet = [[[0, 0], [4, 0]], [[0, 1], [3, 1]], [[0, 2], [2, 2]], [[0, 3], [2, 3]], [[0, 4], [1, 4]]]
const placeFullFleet = player => fullFleet.forEach(([from, to]) => place(player, from, to))
const panel = player => treeloom.getChildrenByClass('remote-placement-panel', player)[0]
const message = player => treeloom.getChildrenByClass('remote-placement-message', panel(player))[0].attributes.innerHTML
const button = (player, name) => treeloom.getChildrenByClass(name, panel(player))[0]

describe('remote placement: simultaneous, independent per player', () => {
  test('a session is active for every player\'s own board as soon as placement starts, and not once it ends', () => {
    const { players } = setUp(2)
    expect(isRemoteSessionActive(players[0])).toBe(true)
    expect(isRemoteSessionActive(players[1].board)).toBe(true)
  })

  test('each tap is answered as in a local game: where it can end, that it was cancelled, or that it does not fit', () => {
    const { players: [player, other] } = setUp(2)
    const tap = (x, y) => handleRemoteBoardClick(tile(player, x, y), player.board)
    tap(0, 0)
    expect(message(player)).toBe('Mothership: tap one of the dashed green cells where it should end. Tap the start again to cancel.')
    expect(message(other)).toContain('Place your Mothership')
    tap(0, 0)
    expect(message(player)).toBe('Mothership: tap where it starts, then where it ends.')
    place(player, [0, 0], [2, 3])
    expect(message(player)).toBe('That is not a valid place for the Mothership. Tap where it starts, then where it ends.')
    place(player, [0, 0], [4, 0])
    expect(message(player)).toContain('Place your Dreadnought')
  })

  test('placing on one player\'s board never affects another\'s pending fleet', () => {
    const { players } = setUp(2)
    place(players[0], [0, 0], [4, 0])
    expect(players[0].shipFleet).toHaveLength(1)
    expect(players[1].shipFleet).toHaveLength(0)
    expect(message(players[1])).toContain('Mothership')
  })

  test('a click on a tile that is not the clicked board\'s own owner is ignored', () => {
    const { players } = setUp(2)
    handleRemoteBoardClick(tile(players[1], 0, 0), players[0].board)
    expect(players[0].shipFleet).toHaveLength(0)
    expect(players[1].shipFleet).toHaveLength(0)
  })

  test('an invalid placement is refused and leaves the pending ship in place', () => {
    const { players } = setUp(2)
    place(players[0], [0, 0], [2, 3])
    expect(players[0].shipFleet).toHaveLength(0)
    expect(message(players[0])).toContain('Mothership')
  })

  test('the Randomise button fills in the rest of a player\'s own fleet, and nobody else\'s', () => {
    const { players } = setUp(2)
    randomiseRemoteShips(players[0])
    expect(players[0].shipFleet).toHaveLength(5)
    expect(players[1].shipFleet).toHaveLength(0)
  })
})

describe('remote placement: moving ships (CLOA-23)', () => {
  test('tapping a placed ship picks it up, and it can go somewhere else', () => {
    const { players } = setUp(2)
    placeFullFleet(players[0])
    handleRemoteBoardClick(tile(players[0], 0, 4), players[0].board)
    expect(players[0].shipFleet).toHaveLength(4)
    expect(message(players[0])).toContain('Picked up your Scout')
    expect(button(players[0], 'remote-placement-ready').attributes.disabled).toBe(true)
    place(players[0], [9, 8], [9, 9])
    expect(players[0].shipFleet).toHaveLength(5)
    expect(button(players[0], 'remote-placement-ready').attributes.disabled).toBe(false)
  })

  test('Clear empties this player\'s board only', () => {
    const { players } = setUp(2)
    randomiseRemoteShips(players[0])
    randomiseRemoteShips(players[1])
    clearRemoteShips(players[0])
    expect(players[0].shipFleet).toHaveLength(0)
    expect(players[1].shipFleet).toHaveLength(5)
    expect(message(players[0])).toContain('Mothership')
  })
})

describe('remote placement: readying up', () => {
  test('Ready is refused while ships are still pending', () => {
    const { players } = setUp(2)
    readyRemotePlayer(players[0])
    expect(button(players[0], 'remote-placement-ready').attributes.disabled).toBe(true)
  })

  test('ordering begins as soon as every player is ready, without waiting for the timer', () => {
    const order = []
    const { players, root } = setUp(2, chosen => order.push(chosen))
    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })
    expect(isHostOnlyStage(root)).toBe(true)
    expect(order).toHaveLength(0) // ordering has started, but nobody has chosen yet
  })

  test('a lone ready player still waits for everyone else before ordering begins', () => {
    const { players, root } = setUp(2)
    placeFullFleet(players[0])
    readyRemotePlayer(players[0])
    expect(isHostOnlyStage(root)).toBe(false)
  })
})

describe('remote placement: the server-side deadline', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  test('the deadline is pushed to the body as soon as placement starts, in the future', () => {
    const { root } = setUp(2)
    const deadline = Number(root.body.attributes['data-placement-deadline'])
    expect(deadline).toBeGreaterThan(Date.now())
  })

  test('a player who never finishes has their remaining ships placed at random once the timer fires', () => {
    const { players, root } = setUp(2)
    place(players[0], [0, 0], [4, 0]) // one ship placed by hand, four left pending
    // players[1] never places or readies up at all

    jest.advanceTimersByTime(PLACEMENT_TIMEOUT_MS)

    expect(players[0].shipFleet).toHaveLength(5) // the hand-placed ship, plus the rest filled in at random
    expect(players[1].shipFleet).toHaveLength(5) // a full fleet, placed entirely at random
    // Ordering has started for everyone - the timer alone moved both players past placing.
    expect(isHostOnlyStage(root)).toBe(true)
  })
})

describe('remote placement: a ship started but not finished leaves no marks', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  /** Tiles still marked as a start (yellow outline) or a possible end. Everyone sees them once placement is over. */
  const marked = player => treeloomMatrix.getLayerPoints(player.board, 0)
    .map(({ x, y }) => tile(player, x, y).attributes)
    .filter(({ className, style }) => className.includes('valid-end') || style?.outline)

  test('when the time runs out', () => {
    const { players } = setUp(2)
    handleRemoteBoardClick(tile(players[0], 2, 5), players[0].board)
    expect(marked(players[0]).length).toBeGreaterThan(1)
    jest.advanceTimersByTime(PLACEMENT_TIMEOUT_MS + 1)
    expect(players[0].shipFleet).toHaveLength(5)
    expect(marked(players[0])).toEqual([])
  })

  test('when Randomise places the ships instead', () => {
    const { players } = setUp(2)
    handleRemoteBoardClick(tile(players[0], 2, 5), players[0].board)
    randomiseRemoteShips(players[0])
    expect(marked(players[0])).toEqual([])
  })
})

describe('remote placement: host-driven ordering', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  test('Random lands on a full, real order of every player, after a short shuffle', async () => {
    const order = []
    const { players, root } = setUp(2, chosen => order.push(chosen))
    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })

    chooseOrderRandom(root)
    await jest.advanceTimersByTimeAsync(13 * 120)

    expect(order).toHaveLength(1)
    expect(order[0].map(player => player.name).sort()).toEqual(players.map(player => player.name).sort())
    expect(isHostOnlyStage(root)).toBe(false) // the round has begun - no remote stage is active any more
  })

  test('Set order locks in the order players\' boards are clicked in', () => {
    const order = []
    const { players, root } = setUp(2, chosen => order.push(chosen))
    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })

    beginOrderSet(root)
    handleRemoteBoardClick(tile(players[1], 0, 0), players[1].board)
    handleRemoteBoardClick(tile(players[0], 0, 0), players[0].board)

    expect(order).toHaveLength(1)
    expect(order[0].map(player => player.name)).toEqual([players[1].name, players[0].name])
  })
})

describe('remote placement: the turn-order screen shows names, not boards (CLOA-18)', () => {
  const pick = player => treeloom.getChildrenByClass('order-pick', player)[0]

  test('every player is shown by name once ordering begins, and as their board again once the order is set', () => {
    const { players, root } = setUp(2)
    expect(players[0].attributes['data-ordering']).not.toBe('true')
    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })
    expect(players.map(player => player.attributes['data-ordering'])).toEqual(['true', 'true'])
    expect(pick(players[0]).attributes.textContent).toBe(players[0].name)
    expect(pick(players[0]).attributes.disabled).toBe(true)
    beginOrderSet(root)
    expect(pick(players[0]).attributes.disabled).toBe(false)
    pick(players[1]).element.click()
    expect(pick(players[1]).attributes.disabled).toBe(true)
    pick(players[0]).element.click()
    expect(players.map(player => player.attributes['data-ordering'])).toEqual(['false', 'false'])
  })

  test('Set order by tapping names locks in that order', () => {
    const order = []
    const { players, root } = setUp(2, chosen => order.push(chosen))
    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })
    beginOrderSet(root)
    pick(players[1]).element.click()
    pick(players[0]).element.click()
    expect(order).toHaveLength(1)
    expect(order[0].map(player => player.name)).toEqual([players[1].name, players[0].name])
  })
})

describe('remote placement: player stats stay hidden until a round actually starts', () => {
  // The real bug this covers: unlike local hot-seat's own placement.ts, remote placement never hid player-stats
  // (name, ship list, and - with hints 'optional' - the "Show sensor scan on my turn" checkbox) during placement,
  // so a checkbox that does nothing yet stayed visible the whole time ships were being placed and ordered.
  test('player stats (including the hint checkbox nested inside) are hidden during placement and ordering, shown again once the order is set', () => {
    const { players } = setUp(2)
    // Each player's stats panel has the "Show sensor scan on my turn" checkbox nested inside it (hints is
    // 'optional' here) - hiding the panel itself hides that checkbox too, with no separate toggle needed.
    players.forEach(player => expect(treeloom.getChildrenFromAttribute('type', 'checkbox', player.playerStats)).toHaveLength(1))
    players.forEach(player => expect(player.playerStats.attributes.style.display).toBe('none'))

    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })
    // Still hidden once placement ends and the host is choosing how to order - no round has started yet.
    players.forEach(player => expect(player.playerStats.attributes.style.display).toBe('none'))

    beginOrderSet(players[0])
    handleRemoteBoardClick(tile(players[1], 0, 0), players[1].board)
    handleRemoteBoardClick(tile(players[0], 0, 0), players[0].board)

    players.forEach(player => expect(player.playerStats.attributes.style.display).toBe(''))
  })
})

describe('remote placement: the placement countdown\'s own deadline does not outlive placement', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  // The real bug this covers: nothing ever cleared data-placement-deadline once placement/ordering ended, so
  // remoteGame.ts's own countdown kept reading that same (now long past) timestamp for the rest of the game,
  // showing a frozen "Placing ships - 0s left" banner throughout real gameplay instead of nothing at all.
  test('data-placement-deadline is cleared once the order is set and the round is about to start', async () => {
    const { root, players } = setUp(2)
    expect(root.body.attributes['data-placement-deadline']).toBeTruthy()

    players.forEach(player => { placeFullFleet(player); readyRemotePlayer(player) })
    chooseOrderRandom(root)
    await jest.advanceTimersByTimeAsync(13 * 120)

    expect(root.body.attributes['data-placement-deadline']).toBeFalsy()
  })
})
