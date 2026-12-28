/**
 * @jest-environment jsdom
 */
import treeloom from 'treeloom'
import { useGameLifecycle, startGame, settle } from '../../tests/helpers/game'
import { listenForGameActions } from '../setup/gameActions'
import { isPlacing } from '../setup/placement'
import * as remoteListener from '../setup/remoteListener'
import * as remoteLeaveListener from '../setup/remoteLeaveListener'
import * as lobbySocket from '../network/lobbySocket'
import { installLeaveGame } from './leaveGame'

useGameLifecycle()

const nav = () => document.querySelector('.leave-game')
const opener = () => document.querySelector('.leave-game-open')
const question = () => document.querySelector('.leave-game-question')
const press = name => document.querySelector(`.${name}`).click()
const observed = () => Promise.resolve()

let remove = () => {}
afterEach(() => {
  remove()
  jest.restoreAllMocks()
})

describe('the way back to the main menu before the first turn (CLOA-62)', () => {
  // The helper renders into the body, so the button is put above a <main> made from the game's own elements
  const place = async (options = { humans: 1, robots: 1 }) => {
    const { doc } = startGame({ ...options, placing: true })
    const main = document.createElement('main')
    main.append(...document.body.childNodes)
    document.body.append(main)
    doc.body.element = main
    listenForGameActions(doc)
    // The lobby was scrolled down to Start
    document.documentElement.scrollTop = 200
    remove = installLeaveGame(main)
    await observed()
    return { doc, main }
  }

  test('shown while ships are placed, and gone once the round starts', async () => {
    await place()
    expect(nav().hidden).toBe(false)
    expect(document.documentElement.scrollTop).toBe(0)
    expect(document.body.classList.contains('is-setting-up')).toBe(true)
    press('placement-randomise')
    press('placement-done')
    await observed()
    expect(nav().hidden).toBe(true)
    expect(document.body.classList.contains('is-setting-up')).toBe(false)
  })

  test('shown on the handoff and while the order is chosen', async () => {
    await place({ humans: 2 })
    expect(nav().hidden).toBe(false)
    for (let i = 0; i < 2; i++) {
      press('placement-continue')
      press('placement-randomise')
      press('placement-done')
    }
    await observed()
    expect(document.querySelector('.begin-random').style.display).toBe('')
    expect(nav().hidden).toBe(false)
  })

  test('asks first: Cancel and Escape stay in the game, with focus back on the button', async () => {
    const { doc } = await place()
    opener().click()
    expect(question().hidden).toBe(false)
    expect(question().textContent).toMatch(/main menu\?/)
    expect(opener().getAttribute('aria-expanded')).toBe('true')
    press('leave-game-no')
    expect(question().hidden).toBe(true)
    expect(document.activeElement).toBe(opener())
    opener().click()
    question().dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(question().hidden).toBe(true)
    expect(opener().getAttribute('aria-expanded')).toBe('false')
    expect(isPlacing(doc)).toBe(true)
  })

  test('Quit: the main menu, and nothing of the game goes on', async () => {
    const { doc } = await place()
    opener().click()
    press('leave-game-yes')
    await observed()
    expect(document.querySelector('.main-menu')).not.toBeNull()
    expect(document.querySelector('.placement')).toBeNull()
    expect(nav().hidden).toBe(true)
    expect(isPlacing(doc)).toBe(false)
    await settle(60000)
    expect(document.querySelector('.main-menu')).not.toBeNull()
  })

  test('Quit while Random is choosing the order: it stops there', async () => {
    await place({ humans: 2 })
    for (let i = 0; i < 2; i++) {
      press('placement-continue')
      press('placement-randomise')
      press('placement-done')
    }
    press('begin-random')
    opener().click()
    press('leave-game-yes')
    await settle(60000)
    expect(document.querySelector('.main-menu')).not.toBeNull()
    expect(document.querySelector('.boards')).toBeNull()
  })

  test('online: shown for its two panels, and leaves the room, with the host\'s own question', async () => {
    const root = treeloom.documentDomItem({})
    const main = document.createElement('main')
    document.body.append(main)
    root.body.element = main
    root.forwardEvents = () => {}
    jest.spyOn(lobbySocket, 'getSeatId').mockReturnValue('me')
    jest.spyOn(remoteListener, 'getLastRoomState').mockReturnValue({ hostId: 'me' })
    const leave = jest.spyOn(remoteLeaveListener, 'leaveOnlineGame').mockImplementation(() => {})
    listenForGameActions(root)
    remove = installLeaveGame(main)
    expect(nav().hidden).toBe(true)
    main.innerHTML = '<div class="remote-placement-panel"></div><div class="remote-ordering" style="display: none;"></div>'
    await observed()
    expect(nav().hidden).toBe(false)
    main.innerHTML = '<div class="remote-placement-panel" style="display: none;"></div><div class="remote-ordering"></div>'
    await observed()
    expect(nav().hidden).toBe(false)
    opener().click()
    expect(question().textContent).toMatch(/ends for everyone/)
    press('leave-game-yes')
    expect(leave).toHaveBeenCalledWith(root)
  })
})
