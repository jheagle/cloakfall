import treeloom from 'treeloom'
import startMenu from '../../src/setup/startMenu'
import beginRound from '../../src/setup/beginRound'
import restart from '../../src/setup/restart'
import playAgain from '../../src/setup/playAgain'
import returnToLobby from '../../src/setup/returnToLobby'
import attackListener from '../../src/attack/attackListener'
import hintListener from '../../src/attack/hintListener'
import placementListener from '../../src/setup/placementListener'
import presetListener from '../../src/setup/presetListener'
import remoteListener from '../../src/setup/remoteListener'
import shipsListener from '../../src/attack/shipsListener'
import { getSession } from '../../src/setup/gameSession'
import waterTile from '../../src/components/pieces/waterTile'
import treeloomMatrix from 'treeloom-matrix'

/**
 * Let the game's timed queue (turn changes, board resizing, robot attacks) run. Needs jest.useFakeTimers().
 * @param {number} [ms=5000] How much game time to let pass
 * @returns {Promise<void>}
 */
export const settle = (ms = 5000) => jest.advanceTimersByTimeAsync(ms)

/**
 * Start a game the way a player does: render the menu, fill the form in and press submit.
 * @param {Object} [options]
 * @param {number} [options.humans=0]
 * @param {number} [options.robots=0]
 * @param {boolean} [options.firstGoesFirst=true] Player 1 attacks first instead of a random player
 * @param {boolean} [options.nameWhenDestroyed=false] The house rule: a hit's ship is named once it is destroyed
 * @param {string} [options.extraShot='off'] The house rule: a hit gives another shot ('one' or 'until-miss')
 * @param {Array<string>} [options.names] The names filled in for the humans, instead of random ones ([] for those)
 * @returns {{doc: Object, players: Array}}
 */
export const startGame = ({ humans = 0, robots = 0, firstGoesFirst = true, placing = false, hints = 'optional', nameWhenDestroyed = false, extraShot = 'off', names = ['Player 1', 'Player 2', 'Player 3', 'Player 4'] } = {}) => {
  const doc = startMenu(treeloom.documentDomItem({
    beginRound,
    attackListener,
    hintListener,
    placementListener,
    presetListener,
    remoteListener,
    shipsListener,
    restart,
    playAgain,
    returnToLobby
  }))
  getSession(doc).names = names
  // Choose the game type that matches the humans, as a player would, which reveals the lobby form
  const preset = humans === 1 ? 'preset-solo' : humans >= 2 ? 'preset-multi' : 'preset-robots'
  treeloom.getChildrenByClass(preset, doc.body)[0].element.click()
  const form = treeloom.getChildrenByClass('main-menu-form', doc.body)[0]
  treeloom.getChildrenByName('human-players', form)[0].element.value = String(humans)
  treeloom.getChildrenByName('robot-players', form)[0].element.value = String(robots)
  treeloom.getChildrenByName('first-go-first', form)[0].element.checked = firstGoesFirst
  treeloom.getChildrenByName('hint-setting', form)[0].element.value = hints
  treeloom.getChildrenByName('name-when-destroyed', form)[0].element.checked = nameWhenDestroyed
  treeloom.getChildrenByName('extra-shot', form)[0].element.value = extraShot
  treeloom.getChildrenFromAttribute('type', 'submit', form)[0].element.click()
  if (!placing) {
    randomlyPlaceAllHumans()
  }
  return { doc, players: getPlayers(doc) }
}

/**
 * Let every human's placement phase finish by randomising their fleet, as a player who does not want to place by hand
 * would. Tests of the placement itself pass placing: true to startGame and drive the buttons themselves.
 */
export const randomlyPlaceAllHumans = () => {
  for (let i = 0; i < 20; i++) {
    const panel = document.querySelector('.placement')
    if (!panel || panel.style.display === 'none') {
      return
    }
    const next = name => document.querySelector(`.${name}`)
    if (next('placement-continue').style.display !== 'none') {
      next('placement-continue').click()
    } else if (next('begin-order').style.display !== 'none') {
      // Several players choose the order by clicking each board in turn, the first one goes first
      next('begin-order').click()
      document.querySelectorAll('.player').forEach(panel => panel.querySelector('.column').click())
    } else {
      next('placement-randomise').click()
      next('placement-done').click()
    }
  }
}

export const getPlayers = doc => (treeloom.getChildrenByClass('boards', doc.body)[0] || { children: [] }).children

/** Every cell of a player's board, as an array of rows of cells. */
export const rows = player => player.board.children[0].children.map(row => row.children)
export const cells = player => rows(player).flat()
export const shipCells = player => cells(player).filter(cell => cell.hasShip)
export const waterCells = player => cells(player).filter(cell => !cell.hasShip)
export const unhitWaterCells = player => waterCells(player).filter(cell => !cell.isHit)
export const unhitShipCells = player => shipCells(player).filter(cell => !cell.isHit)
export const attacker = players => players.find(player => player.attacker)
export const victims = players => players.filter(player => !player.attacker)

/** Click a cell like a player would and let the turn change finish. */
// Long enough for the turn to pass afterwards, local multiplayer's pause after a shot included (updateScore's
// HIT_PAUSE_MS, then the turn change's own queued steps). Fake timers: no real time passes.
export const click = async (cell, ms = 2000) => {
  cell.element.click()
  await settle(ms)
}

/** A bare 10 x 10 board of water tiles, with the point data filled in. */
export const makeBoard = () => treeloomMatrix.updateMatrixPoints(treeloomMatrix.square({ x: waterTile() }, 10))

/** All the cells the players' boards have been hit on. */
export const hitCells = player => cells(player).filter(cell => cell.isHit)

/** Keep letting game time pass until the final scores are on screen (or the limit runs out). */
export const playToTheEnd = async (limit = 600) => {
  for (let i = 0; i < limit && !document.querySelector('.final-scores'); i++) {
    await settle(1000)
  }
  return Boolean(document.querySelector('.final-scores'))
}

/**
 * The game keeps its timed queue and the attack lock in module state, so every test has to start with the lock off,
 * and end by letting everything queued finish - otherwise a test which stops mid-turn leaves the next one stuck.
 * Call once at the top of a test file.
 */
export const useGameLifecycle = () => {
  // A whole robot game is played inside some of these tests: about 2-3 seconds, which is half of Jest's default 5 seconds
  // even on an idle machine, so a busy one made them time out now and then.
  jest.setTimeout(60000)
  beforeEach(() => {
    jest.useFakeTimers()
    jest.spyOn(console, 'log').mockImplementation(() => {})
  })
  afterEach(async () => {
    await settle(60000)
    jest.useRealTimers()
    jest.restoreAllMocks()
  })
}

/** Start a game for two humans (player 1 attacks first) and let it settle. */
export const twoHumans = async () => {
  const game = startGame({ humans: 2 })
  await settle()
  return game
}

/** The other player in a two player game. */
export const other = (players, player) => players.find(p => p !== player)
