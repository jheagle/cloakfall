import { io, Socket } from 'socket.io-client'
import type { ForwardedEvent } from 'treeloom/dist/events/types'
import type { HintSetting, HouseRules } from '../setup/gameOptions'
import type { RoomSettings } from '../setup/gameChoices'
import type { RoomState, SeatPass } from '../../server/lobbyServer'

/** The lobby server's port (server/lobbyServer.ts). */
export const LOBBY_PORT = 3002

/** The meta tag a page can name its lobby with: <meta name="cloakfall-lobby" content="https://lobby.example.com">. */
export const LOBBY_META_NAME = 'cloakfall-lobby'

/**
 * The lobby URL a page names in its cloakfall-lobby meta tag, or null when it names none (no tag, no document).
 * @param doc The page's document: the global one by default, null when there is none.
 */
export const configuredLobbyUrl = (doc: Pick<Document, 'querySelector'> | null = globalThis.document ?? null): string | null =>
  doc?.querySelector(`meta[name="${LOBBY_META_NAME}"]`)?.getAttribute('content') ?? null

/**
 * The lobby server's URL. A page that names its lobby with a cloakfall-lobby meta tag (the website's copy of the game,
 * against the hosted lobby) uses that tag's origin, when it is an http: or https: URL; anything else in the tag is ignored. Without
 * one, it is port 3002 on the host the page was loaded from, so a phone that opened the game from the laptop's LAN
 * address (http://192.168.x.y:8080) reaches the laptop's lobby (npm run serve:lobby), not itself. Outside a page (Node,
 * tests), or for a page opened from a file, it is localhost.
 * @param location The page's location: the global one by default, null when there is none.
 * @param configured The lobby URL the page names: its meta tag's by default, null for none.
 */
export const lobbyUrl = (
  location: Pick<Location, 'protocol' | 'hostname'> | null = globalThis.location ?? null,
  configured: string | null = configuredLobbyUrl()
): string => {
  if (configured) {
    try {
      const url = new URL(configured)
      // Only the origin: socket.io would take any path as a namespace (and quietly connect to the wrong one).
      if (/^https?:$/.test(url.protocol)) {
        return url.origin
      }
    } catch {
      // Not a URL: fall back to the page's own host
    }
  }
  return location && /^https?:$/.test(location.protocol) && location.hostname
    ? `${location.protocol}//${location.hostname}:${LOBBY_PORT}`
    : `http://localhost:${LOBBY_PORT}`
}

let socket: Socket | null = null

/** This page's seat in its room (CLOA-16): its id (how the room's state names this player) and the token that takes it
 * back after the connection drops. */
let seat: SeatPass | null = null

/** Where the seat is kept so a reloaded page can take it back: sessionStorage, which survives a reload (or a phone
 * bringing a discarded tab back) but not closing the tab, so a closed tab is a player who left (the seat is freed once
 * seatGraceMs runs out). Never sent anywhere but to the lobby, and only by resumeSeat. */
export const SEAT_STORAGE_KEY = 'cloakfall-seat'

/** A seat kept in storage: the room it is in, and its pass. */
export interface StoredSeat {
  roomCode: string
  seat: SeatPass
}

const storage = (): Storage | null => {
  try {
    return globalThis.sessionStorage ?? null
  } catch {
    // Storage can be blocked (privacy settings); reconnecting then only works while the page stays open
    return null
  }
}

/** The seat a page kept for this room, if any (a reload takes it back: see resumeSeat). */
export const storedSeat = (roomCode: string): StoredSeat | null => {
  try {
    const kept = JSON.parse(storage()?.getItem(SEAT_STORAGE_KEY) ?? 'null') as StoredSeat | null
    return kept && kept.roomCode === roomCode && typeof kept.seat?.token === 'string' ? kept : null
  } catch {
    return null
  }
}

/** Remember the seat a room answer gave this page (create, join, resume), or forget it (null). */
const keepSeat = (roomCode: string | null, pass: SeatPass | null): void => {
  seat = pass
  try {
    if (roomCode && pass) {
      storage()?.setItem(SEAT_STORAGE_KEY, JSON.stringify({ roomCode, seat: pass }))
    } else {
      storage()?.removeItem(SEAT_STORAGE_KEY)
    }
  } catch {
    // Storage full or blocked: the seat is still held in memory
  }
}

/** This page's seat id in its room, once it has one: compare with RoomState's hostId to tell whether this page hosts. */
export const getSeatId = (): string | undefined => seat?.id

/** What happens after the connection came back on its own and the seat was asked for again (see watchReconnects). */
let afterReconnect: (answer: RoomState | { error: string }) => void = () => {}

/** Be told when the dropped connection came back and the seat was taken back (the room's state) or is gone (an error:
 * it waited too long, or the room closed). Replaces any previous listener. */
export const onReconnect = (callback: (answer: RoomState | { error: string }) => void): void => {
  afterReconnect = callback
}

/**
 * Take the seat back each time the connection comes back by itself (socket.io reconnects after a network blip or a
 * phone waking up, with a new socket id). The first connect is skipped: nothing was lost yet.
 * @param connection
 */
const watchReconnects = (connection: Socket): void => {
  let connectedBefore = false
  connection.on('connect', () => {
    if (connectedBefore && seat) {
      // eslint-disable-next-line no-void -- answered through afterReconnect
      void resumeSeat(seat.token).then(answer => afterReconnect(answer))
    }
    connectedBefore = true
  })
}

/**
 * The lobby socket, connecting on first use. A test can connect it to its own ephemeral server before triggering any
 * UI action, by calling this directly with that server's URL - the UI's own calls below then reuse that connection.
 * @param url
 */
export const connectLobbySocket = (url: string = lobbyUrl()): Socket => {
  if (!socket) {
    socket = io(url)
    watchReconnects(socket)
  }
  return socket
}

/** What a lobby call resolves with when the server never answers (not running, unreachable, or too slow). Shown as
 * HTML: it links to the status page (status.html, next to the game), which checks the server itself, in a new tab so
 * the game's own screen is kept. */
export const UNREACHABLE_ERROR = 'Can\'t reach the game server. <a href="status.html" target="_blank" rel="noopener">Check the server status</a>, then try again.'

let requestTimeoutMs = 8000

/**
 * How long a lobby call waits for the server's answer before giving up with UNREACHABLE_ERROR (default 8 seconds).
 * Tests shorten it.
 * @param ms
 */
export const setLobbyTimeout = (ms: number): void => {
  requestTimeoutMs = ms
}

/**
 * Send a lobby call and resolve with the server's answer, or with `{ error: UNREACHABLE_ERROR }` if none arrives in
 * time. Without the timeout, socket.io buffers the call while it keeps trying to connect, so an unreachable lobby left
 * the screen on "Looking up room..." forever. A call that timed out is dropped from socket.io's buffer, so it is not
 * sent later if the connection comes back.
 * @param event
 * @param payload
 */
const request = <T>(event: string, payload: object): Promise<T | { error: string }> =>
  new Promise(resolve => {
    connectLobbySocket().timeout(requestTimeoutMs).emit(event, payload, (timedOut: Error | null, answer: T) =>
      resolve(timedOut ? { error: UNREACHABLE_ERROR } : answer))
  })

/** Leave the room on purpose (its seat is freed at once, not kept for a comeback), close the lobby socket and forget
 * it and the seat, so the next connectLobbySocket call starts fresh. */
export const disconnectLobbySocket = (): void => {
  if (seat && socket?.connected) {
    socket.emit('leaveRoom', {})
  }
  keepSeat(null, null)
  socket?.close()
  socket = null
}

/** The answer to a call that seats this page (create, join, resume): its seat is kept, and the room's state passed on
 * without it. */
const seated = (answer: (RoomState & { seat?: SeatPass }) | { error: string }): RoomState | { error: string } => {
  if ('error' in answer) {
    return answer
  }
  const { seat: pass, ...state } = answer
  if (pass) {
    keepSeat(state.roomCode, pass)
  }
  return state
}

/** Take a seat back with its token (after a reload, or the connection dropping): the room's state, with `playing`
 * true when its game is on (its first push follows), or an error when the seat is gone. */
export const resumeSeat = async (token: string): Promise<(RoomState & { playing?: boolean }) | { error: string }> => {
  const answer = await request<RoomState & { seat: SeatPass, playing: boolean }>('resumeSeat', { token })
  if ('error' in answer && answer.error !== UNREACHABLE_ERROR) {
    keepSeat(null, null)
  }
  return seated(answer)
}

/** Be told if this seat was taken by another tab or device (it resumed with the same token); this connection is
 * closed by the server. Replaces any previous listener. */
export const onSeatTaken = (callback: () => void): void => {
  connectLobbySocket().off('seatTaken').on('seatTaken', () => {
    keepSeat(null, null)
    callback()
  })
}

/** Create a room as its host, resolving with the room's state once the server acknowledges it, or an error. */
export const createRoom = async (name: string, roomName: string): Promise<RoomState | { error: string }> =>
  seated(await request('createRoom', { name, roomName }))

/** Look up a room's own lobby name and host's name by its code, without joining it - lets a joiner see whose
 * game it is before they commit their own name (see mainMenu.ts's remote-join-confirm). */
export const peekRoom = (roomCode: string): Promise<{ roomName: string, hostName: string } | { error: string }> =>
  request('peekRoom', { roomCode })

/** Join an existing room by its code, resolving with the room's state, or an error if it could not be joined. */
export const joinRoom = async (roomCode: string, name: string): Promise<RoomState | { error: string }> =>
  seated(await request('joinRoom', { roomCode, name }))

/** Be told whenever the room's state changes (a player joins or leaves). Replaces any previous listener rather
 * than adding another - Play Again (see remotePlayAgainListener.ts) re-enters the same waiting room, which
 * would otherwise register a fresh listener each time, piling up duplicate renders on every room update. */
export const onRoomUpdate = (callback: (state: RoomState) => void): void => {
  connectLobbySocket().off('roomUpdate').on('roomUpdate', callback)
}

/** Be told if the host leaves, closing the room for everyone still in it. Replaces any previous listener, for
 * the same reason as onRoomUpdate above. */
export const onRoomClosed = (callback: () => void): void => {
  connectLobbySocket().off('roomClosed').on('roomClosed', callback)
}

/** The host's settings in the waiting room, for the guests to see. Nothing waits for the answer: starting the game sends
 * them again. */
export const sendRoomSettings = (settings: RoomSettings): void => {
  connectLobbySocket().emit('roomSettings', settings)
}

/** The host starts the game: every connected player becomes a human player, in the room's own join order, and
 * `robots` (if any) fill whatever seats are still empty - the server validates this against the room's actual
 * remaining capacity. */
export const startGame = (hints: HintSetting, robots: number = 0, rules: Partial<HouseRules> = {}): Promise<{ started: true } | { error: string }> =>
  request('startGame', { hints, robots, ...rules })

/** Be told whenever the game's state changes - the redacted view of the whole screen, for this connection alone.
 * Replaces any previous listener rather than adding another - a rematch (see remotePlayAgainListener.ts,
 * server/lobbyServer.ts's relaxed startGame guard) re-enters a second real game on the same connection, which
 * would otherwise leave the first game's own render loop listening alongside the new one, forever. */
export const onGameUpdate = (callback: (redactedBody: object) => void): void => {
  connectLobbySocket().off('gameUpdate').on('gameUpdate', callback)
}

/** Stop listening for game updates (leaving a game), without connecting a socket that isn't there. A stopped game's
 * late push must never be drawn over whatever comes next (the waiting room, the menu). */
export const offGameUpdate = (): void => {
  socket?.off('gameUpdate')
}

/** The host's game menu, mid-game: end the game for everyone and go back to the waiting room ('lobby'), or start
 * a new one with the same settings ('restart'). See server/lobbyServer.ts's hostGameAction. */
export const hostGameAction = (action: 'restart' | 'lobby'): Promise<{ ok: true } | { error: string }> =>
  request('hostGameAction', { action })

/** Be told when the host has ended the game and everyone goes back to the waiting room (with the room's state).
 * Replaces any previous listener. */
export const onBackToLobby = (callback: (state: RoomState) => void): void => {
  connectLobbySocket().off('backToLobby').on('backToLobby', callback)
}

/** Forward a user interaction to the server instead of running its listener locally - see setForwardEvents. */
export const sendGameAction = (envelope: ForwardedEvent): void => {
  connectLobbySocket().emit('gameAction', envelope)
}
