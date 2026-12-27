import './installPseudoDom'
import { randomBytes } from 'crypto'
import { createServer } from 'http'
import treeloom from 'treeloom'
import { Server, Socket } from 'socket.io'
import { startRoomGame, watchRoomGame } from './gameplay'
import { forTransport } from './transport'
import { cleanGameAction, cleanName, cleanRoomSettings, isRecord, MAX_LOBBY_NAME, MAX_PLAYER_NAME } from './validate'
import { clientAddress, createFailureCounter, createRateLimiter, DEFAULT_LIMITS, settingsFromEnv } from './limits'
import { version } from '../src/version'
import { isHostOnlyStage, isRemoteSessionActive, remotePlacementStage } from '../src/setup/remotePlacement'
import { PLAYER_CONTROLS_CLASS } from '../src/components/pieces/playerStats'
import type { IncomingMessage, Server as HttpServer, ServerResponse } from 'http'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { ForwardedEvent } from 'treeloom/dist/events/types'
import { NO_HOUSE_RULES } from '../src/setup/gameOptions'
import { uniqueName } from '../src/setup/randomNames'
import type { HintSetting, HouseRules } from '../src/setup/gameOptions'
import type { RoomSettings } from '../src/setup/gameChoices'
import type { RoomGame } from './gameplay'
import type { LobbyLimits } from './limits'
import { createUsageLog, minutesSince } from './usage'
import type { UsageTotals } from './usage'

/** The fewest players a game can start with - nobody to attack otherwise. */
const MIN_PLAYERS_TO_START = 2

/** Whether a room's game has actually ended - the same condition updateScore.ts already uses to decide that
 * itself, re-checked here so a finished room's own startGame event can double as "play again" (see the
 * startGame handler below) without needing a separate, dedicated rematch event. */
export const isRoomGameOver = (game: RoomGame): boolean => game.players.filter(player => player.status > 0).length < 2

/** Up to four players in a room, the same limit as a local multiplayer game - robots fill whatever seats are
 * left under this same cap (see the startGame handler below and roomState's own maxRobots field), they never
 * grow it. */
const MAX_PLAYERS = 4

/** Room codes avoid 0/O and 1/I, which are easy to misread when read aloud or typed from a screen. */
const ROOM_CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'

/** One player in a room, as sent to clients: their seat's id (not a socket id: it stays the same when they reconnect),
 * their name, and whether they are connected right now (false while their seat waits for them to come back). */
export interface RoomPlayer {
  id: string
  name: string
  connected: boolean
}

/** Who a player is to the server, sent only to that player: their seat's id, and the token that takes the seat back
 * after a reload or a dropped connection (resumeSeat). The token is a secret: never in a RoomState. */
export interface SeatPass {
  id: string
  token: string
}

/** A room's state, as sent to clients: its code, its own host-chosen name, who is hosting, who has joined, and
 * the most robot seats that could be filled right now (MAX_PLAYERS minus how many have actually joined) - sent
 * over the wire rather than the client importing MAX_PLAYERS directly, since this is a server-only module
 * (Node http/socket.io, pseudo-dom's own install) that cannot be bundled for the browser. */
export interface RoomState {
  roomCode: string
  roomName: string
  hostId: string
  players: RoomPlayer[]
  maxRobots: number
  /** A game is on: a player who joins now waits in the waiting room and is in the next one (a restart, or Play Again). */
  gameInProgress: boolean
  /** What the host has chosen for the next game, once they sent it. */
  settings?: RoomSettings
}

/** A seat's connection: its token, the socket holding it now (null while its player is away), and the timer that
 * frees it if they don't come back. */
interface Seat {
  token: string
  socketId: string | null
  graceTimer?: NodeJS.Timeout
}

interface Room {
  roomName: string
  /** The host's seat id. */
  hostId: string
  /** Seat id -> name, in join order (the order players are built in). */
  players: Map<string, string>
  seats: Map<string, Seat>
  game?: RoomGame
  broadcastGame?: () => void
  /** What the host has chosen for the next game, or started the last one with. */
  settings?: RoomSettings
  /** What the host last started a game with, so a restart (hostGameAction) can start the same again. */
  lastStart?: { hints: HintSetting, robots: number, rules: HouseRules }
  /** When anyone in the room last sent anything, or its game last pushed an update (Date.now()). */
  lastActivity: number
  /** For the usage log (usage.ts): when the room opened, how many games it started, and the current game's start,
   * robots and whether its end was already logged. */
  createdAt: number
  gamesPlayed: number
  gameStartedAt?: number
  gameRobots?: number
  gameLogged?: boolean
}

/**
 * A room code not already in use. Collisions are vanishingly unlikely (36^4 codes, a handful of rooms at a time),
 * but checked for anyway rather than assumed away.
 * @param rooms
 */
const generateRoomCode = (rooms: Map<string, Room>): string => {
  let code: string
  do {
    code = Array.from({ length: 4 }, () => ROOM_CODE_CHARS[Math.floor(Math.random() * ROOM_CODE_CHARS.length)]).join('')
  } while (rooms.has(code))
  return code
}

/**
 * The state of a room, in the shape sent to clients.
 * @param rooms
 * @param roomCode
 */
const roomState = (rooms: Map<string, Room>, roomCode: string): RoomState => {
  const room = rooms.get(roomCode) as Room
  const maxRobots = Math.max(0, MAX_PLAYERS - room.players.size)
  return {
    roomCode,
    roomName: room.roomName,
    hostId: room.hostId,
    players: [...room.players].map(([id, name]) => ({ id, name, connected: room.seats.get(id)?.socketId != null })),
    maxRobots,
    gameInProgress: Boolean(room.game && !isRoomGameOver(room.game)),
    // Someone may have joined since, and taken a robot's seat
    ...(room.settings ? { settings: { ...room.settings, robots: Math.min(room.settings.robots, maxRobots) } } : {})
  }
}

/** A random id or token: 18 bytes (144 bits) as URL-safe text, far too many to guess. */
const randomKey = (): string => randomBytes(18).toString('base64url')

/** The socket.io room a seat's pushes go to: whichever socket holds the seat now. */
const seatChannel = (seatId: string): string => `seat:${seatId}`

/** What GET /status answers: whether the lobby is up, since when, and how busy it is (counts only: no names or room
 * codes, since anyone can read it). The status page (status.html) shows it to players. */
export interface LobbyStatus {
  service: 'cloakfall-lobby'
  status: 'up'
  version: string
  startedAt: string
  uptimeSeconds: number
  rooms: number
  games: number
  players: number
  /** Counts since the server started (usage.ts). */
  totals: UsageTotals
}

/**
 * The plain HTTP side of the lobby (socket.io handles its own /socket.io/ path before this runs): GET /status answers
 * with LobbyStatus, readable from any page (it holds nothing private); anything else is a 404.
 * @param status
 */
const httpHandler = (status: () => LobbyStatus) => (request: IncomingMessage, response: ServerResponse): void => {
  const path = (request.url ?? '').split('?')[0]
  if (path === '/status' && (request.method === 'GET' || request.method === 'HEAD')) {
    response.writeHead(200, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*'
    })
    response.end(request.method === 'HEAD' ? undefined : JSON.stringify(status()))
    return
  }
  response.writeHead(404, { 'Content-Type': 'text/plain' })
  response.end('Not found')
}

/** How a lobby event answers its sender (socket.io's acknowledgement callback). */
type Ack = (answer: object) => void

/**
 * Listen for a client event without trusting what arrives: a payload that isn't an object is treated as an empty
 * one, a missing acknowledgement callback becomes a no-op, and anything the handler throws is logged and answered
 * with an error. Without this, one hand-built message (no callback, a null payload, a number where a name goes)
 * threw out of the handler and ended the whole Node process, for every room.
 * @param socket
 * @param event
 * @param handler
 */
const on = (socket: Socket, event: string, handler: (payload: Record<string, unknown>, ack: Ack) => void): void => {
  socket.on(event, (payload: unknown, ack: unknown) => {
    const reply: Ack = typeof ack === 'function' ? ack as Ack : () => {}
    try {
      handler(isRecord(payload) ? payload : {}, reply)
    } catch (error) {
      console.error(`cloakfall lobby: ${event} failed: ${(error as Error)?.message ?? error}`)
      reply({ error: 'Something went wrong, please try again' })
    }
  })
}

/** The answer for a name that is missing or too long. */
const NAME_ERRORS = ['A name is required', `Names can be up to ${MAX_PLAYER_NAME} characters`] as const

/** How often idle rooms and old failed lookups are cleared out (ms), or every roomIdleMs if that is shorter. */
const SWEEP_INTERVAL_MS = 60 * 1000

/** What a lobby server can be started with; everything has a default. */
export interface LobbyOptions {
  /** Changes to DEFAULT_LIMITS (see limits.ts). */
  limits?: Partial<LobbyLimits>
  /** Page origins allowed to connect (e.g. https://joshuaheagle.com); empty or missing allows any. A connection
   * that says no origin at all (not a browser) is allowed either way: this stops other sites from using the lobby
   * from their pages, it isn't authentication. */
  origins?: string[]
  /** Where the usage log's lines go (usage.ts); the server's own runner passes console.log. None: nothing written. */
  usageLog?: (line: string) => void
}

/**
 * The remote lobby: players create or join a room by a short code, and see who else is in it as they join or
 * leave. This is hosting, joining and presence only - nothing about actual gameplay is wired up here.
 *
 * Players are known by their seat, not their connection (CLOA-16): a reload, a phone locking or a network blip keeps
 * the seat for seatGraceMs, and the seat's token takes it back (resumeSeat). If the host's seat is freed (they leave,
 * or don't come back in time), the room closes for everyone rather than picking a new host.
 *
 * Limits (limits.ts, hardening H3/H4/H5): connections per network address, messages per connection (a token
 * bucket; a connection that keeps going after being refused is closed), the largest message, rooms open at once,
 * one room per connection, failed room-code lookups per address (so codes can't be scanned), and idle rooms closed.
 * @param options
 */
export const createLobbyServer = (options: LobbyOptions = {}): HttpServer => {
  const limits: LobbyLimits = { ...DEFAULT_LIMITS, ...options.limits }
  const origins = options.origins ?? []
  const startedAt = new Date()
  const rooms = new Map<string, Room>()
  /** Seat token -> where its seat is. */
  const seatsByToken = new Map<string, { roomCode: string, seatId: string }>()
  const connectionsByAddress = new Map<string, number>()
  const failedLookups = createFailureCounter(limits.maxFailedLookups, limits.failedLookupWindowMs)
  const usage = createUsageLog(options.usageLog)
  const httpServer: HttpServer = createServer(httpHandler(() => ({
    service: 'cloakfall-lobby',
    status: 'up',
    version,
    startedAt: startedAt.toISOString(),
    uptimeSeconds: Math.floor((Date.now() - startedAt.getTime()) / 1000),
    rooms: rooms.size,
    games: [...rooms.values()].filter(room => room.game && !isRoomGameOver(room.game)).length,
    players: io.engine.clientsCount,
    totals: usage.totals()
  })))
  const io: Server = new Server(httpServer, {
    maxHttpBufferSize: limits.maxMessageBytes,
    cors: { origin: origins.length ? origins : '*' },
    // CORS alone only covers the polling transport: browsers don't apply it to WebSockets, so check the Origin
    // header on every handshake too.
    allowRequest: (request, callback) => {
      const origin = request.headers.origin
      callback(null, !origins.length || origin === undefined || origins.includes(origin))
    }
  })

  /**
   * Close a room for everyone in it: stop its game (so no timer keeps playing it) and forget it.
   * @param roomCode
   */
  /**
   * Log a room's current game as stopped before its end (a restart, back to the lobby, the room closing), once.
   * A finished game was already logged as finished.
   * @param room
   * @param reason
   */
  const logGameStopped = (room: Room, reason: 'restart' | 'lobby' | 'host-left' | 'idle'): void => {
    if (!room.game || room.gameLogged || isRoomGameOver(room.game)) {
      return
    }
    room.gameLogged = true
    usage.record('game-stopped', {
      reason,
      humans: room.game.playerBySeat.size,
      robots: room.gameRobots ?? 0,
      minutes: minutesSince(room.gameStartedAt ?? Date.now(), Date.now())
    })
  }

  /**
   * Start a game in a room (startGame, and a host's restart): its players become the human players, in join order,
   * and `robots` fill seats. Its pushes go to each player's own socket, and only while it is still the room's game:
   * a game that was stopped (closed room, host's restart or return to lobby) never pushes again, even if a step it had
   * already queued finishes after.
   * @param room
   * @param hints
   * @param robots
   * @param rules
   * @param restart
   */
  const beginGame = (room: Room, hints: HintSetting, robots: number, rules: HouseRules, restart: boolean = false): void => {
    room.lastStart = { hints, robots, rules }
    room.gameStartedAt = Date.now()
    room.gameRobots = robots
    room.gameLogged = false
    room.gamesPlayed += 1
    usage.record('game-started', { humans: room.players.size, robots, hints, ...rules, restart })
    // room.broadcastGame does not exist yet at this exact line - startRoomGame's own placement timer will not
    // fire for a good two minutes, long after the next line assigns it, so the closure below still reads
    // the real function by the time it's ever actually called.
    const game = startRoomGame([...room.players.entries()], hints, () => room.broadcastGame?.(), robots, rules)
    room.game = game
    room.broadcastGame = watchRoomGame(game, (seatId, redactedBody) => {
      if (room.game !== game) {
        return
      }
      if (!room.gameLogged && isRoomGameOver(game)) {
        room.gameLogged = true
        usage.record('game-finished', {
          humans: game.playerBySeat.size,
          robots: room.gameRobots ?? 0,
          minutes: minutesSince(room.gameStartedAt ?? Date.now(), Date.now()),
          turns: game.players.reduce((turns, player) => turns + (player.turnCnt || 0), 0)
        })
      }
      room.lastActivity = Date.now()
      io.to(seatChannel(seatId)).emit('gameUpdate', withServerNow(forTransport(redactedBody)))
    })
  }

  /**
   * Stamp a push with the server's clock, so a page can count down by the time left rather than its own clock
   * (CLOA-19: a device clock off by N s showed N s too many or too few). See remoteGame.ts's deadlineOf.
   */
  function withServerNow (body: object): object {
    const stamped = body as { attributes?: Record<string, unknown> }
    stamped.attributes = { ...stamped.attributes, 'data-server-now': String(Date.now()) }
    return stamped
  }

  const closeRoom = (roomCode: string, reason: 'host-left' | 'idle'): void => {
    const room = rooms.get(roomCode)
    if (!room) {
      return
    }
    logGameStopped(room, reason)
    room.seats.forEach(seat => {
      clearTimeout(seat.graceTimer)
      seatsByToken.delete(seat.token)
    })
    usage.record('room-closed', { reason, players: room.players.size, games: room.gamesPlayed, minutes: minutesSince(room.createdAt, Date.now()) })
    room.game?.stop()
    room.broadcastGame = undefined
    rooms.delete(roomCode)
    io.to(roomCode).emit('roomClosed')
    io.in(roomCode).socketsLeave(roomCode)
  }

  /**
   * Free a seat for good: its player left, or didn't come back in time. The host's seat closes the room (no new host
   * is picked); anyone else's leaves the room, and the others are told. A started game keeps their player (their turns
   * are played by the turn timer), as before.
   * @param roomCode
   * @param seatId
   */
  const freeSeat = (roomCode: string, seatId: string): void => {
    const room = rooms.get(roomCode)
    const seat = room?.seats.get(seatId)
    if (!room || !seat) {
      return
    }
    if (seatId === room.hostId) {
      closeRoom(roomCode, 'host-left')
      return
    }
    clearTimeout(seat.graceTimer)
    seatsByToken.delete(seat.token)
    room.seats.delete(seatId)
    room.players.delete(seatId)
    usage.record('player-left', { during: room.game && !isRoomGameOver(room.game) ? 'game' : 'waiting', players: room.players.size })
    io.to(roomCode).emit('roomUpdate', roomState(rooms, roomCode))
  }

  const sweep = setInterval(() => {
    const idleSince = Date.now() - limits.roomIdleMs
    rooms.forEach((room, roomCode) => {
      if (room.lastActivity < idleSince) {
        closeRoom(roomCode, 'idle')
      }
    })
    failedLookups.sweep()
  }, Math.min(SWEEP_INTERVAL_MS, limits.roomIdleMs))
  // unref so the sweep never keeps the process (or a test) alive on its own; optional for jsdom test runs.
  ;(sweep as { unref?: () => void }).unref?.()
  httpServer.on('close', () => clearInterval(sweep))

  // Connections per network address, counted from the handshake to the disconnect.
  io.use((socket, next) => {
    const address = clientAddress(socket, limits.trustProxy)
    const count = connectionsByAddress.get(address) ?? 0
    if (count >= limits.maxConnectionsPerAddress) {
      next(new Error('Too many connections from your network, please close some tabs and try again'))
      return
    }
    connectionsByAddress.set(address, count + 1)
    socket.data.address = address
    socket.on('disconnect', () => {
      const left = (connectionsByAddress.get(address) ?? 1) - 1
      if (left > 0) {
        connectionsByAddress.set(address, left)
      } else {
        connectionsByAddress.delete(address)
      }
    })
    next()
  })

  io.on('connection', (socket: Socket) => {
    let currentRoom: string | null = null
    /** This connection's seat in currentRoom. */
    let mySeat: string | null = null
    const address: string = socket.data.address
    const inRoom = (): boolean => currentRoom !== null && rooms.has(currentRoom)

    // Messages per connection: one that comes too fast is answered with an error (if it asked for an answer) and
    // dropped, and a connection that keeps going after many refusals is closed.
    const bucket = createRateLimiter(limits.messagesPerSecond, limits.messageBurst)
    let refused = 0
    socket.use((packet, next) => {
      if (bucket.take()) {
        const room = currentRoom ? rooms.get(currentRoom) : undefined
        if (room) {
          room.lastActivity = Date.now()
        }
        next()
        return
      }
      refused += 1
      const ack = packet[packet.length - 1]
      if (typeof ack === 'function') {
        ack({ error: 'Too many messages, please slow down' })
      }
      if (refused >= limits.maxRefusedMessages) {
        socket.disconnect(true)
      }
    })

    /**
     * Whether this address has failed too many room-code lookups lately; answers the caller if so. Checked before
     * looking the code up at all, so a blocked scanner learns nothing, not even from a real code.
     * @param ack
     */
    /**
     * Sit this connection in a seat: it joins the room's channel and the seat's own (where its game pushes go).
     * @param roomCode
     * @param seatId
     */
    const takeSeat = (roomCode: string, seatId: string): void => {
      const seat = rooms.get(roomCode)?.seats.get(seatId) as Seat
      clearTimeout(seat.graceTimer)
      seat.graceTimer = undefined
      seat.socketId = socket.id
      currentRoom = roomCode
      mySeat = seatId
      socket.join(roomCode)
      socket.join(seatChannel(seatId))
    }

    /**
     * A new seat in a room, for this connection: the seat's pass goes back to this player alone.
     * @param room
     * @param roomCode
     * @param name
     */
    const newSeat = (room: Room, roomCode: string, name: string): SeatPass => {
      const pass = { id: randomKey(), token: randomKey() }
      room.players.set(pass.id, uniqueName(name, [...room.players.values()], MAX_PLAYER_NAME))
      room.seats.set(pass.id, { token: pass.token, socketId: null })
      seatsByToken.set(pass.token, { roomCode, seatId: pass.id })
      takeSeat(roomCode, pass.id)
      return pass
    }

    const lookupsBlocked = (ack: Ack): boolean => {
      if (!failedLookups.blocked(address)) {
        return false
      }
      ack({ error: 'Too many tries with codes that don\'t exist, please wait a few minutes' })
      return true
    }

    on(socket, 'createRoom', (payload, ack) => {
      const name = cleanName(payload.name, MAX_PLAYER_NAME, ...NAME_ERRORS)
      if ('error' in name) {
        ack(name)
        return
      }
      const roomName = cleanName(payload.roomName, MAX_LOBBY_NAME, 'A lobby name is required', `Lobby names can be up to ${MAX_LOBBY_NAME} characters`)
      if ('error' in roomName) {
        ack(roomName)
        return
      }
      if (inRoom()) {
        ack({ error: 'Already in a room' })
        return
      }
      if (rooms.size >= limits.maxRooms) {
        ack({ error: 'The lobby is full right now, please try again in a few minutes' })
        return
      }
      const roomCode = generateRoomCode(rooms)
      const room: Room = { roomName: roomName.name, hostId: '', players: new Map(), seats: new Map(), lastActivity: Date.now(), createdAt: Date.now(), gamesPlayed: 0 }
      rooms.set(roomCode, room)
      const seat = newSeat(room, roomCode, name.name)
      room.hostId = seat.id
      usage.record('room-created', {})
      ack({ ...roomState(rooms, roomCode), seat })
    })

    // A read-only lookup, callable before the caller has even entered their own name or joined anything - lets
    // a joiner see whose lobby it is (see mainMenu.ts's remote-join-confirm) before they commit to anything.
    on(socket, 'peekRoom', ({ roomCode }, ack) => {
      if (lookupsBlocked(ack)) {
        return
      }
      const room = typeof roomCode === 'string' ? rooms.get(roomCode) : undefined
      if (!room) {
        failedLookups.fail(address)
        ack({ error: 'No room with that code' })
        return
      }
      ack({ roomName: room.roomName, hostName: room.players.get(room.hostId) as string })
    })

    on(socket, 'joinRoom', (payload, ack) => {
      const name = cleanName(payload.name, MAX_PLAYER_NAME, ...NAME_ERRORS)
      if ('error' in name) {
        ack(name)
        return
      }
      if (inRoom()) {
        ack({ error: 'Already in a room' })
        return
      }
      if (lookupsBlocked(ack)) {
        return
      }
      const roomCode = typeof payload.roomCode === 'string' ? payload.roomCode : ''
      const room = rooms.get(roomCode)
      if (!room) {
        failedLookups.fail(address)
        ack({ error: 'No room with that code' })
        return
      }
      if (room.players.size >= MAX_PLAYERS) {
        ack({ error: 'That room is full' })
        return
      }
      const seat = newSeat(room, roomCode, name.name)
      usage.record('room-joined', { players: room.players.size })
      const state = roomState(rooms, roomCode)
      ack({ ...state, seat })
      socket.to(roomCode).emit('roomUpdate', state)
    })

    // Take a seat back after a reload, a phone locking or a dropped connection, with the token it was given. The same
    // seat in the room's player list, and in a started game the same player: their own view is pushed again at once.
    // A seat still held by another connection (a second tab, or the old connection not yet timed out) moves here, and
    // that one is told (seatTaken) and closed.
    on(socket, 'resumeSeat', ({ token }, ack) => {
      const found = typeof token === 'string' ? seatsByToken.get(token) : undefined
      const room = found ? rooms.get(found.roomCode) : undefined
      if (!found || !room) {
        ack({ error: 'That seat is no longer held' })
        return
      }
      if (inRoom() && !(currentRoom === found.roomCode && mySeat === found.seatId)) {
        ack({ error: 'Already in a room' })
        return
      }
      const held = room.seats.get(found.seatId)?.socketId
      // Take the seat first: the old connection's disconnect handler then sees the seat is no longer its own
      takeSeat(found.roomCode, found.seatId)
      if (held && held !== socket.id) {
        const old = io.sockets.sockets.get(held)
        old?.emit('seatTaken')
        old?.disconnect(true)
      }
      const state = roomState(rooms, found.roomCode)
      ack({ ...state, seat: { id: found.seatId, token }, playing: Boolean(room.game) })
      socket.to(found.roomCode).emit('roomUpdate', state)
      room.broadcastGame?.()
    })

    // Leave on purpose (the menu's Leave): the seat is freed at once, with no wait for a comeback.
    on(socket, 'leaveRoom', (_payload, ack) => {
      if (!currentRoom || !mySeat) {
        ack({ error: 'Not in a room' })
        return
      }
      const [roomCode, seatId] = [currentRoom, mySeat]
      socket.leave(roomCode)
      socket.leave(seatChannel(seatId))
      currentRoom = null
      mySeat = null
      freeSeat(roomCode, seatId)
      ack({ ok: true })
    })

    // The host changed a setting in the waiting room: tell the guests, so they know what they're about to play
    on(socket, 'roomSettings', (payload, ack) => {
      const settings = cleanRoomSettings(payload)
      if ('error' in settings) {
        ack(settings)
        return
      }
      const room = currentRoom ? rooms.get(currentRoom) : undefined
      if (!room || !currentRoom) {
        ack({ error: 'No room' })
        return
      }
      if (mySeat !== room.hostId) {
        ack({ error: 'Only the host can do that' })
        return
      }
      if (settings.robots < 0 || settings.robots > MAX_PLAYERS) {
        ack({ error: 'That number of robots cannot fit' })
        return
      }
      room.settings = settings
      socket.to(currentRoom).emit('roomUpdate', roomState(rooms, currentRoom))
      ack({ ok: true })
    })

    on(socket, 'startGame', (payload, ack) => {
      const settings = cleanRoomSettings(payload)
      if ('error' in settings) {
        ack(settings)
        return
      }
      const { hints, robots, nameWhenDestroyed, extraShot } = settings
      const room = currentRoom ? rooms.get(currentRoom) : undefined
      if (!room) {
        ack({ error: 'No room to start a game in' })
        return
      }
      if (mySeat !== room.hostId) {
        ack({ error: 'Only the host can start the game' })
        return
      }
      if (room.game && !isRoomGameOver(room.game)) {
        ack({ error: 'The game has already started' })
        return
      }
      if (room.players.size < MIN_PLAYERS_TO_START) {
        ack({ error: `Need at least ${MIN_PLAYERS_TO_START} players to start` })
        return
      }
      // Robots only ever fill the seats this room's own human players haven't - never grow the room past
      // MAX_PLAYERS in total.
      if (robots < 0 || robots > MAX_PLAYERS - room.players.size) {
        ack({ error: `Robots can only fill the ${MAX_PLAYERS - room.players.size} remaining seat(s)` })
        return
      }
      room.settings = settings
      beginGame(room, hints, robots, { nameWhenDestroyed, extraShot })
      ack({ started: true })
    })

    // The host's game menu, mid-game: end the game for everyone and go back to the waiting room ('lobby'), or end it
    // and start a new one with the same settings at once ('restart'). Everyone is sent backToLobby with the room's
    // state first (the client goes back to the waiting room, which listens for the next game's first push).
    on(socket, 'hostGameAction', (payload, ack) => {
      const action = isRecord(payload) ? payload.action : undefined
      if (action !== 'restart' && action !== 'lobby') {
        ack({ error: 'Unknown game action' })
        return
      }
      const room = currentRoom ? rooms.get(currentRoom) : undefined
      if (!room || !currentRoom) {
        ack({ error: 'No room' })
        return
      }
      if (mySeat !== room.hostId) {
        ack({ error: 'Only the host can do that' })
        return
      }
      if (!room.game) {
        ack({ error: 'No game to end' })
        return
      }
      if (action === 'restart' && room.players.size < MIN_PLAYERS_TO_START) {
        ack({ error: `Need at least ${MIN_PLAYERS_TO_START} players to start` })
        return
      }
      logGameStopped(room, action)
      room.game.stop()
      room.game = undefined
      room.broadcastGame = undefined
      io.to(currentRoom).emit('backToLobby', roomState(rooms, currentRoom))
      if (action === 'restart') {
        const last = room.lastStart ?? { hints: 'optional' as HintSetting, robots: 0, rules: NO_HOUSE_RULES }
        // Robots fill the seats the humans don't; fewer seats if someone joined since (never past MAX_PLAYERS)
        beginGame(room, last.hints, Math.min(last.robots, MAX_PLAYERS - room.players.size), last.rules, true)
      }
      ack({ ok: true })
    })

    on(socket, 'gameAction', payload => {
      const envelope = cleanGameAction(payload)
      const room = currentRoom ? rooms.get(currentRoom) : undefined
      if (!envelope || !room?.game) {
        return
      }
      // Choosing the turn order (Random, or Set order's own board clicks) is host-only - enforced here, not just
      // by those controls being disabled on a non-host's own redacted copy, since receiveForwardedEvent dispatches
      // a bare DOM event with no socket identity attached once it reaches whatever listener actually runs.
      if (isHostOnlyStage(room.game.root) && mySeat !== room.hostId) {
        return
      }
      // An id is a real, resolvable server-side reference, not markup a client has to already have on screen to
      // use: a hand-built gameAction payload could name another player's board or controls by id (guessed, or
      // recalled from an earlier push). So resolve the envelope's own target first and work out whose player it
      // belongs to. A stale id (the tree already moved on, or never had it - see treeloom's getItemById) is refused
      // here: it throws for that, never silently resolves to the wrong spot.
      let target: DomItem
      try {
        target = treeloom.getItemById(room.game.root, envelope.itemId) as DomItem
      } catch {
        return
      }
      const sender = mySeat ? room.game.playerBySeat.get(mySeat) : undefined
      const ownsTarget = Boolean(sender) && treeloom.getParentsByClass('player', target)[0] === sender
      // A player's own controls (PLAYER_CONTROLS_CLASS: the sensor-scan checkbox, and the in-game control panel
      // later) are theirs alone, in every stage: nobody else may use them, not even the current attacker.
      const inControls = treeloom.getParentsByClass(PLAYER_CONTROLS_CLASS, target).length > 0
      if (inControls && !ownsTarget) {
        return
      }
      // While actively placing, a viewer's own push only ever includes their own player (see redactGameState.ts's
      // applyPlacingView); anything that doesn't land inside the sender's own player is refused.
      if (remotePlacementStage(room.game.root) === 'placing' && !ownsTarget) {
        return
      }
      // Once real gameplay begins (placement/ordering both over), every remote client renders every board, live
      // and clickable, so only the current attacker's own socket may act on the game itself - attackFleet.ts's own
      // player.attacker check refuses the attacker hitting their *own* board, but has no notion of sockets, so this
      // is the socket-identity half it cannot do on its own. Own controls are the exception: their owner may use
      // them at any time, also on someone else's turn (checked just above).
      if (!isRemoteSessionActive(room.game.root) && !inControls) {
        const attacker = room.game.players.find(player => player.attacker)
        // Someone waiting for the next game has no player, and between turns there is no attacker
        if (!sender || sender !== attacker) {
          return
        }
      }
      // Plenty of real actions run entirely synchronously (continueTurn, placeCell, finishTurn...), queuing
      // nothing at all - watchRoomGame's own queue hook alone would never see them, so broadcast again
      // unconditionally here too; a queued action's own later pushes (robot turns, animations) still happen
      // on top of this via that hook, unaffected.
      //
      // Wrapped in a try/catch deliberately broader than just the resolve step above: getItemById throwing on
      // a stale/unknown id is the known, expected failure, but the real, already-bound listener this goes on
      // to run (attackListener, remotePlacementListener, ...) is arbitrary application code this handler has
      // no way to fully vouch for - one bad or unexpected click crashing this whole process, for every room
      // and every connected player, is a far worse outcome than silently dropping the one action that caused
      // it. Any real bug surfaced this way is still worth fixing at its own source (see attackListener.ts's
      // own guard against treeloom-matrix's getDomItemFromElement returning false) - this is the backstop under
      // that, not a replacement for it.
      try {
        treeloom.receiveForwardedEvent(room.game.root, envelope)
      } catch {
        return
      }
      room.broadcastGame?.()
    })

    // A dropped connection keeps its seat for seatGraceMs (the others see it as not connected), then frees it; the
    // host's seat closes the room only then. A connection whose seat already moved to another (resumeSeat) frees
    // nothing.
    socket.on('disconnect', () => {
      const room = currentRoom ? rooms.get(currentRoom) : undefined
      const seat = mySeat ? room?.seats.get(mySeat) : undefined
      if (!room || !seat || !currentRoom || !mySeat || seat.socketId !== socket.id) {
        return
      }
      const [roomCode, seatId] = [currentRoom, mySeat]
      seat.socketId = null
      if (limits.seatGraceMs <= 0) {
        freeSeat(roomCode, seatId)
        return
      }
      seat.graceTimer = setTimeout(() => freeSeat(roomCode, seatId), limits.seatGraceMs)
      // unref: a seat waiting for its player never keeps the process (or a test) alive on its own
      ;(seat.graceTimer as { unref?: () => void }).unref?.()
      io.to(roomCode).emit('roomUpdate', roomState(rooms, roomCode))
    })
  })

  return httpServer
}

if (process.argv[1] && process.argv[1].endsWith('lobbyServer.js')) {
  const port = process.env.PORT || 3002
  const settings = settingsFromEnv(process.env)
  createLobbyServer({ ...settings, usageLog: line => console.log(line) }).listen(port, () => console.log(`cloakfall lobby server ${version} listening on port ${port}` +
    (settings.origins.length ? `, for ${settings.origins.join(', ')}` : ', for any origin') +
    (settings.limits.trustProxy ? ', behind a proxy' : '')))
}
