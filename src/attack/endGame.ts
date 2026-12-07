import treeloom from 'treeloom'
import finalScore from '../components/layout/finalScore'
import updatePlayerStats from './updatePlayerStats'
import { getSession, stopGame } from '../setup/gameSession'
import { trackGameEnd } from '../track'
import type { DomItem, DomItemRoot } from 'treeloom/dist/domItem/types'
import type { Player } from '../types'

/**
 * Final state once a game is won (only one player remains). Local hot-seat's own finalScore screen (Play Again,
 * Change Settings, Main Menu) assumes one physical screen controlling the whole game - a remote room's own game
 * session overrides this via onGameOver (see gameSession.ts, server/gameplay.ts) with something that makes
 * sense for several independent, already-forwarding clients instead.
 * @param winner
 */
const endGame = (winner: Player): Player[] => {
  const parent = treeloom.getTopParentItem(winner) as DomItemRoot
  // Once per game: a second call (CLOA-38 found the final score rendered twice) changes nothing
  const session = getSession(parent)
  if (session.endedGeneration === session.generation) {
    return [winner]
  }
  const players = (winner.parentItem as DomItem).children as Player[]
  players.map(player => updatePlayerStats(player))
  winner = updatePlayerStats(winner, 'WINNER')
  // Single player: whether the human is the one left
  const humans = players.filter(player => !player.isRobot)
  trackGameEnd(
    parent,
    players.reduce((turns, player) => turns + (player.turnCnt || 0), 0),
    humans.length === 1 && players.length > 1 ? (winner.isRobot ? 'lost' : 'won') : undefined
  )
  const onGameOver = getSession(parent).onGameOver
  if (onGameOver) {
    onGameOver(players, parent)
  } else {
    treeloom.renderHtml(finalScore(players), parent.body)
  }
  // The game is over: skip every step still queued for it. A shot that landed alongside the last one had queued a stats
  // update that ran after this and turned the winner back into the attacker, so the player bar thought the game was
  // still on and kept the own board and banner over the final score on phones (CLOA-38)
  stopGame(parent)
  // Marked after stopGame (which moves to a new generation); the next game's startNewGame moves on again
  session.endedGeneration = session.generation
  return [winner]
}

export default endGame
