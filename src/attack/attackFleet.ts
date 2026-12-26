import treeloom from 'treeloom'
import treeloomMatrix from 'treeloom-matrix'
import getAttackLock from './attackLock'
import setHit from '../cells/setHit'
import updatePlayerStats from './updatePlayerStats'
import updateScore from './updateScore'
import labelTile from '../cells/labelTile'
import { getNameWhenDestroyed } from '../setup/gameOptions'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Player, Ship, Tile } from '../types'

/**
 * Name the ship a hit struck, on the hit cell itself: its name, and how many of its parts are hit so far out of its
 * size (Cruiser, 1 of 3). The player bar shows it as the shot lands (view/shotWatcher.ts, view/playerBar.ts). Only a
 * hit cell carries these, and a hit is public: ship names and sizes are public fleet knowledge (the online redaction
 * sends them to everyone, network/redactGameState.ts), and a hit cell is sent as it is, so this never reveals where an
 * unhit part is.
 * @param cell the cell just hit
 * @param ship the ship it belongs to
 */
export const nameHitShip = (cell: Tile, ship: Ship): void => {
  cell.attributes['data-ship'] = ship.name
  cell.attributes['data-ship-hits'] = String(ship.parts.filter(part => part.isHit).length)
  cell.attributes['data-ship-size'] = String(ship.parts.length)
  // The board shows the initial on the cell (matrix.sass; M, D, P, C and S are unique in the default fleet), so a
  // hit says which ship without a colour (CLOA-39)
  cell.attributes['data-ship-initial'] = ship.name.charAt(0).toUpperCase()
}

/**
 * Give every cell of a ship that just sank the sunk look (matrix.sass's [data-sunk]): every part is hit by then, so
 * this reveals nothing new, only which hits belong together (CLOA-39).
 * @param ship the ship that sank
 * @param except a cell rendered by its own path (the one just hit: configureHtml renders it, after a pause for a robot)
 */
export const markSunk = (ship: Ship, except?: Tile): void => {
  ship.parts.forEach(part => {
    part.attributes['data-sunk'] = 'true'
    if (part !== except && part.element) {
      treeloom.updateElement(labelTile(part) as unknown as DomItem)
    }
  })
}

/**
 * Perform attack on an enemy board / cell
 * @param target
 */
const attackFleet = (target: Tile): Player[] => {
  const attackLock = getAttackLock(target)
  let player = treeloom.getParentsByClass('player', target)[0] as Player
  const players = treeloom.getParentsByClass('boards', target)[0].children as Player[]
  // Player cannot attack themselves (current attacker), if they have bad status, or a cell which was already hit
  if (player.status <= 0 || player.attacker || attackLock.isLocked || target.isHit) {
    return players
  }
  // Update cell to hit
  const hitCell = setHit(player.board, target.point.x, target.point.y, target.point.z, players.reduce((p1, p2) => p1.attacker ? p1 : p2).isRobot)
  let hitShip: Ship | false = false
  let sunkShip = 0
  const nameWhenDestroyed = getNameWhenDestroyed(player)
  if (hitCell.hasShip) {
    let status = 0
    // Update all ship status and player status by checking all ships / parts
    player.shipFleet.map((ship) => {
      // Get all healthy ships
      const healthy = ship.parts.filter((part) => {
        if (treeloomMatrix.areEqualPoints(part.point, target.point)) {
          hitShip = ship
        }
        return !part.isHit
      })
      // Create percentage health status
      ship.status = healthy.length / ship.parts.length * 100
      // Create sum of ship status
      status += ship.status
      return ship
    })
    // Divide sum of ship statuses by number of ships to get player status
    player.status = status / player.shipFleet.length
    if (nameWhenDestroyed) {
      // The share of the whole fleet's parts instead: an average of the ships drops more for a hit on a small ship,
      // which would tell which one it was
      const parts = player.shipFleet.flatMap(ship => ship.parts)
      player.status = parts.filter(part => !part.isHit).length / parts.length * 100
    }
  }
  if (hitShip) {
    // TS cannot track the reassignment inside the map() callback above, hitShip is really a Ship here
    const theHitShip = hitShip as unknown as Ship
    // Check if the hit ship was sunk
    sunkShip = theHitShip.status <= 0 ? theHitShip.parts.length : 0
    if (!nameWhenDestroyed) {
      nameHitShip(hitCell, theHitShip)
    } else if (sunkShip) {
      // Its earlier hits were not named when they landed
      theHitShip.parts.forEach(part => nameHitShip(part, theHitShip))
    }
    if (sunkShip) {
      markSunk(theHitShip, hitCell)
    }
    // A human's shot was rendered by setHit before it was named: render it again with its ship (a robot's shot is
    // rendered after its pause, by then named)
    if (hitCell.element && hitCell.attributes['data-shot']) {
      treeloom.updateElement(labelTile(hitCell) as unknown as DomItem)
    }
    player = updatePlayerStats(player, `${Math.round(player.status * 100) / 100}%`)
  }
  return updateScore(hitCell.hasShip, sunkShip, players)
}

export default attackFleet
