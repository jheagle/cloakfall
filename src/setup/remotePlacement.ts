import treeloom from 'treeloom'
import labelTile from '../cells/labelTile'
import treeloomMatrix from 'treeloom-matrix'
import siFunciona, { htmlEscape } from 'si-funciona'
import { defaultShipSpecs } from './defaultFleet'
import generateRandomFleet from './generateRandomFleet'
import queueTimeout from '../queue'
import { clearBoard, isValidPlacement, liftShip, placeShip } from './placeShip'
import { cancelledMessage, invalidMessage, pickedUpMessage, placingMessage, startedMessage } from './placement'
import { setStatsShown } from './placement'
import remotePlacementPanel from '../components/layout/remotePlacementPanel'
import remoteOrderingPanel from '../components/layout/remoteOrderingPanel'
import { ordinal, setOrderBadge, showOrderPicks } from './orderPicks'
import type { DomItem, DomItemRoot } from 'treeloom/dist/domItem/types'
import type { Point } from 'treeloom-matrix/dist/point/types'
import type { Board, Player, ShipSpec, Tile } from '../types'

/** How long players have to finish placing before any still-pending ships are placed at random for them. */
export const PLACEMENT_TIMEOUT_MS = 60000

/**
 * - placing: every player places their own ships on their own board, independently and at the same time.
 * - choosing: everyone has placed; the host decides how the order is picked (Random, or Set order).
 * - ordering: the host is clicking each player's board in turn, assigning their place in the order.
 * - shuffling: Random is picking the order, with a short animation.
 * - chosen: the order is set; the round starts immediately after.
 */
export type RemoteStage = 'placing' | 'choosing' | 'ordering' | 'shuffling' | 'chosen'

interface RemotePlayerState {
  pending: ShipSpec[]
  start: Point | null
  ready: boolean
  /** A one-off message for the next render (picking a ship up says so), instead of the usual one. */
  message?: string
}

interface RemotePlacementState {
  stage: RemoteStage
  deadline: number
  timer: ReturnType<typeof setTimeout>
  players: Player[]
  playerState: Map<Player, RemotePlayerState>
  order: Player[]
  done: (order: Player[]) => void
  onTimerChange: () => void
}

const sessions = new WeakMap<DomItemRoot, RemotePlacementState>()

const findSession = (item: DomItem): RemotePlacementState | null => sessions.get(treeloom.getTopParentItem(item) as DomItemRoot) ?? null

const activeSession = (item: DomItem): RemotePlacementState => {
  const found = findSession(item)
  if (!found) {
    throw new Error('No remote placement is running')
  }
  return found
}

/** Whether a remote placement/ordering phase is running for this item's game - so a board click during it is
 * routed here instead of to a normal attack (see attackListener.ts). */
export const isRemoteSessionActive = (item: DomItem): boolean => findSession(item) !== null

/** Cancel this game's own placement/ordering session, if one is still running, clearing its pending
 * auto-finish timer and forgetting it. Without this, a room abandoned (or ended some other way, e.g.
 * onGameOver - see server/gameplay.ts) while still placing/ordering leaves its own 60-second timer pending;
 * `unref()` keeps that alone from holding the process open, but it can still fire later against an
 * already-torn-down root, crashing on whatever stale assumption autoFinishPlacement/beginOrdering makes about
 * its shape. Safe to call even when no session is running (normal completion already deletes its own via
 * finishOrdering). */
export const cancelRemotePlacement = (item: DomItem): void => {
  const root = treeloom.getTopParentItem(item) as DomItemRoot
  const session = sessions.get(root)
  if (!session) {
    return
  }
  clearTimeout(session.timer)
  sessions.delete(root)
}

/** Whether only the host may act right now - every stage except placing itself (see server/lobbyServer.ts). */
export const isHostOnlyStage = (item: DomItem): boolean => {
  const found = findSession(item)
  return found !== null && found.stage !== 'placing'
}

/** The current remote placement/ordering stage for this item's game, or null once the round has actually
 * started (no session is running any more - see finishOrdering, which deletes it). redactGameState.ts's own
 * redactGameBody reads this to decide whether a viewer's own push should include every player (ordering,
 * where the host needs to see and click everyone) or only their own (placing itself, see the plan this
 * served - every other player's board/fleet/placement panel never need to reach a still-placing viewer). */
export const remotePlacementStage = (item: DomItem): RemoteStage | null => findSession(item)?.stage ?? null

const update = (item: DomItem, attributes: object): void => {
  // labelTile only acts on tiles: a tile's accessible name follows its colour
  treeloom.updateElement(labelTile(siFunciona.mergeObjectsMutable(item, { attributes }) as DomItem))
}

const child = (item: DomItem, className: string): DomItem => treeloom.getChildrenByClass(className, item)[0]

const panelOf = (player: Player): DomItem => child(player as unknown as DomItem, 'remote-placement-panel')

/** Refresh one player's own placement panel to match their current state. */
const renderPanel = (session: RemotePlacementState, player: Player): void => {
  const state = session.playerState.get(player) as RemotePlayerState
  const panel = panelOf(player)
  const next = state.pending[0]
  update(child(panel, 'remote-placement-message'), {
    innerHTML: state.ready
      ? 'Ready - waiting for everyone else.'
      : (state.message ?? placingMessage(next, player.shipFleet.length > 0)).replace('Press Done', 'Press Ready')
  })
  state.message = undefined
  update(child(panel, 'remote-placement-ready'), { disabled: state.ready || state.pending.length > 0 })
  update(child(panel, 'remote-placement-randomise'), { disabled: state.ready })
  update(child(panel, 'remote-placement-clear'), { disabled: state.ready || player.shipFleet.length === 0 })
}

/** Mark which cells a ship-in-progress could end on, same visual as local placement's own showStart. */
const showStart = (player: Player, point: Point | null, size: number): void => {
  const board = player.board
  treeloomMatrix.getLayerPoints(board, 0).forEach(p => {
    const tile = treeloomMatrix.getDomItemFromPoint(p, board) as unknown as DomItem
    const isStart = Boolean(point && p.x === point.x && p.y === point.y)
    const isEnd = point !== null && !isStart && isValidPlacement(board, point, p, size)
    update(tile, {
      className: isEnd ? 'column valid-end' : 'column',
      style: { outline: isStart ? '3px solid yellow' : '' }
    })
  })
}

/**
 * What the ordering panel says at each stage (the host's view; everyone else's is redactGameState's guestOrderingPanel).
 * HTML: names are escaped.
 * @param stage
 * @param order the players in the order set so far
 */
export const orderingMessage = (stage: RemoteStage, order: Player[]): string => {
  const messages: Record<RemoteStage, string> = {
    placing: '',
    // The same words as a local game (placement.ts), so online reads like the game people already know
    choosing: 'All players are ready. Choose who goes first: Random, or set the order by tapping each player\'s name in turn.',
    ordering: 'Tap each player\'s name in turn. The first one tapped goes first.',
    shuffling: 'Choosing at random...',
    // Escaped: a name is whatever a player typed, and this is HTML on every player's screen
    chosen: `${order.map(p => htmlEscape(p.name)).join(', then ')} will take turns, in that order.`
  }
  return messages[stage]
}

const updateOrderingPanel = (session: RemotePlacementState, root: DomItemRoot): void => {
  const panel = child(root.body, 'remote-ordering')
  update(child(panel, 'remote-ordering-message'), { innerHTML: orderingMessage(session.stage, session.order) })
  update(panel, { style: { display: session.stage === 'placing' ? 'none' : '' } })
}

/**
 * Begin a remote game's placement phase: every human places their own ships on their own board at the same
 * time - no handoff, no "look away". `done` runs once the order is set, with the order play will take.
 * `onTimerChange` runs whenever the deadline below actually fires and changes state on its own - every other
 * state change in this module happens inside a function a dispatched/forwarded click calls directly, which the
 * server's own broadcast-after-dispatch already covers; the deadline is the one change that happens on a raw
 * timer with nothing else watching for it, so without this hook a client that lets it expire sees nothing at
 * all, even though the server's own state has already moved on.
 * A robot filling an empty remote seat (see server/gameplay.ts's startRoomGame) already has its fleet placed
 * by buildPlayers.ts, same as local play's own robots - it is seeded ready here immediately, never waiting on
 * a ready-up that nothing would ever drive, and never gets a placement panel of its own.
 * @param players
 * @param body
 * @param done
 * @param onTimerChange
 */
export const startRemotePlacement = (players: Player[], body: DomItem, done: (order: Player[]) => void, onTimerChange: () => void = () => {}): void => {
  const root = treeloom.getTopParentItem(body) as DomItemRoot
  const playerState = new Map(players.map(player => [player, player.isRobot
    ? { pending: [], start: null, ready: true }
    : { pending: [...defaultShipSpecs], start: null, ready: false }]))
  // unref so an unfinished placement (an abandoned room, or just a test that never lets this fire) never keeps
  // the process alive on its own - guarded since this same module also runs under jsdom (a test's own in-process
  // lobby server), where setTimeout returns a plain number with no unref to call.
  const timer = setTimeout(() => autoFinishPlacement(root), PLACEMENT_TIMEOUT_MS)
  ;(timer as unknown as { unref?: () => void }).unref?.()
  const session: RemotePlacementState = {
    stage: 'placing',
    deadline: Date.now() + PLACEMENT_TIMEOUT_MS,
    timer,
    players,
    playerState,
    order: [],
    done,
    onTimerChange
  }
  sessions.set(root, session)
  update(root.body, { 'data-placement-deadline': String(session.deadline) })
  // Name, ship list and (when hints are optional) the "show heat hint" checkbox all belong to a round already
  // under way - none of them make sense yet during placement/ordering. Shown again once finishOrdering below
  // resolves, mirroring local hot-seat's own placement.ts.
  setStatsShown(players, false)
  players.filter(player => !player.isRobot).forEach(player => {
    treeloom.renderHtml(treeloom.createDomItem(remotePlacementPanel()), player as unknown as DomItem)
    renderPanel(session, player)
  })
  treeloom.renderHtml(treeloom.createDomItem(remoteOrderingPanel()), root.body)
}

/**
 * A click on a player's own board during placement: the first click sets where a ship starts, the second where
 * it ends (an invalid second click is refused and the start is forgotten) - exactly local placement's own
 * two-click mechanic, just resolved from the clicked board's own owner instead of a shared "current player".
 * @param tile
 * @param board
 */
const placeRemoteShip = (tile: Tile, board: Board): void => {
  const player = treeloom.getParentsByClass('player', tile)[0] as Player
  if (board !== player.board) {
    return
  }
  const session = activeSession(tile)
  const state = session.playerState.get(player) as RemotePlayerState
  if (state.ready) {
    return
  }
  const point = tile.point
  // A tap on a placed ship (with no start chosen): pick it up to place again, moved or turned (CLOA-23)
  if (!state.start) {
    const lifted = liftShip(player.shipFleet, player.board, point)
    if (lifted) {
      state.pending.unshift(lifted)
      state.message = pickedUpMessage(lifted)
      renderPanel(session, player)
      return
    }
  }
  const next = state.pending[0]
  if (!next) {
    return
  }
  if (!state.start) {
    state.start = point
    showStart(player, point, next.size)
    state.message = startedMessage(player.board, point, next)
    renderPanel(session, player)
    return
  }
  const start = state.start
  state.start = null
  showStart(player, null, next.size)
  if (start.x === point.x && start.y === point.y) {
    state.message = cancelledMessage(next)
    renderPanel(session, player)
    return
  }
  if (!isValidPlacement(player.board, start, point, next.size)) {
    state.message = invalidMessage(next)
    renderPanel(session, player)
    return
  }
  const ship = placeShip(player.board, next, start, point, true)
  if (ship) {
    player.shipFleet.push(ship)
    state.pending.shift()
  }
  renderPanel(session, player)
}

const checkAllReady = (session: RemotePlacementState, root: DomItemRoot): void => {
  if ([...session.playerState.values()].every(state => state.ready)) {
    clearTimeout(session.timer)
    beginOrdering(session, root)
  }
}

/** A click on a player's board, or a tap on their name, while the order is being set (see beginOrderSet) - adds them
 * to the order. */
const pickOrderPlayer = (board: Board): void => {
  const session = activeSession(board)
  if (session.stage !== 'ordering') {
    return
  }
  const player = session.players.find(p => p.board === board)
  if (!player || session.order.includes(player)) {
    return
  }
  session.order.push(player)
  setOrderBadge(player, ordinal(session.order.length))
  showOrderPicks(session.players, true, p => !session.order.includes(p))
  const root = treeloom.getTopParentItem(board) as DomItemRoot
  if (session.order.length < session.players.length) {
    updateOrderingPanel(session, root)
    return
  }
  finishOrdering(session, root)
}

/** A tap on a player's name while the order is being set - the same as clicking their board. */
export const pickRemoteOrder = (player: Player): void => pickOrderPlayer(player.board)

/** A board click while a remote placement/ordering phase is running - routed by the current stage. */
export const handleRemoteBoardClick = (tile: Tile, board: Board): void => {
  const session = activeSession(tile)
  if (session.stage === 'placing') {
    placeRemoteShip(tile, board)
  } else if (session.stage === 'ordering') {
    pickOrderPlayer(board)
  }
}

/** Once every player is ready (or the timer below fires), hide their panels and show the ordering choice. */
const beginOrdering = (session: RemotePlacementState, root: DomItemRoot): void => {
  session.stage = 'choosing'
  session.players.filter(player => !player.isRobot).forEach(player => update(panelOf(player), { style: { display: 'none' } }))
  // From here until the round starts, each player is shown by name only (orderPicks.ts), not by their board
  showOrderPicks(session.players, true)
  updateOrderingPanel(session, root)
}

/** Any player still not ready when the deadline passes has their remaining ships placed for them at random. */
const autoFinishPlacement = (root: DomItemRoot): void => {
  const session = findSession(root)
  if (!session || session.stage !== 'placing') {
    return
  }
  session.players.forEach(player => {
    const state = session.playerState.get(player) as RemotePlayerState
    if (state.ready) {
      return
    }
    // Only the still-pending ships - isValidPlacement already avoids the cells of whatever this player placed
    // manually before running out of time, so there is nothing to undo first.
    player.shipFleet = [...player.shipFleet, ...generateRandomFleet(state.pending, player.board, true)]
    // A ship started but not finished: its marks would stay on the board, for everyone to see
    state.start = null
    showStart(player, null, 0)
    state.pending = []
    state.ready = true
    renderPanel(session, player)
  })
  beginOrdering(session, root)
  session.onTimerChange()
}

/** The Ready button: locks a player's own fleet in once nothing is left pending. */
export const readyRemotePlayer = (player: Player): void => {
  // A robot is already seeded ready, with no panel of its own to render into - nothing a real client would
  // ever dispatch on a robot's behalf, but harmless to guard regardless.
  if (player.isRobot) {
    return
  }
  const root = treeloom.getTopParentItem(player as unknown as DomItem) as DomItemRoot
  const session = activeSession(player as unknown as DomItem)
  const state = session.playerState.get(player) as RemotePlayerState
  if (state.pending.length > 0) {
    return
  }
  state.ready = true
  renderPanel(session, player)
  checkAllReady(session, root)
}

/** The Randomise button: re-rolls just this player's own remaining fleet, same as local placement's own version. */
export const randomiseRemoteShips = (player: Player): void => {
  const session = activeSession(player as unknown as DomItem)
  const state = session.playerState.get(player) as RemotePlayerState
  if (state.ready) {
    return
  }
  clearBoard(player.board)
  showStart(player, null, 0)
  player.shipFleet = generateRandomFleet(defaultShipSpecs, player.board, true)
  state.pending = []
  state.start = null
  renderPanel(session, player)
}

/** The Clear button: takes every ship off this player's board, to place them all again (CLOA-23). */
export const clearRemoteShips = (player: Player): void => {
  const session = activeSession(player as unknown as DomItem)
  const state = session.playerState.get(player) as RemotePlayerState
  if (state.ready) {
    return
  }
  clearBoard(player.board)
  showStart(player, null, 0)
  player.shipFleet = []
  state.pending = [...defaultShipSpecs]
  state.start = null
  renderPanel(session, player)
}

/** The Set order button: from here, clicking each player's board in turn (see pickOrderPlayer) sets the order. */
export const beginOrderSet = (item: DomItem): void => {
  const session = activeSession(item)
  if (session.stage !== 'choosing') {
    return
  }
  session.stage = 'ordering'
  session.order = []
  const root = treeloom.getTopParentItem(item) as DomItemRoot
  session.players.forEach(player => update(player as unknown as DomItem, { 'data-pickable': 'true' }))
  showOrderPicks(session.players, true, () => true)
  updateOrderingPanel(session, root)
}

/** Outline one player's panel, and clear the outline from the others - the random order's own shuffle animation. */
const highlightOnly = (session: RemotePlacementState, chosen: Player): void => {
  session.players.forEach(player => update(player as unknown as DomItem, { style: { outline: player === chosen ? '3px solid yellow' : 'none' } }))
}

/** A shuffled copy of the players, in a random order - identical to local placement's own version. */
const shuffle = (players: Player[]): Player[] => {
  const copy = [...players]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = siFunciona.randomInteger(i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/** The Random button: a short highlight passes over the players, then lands on a full random order. */
export const chooseOrderRandom = (item: DomItem): void => {
  const session = activeSession(item)
  if (session.stage !== 'choosing') {
    return
  }
  session.stage = 'shuffling'
  const root = treeloom.getTopParentItem(item) as DomItemRoot
  updateOrderingPanel(session, root)
  const shuffled = shuffle(session.players)
  const steps = 12
  for (let i = 0; i < steps; i++) {
    queueTimeout(item, () => highlightOnly(session, session.players[siFunciona.randomInteger(session.players.length)]), 120)
  }
  queueTimeout(item, () => {
    session.players.forEach(player => update(player as unknown as DomItem, { style: { outline: 'none' } }))
    session.order = shuffled
    finishOrdering(session, root)
  }, 120)
}

/** The order is set (either way) - show it briefly, then begin the round. */
const finishOrdering = (session: RemotePlacementState, root: DomItemRoot): void => {
  session.stage = 'chosen'
  session.players.forEach(player => update(player as unknown as DomItem, { 'data-pickable': 'false' }))
  showOrderPicks(session.players, false)
  session.players.forEach(player => setOrderBadge(player, ''))
  updateOrderingPanel(session, root)
  update(child(root.body, 'remote-ordering'), { style: { display: 'none' } })
  setStatsShown(session.players, true)
  // Clears the placement countdown's own deadline now that it no longer applies - left alone, remoteGame.ts's
  // own deadlineOf would keep reading this same (now long past) timestamp for the rest of the game, showing a
  // frozen "Placing ships - 0s left" banner throughout real gameplay instead of nothing at all.
  update(root.body, { 'data-placement-deadline': '' })
  sessions.delete(root)
  session.done(session.order)
}
