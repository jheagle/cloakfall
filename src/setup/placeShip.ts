import treeloom from 'treeloom'
import treeloomMatrix from 'treeloom-matrix'
import siFunciona from 'si-funciona'
import labelTile from '../cells/labelTile'
import buildShip from './buildShip'
import checkIfShipCell from '../utils/checkIfShipCell'
import type { Point } from 'treeloom-matrix/dist/point/types'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Board, Ship, ShipSpec } from '../types'

/**
 * Whether a ship of this length can go from start to end: a straight horizontal or vertical line of exactly that many
 * cells, inside the board, and not touching a ship which is already there.
 * @param board
 * @param start
 * @param end
 * @param length
 */
export const isValidPlacement = (board: Board, start: Point, end: Point, length: number): boolean => {
  const rows = board.children[0].children.length
  const columns = board.children[0].children[0].children.length
  const straight = start.x === end.x || start.y === end.y
  const cellCount = Math.abs(end.x - start.x) + Math.abs(end.y - start.y) + 1
  const inside = [start, end].every(p => p.x >= 0 && p.y >= 0 && p.x < columns && p.y < rows)
  if (!straight || cellCount !== length || !inside) {
    return false
  }
  return treeloomMatrix.getLinePoints(start, end).every(point => !checkIfShipCell(point, board))
}

/**
 * Place a ship from the player's chosen start and end points, if the placement is valid. Returns false if it is not.
 * @param board
 * @param shipInfo
 * @param start
 * @param end
 * @param view
 */
export const placeShip = (board: Board, shipInfo: ShipSpec, start: Point, end: Point, view: boolean = true): Ship | false =>
  isValidPlacement(board, start, end, shipInfo.size)
    ? buildShip(shipInfo, treeloomMatrix.getLinePoints(start, end), board, view)
    : false

/**
 * Take every ship off a board, leaving the cells as water (Clear, and Randomise before it places a new fleet).
 * @param board
 */
export const clearBoard = (board: Board): void => {
  treeloomMatrix.getLayerPoints(board, 0).forEach(p => {
    const tile = treeloomMatrix.getDomItemFromPoint(p, board) as unknown as DomItem
    treeloom.updateElement(labelTile(siFunciona.mergeObjectsMutable(tile, { hasShip: false, attributes: { style: { backgroundColor: '' } } }) as DomItem))
  })
}

/**
 * Pick a placed ship up again (CLOA-23): the ship with a part on this point leaves the fleet and the board, and its
 * spec comes back so it can be placed again, moved or turned. Null when no ship is there.
 * @param fleet the player's ships, changed in place
 * @param board
 * @param point
 */
export const liftShip = (fleet: Ship[], board: Board, point: Point): ShipSpec | null => {
  const index = fleet.findIndex(placed => placed.parts.some(part => part.point.x === point.x && part.point.y === point.y))
  if (index < 0) {
    return null
  }
  const [lifted] = fleet.splice(index, 1)
  lifted.parts.forEach(part => {
    const tile = treeloomMatrix.getDomItemFromPoint(part.point, board) as unknown as DomItem
    treeloom.updateElement(labelTile(siFunciona.mergeObjectsMutable(tile, { hasShip: false, attributes: { style: { backgroundColor: '' } } }) as DomItem))
  })
  return { name: lifted.name, size: lifted.parts.length }
}
