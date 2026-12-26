import './installPseudoDom'
import treeloom from 'treeloom'
import siFunciona from 'si-funciona'
import attackListener from '../src/attack/attackListener'
import hintListener from '../src/attack/hintListener'
import placementListener from '../src/setup/placementListener'
import remotePlacementListener from '../src/setup/remotePlacementListener'
import randomAttack from '../src/attack/randomAttack'
import shipsListener from '../src/attack/shipsListener'
import { startNewGame } from '../src/setup/startNewGame'
import { cancelRemotePlacement, startRemotePlacement } from '../src/setup/remotePlacement'
import { setGameMode, setNameWhenDestroyed } from '../src/setup/gameOptions'
import { getSession, stopGame } from '../src/setup/gameSession'
import { redactGameBody } from '../src/network/redactGameState'
import remoteFinalScore from '../src/components/layout/remoteFinalScore'
import updatePlayerStats from '../src/attack/updatePlayerStats'
import type { DomItem, DomItemRoot } from 'treeloom/dist/domItem/types'
import type { ListenerFunction } from 'treeloom/dist/events/types'
import type { HintSetting } from '../src/setup/gameOptions'
import type { Player } from '../src/types'

/** Set an attribute directly on an already-rendered item - the same pattern remotePlacement.ts's own `update`
 * uses for its placement deadline, mirrored here for the turn deadline below. */
const update = (item: DomItem, attributes: object): void => {
  treeloom.updateElement(siFunciona.mergeObjectsMutable(item, { attributes }) as DomItem)
}

/** How long a human player has to act before a random shot is taken on their behalf - see startRoomGame's own
 * onAttackerChanged hook below. No targeting logic at all (see randomAttack.ts) - the point is just to keep a
 * slow or disconnected player from stalling everyone else, not to play well for them. */
export const TURN_TIMEOUT_MS = 20000

/** One room's started game: its own document root, its players, and which seat (lobbyServer.ts) owns which player. */
export interface RoomGame {
  root: DomItemRoot
  players: Player[]
  playerBySeat: Map<string, Player>
  /** Stop the game for good, for a room that closed while it was still going (the host left, or it sat idle): no
   * more turn timers or placement deadlines, so nothing keeps playing random shots for players who are gone. */
  stop: () => void
}

/**
 * A root with its own independent head/body elements, rather than treeloom's own default (documentDomItem's
 * default root construction, via initChildren, reads document.head/document.body - the *one* global document's
 * own fixed elements, shared by every call in this process). That default is exactly right for a browser or a
 * single jsdom test, where there is only ever one document - but a server holding several rooms' games at once
 * needs each one fully independent, so this builds the root's head/body from freshly-created elements instead.
 * @param listeners
 */
const buildIsolatedRoot = (listeners: Record<string, ListenerFunction>): DomItemRoot => {
  const head = treeloom.createDomItem({ nodeName: 'head', attributes: {}, element: document.createElement('head'), children: [] }) as DomItem
  const body = treeloom.createDomItem({ nodeName: 'body', attributes: {}, element: document.createElement('body'), children: [] }) as DomItem
  return treeloom.documentDomItem(listeners, treeloom.initRoot([head, body], listeners))
}

/** remoteFinalScore.ts's own Play Again button needs this name registered just for renderHtml's own binding
 * step to succeed - it is never meant to actually run server-side. The real implementation
 * (src/setup/remotePlayAgainListener.ts) only ever runs client-side, once forwarding has already been turned
 * off for this exact reason (see remoteGame.ts's enterRemoteGame) - a forwarded click for this listener name
 * should never reach here at all. */
const remotePlayAgainListener: ListenerFunction = () => {}

/** Same reasoning and the same stand-in as remotePlayAgainListener above, for the final-score screen's Leave
 * button (see src/setup/remoteLeaveListener.ts) - never meant to actually run here. */
const remoteLeaveListener: ListenerFunction = () => {}

/**
 * Build and start a real game for a room's connected players, reusing the engine entirely unmodified - the same
 * startNewGame local play uses, just handed a pseudo-dom-backed root instead of a real browser one (the engine
 * already runs headless this way, see the game's own Node self-start path and its whole test suite), with
 * startRemotePlacement in place of local hot-seat's own handoff-based placement.
 * @param roomPlayers the room's players, in join order - buildPlayers generates players in this same order, so
 * this is what maps a socket to the player it owns. Real names are set as soon as the players exist (via
 * startNewGame's onPlayersBuilt hook), before placement ever renders anything - buildPlayers itself has no way
 * to take them in at build time, and setting them any later left the very first thing a player sees (their own
 * name, in their own stats panel) showing the default "Player N" instead. Only the first roomPlayers.length
 * built players are named this way - buildPlayers always puts every human before any robot, so a robot (if any)
 * is never one of them.
 * @param hints
 * @param onTimerChange called whenever remote placement's own server-side deadline fires and changes state on
 * its own (auto-placing a not-yet-ready player, moving everyone into ordering) - the one state change in the
 * whole game that happens on a raw timer rather than in response to a dispatched/forwarded action, so it is the
 * one case watchRoomGame's own broadcast hooks (wrapping the session queue, and the gameAction handler's own
 * post-dispatch broadcast) can never see on their own. See remotePlacement.ts's startRemotePlacement.
 * @param robots fills whatever seats the room's own connected humans haven't - lobbyServer.ts's startGame
 * handler already validated this against the room's remaining capacity before calling here.
 * @param nameWhenDestroyed the house rule (gameOptions.ts)
 */
export const startRoomGame = (roomPlayers: Array<[seatId: string, name: string]>, hints: HintSetting, onTimerChange: () => void = () => {}, robots: number = 0, nameWhenDestroyed: boolean = false): RoomGame => {
  const root = buildIsolatedRoot({ attackListener, hintListener, placementListener, remotePlacementListener, remotePlayAgainListener, remoteLeaveListener, shipsListener })
  // Every seat is a connected human, so this is always the multiplayer game mode - startNewGame itself reads this
  // (its own robots-only branch would otherwise fire, since a fresh session's mode defaults to 'robots').
  setGameMode(root, 'multi')
  setNameWhenDestroyed(root, nameWhenDestroyed)
  // Local hot-seat's own final-score screen (Play Again/Change Settings/Main Menu) assumes one physical screen
  // controlling the whole game - none of those make sense yet for several independent remote clients, and
  // registering their listeners here would wire them to local-only flows (starting hot-seat placement again,
  // wiping this room's own root back to a menu) that would corrupt the room for everyone. Show the real result
  // with no buttons instead - see endGame.ts and remoteFinalScore.ts.
  //
  // Everything else already in the body (boards - still holding every player's own placement panel, and
  // remote-ordering - only ever hidden via style, never removed) is cleared first, not left as a stale sibling:
  // their own buttons still reference remotePlacementListener, which the real client only ever registers as a
  // forwarder (see main.ts, which never registers it directly - forwarding is what makes that safe normally).
  // Once forwarding turns off for the finished game (remoteGame.ts's own enterRemoteGame, for this exact
  // button to run as a real local listener), rendering that stale sibling would throw "Undefined listener
  // function" partway through - before the final-score screen itself ever rendered, clearing the whole page
  // with nothing on it at all.
  let players: Player[] = []
  const playerBySeat = new Map<string, Player>()
  // The pending random-shot timeout for whoever is the current attacker, if anyone - see onAttackerChanged
  // below. unref so an abandoned room's own pending timer never keeps the process (or a test) alive by itself.
  let turnTimer: ReturnType<typeof setTimeout> | null = null
  getSession(root).onGameOver = (players, parent) => {
    // Nobody should still be waiting on a turn that no longer matters once the game is actually over.
    if (turnTimer) {
      clearTimeout(turnTimer)
      turnTimer = null
    }
    // Normally a no-op (placement already finished and deleted its own session long before a real game could
    // ever end) - but endGame can run directly against a room still mid-placement/ordering (tests do this; a
    // real abandoned room could too), which would otherwise leave that session's own 60-second auto-finish
    // timer pending, to fire later against this now-torn-down root.
    cancelRemotePlacement(root)
    // The last real attacker's own deadline is now stale (whoever it was never ran out the clock - the game
    // ended first) - cleared so the final-score screen never shows a frozen "Turn - 0s left" banner.
    update(parent.body, { 'data-turn-deadline': '' })
    for (let i = parent.body.children.length - 1; i >= 0; --i) {
      treeloom.removeChild(parent.body, parent.body.children[i])
    }
    treeloom.renderHtml(remoteFinalScore(players), parent.body)
  }
  getSession(root).onAttackerChanged = (attacker, gameRoot) => {
    if (turnTimer) {
      clearTimeout(turnTimer)
    }
    const deadline = Date.now() + TURN_TIMEOUT_MS
    update(gameRoot.body, { 'data-turn-deadline': String(deadline) })
    turnTimer = setTimeout(() => {
      turnTimer = null
      randomAttack(attacker, players)
      onTimerChange()
    }, TURN_TIMEOUT_MS)
    turnTimer.unref?.()
  }
  // startNewGame's own firstGoesFirst only ever matters when humans <= 1 (see its own startRound) - every
  // remote seat is a connected human, so this is always ignored in favour of the real order the host chooses
  // afterward (see remotePlacement.ts's own ordering stage). The literal value passed here is never read.
  startNewGame(root, roomPlayers.length, robots, true, hints, (p, body, done) => startRemotePlacement(p, body, done, onTimerChange), builtPlayers => {
    players = builtPlayers
    // Only the human seats - buildPlayers always puts humans first, so any robot sits past roomPlayers.length
    // and is never one of this room's own connected sockets.
    builtPlayers.slice(0, roomPlayers.length).forEach((player, i) => {
      player.name = roomPlayers[i][1]
      updatePlayerStats(player)
      playerBySeat.set(roomPlayers[i][0], player)
    })
  })
  const stop = (): void => {
    if (turnTimer) {
      clearTimeout(turnTimer)
      turnTimer = null
    }
    cancelRemotePlacement(root)
    // A turn that starts after this (a robot's queued step finishing) must not arm a new deadline either.
    getSession(root).onAttackerChanged = () => {}
    // And the steps already queued (a robot's next shot, a turn change) are skipped, so the game stops playing
    stopGame(root)
  }
  return { root, players, playerBySeat, stop }
}

/** How long to wait, after a queued engine step resolves, for any others to follow before actually broadcasting
 * - see watchRoomGame's own comment on why this exists only for that one path. Short enough that nobody could
 * perceive the wait as its own delay, long enough to reliably catch the handful of 0ms-declared steps a single
 * turn change queues one after another (valid-target highlighting, outline, stats - see updatePlayer.ts). */
export const QUEUE_BROADCAST_DEBOUNCE_MS = 60

/**
 * Push each connected player their own redacted view of the whole screen - the same markup local play renders
 * (boards, placement panel and all), with the boards wrapper's own children replaced per redactGameBody. Called
 * once up front, then arranges for every subsequent queued engine step (an attack, a robot's turn, a placement
 * animation...) to push again once it resolves - every timed engine action for this game funnels through its own
 * session's queue (see gameSession.ts), so wrapping it once here is the one hook point that catches all of them,
 * with no changes needed to the engine itself. The returned function broadcasts again on demand, immediately,
 * with no debounce - needed because plenty of real actions (continueTurn, placeCell, finishTurn, choosing/
 * clicking a player to set the turn order) run entirely synchronously, queuing nothing at all, so the queue hook
 * alone would never see them; the caller handling an incoming forwarded action calls this once right after
 * dispatching it, to cover that case too, and whoever just acted deserves to see the result land instantly.
 *
 * The queue-driven path is different: a single turn change queues several follow-up steps in a row (see
 * updatePlayer.ts) - valid-target highlighting, the attacker's outline, stats, twice over (once for whoever's
 * turn just ended, once for whoever's just starting) - and broadcasting after every one of them, unmodified,
 * meant a real redact-and-serialize-and-emit round trip per step, most of which only ever re-send cosmetic
 * detail nobody asked to see again. Debouncing just this path (never the immediate one above) coalesces that
 * whole burst into one real broadcast once it actually settles, without changing the engine's own timing or
 * touching anything local hot-seat relies on - this function is never called for a local game at all.
 * @param game
 * @param push
 */
export const watchRoomGame = (game: RoomGame, push: (seatId: string, redactedBody: DomItem) => void): () => void => {
  const broadcast = (): void => {
    game.playerBySeat.forEach((viewer, seatId) => push(seatId, redactGameBody(game.root.body, game.players, viewer)))
  }
  let debounceTimer: NodeJS.Timeout | null = null
  const debouncedBroadcast = (): void => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer)
    }
    // unref so a pending debounce never keeps the process (or a test) alive on its own - nothing here is load
    // for anyone unless broadcast() actually needs to run.
    debounceTimer = setTimeout(() => {
      debounceTimer = null
      broadcast()
    }, QUEUE_BROADCAST_DEBOUNCE_MS).unref()
  }
  const session = getSession(game.root)
  const originalQueue = session.queue
  session.queue = (fn, time, ...args) => originalQueue(fn, time, ...args).then(result => {
    debouncedBroadcast()
    return result
  })
  broadcast()
  return broadcast
}
