/**
 * @jest-environment node
 */
import './installPseudoDom'
import treeloomMatrix from 'treeloom-matrix'
import siFunciona from 'si-funciona'
import { startRoomGame, watchRoomGame, QUEUE_BROADCAST_DEBOUNCE_MS, TURN_TIMEOUT_MS } from './gameplay'
import { PLACEMENT_TIMEOUT_MS, handleRemoteBoardClick, readyRemotePlayer, chooseOrderRandom } from '../src/setup/remotePlacement'
import attackFleet from '../src/attack/attackFleet'
import endGame from '../src/attack/endGame'
import type { RoomGame } from './gameplay'
import type { DomItem } from 'treeloom/dist/domItem/types'

// These tests run real socket.io servers and play real games (the slowest takes ~5.5s on its own); the default 5s
// and the old per-test 15s limits ran out when several builds shared the machine. 45s leaves room for that.
jest.setTimeout(45000)

/** The redacted players, out of a pushed redacted body (see redactGameBody). */
const playersOf = (redactedBody: DomItem): any[] =>
  (redactedBody.children.find(child => (child.attributes as { className?: string } | undefined)?.className === 'boards') as DomItem).children

/** A known, fixed fleet - the two-click method at the same coordinates every time, so exactly which cells end
 * up with ships is known rather than left to Randomise. */
const FLEET: Array<[[number, number], [number, number]]> = [[[0, 0], [4, 0]], [[0, 1], [3, 1]], [[0, 2], [2, 2]], [[0, 3], [2, 3]], [[0, 4], [1, 4]]]

const tileAt = (player: any, x: number, y: number): any => treeloomMatrix.getDomItemFromPoint(treeloomMatrix.point(x, y, 0), player.board)
const placeFullFleet = (player: any): void => FLEET.forEach(([from, to]) => {
  handleRemoteBoardClick(tileAt(player, ...from), player.board)
  handleRemoteBoardClick(tileAt(player, ...to), player.board)
})

/** Drives a started room's game all the way through placement and a random turn order, using fake timers for
 * the order's own brief shuffle animation - needs jest.useFakeTimers() already active. Returns once a real
 * attacker exists, the one precondition the turn-timeout itself cares about. */
const playToRealGame = async (game: RoomGame): Promise<void> => {
  game.players.forEach(player => {
    placeFullFleet(player)
    readyRemotePlayer(player)
  })
  chooseOrderRandom(game.root)
  await jest.advanceTimersByTimeAsync(13 * 120)
}

/** How many of a player's own cells have been hit so far - (9, 9) is always water and always unhit for a
 * freshly-placed FLEET above, so it is a safe, known cell to attack directly in these tests. */
const hitCount = (player: any): number => treeloomMatrix.getAllPoints(player.board).filter((p: any) => p.z === 0)
  .filter((p: any) => treeloomMatrix.getDomItemFromPoint(p, player.board).isHit).length

describe('starting a room\'s game', () => {
  test('builds one player per connected socket, in join order', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    expect(game.players).toHaveLength(2)
    expect(game.playerBySeat.get('alice-socket')).toBe(game.players[0])
    expect(game.playerBySeat.get('bob-socket')).toBe(game.players[1])
  })

  test('every seat is a connected human - no robots', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob'], ['carol-socket', 'Carol']], 'optional')
    expect(game.players.every(player => !player.isRobot)).toBe(true)
  })

  test('a room\'s game ends with a real final score screen - not local hot-seat\'s own, and nothing stale left over', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    // Local hot-seat's own finalScore screen wires Play Again/Change Settings/Main Menu to listener names never
    // registered on a room's own isolated root (buildIsolatedRoot) - rendering it here used to throw
    // "Undefined listener function" deep inside a queued callback, silently swallowing the game ending at all.
    expect(() => endGame(game.players[0])).not.toThrow()

    // boards (still holding every placement panel) and remote-ordering (only ever hidden via style, never
    // removed) both have to be gone too, not just alongside final-scores - both still reference
    // remotePlacementListener, which the real client never registers directly (see remoteGame.test.js's own
    // "stale boards sibling" regression test for what rendering a body that still has them does once
    // forwarding turns off for the finished game).
    const classNames = game.root.body.children.map((child: any) => child.attributes?.className)
    expect(classNames).toEqual(['final-scores'])
    const finalScores = game.root.body.children[0]
    const finalScoreChildClasses = finalScores.children.map((child: any) => child.attributes?.className)
    expect(finalScoreChildClasses).toContain('remote-final-score-message')
    const actions = finalScores.children.find((child: any) => child.attributes?.className === 'final-scores-actions')
    const actionClasses = actions.children.map((child: any) => child.attributes?.className)
    expect(actionClasses).toEqual(['remote-play-again', 'remote-leave'])
  })

  // The real bug this covers: ending a game that is still mid-placement (as the test above does, and a real
  // abandoned room could too) used to leave that placement session's own 60-second auto-finish timer pending -
  // unref'd, so it never kept the process alive by itself, but still able to fire later against this same,
  // by-then-already-torn-down root, crashing deep inside autoFinishPlacement/beginOrdering. Caught by actually
  // letting fake time pass past PLACEMENT_TIMEOUT_MS after ending the game this way, not just by reading the
  // code - reverting the onGameOver fix alone reproduces the crash here.
  test('ending a game still mid-placement cancels its own placement timer - it never fires later', async () => {
    jest.useFakeTimers()
    try {
      const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
      expect(() => endGame(game.players[0])).not.toThrow()

      expect(() => jest.advanceTimersByTime(PLACEMENT_TIMEOUT_MS)).not.toThrow()
    } finally {
      jest.useRealTimers()
    }
  })

  test('calling startRoomGame again with the same players (a rematch) produces a genuinely fresh, independent game', () => {
    const roomPlayers: Array<[string, string]> = [['alice-socket', 'Alice'], ['bob-socket', 'Bob']]
    const firstGame = startRoomGame(roomPlayers, 'optional')
    firstGame.players[1].status = 0 // the real trigger lobbyServer.ts's isRoomGameOver checks for

    const secondGame = startRoomGame(roomPlayers, 'optional')

    expect(secondGame.root).not.toBe(firstGame.root)
    expect(secondGame.players).not.toBe(firstGame.players)
    expect(secondGame.players.map(player => player.name)).toEqual(['Alice', 'Bob'])
    // A fresh game's players have unplaced fleets again - nothing carried over from the finished one.
    expect(secondGame.players.every(player => player.shipFleet.length === 0)).toBe(true)
    expect(secondGame.players.every(player => player.status === 100)).toBe(true)
  })
})

describe('robots filling empty remote seats', () => {
  test('a robot seat already has a placed fleet, and is never one of the room\'s own named sockets', () => {
    const game = startRoomGame([['alice-socket', 'Alice']], 'optional', () => {}, 1)
    expect(game.players).toHaveLength(2)
    expect(game.playerBySeat.size).toBe(1)
    const [alice, robot] = game.players
    expect(alice.isRobot).toBe(false)
    expect(alice.name).toBe('Alice')
    expect(robot.isRobot).toBe(true)
    expect(robot.shipFleet.length).toBeGreaterThan(0)
  })

  test('placement never waits on a robot - it finishes once the one human readies up', async () => {
    jest.useFakeTimers()
    const game = startRoomGame([['alice-socket', 'Alice']], 'optional', () => {}, 1)
    const [alice] = game.players
    placeFullFleet(alice)
    readyRemotePlayer(alice)
    chooseOrderRandom(game.root)
    await jest.advanceTimersByTimeAsync(13 * 120)

    expect(game.players.some(player => player.attacker)).toBe(true)
    jest.useRealTimers()
  })

  test('a robot filling an empty seat takes its own real turns in a remote game', async () => {
    jest.useFakeTimers()
    try {
      let broadcast: () => void = () => {}
      const game = startRoomGame([['alice-socket', 'Alice']], 'optional', () => broadcast(), 1)
      broadcast = watchRoomGame(game, () => {})
      await playToRealGame(game)

      const [alice, robot] = game.players
      const unhitCellOf = (player: any): any => {
        const point = treeloomMatrix.getAllPoints(player.board).filter((p: any) => p.z === 0)
          .find((p: any) => !treeloomMatrix.getDomItemFromPoint(p, player.board).isHit)
        return treeloomMatrix.getDomItemFromPoint(point, player.board)
      }

      // Just enough rounds to prove the robot genuinely takes its own turns (computerAttack, driven by the
      // fake-timer advance, with no human input at all) - not a full game to completion, which needs the real
      // robot AI to actually sink an entire 17-cell fleet and is expensive enough to risk starving whatever
      // test happens to run right after this one in the same file/worker (a previous version of this test did
      // exactly that, timing out a later, unrelated test under load).
      for (let round = 0; round < 10 && alice.status > 0 && robot.status > 0; round++) {
        if (alice.attacker) {
          attackFleet(unhitCellOf(robot))
        }
        await jest.advanceTimersByTimeAsync(1000)
      }

      expect(alice.turnCnt).toBeGreaterThan(0)
      expect(robot.turnCnt).toBeGreaterThan(0)
    } finally {
      // However this test ends - a passing finish, a failed assertion, or the whole test timing out - fake
      // timers must never leak into whatever test runs next in this same file/worker.
      jest.useRealTimers()
    }
  })
})

describe('watching a room\'s game for changes', () => {
  test('pushes each player their own redacted view as soon as watching starts', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    const pushes = new Map<string, DomItem>()
    watchRoomGame(game, (socketId, redactedBody) => pushes.set(socketId, redactedBody))

    expect(pushes.size).toBe(2)
    // While actively placing, a viewer's own push includes only their own player at all - see
    // redactGameState.ts's applyPlacingView. Resolution is by id now (treeloom's getItemById), not by
    // position, so there is no need for the two trees to stay the same shape any more.
    const aliceView = playersOf(pushes.get('alice-socket') as DomItem)
    expect(aliceView).toHaveLength(1)
    expect(aliceView[0].name).toBe('Alice')
    expect(aliceView[0].attributes.className).toBe('player')
  })

  test('a player sees their own board in full while placing, and theirs alone is ever visible', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    const pushes = new Map<string, DomItem>()
    watchRoomGame(game, (socketId, redactedBody) => pushes.set(socketId, redactedBody))

    const aliceView = playersOf(pushes.get('alice-socket') as DomItem)
    const alice = aliceView.find((p: any) => p.name === 'Alice')
    expect(treeloomMatrix.getAllPoints(alice.board).filter((p: { z: number }) => p.z === 0)).toHaveLength(100)
  })

  test('once everyone has placed and ordering begins, every player is visible again, for every viewer', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    const pushes = new Map<string, DomItem>()
    const broadcast = watchRoomGame(game, (socketId, redactedBody) => pushes.set(socketId, redactedBody))

    // readyRemotePlayer/placeFullFleet are called directly here (bypassing the socket/gameAction layer this
    // unit test has no server for), and run entirely synchronously - unlike a real dispatched action, nothing
    // triggers watchRoomGame's own broadcast on their behalf, so it is called explicitly, same as
    // lobbyServer.ts's gameAction handler already does for every synchronous action in production.
    game.players.forEach(player => {
      placeFullFleet(player)
      readyRemotePlayer(player)
    })
    broadcast()

    const aliceView = playersOf(pushes.get('alice-socket') as DomItem)
    expect(aliceView.map(p => p.name).sort()).toEqual(['Alice', 'Bob'])
  })

  test('a player\'s own placement panel carries the deadline and is interactive; everyone else\'s is not', () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    const pushes = new Map<string, DomItem>()
    const broadcast = watchRoomGame(game, (socketId, redactedBody) => pushes.set(socketId, redactedBody))

    const aliceBody = pushes.get('alice-socket') as DomItem
    expect((aliceBody.attributes as { 'data-placement-deadline'?: string })['data-placement-deadline']).toBeDefined()

    const panelOf = (player: any): any => player.children.find((child: any) => child.attributes.className === 'remote-placement-panel')
    const randomiseOf = (panel: any): any => panel.children.find((child: any) => child.attributes.className === 'remote-placement-randomise')

    // Alice's own panel, in Alice's own push, is interactive - nobody has readied up yet.
    const aliceView = playersOf(aliceBody)
    const alice = aliceView.find((p: any) => p.name === 'Alice')
    expect(randomiseOf(panelOf(alice)).attributes.disabled).toBeFalsy()

    game.players.forEach(player => {
      placeFullFleet(player)
      readyRemotePlayer(player)
    })
    broadcast()
    const aliceOrderingView = playersOf(pushes.get('alice-socket') as DomItem)
    const bob = aliceOrderingView.find((p: any) => p.name === 'Bob')
    expect(randomiseOf(panelOf(bob)).attributes.disabled).toBe(true)
  })

  test('pushes again once a queued engine step resolves', async () => {
    const game = startRoomGame([['alice-socket', 'Alice']], 'optional')
    let pushCount = 0
    watchRoomGame(game, () => { pushCount++ })
    const afterWatching = pushCount
    expect(afterWatching).toBeGreaterThan(0)

    // One human alone places straight away and reaches the ready screen, which queues nothing on its own, but
    // calling the session's own queue directly (as any real engine action would) must trigger another push -
    // debounced, so it lands slightly after the queued step itself resolves, not synchronously with it.
    await (await import('../src/setup/gameSession')).getSession(game.root).queue(() => 'done', 0)
    await new Promise(resolve => setTimeout(resolve, QUEUE_BROADCAST_DEBOUNCE_MS * 2))

    expect(pushCount).toBeGreaterThan(afterWatching)
  })

  test('coalesces a burst of queued engine steps into a single debounced broadcast', async () => {
    const game = startRoomGame([['alice-socket', 'Alice']], 'optional')
    let pushCount = 0
    watchRoomGame(game, () => { pushCount++ })
    const afterWatching = pushCount

    // Mirrors what a single real turn change does (see updatePlayer.ts): several queued steps resolve one
    // right after another, well inside the debounce window - this must settle into exactly one more broadcast,
    // not one per step.
    const session = (await import('../src/setup/gameSession')).getSession(game.root)
    await session.queue(() => 'one', 0)
    await session.queue(() => 'two', 0)
    await session.queue(() => 'three', 0)
    await new Promise(resolve => setTimeout(resolve, QUEUE_BROADCAST_DEBOUNCE_MS * 2))

    expect(pushCount).toBe(afterWatching + 1)
  })

  test('the placement deadline firing on its own triggers a fresh broadcast too, not just dispatched actions', () => {
    jest.useFakeTimers()
    // The real wiring (see lobbyServer.ts's startGame handler): startRoomGame's own onTimerChange callback is
    // created before watchRoomGame returns the real broadcast function, so it is captured by reference here too,
    // exactly like the real fix - the deadline is still two minutes away by the time broadcast is reassigned.
    let broadcast: () => void = () => {}
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional', () => broadcast())
    let pushCount = 0
    broadcast = watchRoomGame(game, () => { pushCount++ })
    const afterWatching = pushCount

    jest.advanceTimersByTime(PLACEMENT_TIMEOUT_MS)

    expect(pushCount).toBeGreaterThan(afterWatching)
    jest.useRealTimers()
  })
})

describe('the per-turn timeout', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  test('a random shot is taken on a slow attacker\'s behalf once their own deadline passes, and the turn passes', async () => {
    let broadcast: () => void = () => {}
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional', () => broadcast())
    broadcast = watchRoomGame(game, () => {})
    await playToRealGame(game)

    const attacker = game.players.find(player => player.attacker) as any
    const victim = game.players.find(player => !player.attacker) as any
    expect(attacker).toBeDefined()
    const hitsBefore = hitCount(victim)

    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS)

    expect(hitCount(victim)).toBe(hitsBefore + 1)
    expect(attacker.attacker).toBe(false)
    expect(victim.attacker).toBe(true)
  })

  test('a hit that gives another shot (CLOA-57) keeps the turn, with the full time again, and everyone is told', async () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional', () => {}, 0, { nameWhenDestroyed: false, extraShot: 'one' })
    const pushes = new Map<string, DomItem>()
    watchRoomGame(game, (seatId, redactedBody) => pushes.set(seatId, redactedBody))
    await playToRealGame(game)
    const attacker = game.players.find(player => player.attacker) as any
    const victim = game.players.find(player => !player.attacker) as any

    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS - 2000)
    attackFleet(tileAt(victim, 0, 0))
    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS - 2000)
    expect([attacker.attacker, hitCount(victim)]).toEqual([true, 1])
    pushes.forEach(body => {
      const shown = playersOf(body).find(player => player.name === attacker.name)
      expect([shown.attacker, shown.playerStats.attributes['data-extra-shots']]).toEqual([true, '1'])
    })
    // Out of time: the random shot for them is their extra one, so the turn passes
    await jest.advanceTimersByTimeAsync(3000)
    expect([attacker.attacker, victim.attacker, hitCount(victim)]).toEqual([false, true, 2])
    game.stop()
  })

  test('Salvo (CLOA-54): a shot for each ship, each with the full time, and everyone sees how many are left', async () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional', () => {}, 0, { nameWhenDestroyed: false, extraShot: 'salvo' })
    const pushes = new Map<string, DomItem>()
    watchRoomGame(game, (seatId, redactedBody) => pushes.set(seatId, redactedBody))
    await playToRealGame(game)
    const attacker = game.players.find(player => player.attacker) as any
    const victim = game.players.find(player => !player.attacker) as any
    const left = (): string[] => [...pushes.values()].map(body => playersOf(body).find(player => player.name === attacker.name).playerStats.attributes['data-shots-left'])
    // The turn's start is drawn in steps, each pushed
    await jest.advanceTimersByTimeAsync(500)
    expect(left()).toEqual(['5', '5'])
    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS - 2500)
    attackFleet(tileAt(victim, 9, 9))
    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS - 2000)
    expect(attacker.attacker).toBe(true)
    expect(left()).toEqual(['4', '4'])
    // Nobody fires: each shot left is taken at random when its time is up, and then the turn passes
    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS * 4)
    expect([attacker.attacker, victim.attacker, hitCount(victim)]).toEqual([false, true, 5])
    expect(left()).toEqual(['0', '0'])
    game.stop()
  })

  test('stop() ends it: no random shot once the deadline passes, and no new deadline on a later turn', async () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    watchRoomGame(game, () => {})
    await playToRealGame(game)
    const attacker = game.players.find(player => player.attacker) as any
    const victim = game.players.find(player => !player.attacker) as any
    const hitsBefore = hitCount(victim)

    game.stop()
    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS * 3)

    expect(hitCount(victim)).toBe(hitsBefore)
    expect(attacker.attacker).toBe(true)
  })

  test('stop() during placement cancels the placement deadline too', async () => {
    let timerChanges = 0
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional', () => { timerChanges++ })
    watchRoomGame(game, () => {})
    game.stop()
    await jest.advanceTimersByTimeAsync(PLACEMENT_TIMEOUT_MS * 2)
    expect(timerChanges).toBe(0)
  })

  test('triggers a fresh broadcast too, the same as the placement deadline does', async () => {
    let broadcast: () => void = () => {}
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional', () => broadcast())
    let pushCount = 0
    broadcast = watchRoomGame(game, () => { pushCount++ })
    await playToRealGame(game)
    const afterStarting = pushCount

    await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS)

    expect(pushCount).toBeGreaterThan(afterStarting)
  })

  // The real bug this guards against: onAttackerChanged has to clear the PREVIOUS attacker's own pending
  // timer before starting a new one - otherwise a real, on-time action leaves the old timer running
  // alongside the new one, and it eventually fires anyway at its own original (by then meaningless) deadline.
  // Needs 3 players, not 2: with only one possible opponent, attackFleet's own "never attack the current
  // attacker" guard happens to also block a stale shot aimed at them, masking a missing clearTimeout entirely
  // by coincidence - with a third player available, a stale shot can land on someone that guard does not cover.
  test('a real action before the deadline cancels it - the stale timer never fires afterward', async () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob'], ['carol-socket', 'Carol']], 'optional')
    await playToRealGame(game)

    const original = game.players.find(player => player.attacker) as any
    const originalIndex = game.players.indexOf(original)
    const nextAttacker = game.players[(originalIndex + 1) % 3]
    const thirdPlayer = game.players[(originalIndex + 2) % 3]

    // Some real time passes, then the attacker actually acts, well before their own deadline - the turn
    // passes for real (findNextAttacker.ts cycles seat order, so it is always nextAttacker next, regardless
    // of who was actually clicked), and the new attacker gets their own fresh deadline from this moment.
    await jest.advanceTimersByTimeAsync(5000)
    attackFleet(tileAt(nextAttacker, 9, 9))
    expect(nextAttacker.attacker).toBe(true)
    const hitsOnThirdBefore = hitCount(thirdPlayer)

    // Force the stale call's own random pick (opponents = everyone but `original`) onto thirdPlayer - the one
    // player attackFleet's own self-attack guard does NOT protect, since they are not the current attacker.
    const opponentsOfOriginal = game.players.filter(player => player !== original)
    const spy = jest.spyOn(siFunciona, 'randomInteger').mockReturnValue(opponentsOfOriginal.indexOf(thirdPlayer))
    try {
      // Past where the ORIGINAL (now stale) deadline would have fired (due TURN_TIMEOUT_MS after it was set),
      // but still well before the new attacker's own (set 5000ms later). A correctly cancelled stale timer
      // does nothing here; an uncancelled one takes an unwanted shot at thirdPlayer.
      await jest.advanceTimersByTimeAsync(TURN_TIMEOUT_MS - 5000 + 1)
    } finally {
      spy.mockRestore()
    }

    expect(hitCount(thirdPlayer)).toBe(hitsOnThirdBefore)
  })
})

describe('player roles, once real gameplay begins', () => {
  beforeEach(() => jest.useFakeTimers())
  afterEach(() => jest.useRealTimers())

  const classNameOf = (player: any): string => player.attributes?.className

  test('a viewer\'s own push marks themselves as role-own, and their opponent as role-target only on their own turn', async () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob']], 'optional')
    const pushes = new Map<string, DomItem>()
    const broadcast = watchRoomGame(game, (socketId, redactedBody) => pushes.set(socketId, redactedBody))
    await playToRealGame(game)
    // playToRealGame's own last queued step (finishOrdering/startRound) still broadcasts through the debounced
    // queue hook, which may not have settled by the time the fake-timer advance it ran under returns - called
    // explicitly here for a guaranteed-fresh push, same as the earlier "once ordering begins" test above.
    broadcast()

    const attacker = game.players.find(player => player.attacker) as any
    const nonAttacker = game.players.find(player => !player.attacker) as any
    const attackerSocket = attacker.name === 'Alice' ? 'alice-socket' : 'bob-socket'
    const nonAttackerSocket = attackerSocket === 'alice-socket' ? 'bob-socket' : 'alice-socket'

    const attackerView = playersOf(pushes.get(attackerSocket) as DomItem)
    expect(classNameOf(attackerView.find((p: any) => p.name === attacker.name))).toBe('player role-own')
    expect(classNameOf(attackerView.find((p: any) => p.name === nonAttacker.name))).toBe('player role-target')

    // The non-attacker's own push sees the exact same two players, but the roles flip: their own board is
    // still role-own, but the attacker (not their turn to act on) is only ever a plain role-summary.
    const nonAttackerView = playersOf(pushes.get(nonAttackerSocket) as DomItem)
    expect(classNameOf(nonAttackerView.find((p: any) => p.name === nonAttacker.name))).toBe('player role-own')
    expect(classNameOf(nonAttackerView.find((p: any) => p.name === attacker.name))).toBe('player role-summary')
  })

  test('an eliminated player is role-summary for everyone, even the attacker, on the attacker\'s own turn', async () => {
    const game = startRoomGame([['alice-socket', 'Alice'], ['bob-socket', 'Bob'], ['carol-socket', 'Carol']], 'optional')
    const pushes = new Map<string, DomItem>()
    const broadcast = watchRoomGame(game, (socketId, redactedBody) => pushes.set(socketId, redactedBody))
    await playToRealGame(game)

    const attacker = game.players.find(player => player.attacker) as any
    const eliminated = game.players.find(player => player !== attacker) as any
    eliminated.status = 0
    broadcast()

    const attackerSocket = game.players.indexOf(attacker) === 0 ? 'alice-socket' : game.players.indexOf(attacker) === 1 ? 'bob-socket' : 'carol-socket'
    const attackerView = playersOf(pushes.get(attackerSocket) as DomItem)
    expect(classNameOf(attackerView.find((p: any) => p.name === eliminated.name))).toBe('player role-summary')
  })
})
