import treeloom from 'treeloom'
import siFunciona from 'si-funciona'
import getAttackLock from './attackLock'
import queueTimeout from '../queue'
import updatePlayerStats from './updatePlayerStats'
import { applyLocalPlayerView } from './localPlayerView'
import { getSession } from '../setup/gameSession'
import { getGameMode } from '../setup/gameOptions'
import { endScan, useScan } from './scans'
import { clearHeatHint, showHeatHint, victimsOf } from './heatHint'
import { clearValidTargets, showValidTargets } from './validTargets'
import salvoShots from './salvoShots'
import { syncLocalTurnTimer } from '../setup/localTurnTimer'
import type { DomItem, DomItemRoot } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/** How long a human attacker's own lock stays on once their turn starts. This used to be 400ms to match a
 * board-resize animation (sass/game-pieces.sass's old per-turn `.matrix` resize, confirmed via git history -
 * `d1be1695`); that resize was removed later and nothing on `.player` itself has ever had a CSS transition to
 * wait out, so the original value outlived the thing it was timed to. It stays non-zero, just much shorter, for
 * the one real job it still does in local hot-seat: attackFleet.ts's guard only blocks attacking the *current*
 * attacker's own board, so without this lock a human could rapid-click several different victims inside what
 * should be a single turn. Remote play already blocks the same thing independently, by socket identity
 * (lobbyServer.ts's gameAction handler), so this is redundant there - but it costs nothing to keep uniform. */
const ATTACKER_LOCK_MS = 100

/**
 * Count a shot in the shooter's stats.
 * @param player
 * @param hitShip
 * @param sunkShip
 */
export const countShot = (player: Player, hitShip: boolean = false, sunkShip: number = 0): void => {
  if (hitShip) {
    ++player.attacks.hit
  } else {
    ++player.attacks.miss
  }
  if (sunkShip) {
    ++player.attacks.sunk
  }
}

/**
 * Local-only role recompute (never remote, which always sets onAttackerChanged above - that's what tells
 * hot-seat's own 'multi' apart from a remote room's identical GameMode). Hot-seat: the physical "whoever's
 * turn it is" is this mode's own "own" viewer, re-marked every turn so the role-based layout (see
 * localPlayerView.ts) follows whoever is currently holding the screen, human or robot. Solo: "own" is
 * always the one human, but target/summary still needs recomputing every turn - robots attack each other
 * too, not just the human, so a robot's own role genuinely changes depending on whose turn it actually is.
 * Robots-only needs no recompute at all - see startNewGame.ts's own one-time setup, never "own" either way.
 * @param player whose turn it is
 */
export const applyTurnView = (player: Player): void => {
  const root = treeloom.getTopParentItem(player as unknown as DomItem) as DomItemRoot
  const mode = getGameMode(root)
  if (mode === 'multi' || mode === 'solo') {
    const players = treeloom.getParentsByClass('boards', player as unknown as DomItem)[0].children as Player[]
    if (mode === 'solo') {
      applyLocalPlayerView(players, players.find(p => !p.isRobot) ?? null)
    } else if (!getSession(root).onAttackerChanged) {
      applyLocalPlayerView(players, player)
    }
  }
}

/**
 * Track player stats such as attacks and turns
 * @param player
 * @param hitShip
 * @param sunkShip
 */
const updatePlayer = (player: Player, hitShip?: boolean, sunkShip: number = 0): Player => {
  if (player.attacker) {
    countShot(player, hitShip, sunkShip)
  }
  player.attacker = !player.attacker
  // Local games with the turn timer on: start or stop the clock for this player's turn (localTurnTimer.ts)
  syncLocalTurnTimer(player)
  const attackLock = getAttackLock(player)
  attackLock.isLocked = true
  // A human's heat-map hint shows on the boards they attack for the length of their turn
  // A human sees which cells of the boards they attack can still be hit
  if (!player.isRobot) {
    queueTimeout(player, () => victimsOf(player).forEach(victim => player.attacker ? showValidTargets(victim) : clearValidTargets(victim)), 0)
  }
  if (player.attacker && player.showHint) {
    player.showHint = useScan(player)
  }
  if (!player.isRobot && player.showHint) {
    queueTimeout(player, () => victimsOf(player).forEach(victim => player.attacker ? showHeatHint(victim) : clearHeatHint(victim)), 0)
  }
  if (!player.attacker) {
    endScan(player)
  }
  if (player.attacker) {
    const root = treeloom.getTopParentItem(player as unknown as DomItem) as DomItemRoot
    if (!player.isRobot) {
      queueTimeout(player, () => { attackLock.isLocked = false }, ATTACKER_LOCK_MS)
      // Remote play only (see gameSession.ts) - starts/resets this player's own turn-timeout deadline. Fired
      // synchronously, right as the turn actually begins, not queued - a queued call would start the clock
      // late relative to the real wall-clock deadline a remote client is shown.
      getSession(player as unknown as DomItem).onAttackerChanged?.(player, root)
    }
    applyTurnView(player)
    player.extraShots = 0
    player.shotsLeft = salvoShots(player)
    ++player.turnCnt
  } else {
    queueTimeout(player, () => { attackLock.isLocked = false }, 0)
  }
  // Only the player whose turn it is is highlighted: a yellow outline on their panel (and "firing" in the player bar).
  // The boards they can attack are not marked any more: the player bar shows one at a time on a phone
  queueTimeout(player, () => {
    treeloom.updateElement(siFunciona.mergeObjectsMutable(player, { attributes: { style: { outline: player.attacker ? '3px solid yellow' : 'none' } } }) as DomItem)
  }, 0)
  queueTimeout(player, () => updatePlayerStats(player, player.attacker ? 'ATTACKER' : `${Math.round(player.status * 100) / 100}%`), 0)
  return player
}

export default updatePlayer
