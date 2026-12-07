import treeloom from 'treeloom'
import { connectLobbySocket, createRoom, joinRoom, peekRoom, onBackToLobby, onRoomUpdate, onRoomClosed, disconnectLobbySocket, getSeatId, onReconnect, onSeatTaken, resumeSeat, startGame, storedSeat } from '../network/lobbySocket'
import { enterRemoteGame, leaveRemoteGame } from '../network/remoteGame'
import startMenu from './startMenu'
import { show, update } from './showLobby'
import type { DomItem, DomItemRoot } from 'treeloom/dist/domItem/types'
import type { HintSetting } from './gameOptions'
import type { RoomState } from '../../server/lobbyServer'
import { htmlEscape } from 'si-funciona'
import { track } from '../track'
import { keepAwake } from '../wakeLock'
import { defaultPlayerName, randomLobbyName, randomPlayerName, rememberPlayerName } from './randomNames'

/** The room's own last known state (its code, name, host, and players) - kept up to date by renderRoomState
 * below regardless of whether the waiting room is currently shown, so Play Again (see remotePlayAgainListener.ts)
 * can show it again for everyone once a game ends, without a fresh server round trip to ask for it again. */
let lastRoomState: RoomState | null = null

/** The current room's own last known state, if this connection has ever been in one. */
export const getLastRoomState = (): RoomState | null => lastRoomState

/** The room code a successful peek (see peekAndConfirm) found - remembered so the Join confirm panel's own
 * submit can join it without needing its own room-code field. */
let pendingJoinCode: string | null = null

type RemoteSubPanel = 'remote-choice' | 'remote-host-form' | 'remote-code-entry' | 'remote-join-confirm'

/** Show exactly one of remote-entry's own four sub-panels (see mainMenu.ts), hiding the other three. Its empty name
 * fields are filled first (CLOA-3), so the form can be sent as it is. */
const showSubPanel = (entry: DomItem, which: RemoteSubPanel): void => {
  const panels: RemoteSubPanel[] = ['remote-choice', 'remote-host-form', 'remote-code-entry', 'remote-join-confirm']
  const shown = treeloom.getChildrenByClass(which, entry)[0]
  shown?.element?.querySelectorAll?.('input.random-name').forEach((input: Element) => fillName(input as HTMLInputElement))
  panels.forEach(panel => show(treeloom.getChildrenByClass(panel, entry)[0], panel === which))
}

/** A random name for a name field (mainMenu.ts's nameField): a lobby name, or a player name. */
const randomNameFor = (input: HTMLInputElement): string => input.dataset.kind === 'lobby' ? randomLobbyName() : randomPlayerName()

/** Fill an empty name field: the player's remembered name, or a random one. */
const fillName = (input: HTMLInputElement): void => {
  if (!input.value.trim()) {
    input.value = input.dataset.kind === 'lobby' ? randomLobbyName() : defaultPlayerName()
  }
}

/** The name fields' own controls (CLOA-3): select all on focus, so typing replaces the name; the dice for another
 * random name; × to clear it. Whether the event was one of them. */
const nameFieldControl = (e: Event): boolean => {
  const target = e.target as HTMLElement
  if (e.type === 'focus' && target instanceof HTMLInputElement) {
    target.select()
    return true
  }
  const field = target.dataset?.field
  const input = field ? target.ownerDocument.getElementById(field) as HTMLInputElement | null : null
  if (!input) {
    return false
  }
  if (target.classList.contains('name-dice')) {
    // No focus: on a phone that would open the keyboard for a name the player only wanted to re-roll
    input.value = randomNameFor(input)
  } else if (target.classList.contains('name-clear')) {
    input.value = ''
    input.focus()
  } else {
    return false
  }
  return true
}

/** Look up a room by code (without joining it - see lobbySocket.ts's peekRoom) and move to the Join confirm
 * panel showing whose game it is, or fall back to the code-entry panel with the error shown inline if it could
 * not be found. The code-entry panel (with the code already filled in) shows immediately, before the lookup
 * even resolves, so a direct link lands on something straight away rather than a blank wait. */
const peekAndConfirm = async (entry: DomItem, roomCode: string): Promise<void> => {
  (treeloom.getChildrenByName('remote-code', entry)[0].element as HTMLInputElement).value = roomCode
  update(treeloom.getChildrenByClass('remote-code-status', entry)[0], { innerHTML: 'Looking up room...' })
  showSubPanel(entry, 'remote-code-entry')
  const result = await peekRoom(roomCode)
  if ('error' in result) {
    update(treeloom.getChildrenByClass('remote-code-status', entry)[0], { innerHTML: result.error })
    return
  }
  update(treeloom.getChildrenByClass('remote-code-status', entry)[0], { innerHTML: '' })
  pendingJoinCode = roomCode
  update(treeloom.getChildrenByClass('remote-join-message', entry)[0], { innerHTML: `You are joining ${htmlEscape(result.hostName)}'s ${htmlEscape(result.roomName)}.` })
  showSubPanel(entry, 'remote-join-confirm')
  ;(treeloom.getChildrenByName('remote-join-name', entry)[0].element as HTMLInputElement).focus()
}

/**
 * This page was in this room before it reloaded (a pull-to-refresh, a browser that dropped the tab): take its seat
 * back with the kept token and show the waiting room (a game on, its first push follows and shows it). A seat that's
 * gone falls back to joining the room by its code, as a shared link does.
 * @param menu
 * @param entry
 * @param roomCode
 */
const takeSeatBack = async (menu: DomItem, entry: DomItem, roomCode: string): Promise<void> => {
  update(treeloom.getChildrenByClass('remote-code-status', entry)[0], { innerHTML: 'Taking your seat back...' })
  showSubPanel(entry, 'remote-code-entry')
  const kept = storedSeat(roomCode)
  const answer = kept ? await resumeSeat(kept.seat.token) : { error: 'No seat kept' }
  if ('error' in answer) {
    await peekAndConfirm(entry, roomCode)
    return
  }
  track('online-resume', 'Online: took a seat back after a reload')
  enterWaitingRoom(menu, answer)
}

/** Show the remote entry area in place of the game-type tiles - either the Host/Join choice (no code yet, the
 * Online Multiplayer tile itself), or (a shared join link - see main.ts) straight to the Join confirm panel
 * once that code's own room has been found. */
export const showRemoteEntry = (menu: DomItem, roomCode: string = ''): void => {
  const entry = treeloom.getChildrenByClass('remote-entry', menu)[0]
  show(treeloom.getChildrenByClass('presets', menu)[0], false)
  show(entry, true)
  if (roomCode) {
    // eslint-disable-next-line no-void -- marks this unawaited promise as deliberate (showRemoteEntry is not async)
    void (storedSeat(roomCode) ? takeSeatBack(menu, entry, roomCode) : peekAndConfirm(entry, roomCode))
    return
  }
  pendingJoinCode = null
  showSubPanel(entry, 'remote-choice')
}

/** Replace the waiting room's player list, lobby name, room code and host controls with a freshly-received
 * room state. */
const renderRoomState = (menu: DomItem, state: RoomState): void => {
  lastRoomState = state
  const list = treeloom.getChildrenByClass('waiting-room-players', menu)[0]
  list.children.slice().forEach((child: DomItem) => treeloom.removeChild(list, child))
  state.players.forEach(player => {
    treeloom.renderHtml(treeloom.createDomItem({
      nodeName: 'li',
      attributes: { innerHTML: `${htmlEscape(player.name)}${player.id === state.hostId ? ' (Host)' : ''}${player.connected === false ? ' (reconnecting...)' : ''}` }
    }), list)
  })
  update(treeloom.getChildrenByClass('waiting-room-name', menu)[0], { innerHTML: `Lobby: ${htmlEscape(state.roomName)}` })
  update(treeloom.getChildrenByClass('waiting-room-code', menu)[0], { innerHTML: `Room Code: ${state.roomCode}` })
  show(treeloom.getChildrenByClass('waiting-room-host-controls', menu)[0], state.hostId === getSeatId())
  // Joined while a game is on: say so, rather than a waiting room that looks stuck (the next game includes them)
  update(treeloom.getChildrenByClass('waiting-room-status', menu)[0], {
    innerHTML: state.gameInProgress ? 'A game is in progress. You\'ll join the next one when the host starts it.' : ''
  })
  // Robots only ever fill whatever seats the room's own connected players haven't - this shrinks/grows as
  // players join or leave, so it's kept in sync here rather than set once. The server validates this again
  // either way (see lobbyServer.ts's startGame handler) - this is just so the host isn't offered a number
  // that's already wrong.
  // Limits first, value after - same as showLobby.ts's own humanInput/robotInput: updating an input via
  // treeloom.updateElement re-renders it from the DomItem's own tracked attributes, which would otherwise wipe
  // out whatever the host had actually typed (never reflected back into those attributes) back to its stale
  // default the moment any other player's own join/leave triggers this same render again.
  const robotsInput = treeloom.getChildrenByName('waiting-room-robots', menu)[0]
  const robotsMax = state.maxRobots
  const robotsElement = robotsInput.element as HTMLInputElement
  const currentRobots = parseInt(robotsElement.value) || 0
  update(robotsInput, { max: robotsMax })
  robotsElement.value = String(Math.min(currentRobots, robotsMax))
}

/** Leave whatever room is open and show the game types again, clearing any status message - or, with a
 * message (the room closed on its own), show it on the Host/Join choice panel instead of the tiles. */
const leaveToPresets = (menu: DomItem, message: string = ''): void => {
  disconnectLobbySocket()
  keepAwake(false)
  history.replaceState(null, '', location.pathname)
  pendingJoinCode = null
  show(treeloom.getChildrenByClass('waiting-room', menu)[0], false)
  const entry = treeloom.getChildrenByClass('remote-entry', menu)[0]
  update(treeloom.getChildrenByClass('remote-choice-status', entry)[0], { innerHTML: message })
  show(entry, Boolean(message))
  if (message) {
    showSubPanel(entry, 'remote-choice')
  }
  show(treeloom.getChildrenByClass('presets', menu)[0], !message)
}

/** Once a room is created or joined (or a finished game's Play Again brings everyone back to it - see
 * remotePlayAgainListener.ts), watch it for changes and show the waiting room. Puts the room's own code in
 * the address bar too, so the host (or anyone else) can just copy the current URL to share a join link - see
 * showRemoteEntry, which reads it back out on the receiving end. */
/**
 * Leave the game on screen and show the room's waiting room again: the host ended the game for everyone, or restarted
 * it (the new game's first push then arrives here, as for any game). The same steps as Play Again after a game
 * (remotePlayAgainListener.ts).
 * @param root
 * @param state
 */
/**
 * This page lost its seat for good: it didn't come back in time, the room closed meanwhile, or another tab or device
 * took it. Leave whatever is on screen (the game too) and show why on the Host/Join choice.
 * @param root
 * @param message
 */
const seatLost = (root: DomItem, message: string): void => {
  leaveRemoteGame(root as DomItemRoot)
  const menu = treeloom.getChildrenByClass('main-menu', startMenu(root as DomItemRoot).body)[0]
  leaveToPresets(menu, message)
}

const returnToWaitingRoom = (root: DomItem, state: RoomState): void => {
  leaveRemoteGame(root as DomItemRoot)
  const menu = treeloom.getChildrenByClass('main-menu', startMenu(root as DomItemRoot).body)[0]
  enterWaitingRoom(menu, state)
}

export const enterWaitingRoom = (menu: DomItem, state: RoomState): void => {
  history.replaceState(null, '', `${location.pathname}?room=${state.roomCode}`)
  // A phone that locks drops its socket: stay awake through the waiting room and the game it leads to
  keepAwake(true)
  onRoomUpdate(newState => renderRoomState(menu, newState))
  onRoomClosed(() => leaveToPresets(menu, 'The host left - room closed.'))
  // The connection dropped and came back by itself (a phone waking, a network blip): the seat is asked for again
  // (lobbySocket.ts). Back in the seat, the room's state is shown again (a game's own view is pushed by the server);
  // a seat that's gone sends this page back to the menu with the reason.
  onReconnect(answer => 'error' in answer
    ? seatLost(treeloom.getTopParentItem(menu), `You were away too long and lost your seat. (${answer.error})`)
    : renderRoomState(menu, answer))
  onSeatTaken(() => seatLost(treeloom.getTopParentItem(menu), 'This game was opened in another tab or device.'))
  // The host ended (or restarted) the game from their game menu: back here, ready for the next game's first push
  onBackToLobby(newState => returnToWaitingRoom(treeloom.getTopParentItem(menu), newState))
  // Every player registers this the moment they enter the waiting room, host included - whichever one of them
  // starts the game, everyone (including whoever started it) gets this same first gameUpdate push, so everyone
  // enters the rendered game the same way instead of only the one who clicked Start.
  connectLobbySocket().once('gameUpdate', firstUpdate => enterRemoteGame(treeloom.getTopParentItem(menu), firstUpdate))
  renderRoomState(menu, state)
  // Hides both the game-type tiles and the whole remote-entry area - normally only remote-entry is still
  // showing by this point, but Play Again (see remotePlayAgainListener.ts) re-enters the waiting room straight
  // from a freshly rendered menu, where the tiles are visible by default - showing the waiting room has to hide
  // both regardless of how it got here, not rely on a different step somewhere else having already hidden one.
  show(treeloom.getChildrenByClass('presets', menu)[0], false)
  show(treeloom.getChildrenByClass('remote-entry', menu)[0], false)
  show(treeloom.getChildrenByClass('waiting-room', menu)[0], true)
}

/**
 * The Online Multiplayer tile, its Host/Join choice and forms, and the waiting room it leads to. Room/presence
 * only - actual gameplay over the socket is a separate, later piece.
 * @param e
 * @param target
 */
const remoteListener = async (e: Event, target: DomItem): Promise<void> => {
  if (nameFieldControl(e)) {
    return
  }
  const className = (e.target as HTMLElement).className
  const menu = treeloom.getChildrenByClass('main-menu', treeloom.getTopParentItem(target).body)[0]
  const entry = treeloom.getChildrenByClass('remote-entry', menu)[0]

  if (className.includes('preset-remote')) {
    track('menu-online', 'Menu: online')
    showRemoteEntry(menu)
    return
  }
  if (className.includes('remote-back')) {
    show(entry, false)
    show(treeloom.getChildrenByClass('presets', menu)[0], true)
    return
  }
  if (className.includes('remote-sub-back')) {
    showSubPanel(entry, 'remote-choice')
    return
  }
  if (className.includes('remote-choice-host')) {
    showSubPanel(entry, 'remote-host-form')
    return
  }
  if (className.includes('remote-choice-join')) {
    showSubPanel(entry, 'remote-code-entry')
    return
  }
  if (className.includes('remote-code-submit')) {
    const roomCode = (treeloom.getChildrenByName('remote-code', entry)[0].element as HTMLInputElement).value.trim().toUpperCase()
    if (!roomCode) {
      update(treeloom.getChildrenByClass('remote-code-status', entry)[0], { innerHTML: 'Enter a room code' })
      return
    }
    await peekAndConfirm(entry, roomCode)
    return
  }
  if (className.includes('remote-host-submit')) {
    const roomName = (treeloom.getChildrenByName('remote-room-name', entry)[0].element as HTMLInputElement).value.trim()
    const name = (treeloom.getChildrenByName('remote-host-name', entry)[0].element as HTMLInputElement).value.trim()
    if (!roomName) {
      update(treeloom.getChildrenByClass('remote-host-status', entry)[0], { innerHTML: 'A lobby name is required' })
      return
    }
    if (!name) {
      update(treeloom.getChildrenByClass('remote-host-status', entry)[0], { innerHTML: 'Enter your name first' })
      return
    }
    const result = await createRoom(name, roomName)
    if ('error' in result) {
      update(treeloom.getChildrenByClass('remote-host-status', entry)[0], { innerHTML: result.error })
      return
    }
    rememberPlayerName(name)
    track('online-host', 'Online: room created')
    enterWaitingRoom(menu, result)
    return
  }
  if (className.includes('remote-join-submit')) {
    const name = (treeloom.getChildrenByName('remote-join-name', entry)[0].element as HTMLInputElement).value.trim()
    if (!name) {
      update(treeloom.getChildrenByClass('remote-join-status', entry)[0], { innerHTML: 'Enter your name first' })
      return
    }
    if (!pendingJoinCode) {
      return
    }
    const result = await joinRoom(pendingJoinCode, name)
    if ('error' in result) {
      update(treeloom.getChildrenByClass('remote-join-status', entry)[0], { innerHTML: result.error })
      return
    }
    pendingJoinCode = null
    rememberPlayerName(name)
    track('online-join', 'Online: joined a room')
    enterWaitingRoom(menu, result)
    return
  }
  if (className.includes('waiting-room-leave')) {
    leaveToPresets(menu)
    return
  }
  if (className.includes('waiting-room-start')) {
    const waitingRoom = treeloom.getChildrenByClass('waiting-room', menu)[0]
    const hints = (treeloom.getChildrenByName('waiting-room-hints', waitingRoom)[0].element as HTMLSelectElement).value as HintSetting
    const robots = parseInt((treeloom.getChildrenByName('waiting-room-robots', waitingRoom)[0].element as HTMLInputElement).value) || 0
    const ack = await startGame(hints, robots)
    if ('error' in ack) {
      update(treeloom.getChildrenByClass('waiting-room-status', waitingRoom)[0], { innerHTML: ack.error })
      return
    }
    // The host's choices; every page counts the game itself (remoteGame.ts)
    const players = getLastRoomState()?.players?.length
    track(players === undefined ? `players-online-${robots}r` : `players-online-${players}h-${robots}r`, `online: host started with ${robots} robot(s)`)
    track(`hints-online-${hints}`, `online: hints ${hints}`)
  }
}

export default remoteListener
