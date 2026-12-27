/**
 * @jest-environment jsdom
 */

import treeloom from 'treeloom'
import { useGameLifecycle, startGame, settle } from '../../tests/helpers/game'
import startMenu from './startMenu'
import beginRound from './beginRound'
import presetListener from './presetListener'
import remoteListener from './remoteListener'
import attackListener from '../attack/attackListener'
import hintListener from '../attack/hintListener'
import placementListener from './placementListener'
import restart from './restart'
import { getHintSetting } from './gameOptions'

useGameLifecycle()

describe('the lobby', () => {
  const openMenu = () => startMenu(treeloom.documentDomItem({ beginRound, presetListener, remoteListener, attackListener, hintListener, placementListener, restart }))
  const menuItem = (doc, name) => treeloom.getChildrenByClass(name, doc.body)[0]
  const lobby = doc => menuItem(doc, 'main-menu-form')
  const field = (doc, name) => treeloom.getChildrenByName(name, lobby(doc))[0].element

  test('the entry screen shows the game types first, and the lobby is hidden', () => {
    const doc = openMenu()
    expect(menuItem(doc, 'preset-solo')).toBeDefined()
    expect(lobby(doc).element.style.display).toBe('none')
  })

  test.each([
    ['preset-solo', '1', '1'],
    ['preset-multi', '2', '0'],
    ['preset-robots', '0', '2']
  ])('%s fills in the lobby with its humans and robots, and reveals it', (preset, humans, robots) => {
    const doc = openMenu()
    menuItem(doc, preset).element.click()
    expect(lobby(doc).element.style.display).toBe('')
    expect(field(doc, 'human-players').value).toBe(humans)
    expect(field(doc, 'robot-players').value).toBe(robots)
  })

  const shown = doc => ['presets', 'multi-choice', 'remote-entry', 'waiting-room', 'main-menu-form']
    .filter(name => menuItem(doc, name).element.style.display !== 'none')
  const press = (doc, name) => menuItem(doc, name).element.click()

  test('Multiplayer asks where to play, and each Back goes one screen back', () => {
    const doc = openMenu()
    expect(shown(doc)).toEqual(['presets'])
    press(doc, 'choose-multiplayer')
    expect(shown(doc)).toEqual(['multi-choice'])
    press(doc, 'preset-multi')
    expect(shown(doc)).toEqual(['main-menu-form'])
    press(doc, 'lobby-back')
    expect(shown(doc)).toEqual(['multi-choice'])
    press(doc, 'preset-remote')
    expect(shown(doc)).toEqual(['remote-entry'])
    press(doc, 'remote-back')
    expect(shown(doc)).toEqual(['multi-choice'])
    press(doc, 'multi-back')
    expect(shown(doc)).toEqual(['presets'])
  })

  test('Main menu goes all the way back from the lobby, and doesn\'t start the game', () => {
    const doc = openMenu()
    press(doc, 'choose-multiplayer')
    press(doc, 'preset-multi')
    lobby(doc).element.querySelector('.to-main-menu').click()
    expect(shown(doc)).toEqual(['presets'])
    expect(document.querySelector('.boards')).toBeNull()
  })

  test.each(['remote-choice', 'remote-host-form', 'remote-code-entry', 'remote-join-confirm'])('Main menu goes all the way back from %s, without the link\'s room code', panel => {
    const doc = openMenu()
    window.history.replaceState(null, '', '/?room=ABCD')
    press(doc, 'choose-multiplayer')
    press(doc, 'preset-remote')
    menuItem(doc, panel).element.querySelector('.to-main-menu').click()
    expect(shown(doc)).toEqual(['presets'])
    expect(window.location.search).toBe('')
  })

  test.each(['preset-solo', 'preset-robots'])('Back from %s goes to the first choices, also after a look at multiplayer', preset => {
    const doc = openMenu()
    press(doc, 'choose-multiplayer')
    press(doc, 'preset-multi')
    press(doc, 'lobby-back')
    press(doc, 'multi-back')
    press(doc, preset)
    press(doc, 'lobby-back')
    expect(shown(doc)).toEqual(['presets'])
  })

  test('a lobby leaves the online screen its own title', () => {
    const doc = openMenu()
    const title = () => menuItem(doc, 'remote-choice').element.querySelector('.lobby-title').innerHTML
    const before = title()
    press(doc, 'preset-solo')
    expect(title()).toBe(before)
  })

  test('the hint setting is chosen in the lobby; Optional is the default', () => {
    const doc = openMenu()
    menuItem(doc, 'preset-multi').element.click()
    expect(field(doc, 'hint-setting').value).toBe('optional')
  })

  test.each([
    ['preset-solo', ''],
    ['preset-multi', ''],
    ['preset-robots', 'none']
  ])('%s shows the sensor-scan choice: %s (whoever plays chooses in the lobby)', (preset, shown) => {
    const doc = openMenu()
    menuItem(doc, preset).element.click()
    expect(menuItem(doc, 'hints-group').element.style.display).toBe(shown)
  })

  test.each([
    [1, 1, 'on'],
    [0, 2, 'off'],
    [2, 0, 'on']
  ])('%i humans and %i robots start with hints %s when On is chosen (hidden for robots only)', (humans, robots, expected) => {
    const { doc } = startGame({ humans, robots, hints: 'on' })
    expect(getHintSetting(doc)).toBe(expected)
  })

  test.each([
    ['off', 0],
    ['optional', 2],
    ['limit-3', 2],
    ['on', 0]
  ])('with hints %s, there are %i hint checkboxes (one per human when optional)', async (hints, checkboxes) => {
    startGame({ humans: 2, placing: true, hints })
    await settle()
    expect(document.querySelectorAll('input[type=checkbox]')).toHaveLength(checkboxes)
  })

  test('with hints on for everyone, every human has the hint on from the start', async () => {
    const { players } = startGame({ humans: 2, hints: 'on' })
    await settle()
    players.forEach(player => expect(player.showHint).toBe(true))
  })

  test('robots can be added to a multiplayer game', async () => {
    const { players } = startGame({ humans: 2, robots: 2 })
    await settle()
    expect(players).toHaveLength(4)
    expect(players.filter(player => player.isRobot)).toHaveLength(2)
  })

  test('robots can be added to a one-player game', async () => {
    const { players } = startGame({ humans: 1, robots: 3 })
    await settle()
    expect(players).toHaveLength(4)
  })

  test('more than four humans is refused, so no game starts', async () => {
    const { players } = startGame({ humans: 5 })
    await settle()
    expect(players).toHaveLength(0)
  })

  test('more than six players in all is refused', async () => {
    const { players } = startGame({ humans: 4, robots: 3 })
    await settle()
    expect(players).toHaveLength(0)
  })

  test.each([
    ['preset-solo', 'Solo', 'none', '1', '1'],
    ['preset-multi', 'On this device', '', '2', '0'],
    ['preset-robots', 'Robot demo', 'none', '0', '2']
  ])('%s is titled %s, shows humans: %s, and has the limits for each', (preset, title, humansShown, humanMin, robotMin) => {
    const doc = openMenu()
    menuItem(doc, preset).element.click()
    expect(lobby(doc).element.querySelector('.lobby-title').innerHTML).toBe(title)
    expect(menuItem(doc, 'human-group').element.style.display).toBe(humansShown)
    expect(field(doc, 'human-players').min).toBe(humanMin)
    expect(field(doc, 'robot-players').min).toBe(robotMin)
  })

  test('a one-player game cannot be started with no robots', async () => {
    const { players } = startGame({ humans: 1, robots: 0 })
    await settle()
    expect(players).toHaveLength(0)
  })
})
