import treeloom from 'treeloom'
import labelTile from '../cells/labelTile'
import treeloomMatrix from 'treeloom-matrix'
import siFunciona from 'si-funciona'
import { defaultShipSpecs } from './defaultFleet'
import generateRandomFleet from './generateRandomFleet'
import placementPanel from '../components/layout/placementPanel'
import { getSession } from './gameSession'
import queueTimeout from '../queue'
import { defaultPlayerName, randomPlayerName, rememberPlayerName, uniqueName } from './randomNames'
import updatePlayerStats from '../attack/updatePlayerStats'
import { clearBoard, isValidPlacement, liftShip, placeShip } from './placeShip'
import checkIfShipCell from '../utils/checkIfShipCell'
import { ordinal, setOrderBadge, showOrderPicks } from './orderPicks'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Point } from 'treeloom-matrix/dist/point/types'
import type { Board, Player, ShipSpec, Tile } from '../types'

/**
 * Where the placement phase is:
 * - handoff: the next human is asked to take over
 * - placing: that human places their ships
 * - ready: every human has placed, and the round starts when they press Continue (one human, or robots only)
 * - choosing: several players, who will choose who goes first (Random, or Set order); from here until the round
 *   starts, each player is shown by name only (orderPicks.ts), not by their board
 * - ordering: the order is being set by tapping each player's name in turn
 * - shuffling: Random is picking the order, with a short animation
 * - chosen: the order is set, and the round starts when they press Continue
 */
type Stage = 'handoff' | 'placing' | 'ready' | 'choosing' | 'ordering' | 'shuffling' | 'chosen'

/**
 * One placement phase: each human places their fleet in turn, while the others look away. `pending` holds the ships the
 * current player has still to place, and `start` the first cell of a ship once it has been clicked. One of these lives
 * on each game's own session (see gameSession), so two games placing at once never interfere.
 */
export interface PlacementSession {
  players: Player[]
  humans: Player[]
  index: number
  pending: ShipSpec[]
  start: Point | null
  panel: DomItem
  stage: Stage
  order: Player[]
  done: (order: Player[]) => void
}

const active = (item: DomItem): PlacementSession => {
  const session = getSession(item).placement
  if (!session) {
    throw new Error('No placement is running')
  }
  return session
}

const child = (item: DomItem, className: string): DomItem => treeloom.getChildrenByClass(className, item)[0]

const update = (item: DomItem, attributes: object): void => {
  // labelTile only acts on tiles: a tile's accessible name follows its colour
  treeloom.updateElement(labelTile(siFunciona.mergeObjectsMutable(item, { attributes }) as DomItem))
}

/** The name field on the placement panel. */
const nameInput = (session: PlacementSession): HTMLInputElement => child(session.panel, 'placement-name').element as HTMLInputElement

/**
 * Fill in a name for the current player. Alone, it's the one remembered on this device. With several players, it's the one
 * from their last game on this page; for a first game, the remembered one for the first player and random ones for the
 * others. Nobody gets a name another player here has.
 * @param session
 */
const fillName = (session: PlacementSession): void => {
  const taken = session.humans.slice(0, session.index).map(player => player.name)
  const last = session.humans.length > 1 ? getSession(session.panel).names[session.index] : undefined
  let name = last ?? (session.index ? randomPlayerName() : defaultPlayerName())
  while (taken.includes(name)) {
    name = randomPlayerName()
  }
  nameInput(session).value = name
}

/**
 * Save the name in the field for a player. When it was cleared, the default name (Player N) is kept.
 * @param session
 * @param player
 */
const readName = (session: PlacementSession, player: Player): void => {
  const name = nameInput(session).value.trim()
  if (name) {
    // Two players of the same name can't be told apart on the turn banner or the final score
    player.name = uniqueName(name, session.humans.slice(0, session.index).map(other => other.name))
    updatePlayerStats(player)
  }
  if (session.humans.length > 1) {
    getSession(session.panel).names[session.humans.indexOf(player)] = player.name
  } else if (name) {
    // Alone it's the device owner's own name; with several players it could be anyone's
    rememberPlayerName(name)
  }
}

/** Whether a placement phase is running for this item's game, so board clicks are placements rather than attacks. */
export const isPlacing = (item: DomItem): boolean => getSession(item).placement !== null

/**
 * Show the panel and start with the first human's handoff. `done` runs once the round is ready to start, with the order
 * the players will take turns in. With several players that order is chosen here; otherwise it is the seat order.
 * @param players
 * @param body
 * @param done
 */
export const startPlacement = (players: Player[], body: DomItem, done: (order: Player[]) => void): void => {
  const humans = players.filter(player => !player.isRobot)
  if (!humans.length) {
    done(players)
    return
  }
  const panel = treeloom.renderHtml(treeloom.createDomItem(placementPanel()), body) as unknown as DomItem
  const session: PlacementSession = { players, humans, index: 0, pending: [], start: null, panel, stage: 'handoff', order: [], done }
  getSession(body).placement = session
  setStatsShown(players, false)
  if (humans.length === 1) {
    // One human has no one to hand over to, so they place straight away
    session.stage = 'placing'
    session.pending = [...defaultShipSpecs]
    fillName(session)
    showPlacing(session)
    return
  }
  showHandoff(session)
}

/**
 * Show or hide every player's stats (health, and the hint checkbox), which are not wanted during placement.
 * @param players
 * @param shown
 */
export const setStatsShown = (players: Player[], shown: boolean): void => {
  players.forEach(p => update(p.playerStats as DomItem, { style: { display: shown ? '' : 'none' } }))
}

const setMessage = (session: PlacementSession, text: string): void => update(child(session.panel, 'placement-message'), { innerHTML: text })

interface Buttons {
  continueShown?: boolean
  placingShown?: boolean
  doneEnabled?: boolean
  randomShown?: boolean
  orderShown?: boolean
  nameShown?: boolean
}

/**
 * Keep keyboard focus somewhere real when the panel hides the control that had it: the first control still shown in
 * the panel. A hidden focused button leaves focus nowhere (WebKit then ignores Tab until the page is clicked).
 * @param session
 */
const keepFocusInPanel = (session: PlacementSession): void => {
  const panel = session.panel.element as HTMLElement | undefined
  const focused = typeof document === 'undefined' ? null : document.activeElement as HTMLElement | null
  if (!panel || !focused || !panel.contains(focused) || focused.offsetParent !== null || focused.getClientRects().length) {
    return
  }
  const next = Array.from(panel.querySelectorAll<HTMLElement>('button, input')).find(control => !control.closest('[style*="display: none"]') && !(control as HTMLButtonElement).disabled)
  next?.focus()
}

const setButtons = (session: PlacementSession, { continueShown = false, placingShown = false, doneEnabled = false, randomShown = false, orderShown = false, nameShown = false }: Buttons): void => {
  const shown = (on: boolean) => ({ style: { display: on ? '' : 'none' } })
  update(child(session.panel, 'name-field'), shown(nameShown))
  update(child(session.panel, 'placement-continue'), shown(continueShown))
  update(child(session.panel, 'placement-randomise'), shown(placingShown))
  update(child(session.panel, 'placement-clear'), { ...shown(placingShown), disabled: !placingShown || !current(session)?.shipFleet.length })
  update(child(session.panel, 'placement-done'), { ...shown(placingShown), disabled: !doneEnabled })
  update(child(session.panel, 'begin-random'), shown(randomShown))
  update(child(session.panel, 'begin-order'), shown(orderShown))
  keepFocusInPanel(session)
}

/**
 * Show only this player's board, or with null hide every board.
 * @param session
 * @param player
 */
const showOnly = (session: PlacementSession, player: Player | null): void => {
  session.players.forEach(p => update(p as unknown as DomItem, { style: { display: p === player ? '' : 'none' } }))
}

/**
 * Show every board, so the players can see and click each other's.
 */
const showAll = (session: PlacementSession): void => {
  session.players.forEach(p => update(p as unknown as DomItem, { style: { display: '' } }))
}

const current = (session: PlacementSession): Player => session.humans[session.index]

const showHandoff = (session: PlacementSession): void => {
  session.stage = 'handoff'
  showOnly(session, null)
  setMessage(session, `${siFunciona.htmlEscape(current(session).name)}: the other players look away. Press Continue when you are ready to place your ships.`)
  // Filled in once for this player; it is not reset while they place, so a name typed there is kept
  fillName(session)
  setButtons(session, { continueShown: true, nameShown: true })
}

/**
 * What to do next while placing (CLOA-23): placing by hand comes first, Randomise is the shortcut, and a placed ship can
 * be picked up to move or turn it. Shared with online placement (remotePlacement.ts).
 * @param next the next ship to place, if any
 * @param anyPlaced whether a ship is already on the board
 */
export const placingMessage = (next: ShipSpec | undefined, anyPlaced: boolean): string => {
  const pickUp = anyPlaced ? ' Tap a placed ship to pick it up and move or turn it.' : ''
  return next
    ? `Place your ${next.name} (${next.size} cells): tap where it starts, then where it ends.${pickUp}${anyPlaced ? '' : ' Or press Randomise to place them all for you.'}`
    : `All placed.${pickUp} Press Done when you're happy.`
}

const showPlacing = (session: PlacementSession): void => {
  showOnly(session, current(session))
  const next = session.pending[0]
  setMessage(session, placingMessage(next, current(session).shipFleet.length > 0))
  // Hot-seat asks for the name on the handoff screen, before placing: a text field beside the board made phones zoom
  // in on it mid-placement. A single player has no handoff, so they keep it here.
  setButtons(session, { placingShown: true, doneEnabled: !session.pending.length, nameShown: session.humans.length === 1 })
}

/**
 * Continue: from a handoff it starts that player's placement; from the ready screen it starts the round.
 * @param item
 */
export const continueTurn = (item: DomItem): void => {
  const session = active(item)
  if (session.stage === 'ready') {
    startRound(session, session.players)
  } else if (session.stage === 'chosen') {
    startRound(session, session.order)
  } else if (session.stage === 'handoff') {
    readName(session, current(session))
    session.stage = 'placing'
    session.pending = [...defaultShipSpecs]
    session.start = null
    showPlacing(session)
  }
}

/**
 * Show where a ship has started, and the cells it could end on: every cell in a straight line from the start which would
 * be a valid placement. Clicking the start again, or any other cell which is not valid, cancels the start. With no start
 * (null) every mark is removed.
 * @param session
 * @param point
 * @param size
 */
const showStart = (session: PlacementSession, point: Point | null, size: number): void => {
  const board = current(session).board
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
 * What to tell a player who tapped a ship's first cell: where it can end, or that it doesn't fit from there. The same for
 * a local game and an online one (remotePlacement.ts), as are the two below.
 * @param board
 * @param start
 * @param ship
 */
export const startedMessage = (board: Board, start: Point, ship: ShipSpec): string => {
  const fits = treeloomMatrix.getAllPoints(board)
    .filter(p => p.z === 0 && !(p.x === start.x && p.y === start.y))
    .some(p => isValidPlacement(board, start, p, ship.size))
  return fits
    ? `${ship.name}: tap one of the dashed green cells where it should end. Tap the start again to cancel.`
    : `${ship.name}: no room for it to go from here. Tap the start again to choose another start.`
}

/** After the start was tapped again, which cancels it. */
export const cancelledMessage = (ship: ShipSpec): string => `${ship.name}: tap where it starts, then where it ends.`

/** After an end the ship can't have. */
export const invalidMessage = (ship: ShipSpec): string => `That is not a valid place for the ${ship.name}. Tap where it starts, then where it ends.`

/** After a placed ship was tapped, to move or turn it. */
export const pickedUpMessage = (ship: ShipSpec): string => `Picked up your ${ship.name}. Tap where it starts, then where it ends.`

/**
 * A click on a board: during placement, the first click sets where a ship starts and the second where it ends (an
 * invalid second click is refused and the start is forgotten). While the order is being set, a click picks that player.
 * @param tile
 * @param board the board that was clicked
 */
export const placeCell = (tile: Tile, board: Board): void => {
  const session = active(tile)
  if (session.stage === 'ordering') {
    pickPlayer(session, board)
    return
  }
  const player = current(session)
  const point = tile.point
  if (session.stage !== 'placing' || board !== player.board) {
    return
  }
  // A tap on a placed ship (with no start chosen): pick it up to place again, moved or turned (CLOA-23)
  if (!session.start) {
    const lifted = liftShip(player.shipFleet, player.board, point)
    if (lifted) {
      session.pending.unshift(lifted)
      updatePlayerStats(player)
      showPlacing(session)
      setMessage(session, pickedUpMessage(lifted))
      return
    }
  }
  const next = session.pending[0]
  if (!next) {
    return
  }
  if (!session.start) {
    session.start = point
    showStart(session, point, next.size)
    setMessage(session, startedMessage(player.board, point, next))
    return
  }
  const start = session.start
  session.start = null
  showStart(session, null, next.size)
  if (!start) {
    return
  }
  if (start.x === point.x && start.y === point.y) {
    setMessage(session, cancelledMessage(next))
    return
  }
  if (!isValidPlacement(player.board, start, point, next.size)) {
    setMessage(session, invalidMessage(next))
    return
  }
  const ship = placeShip(player.board, next, start, point, true)
  if (ship) {
    player.shipFleet.push(ship)
    session.pending.shift()
    updatePlayerStats(player)
  }
  showPlacing(session)
}

/**
 * Clear the current player's board, then place their whole fleet at random.
 * @param item
 */
export const randomise = (item: DomItem): void => {
  const session = active(item)
  const player = current(session)
  clearBoard(player.board)
  player.shipFleet = generateRandomFleet(defaultShipSpecs, player.board, true)
  session.pending = []
  session.start = null
  updatePlayerStats(player)
  showPlacing(session)
}

/**
 * Clear: take every ship off the current player's board, to place them all again (CLOA-23).
 * @param item
 */
export const clearShips = (item: DomItem): void => {
  const session = active(item)
  const player = current(session)
  clearBoard(player.board)
  showStart(session, null, 0)
  player.shipFleet = []
  session.pending = [...defaultShipSpecs]
  session.start = null
  updatePlayerStats(player)
  showPlacing(session)
}

/**
 * Hide a player's ships again: during placement they are shaded so the player can see them, and in play they must not be.
 * @param player
 */
const hideShips = (player: Player): void => {
  treeloomMatrix.getLayerPoints(player.board, 0).forEach(p => {
    const tile = treeloomMatrix.getDomItemFromPoint(p, player.board) as unknown as DomItem
    if (checkIfShipCell(p, player.board)) {
      // Switch the transition off for this change only, so the shading goes at once rather than fading out
      update(tile, { style: { transition: 'none', backgroundColor: '' } })
      update(tile, { style: { transition: '' } })
    }
  })
}

/**
 * Every human has placed. With several players, the boards are shown again and they choose who goes first. With one
 * human, or robots only, the boards are hidden and everyone is asked to confirm. The ships are cleared while no board
 * is showing, so they cannot be seen fading out.
 * @param session
 */
const showReady = (session: PlacementSession): void => {
  session.humans.forEach(hideShips)
  if (session.humans.length > 1) {
    session.stage = 'choosing'
    showAll(session)
    setStatsShown(session.players, true)
    showOrderPicks(session.players, true)
    setMessage(session, 'All players are ready. Choose who goes first: Random, or set the order by tapping each player\'s name in turn.')
    setButtons(session, { randomShown: true, orderShown: true })
    return
  }
  session.stage = 'ready'
  showOnly(session, null)
  setMessage(session, 'All players are ready. Press Continue to start the round.')
  setButtons(session, { continueShown: true })
}

/**
 * Set the order by tapping the players' names: each tap adds that player to the end of the order.
 * @param item
 */
export const chooseOrder = (item: DomItem): void => {
  const session = active(item)
  session.stage = 'ordering'
  session.order = []
  showAll(session)
  session.players.forEach(p => {
    setOrderBadge(p, '')
    update(p as unknown as DomItem, { 'data-pickable': 'true' })
  })
  showOrderPicks(session.players, true, () => true)
  setMessage(session, 'Tap each player\'s name in turn. The first one you tap goes first.')
  setButtons(session, { orderShown: true })
}

/**
 * Add a clicked board's player to the end of the order, and finish once everyone is in it.
 * @param session
 * @param board
 */
const pickPlayer = (session: PlacementSession, board: Board): void => {
  const player = session.players.find(p => p.board === board)
  if (!player || session.order.includes(player)) {
    return
  }
  session.order.push(player)
  setOrderBadge(player, ordinal(session.order.length))
  showOrderPicks(session.players, true, p => !session.order.includes(p))
  if (session.order.length < session.players.length) {
    setMessage(session, `${session.order.map(p => siFunciona.htmlEscape(p.name)).join(', ')} so far. Tap the next player in turn.`)
    return
  }
  showOrder(session)
}

/**
 * A tap on a player's name while the order is being set: add them to it (the same as clicking their board).
 * @param item
 * @param player
 */
export const pickOrder = (item: DomItem, player: Player): void => {
  const session = active(item)
  if (session.stage === 'ordering') {
    pickPlayer(session, player.board)
  }
}

/**
 * Show the order which has been set, and wait for Continue to start.
 * @param session
 */
const showOrder = (session: PlacementSession): void => {
  session.stage = 'chosen'
  showAll(session)
  session.players.forEach(p => update(p as unknown as DomItem, { 'data-pickable': 'false' }))
  showOrderPicks(session.players, true)
  setMessage(session, `${session.order.map(p => siFunciona.htmlEscape(p.name)).join(', then ')} will take turns, in that order. Press Continue to start.`)
  setButtons(session, { continueShown: true, orderShown: true })
}

/**
 * Random: a short highlight passes over the players, then lands on a full random order.
 * @param item
 */
export const randomOrder = (item: DomItem): void => {
  const session = active(item)
  session.stage = 'shuffling'
  session.players.forEach(p => update(p as unknown as DomItem, { 'data-pickable': 'false' }))
  showOrderPicks(session.players, true)
  setButtons(session, {})
  setMessage(session, 'Choosing at random...')
  const shuffled = shuffle(session.players)
  const steps = 12
  for (let i = 0; i < steps; i++) {
    queueTimeout(item, () => highlightOnly(session, session.players[siFunciona.randomInteger(session.players.length)]), 120)
  }
  queueTimeout(item, () => {
    session.players.forEach(p => update(p as unknown as DomItem, { style: { outline: 'none' } }))
    session.order = shuffled
    session.order.forEach((p, i) => setOrderBadge(p, ordinal(i + 1)))
    showOrder(session)
  }, 120)
}

/**
 * A shuffled copy of the players, in a random order.
 * @param players
 */
const shuffle = (players: Player[]): Player[] => {
  const copy = [...players]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = siFunciona.randomInteger(i + 1)
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

/**
 * Outline one player's panel, and clear the outline from the others.
 * @param session
 * @param chosen
 */
const highlightOnly = (session: PlacementSession, chosen: Player): void => {
  session.players.forEach(p => update(p as unknown as DomItem, { style: { outline: p === chosen ? '3px solid yellow' : 'none' } }))
}

/**
 * Put the boards in turn order, so the page reads in the order play will go in, and turns follow it. The game's tree and
 * the page are both reordered: moving a panel with treeloom would detach it from the page.
 * @param order
 */
const reorderBoards = (order: Player[]): void => {
  const boards = treeloom.getParentsByClass('boards', order[0])[0]
  boards.children = [...order]
  order.forEach(player => boards.element.appendChild(player.element))
}

/**
 * The round starts: every board and its stats are shown in turn order, and the placement panel goes.
 * @param session
 * @param order
 */
const startRound = (session: PlacementSession, order: Player[]): void => {
  const { done, players, panel } = session
  update(panel, { style: { display: 'none' } })
  if (order.length > 1 && order !== players) {
    reorderBoards(order)
  }
  showOrderPicks(players, false)
  players.forEach(p => {
    setOrderBadge(p, '')
    update(p as unknown as DomItem, { style: { display: '', outline: 'none' } })
  })
  setStatsShown(players, true)
  getSession(order[0] as unknown as DomItem).placement = null
  done(order)
  // The panel (and the Done button which had focus) is gone: start keyboard users on a board they can attack
  const target = order.find(p => !p.attacker) ?? order[0]
  ;(target?.board.element as HTMLElement | undefined)?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
}

/**
 * The player is happy with their fleet: the next human places, or, after the last, everyone is asked to confirm.
 * @param item
 */
export const finishTurn = (item: DomItem): void => {
  const session = active(item)
  if (session.pending.length) {
    return
  }
  const finished = current(session)
  readName(session, finished)
  if (session.index + 1 < session.humans.length) {
    session.index++
    showHandoff(session)
    hideShips(finished)
    return
  }
  if (session.humans.length === 1) {
    hideShips(finished)
    startRound(session, session.players)
    return
  }
  showReady(session)
}
