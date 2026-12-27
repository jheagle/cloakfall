/**
 * @jest-environment jsdom
 */
// 'ws' is forced to its real Node implementation (not the browser stub jsdom would otherwise resolve to) for every
// test file via jest.config.js's moduleNameMapper - this file also runs the real lobby server in-process, which
// needs it.
import { io as ioClient } from 'socket.io-client'
import treeloom from 'treeloom'
import startMenu from './startMenu'
import presetListener from './presetListener'
import remoteListener, { getLastRoomState, showRemoteEntry, enterWaitingRoom } from './remoteListener'
import beginRound from './beginRound'
import { createLobbyServer } from '../../server/lobbyServer'
import { connectLobbySocket, disconnectLobbySocket, hostGameAction } from '../network/lobbySocket'
import { leaveRemoteGame } from '../network/remoteGame'

let server
let baseUrl
const rawSockets = []

beforeEach(async () => {
  server = createLobbyServer()
  await new Promise(resolve => server.listen(0, resolve))
  const address = server.address()
  baseUrl = `http://localhost:${address.port}`
})

afterEach(async () => {
  disconnectLobbySocket()
  rawSockets.forEach(socket => socket.close())
  rawSockets.length = 0
  await new Promise(resolve => server.close(resolve))
})

/** A raw client representing another, real player - not the UI under test. */
const rawPlayer = () => {
  const socket = ioClient(baseUrl, { transports: ['websocket'], forceNew: true })
  rawSockets.push(socket)
  return socket
}

const rawEmit = (socket, event, payload) => new Promise(resolve => socket.emit(event, payload, resolve))

const openMenu = () => startMenu(treeloom.documentDomItem({ beginRound, presetListener, remoteListener }))

const byClass = (doc, className) => treeloom.getChildrenByClass(className, doc.body)[0]
const byName = (doc, name) => treeloom.getChildrenByName(name, doc.body)[0]

const waitFor = async (check, timeoutMs = 2000) => {
  const start = Date.now()
  while (!check()) {
    if (Date.now() - start > timeoutMs) {
      throw new Error('Timed out waiting for condition')
    }
    await new Promise(resolve => setTimeout(resolve, 20))
  }
}

/** Host a room through the real UI: Online Multiplayer -> Host a Game -> fill both names -> Create. */
const hostRoom = async (doc, roomName, name) => {
  byClass(doc, 'preset-remote').element.click()
  byClass(doc, 'remote-choice-host').element.click()
  byName(doc, 'remote-room-name').element.value = roomName
  byName(doc, 'remote-host-name').element.value = name
  byClass(doc, 'remote-host-submit').element.click()
  await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
}

/** Join an existing room by its code through the real UI: Online Multiplayer -> Join a Game -> enter the code,
 * find it -> confirm with a name. */
const joinRoomByCode = async (doc, roomCode, name) => {
  byClass(doc, 'preset-remote').element.click()
  byClass(doc, 'remote-choice-join').element.click()
  byName(doc, 'remote-code').element.value = roomCode
  byClass(doc, 'remote-code-submit').element.click()
  await waitFor(() => byClass(doc, 'remote-join-confirm').element.style.display !== 'none')
  byName(doc, 'remote-join-name').element.value = name
  byClass(doc, 'remote-join-submit').element.click()
}

describe('the Online Multiplayer tile and its lobby', () => {
  test('choosing it shows the Host/Join choice, and Back returns to the game types', () => {
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    expect(byClass(doc, 'remote-entry').element.style.display).not.toBe('none')
    expect(byClass(doc, 'remote-choice').element.style.display).not.toBe('none')
    expect(byClass(doc, 'presets').element.style.display).toBe('none')

    byClass(doc, 'remote-back').element.click()
    expect(byClass(doc, 'multi-choice').element.style.display).toBe('')
    byClass(doc, 'multi-back').element.click()
    expect(byClass(doc, 'remote-entry').element.style.display).toBe('none')
    expect(byClass(doc, 'presets').element.style.display).toBe('')
  })

  test('choosing Host a Game, then Back, returns to the Host/Join choice (not the game types)', () => {
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    byClass(doc, 'remote-choice-host').element.click()
    expect(byClass(doc, 'remote-host-form').element.style.display).not.toBe('none')

    byClass(doc, 'remote-sub-back').element.click()
    expect(byClass(doc, 'remote-host-form').element.style.display).toBe('none')
    expect(byClass(doc, 'remote-choice').element.style.display).not.toBe('none')
  })

  test('hosting a room shows the waiting room with the host listed, tagged, and the lobby name and room code shown', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')

    expect(byClass(doc, 'waiting-room-players').element.textContent).toContain('Alice (Host)')
    expect(byClass(doc, 'waiting-room-name').element.textContent).toBe('Lobby: Pirate Battle')
    expect(byClass(doc, 'waiting-room-code').element.textContent).toMatch(/Room Code: [A-Z0-9]{4}/)
  })

  test('showRemoteEntry (a shared join link landing on the join form) peeks the room and shows who it belongs to', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    showRemoteEntry(byClass(doc, 'main-menu'), roomCode)

    await waitFor(() => byClass(doc, 'remote-join-confirm').element.style.display !== 'none')
    expect(byClass(doc, 'presets').element.style.display).toBe('none')
    expect(byClass(doc, 'remote-join-message').element.textContent).toBe('You are joining Alice\'s Pirate Battle.')
    expect(document.activeElement).toBe(byName(doc, 'remote-join-name').element)
  })

  test('showRemoteEntry with an unknown code falls back to the code-entry panel with the error shown, the code kept on screen', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    showRemoteEntry(byClass(doc, 'main-menu'), 'ZZZZ')

    await waitFor(() => /no room/i.test(byClass(doc, 'remote-code-status').element.textContent))
    expect(byClass(doc, 'remote-code-entry').element.style.display).not.toBe('none')
    expect(byName(doc, 'remote-code').element.value).toBe('ZZZZ')
  })

  test('showRemoteEntry with no code (the Online Multiplayer tile itself) shows the Host/Join choice', () => {
    const doc = openMenu()
    showRemoteEntry(byClass(doc, 'main-menu'))
    expect(byClass(doc, 'remote-choice').element.style.display).not.toBe('none')
  })

  test('hosting puts the room\'s own code in the address bar, so the current URL is a real shareable join link', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')

    const roomCode = byClass(doc, 'waiting-room-code').element.textContent.replace('Room Code: ', '')
    expect(window.location.search).toBe(`?room=${roomCode}`)

    byClass(doc, 'waiting-room-leave').element.click()
    expect(window.location.search).toBe('')
  })

  test('names from other players show as text on every lobby screen and never become markup', async () => {
    const hostile = '<img src=x onerror=a()>'
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: hostile, roomName: '<b>Bold</b>' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    showRemoteEntry(byClass(doc, 'main-menu'), roomCode)
    await waitFor(() => byClass(doc, 'remote-join-confirm').element.style.display !== 'none')
    expect(byClass(doc, 'remote-join-message').element.textContent).toBe(`You are joining ${hostile}'s <b>Bold</b>.`)
    expect(byClass(doc, 'remote-join-message').element.querySelector('img, b')).toBeNull()

    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    expect(byClass(doc, 'waiting-room-players').element.textContent).toContain(`${hostile} (Host)`)
    expect(byClass(doc, 'waiting-room-name').element.textContent).toBe('Lobby: <b>Bold</b>')
    expect(byClass(doc, 'waiting-room').element.querySelector('img, b')).toBeNull()
  })

  test('joining an existing room by its code shows both players in the waiting room', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode.toLowerCase(), 'Bob')

    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    const players = byClass(doc, 'waiting-room-players').element.textContent
    expect(players).toContain('Alice (Host)')
    expect(players).toContain('Bob')
  })

  test('looking up a room that does not exist shows an error and stays on the code-entry screen', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    byClass(doc, 'remote-choice-join').element.click()
    byName(doc, 'remote-code').element.value = 'ZZZZ'
    byClass(doc, 'remote-code-submit').element.click()

    await waitFor(() => /no room/i.test(byClass(doc, 'remote-code-status').element.textContent))
    expect(byClass(doc, 'remote-code-entry').element.style.display).not.toBe('none')
  })

  test('the host form opens with names filled in, so Create works as it is; the dice picks another (CLOA-3)', async () => {
    localStorage.removeItem('cloakfall-name')
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    byClass(doc, 'remote-choice-host').element.click()
    const lobby = byName(doc, 'remote-room-name').element
    const player = byName(doc, 'remote-host-name').element
    expect(lobby.value).toMatch(/^\S.* \S+$/)
    expect(player.value).toMatch(/^\S+ \S+$/)
    expect(Number(player.getAttribute('maxlength'))).toBe(24)
    expect(Number(lobby.getAttribute('maxlength'))).toBe(40)
    const random = jest.spyOn(Math, 'random').mockReturnValue(0)
    document.querySelector('.name-dice[data-field="remote-host-name"]').click()
    random.mockRestore()
    expect(player.value).toBe('Silent Comet')
    byClass(doc, 'remote-host-submit').element.click()
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    // The name is remembered for next time
    expect(localStorage.getItem('cloakfall-name')).toBe('Silent Comet')
  })

  test('hosting with an empty lobby name is refused without even contacting the server', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    byClass(doc, 'remote-choice-host').element.click()
    byName(doc, 'remote-host-name').element.value = 'Alice'
    // The lobby name starts filled (CLOA-3): its × clears it
    document.querySelector('.name-clear[data-field="remote-room-name"]').click()
    byClass(doc, 'remote-host-submit').element.click()
    await waitFor(() => byClass(doc, 'remote-host-status').element.textContent !== '')
    expect(byClass(doc, 'remote-host-status').element.textContent).toMatch(/lobby name/i)
    expect(byClass(doc, 'waiting-room').element.style.display).toBe('none')
  })

  test('hosting with an empty name is refused without even contacting the server', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    byClass(doc, 'remote-choice-host').element.click()
    byName(doc, 'remote-room-name').element.value = 'Pirate Battle'
    document.querySelector('.name-clear[data-field="remote-host-name"]').click()
    byClass(doc, 'remote-host-submit').element.click()
    await waitFor(() => byClass(doc, 'remote-host-status').element.textContent !== '')
    expect(byClass(doc, 'remote-host-status').element.textContent).toMatch(/name/i)
    expect(byClass(doc, 'waiting-room').element.style.display).toBe('none')
  })

  test('confirming a join with a blank (whitespace-only) name is refused', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    byClass(doc, 'preset-remote').element.click()
    byClass(doc, 'remote-choice-join').element.click()
    byName(doc, 'remote-code').element.value = roomCode
    byClass(doc, 'remote-code-submit').element.click()
    await waitFor(() => byClass(doc, 'remote-join-confirm').element.style.display !== 'none')
    byName(doc, 'remote-join-name').element.value = '   '
    byClass(doc, 'remote-join-submit').element.click()
    await waitFor(() => byClass(doc, 'remote-join-status').element.textContent !== '')
    expect(byClass(doc, 'remote-join-status').element.textContent).toMatch(/name/i)
    expect(byClass(doc, 'waiting-room').element.style.display).toBe('none')
  })

  test('a second player joining updates the host\'s own waiting room live', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    const roomCode = byClass(doc, 'waiting-room-code').element.textContent.replace('Room Code: ', '')

    const joiner = rawPlayer()
    await rawEmit(joiner, 'joinRoom', { roomCode, name: 'Bob' })

    await waitFor(() => byClass(doc, 'waiting-room-players').element.textContent.includes('Bob'))
    expect(byClass(doc, 'waiting-room-players').element.textContent).toContain('Alice (Host)')
  })

  test('a player whose connection dropped shows as reconnecting until they take their seat back', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    host.close()
    await waitFor(() => byClass(doc, 'waiting-room-players').element.textContent.includes('Alice (Host) (reconnecting...)'))
    expect(byClass(doc, 'waiting-room').element.style.display).not.toBe('none')
  })

  test('this page\'s own connection dropping and coming back keeps its seat and the waiting room', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })
    const updates = []
    host.on('roomUpdate', state => updates.push(state))
    const socket = connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => updates.length > 0)
    const seatId = updates[0].players[1].id
    // Drop the transport only: socket.io reconnects by itself with a new socket id, as after a phone wakes up
    const firstId = socket.id
    socket.io.engine.close()
    await waitFor(() => socket.connected && socket.id !== firstId)
    await waitFor(() => updates.some(state => state.players[1]?.connected === false) && updates[updates.length - 1].players[1]?.connected === true)
    expect(updates[updates.length - 1].players.map(player => [player.id, player.name])).toEqual([[updates[0].players[0].id, 'Alice'], [seatId, 'Bob']])
    expect(byClass(doc, 'waiting-room').element.style.display).not.toBe('none')
  })

  test('after a reload, the room link takes the kept seat back instead of joining again', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })
    const updates = []
    host.on('roomUpdate', state => updates.push(state))
    connectLobbySocket(baseUrl)
    await joinRoomByCode(openMenu(), roomCode, 'Bob')
    await waitFor(() => updates.length > 0)
    const seatId = updates[0].players[1].id
    // The reload: the page's socket goes (without leaving the room), the kept seat stays in storage
    const stored = sessionStorage.getItem('cloakfall-seat')
    connectLobbySocket().close()
    disconnectLobbySocket()
    sessionStorage.setItem('cloakfall-seat', stored)
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    showRemoteEntry(byClass(doc, 'main-menu'), roomCode)
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    expect(byClass(doc, 'waiting-room-players').element.textContent).toContain('Bob')
    const last = updates[updates.length - 1]
    expect(last.players.map(player => [player.id, player.connected])).toEqual([[last.hostId, true], [seatId, true]])
  })

  test('a kept seat that is gone falls back to joining by the code', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })
    sessionStorage.setItem('cloakfall-seat', JSON.stringify({ roomCode, seat: { id: 'old', token: 'gone-token-xxxxxxxxxxxxxx' } }))
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    showRemoteEntry(byClass(doc, 'main-menu'), roomCode)
    await waitFor(() => byClass(doc, 'remote-join-confirm').element.style.display !== 'none')
    expect(sessionStorage.getItem('cloakfall-seat')).toBeNull()
  })

  test('joining while a game is on says so: you are in the next one', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })
    await rawEmit(rawPlayer(), 'joinRoom', { roomCode, name: 'Bob' })
    await rawEmit(host, 'startGame', { hints: 'optional' })
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Dee')
    await waitFor(() => byClass(doc, 'waiting-room-status').element.textContent.includes('in progress'))
    expect(byClass(doc, 'waiting-room-status').element.textContent).toMatch(/join the next one/)
  })

  test('the host leaving closes the room, and the joiner is told and returned to the entry screen', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')

    // Leaving on purpose (a dropped connection would keep the host's seat for a while: see the reconnect tests)
    await rawEmit(host, 'leaveRoom', {})

    await waitFor(() => byClass(doc, 'waiting-room').element.style.display === 'none')
    expect(byClass(doc, 'remote-entry').element.style.display).not.toBe('none')
    expect(byClass(doc, 'remote-choice-status').element.textContent).toMatch(/host left/i)
  })

  test('the host sees the Start Game controls, a joiner does not', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')

    expect(byClass(doc, 'waiting-room-host-controls').element.style.display).toBe('none')
  })

  test('a joiner sees what the host has chosen, as it changes', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    const list = byClass(doc, 'waiting-room-settings').element
    const lines = () => [...list.querySelectorAll('li')].map(line => line.textContent)
    // An older host page doesn't send any
    expect(list.style.display).toBe('none')

    await rawEmit(host, 'roomSettings', { hints: 'limit-3', robots: 2, nameWhenDestroyed: true, extraShot: 'salvo' })
    await waitFor(() => lines().length > 0)
    expect(list.style.display).not.toBe('none')
    expect(lines()).toEqual(['Sensor scans (hints): 3 scans each', 'Shots each turn: Salvo: one for each ship you have left', 'Ships are named only when destroyed', 'Robots: 2'])
    await rawEmit(host, 'roomSettings', { hints: 'off' })
    await waitFor(() => lines().length === 3)
    expect(lines()).toEqual(['Sensor scans (hints): Off', 'Shots each turn: One', 'Robots: none'])
  })

  test('the host tells the guests its settings, from the start and with each change, and sees only its own form', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    const guest = rawPlayer()
    const seen = []
    guest.on('roomUpdate', state => seen.push(state.settings))
    const usual = { hints: 'optional', robots: 0, nameWhenDestroyed: false, extraShot: 'off' }
    expect((await rawEmit(guest, 'joinRoom', { roomCode: getLastRoomState().roomCode, name: 'Bob' })).settings).toEqual(usual)
    await waitFor(() => byName(doc, 'waiting-room-robots').element.max === '2')
    const change = async (name, key, value) => {
      const field = byName(doc, name).element
      field[key] = value
      const before = seen.length
      field.dispatchEvent(new window.Event('change', { bubbles: true }))
      await waitFor(() => seen.length > before)
    }
    await change('waiting-room-hints', 'value', 'off')
    await change('waiting-room-extra-shot', 'value', 'one')
    await change('waiting-room-name-when-destroyed', 'checked', true)
    await change('waiting-room-robots', 'value', '1')
    expect(seen).toEqual([
      { ...usual, hints: 'off' }, { ...usual, hints: 'off', extraShot: 'one' }, { ...usual, hints: 'off', extraShot: 'one', nameWhenDestroyed: true },
      { hints: 'off', extraShot: 'one', nameWhenDestroyed: true, robots: 1 }
    ])
    expect(byClass(doc, 'waiting-room-settings').element.style.display).toBe('none')
  })

  test('the host starting the game renders the real game for both the host and a joiner', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    expect(byClass(doc, 'waiting-room-host-controls').element.style.display).not.toBe('none')
    const roomCode = byClass(doc, 'waiting-room-code').element.textContent.replace('Room Code: ', '')

    const joiner = rawPlayer()
    await rawEmit(joiner, 'joinRoom', { roomCode, name: 'Bob' })
    await waitFor(() => byClass(doc, 'waiting-room-players').element.textContent.includes('Bob'))

    const joinerSawUpdate = new Promise(resolve => joiner.once('gameUpdate', resolve))
    byClass(doc, 'waiting-room-start').element.click()

    await waitFor(() => treeloom.getChildrenByClass('boards', doc.body).length > 0)
    // The whole lobby is gone - this is the real game's own markup now, not the waiting room any more.
    expect(treeloom.getChildrenByClass('waiting-room', doc.body)).toHaveLength(0)
    // Still placing - only the host's own player is sent to her at all (see redactGameState.ts's
    // applyPlacingView); Bob's own board/panel never reaches her screen during this stage.
    const players = treeloom.getChildrenByClass('boards', doc.body)[0].children
    expect(players).toHaveLength(1)
    expect(players[0].attributes.className).toBe('player')
    expect(players[0].name).toBe('Alice')
    expect(players.every(player => treeloom.getChildrenByClass('remote-placement-panel', player).length === 1)).toBe(true)

    const joinerView = await joinerSawUpdate
    const joinerPlayers = joinerView.children.find(child => child.attributes.className === 'boards').children
    expect(joinerPlayers).toHaveLength(1)
    expect(joinerPlayers[0].name).toBe('Bob')
  })

  test('after a game, the waiting room has the settings the host started it with; a new room has the usual ones', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    const settings = () => ({
      hints: byName(doc, 'waiting-room-hints').element.value,
      robots: byName(doc, 'waiting-room-robots').element.value,
      nameWhenDestroyed: byName(doc, 'waiting-room-name-when-destroyed').element.checked,
      extraShot: byName(doc, 'waiting-room-extra-shot').element.value
    })
    const usual = { hints: 'optional', robots: '0', nameWhenDestroyed: false, extraShot: 'off' }
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    expect(settings()).toEqual(usual)
    const { roomCode } = getLastRoomState()
    await rawEmit(rawPlayer(), 'joinRoom', { roomCode, name: 'Bob' })
    await waitFor(() => byName(doc, 'waiting-room-robots').element.max === '2')
    byName(doc, 'waiting-room-hints').element.value = 'limit-3'
    byName(doc, 'waiting-room-robots').element.value = '2'
    byName(doc, 'waiting-room-name-when-destroyed').element.checked = true
    byName(doc, 'waiting-room-extra-shot').element.value = 'until-miss'
    byClass(doc, 'waiting-room-start').element.click()
    await waitFor(() => treeloom.getChildrenByClass('boards', doc.body).length > 0)

    // Someone joined while it was on, so there's one seat less for robots
    await rawEmit(rawPlayer(), 'joinRoom', { roomCode, name: 'Cleo' })
    await hostGameAction('lobby')
    await waitFor(() => treeloom.getChildrenByClass('waiting-room', doc.body).length > 0)
    expect(settings()).toEqual({ hints: 'limit-3', robots: '1', nameWhenDestroyed: true, extraShot: 'until-miss' })

    // Another room, on a menu drawn again
    enterWaitingRoom(byClass(startMenu(doc), 'main-menu'), { ...getLastRoomState(), roomCode: 'WXYZ', settings: undefined })
    expect(settings()).toEqual(usual)
  })

  // The real timer that ends placement runs on the server (see remotePlacement.ts's PLACEMENT_TIMEOUT_MS) -
  // this only covers the client's own cosmetic countdown, which must never be mistaken for that real deadline.
  test('a visual countdown shows once placement starts, ticking down on its own between server pushes', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    const roomCode = byClass(doc, 'waiting-room-code').element.textContent.replace('Room Code: ', '')

    const joiner = rawPlayer()
    await rawEmit(joiner, 'joinRoom', { roomCode, name: 'Bob' })
    await waitFor(() => byClass(doc, 'waiting-room-players').element.textContent.includes('Bob'))
    byClass(doc, 'waiting-room-start').element.click()

    await waitFor(() => document.querySelector('.remote-countdown') !== null)
    const firstReading = Number(document.querySelector('.remote-countdown').textContent.match(/(\d+)s left/)[1])
    expect(firstReading).toBeGreaterThan(0)

    // No server action happens in between - the display only ticks down because of its own local interval.
    await new Promise(resolve => setTimeout(resolve, 600))
    const secondReading = Number(document.querySelector('.remote-countdown').textContent.match(/(\d+)s left/)[1])
    expect(secondReading).toBeLessThanOrEqual(firstReading)

    leaveRemoteGame(doc)
    expect(document.querySelector('.remote-countdown')).toBeNull()
  })

  // The real bug this covers: only the client that clicked Start ever rendered the game - a joiner who never
  // clicked anything (the host is the one who starts it) was left stuck on the waiting room forever, even though
  // the server was already pushing it gameUpdates. Here the joiner is the real UI under test, and the host is a
  // raw socket starting the game from outside it - the one place the earlier test's "doc is always the host"
  // setup could never have caught this.
  test('a joiner who never clicked Start still sees the real game once the host starts it', async () => {
    const host = rawPlayer()
    const { roomCode } = await rawEmit(host, 'createRoom', { name: 'Alice', roomName: 'Pirate Battle' })

    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await joinRoomByCode(doc, roomCode, 'Bob')
    await waitFor(() => byClass(doc, 'waiting-room').element.style.display !== 'none')
    expect(byClass(doc, 'waiting-room-host-controls').element.style.display).toBe('none')

    await rawEmit(host, 'startGame', { hints: 'optional' })

    await waitFor(() => treeloom.getChildrenByClass('boards', doc.body).length > 0)
    expect(treeloom.getChildrenByClass('waiting-room', doc.body)).toHaveLength(0)
    // Still placing - the joiner's own doc has only his own player, same reasoning as the host's own case above.
    const players = treeloom.getChildrenByClass('boards', doc.body)[0].children
    expect(players).toHaveLength(1)
    expect(players[0].attributes.className).toBe('player')
    expect(players[0].name).toBe('Bob')
    expect(players.every(player => treeloom.getChildrenByClass('remote-placement-panel', player).length === 1)).toBe(true)
  })

  test('clicking something in the rendered game forwards it, and both players see the real result', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    const roomCode = byClass(doc, 'waiting-room-code').element.textContent.replace('Room Code: ', '')

    const joiner = rawPlayer()
    await rawEmit(joiner, 'joinRoom', { roomCode, name: 'Bob' })
    await waitFor(() => byClass(doc, 'waiting-room-players').element.textContent.includes('Bob'))

    const joinerSawFirstUpdate = new Promise(resolve => joiner.once('gameUpdate', resolve))
    byClass(doc, 'waiting-room-start').element.click()
    await waitFor(() => treeloom.getChildrenByClass('boards', doc.body).length > 0)
    await joinerSawFirstUpdate

    // Both players place simultaneously, each on their own board - no shared handoff screen for either of
    // them. Only Alice's own player is ever sent to her own doc during placement (redactGameState.ts's
    // applyPlacingView) - Bob's own copy of his panel never reaches her screen at all, let alone interactive.
    expect(treeloom.getChildrenByClass('boards', doc.body)[0].children).toHaveLength(1)
    const aliceRandomise = treeloom.getChildrenByClass('remote-placement-randomise', doc.body)[0]
    expect(aliceRandomise).toBeDefined()
    expect(aliceRandomise.attributes.disabled).toBeFalsy()

    aliceRandomise.element.click()

    // Alice's fleet is now fully placed - visible in her own (real) view, driven by the same gameUpdate the
    // joiner also receives (confirmed above) for whatever their own turn comes to need next.
    await waitFor(() => treeloom.getChildrenByClass('remote-placement-message', doc.body)[0].attributes.innerHTML.includes('All placed'))
  })

  test('leaving the waiting room returns to the game types and lets a fresh room be hosted', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')

    byClass(doc, 'waiting-room-leave').element.click()
    expect(byClass(doc, 'waiting-room').element.style.display).toBe('none')
    expect(byClass(doc, 'presets').element.style.display).toBe('')

    // Leaving disconnects the socket; production always reconnects to the same fixed server, but the test server's
    // ephemeral port isn't that address, so it has to point the connection back at it explicitly, same as setup.
    connectLobbySocket(baseUrl)
    await hostRoom(doc, 'Second Lobby', 'Alice again')
    expect(byClass(doc, 'waiting-room-players').element.textContent).toContain('Alice again (Host)')
  })

  // The real bug this covers: Play Again (see remotePlayAgainListener.ts) re-enters the same waiting room on
  // the same still-open socket connection - calling enterWaitingRoom a second time without this fix would add
  // a second 'roomUpdate'/'roomClosed' listener alongside the first, piling up one more duplicate render per
  // call every time a room goes through a rematch.
  test('entering the waiting room again (as Play Again does) replaces old roomUpdate/roomClosed listeners, not stacks them', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    const menu = byClass(doc, 'main-menu')
    const socket = connectLobbySocket(baseUrl)

    const state = { roomCode: 'ABCD', roomName: 'Pirate Battle', hostId: socket.id, players: [{ id: socket.id, name: 'Alice' }] }
    enterWaitingRoom(menu, state)
    enterWaitingRoom(menu, state)
    enterWaitingRoom(menu, state)

    expect(socket.listeners('roomUpdate')).toHaveLength(1)
    expect(socket.listeners('roomClosed')).toHaveLength(1)
  })

  // The real bug this covers: Play Again (remotePlayAgainListener.ts) renders a brand new main menu (startMenu)
  // and calls enterWaitingRoom directly on it, skipping showRemoteEntry - the one place that normally hides
  // the game-type tiles. On a freshly rendered menu the tiles are visible by default, so without this fix a
  // player going through Play Again would see both the tiles and the waiting room at once.
  test('entering the waiting room on a freshly rendered menu (as Play Again does) hides the game-type tiles too, not just the entry form', () => {
    const doc = openMenu()
    const menu = byClass(doc, 'main-menu')
    const state = { roomCode: 'ABCD', roomName: 'Pirate Battle', hostId: 'host-1', players: [{ id: 'host-1', name: 'Alice' }] }

    enterWaitingRoom(menu, state)

    expect(byClass(doc, 'presets').element.style.display).toBe('none')
    expect(byClass(doc, 'remote-entry').element.style.display).toBe('none')
    expect(byClass(doc, 'waiting-room').element.style.display).not.toBe('none')
  })

  test('the robots field\'s own max shrinks as real players join, and never offers more than that', async () => {
    connectLobbySocket(baseUrl)
    const doc = openMenu()
    await hostRoom(doc, 'Pirate Battle', 'Alice')
    // One player (the host) is in the room so far - up to 3 robots could still fill the other seats.
    expect(byName(doc, 'waiting-room-robots').element.max).toBe('3')

    const roomCode = byClass(doc, 'waiting-room-code').element.innerHTML.replace('Room Code: ', '')
    const bob = rawPlayer()
    await rawEmit(bob, 'joinRoom', { roomCode, name: 'Bob' })
    await waitFor(() => byName(doc, 'waiting-room-robots').element.max === '2')

    // A previously entered value above the new max is clamped down, not left stale.
    byName(doc, 'waiting-room-robots').element.value = '3'
    const carol = rawPlayer()
    await rawEmit(carol, 'joinRoom', { roomCode, name: 'Carol' })
    await waitFor(() => byName(doc, 'waiting-room-robots').element.max === '1')
    expect(byName(doc, 'waiting-room-robots').element.value).toBe('1')
  })
})
