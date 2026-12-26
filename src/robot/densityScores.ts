// Deep imports, not the full 'treeloom-matrix' barrel - this module is deliberately kept free of any DOM dependency
// (it runs in plain Node, not jsdom). getLinesOfLength and point are both pure. (The barrel would also load in plain
// Node now - treeloom builds its document lazily since treeloom#121 - but these two are all this module needs.)
import getLinesOfLength from 'treeloom-matrix/dist/line/getLinesOfLength'
import point from 'treeloom-matrix/dist/point/point'

export interface Cell {
  x: number
  y: number
}

export interface RemainingShip {
  length: number
  /** The cells of this ship already known to be hit. Empty for a ship nothing has touched yet. */
  hits: Cell[]
}

export interface ShotState {
  size: number
  /** Cells that were attacked and missed. */
  misses: Cell[]
  /** Every cell known to be a ship part that was hit, including those of sunk ships. */
  hits: Cell[]
  /** The ships which are not yet sunk. */
  remaining: RemainingShip[]
  /** Hits on unsunk ships when nobody knows which ship each one struck (the house rule in setup/gameOptions.ts). */
  unnamedHits?: Cell[]
}

/** Extra weight for placements which explain a ship that is already damaged, relative to a fresh ship. */
export const DAMAGED_WEIGHT = 100

/** Extra weight for an unattacked cell next to a hit on a ship which is not yet sunk, the partial-hit follow-up. */
export const ADJACENT_WEIGHT = 100

const edgeNeighbours = (cell: Cell): Cell[] => [{ x: cell.x + 1, y: cell.y }, { x: cell.x - 1, y: cell.y }, { x: cell.x, y: cell.y + 1 }, { x: cell.x, y: cell.y - 1 }]

const keyOf = (cell: Cell): string => `${cell.x},${cell.y}`

const placementsOf = (size: number, length: number): Cell[][] =>
  getLinesOfLength(point(size, size, 0), length)

/** The same facts as a ShotState, as sets to look cells up in. */
interface KnownCells {
  misses: Set<string>
  hits: Set<string>
  unnamed: Set<string>
}

const knownCells = (state: ShotState): KnownCells => ({
  misses: new Set(state.misses.map(keyOf)),
  hits: new Set(state.hits.map(keyOf)),
  unnamed: new Set((state.unnamedHits ?? []).map(keyOf))
})

/**
 * How much a placement counts for a ship: 0 when the ship can't be there, 1 when it can, and more when it explains
 * hits. It must avoid misses, cover all of the ship's own known hits, and touch no hit known to be another ship's. An
 * unnamed hit may be this ship's: each one covered adds weight, but not all of its cells can be hit, or it had sunk.
 * @param placement
 * @param ship
 * @param known
 * @param damagedWeight
 */
const placementWeight = (placement: Cell[], ship: RemainingShip, known: KnownCells, damagedWeight: number): number => {
  const keys = placement.map(keyOf)
  const own = new Set(ship.hits.map(keyOf))
  if (keys.some(key => known.misses.has(key))) return 0
  if (keys.some(key => known.hits.has(key) && !own.has(key) && !known.unnamed.has(key))) return 0
  if (![...own].every(key => keys.includes(key))) return 0
  if (own.size) return damagedWeight
  const unnamed = keys.filter(key => known.unnamed.has(key)).length
  if (unnamed === keys.length) return 0
  return unnamed ? damagedWeight * unnamed : 1
}

/**
 * Score every cell by how many ways the remaining ships could still cover it. Each ship contributes every placement
 * consistent with what is known: it avoids misses, covers all of its own known hits, and touches no other ship's hit.
 * Cells already attacked score zero. Unattacked cells next to a hit on an unsunk ship then get the adjacent weight on top.
 * @param state
 * @param damagedWeight
 * @param adjacentWeight
 */
export const scoreTargets = (state: ShotState, damagedWeight: number = DAMAGED_WEIGHT, adjacentWeight: number = ADJACENT_WEIGHT): number[][] => {
  const scores = Array.from({ length: state.size }, () => Array(state.size).fill(0))
  const known = knownCells(state)
  const { misses: missKeys, hits: hitKeys } = known
  for (const ship of state.remaining) {
    for (const placement of placementsOf(state.size, ship.length)) {
      const weight = placementWeight(placement, ship, known, damagedWeight)
      if (!weight) continue
      for (const cell of placement) {
        if (!hitKeys.has(keyOf(cell)) && !missKeys.has(keyOf(cell))) {
          scores[cell.y][cell.x] += weight
        }
      }
    }
  }
  for (const hit of [...state.remaining.flatMap(ship => ship.hits), ...(state.unnamedHits ?? [])]) {
    for (const cell of edgeNeighbours(hit)) {
      const inside = cell.x >= 0 && cell.y >= 0 && cell.x < state.size && cell.y < state.size
      if (inside && !hitKeys.has(keyOf(cell)) && !missKeys.has(keyOf(cell))) {
        scores[cell.y][cell.x] += adjacentWeight
      }
    }
  }
  return scores
}

/**
 * The unattacked cells which have the highest score. Empty when no score is above zero.
 * @param scores
 */
export const bestTargets = (scores: number[][]): Cell[] => {
  const best = Math.max(0, ...scores.flat())
  if (best === 0) return []
  const cells: Cell[] = []
  scores.forEach((row, y) => row.forEach((score, x) => {
    if (score === best) cells.push({ x, y })
  }))
  return cells
}

/**
 * The chance that each unattacked cell holds a part of some remaining ship. Each ship's placements are weighted as in
 * scoreTargets, then turned into a share of that ship's total, so a ship counts once however many placements it has.
 * Not used by the game's robot yet: it is kept for game styles where the chance of a hit matters more than elimination.
 * @param state
 * @param damagedWeight
 */
export const hitChances = (state: ShotState, damagedWeight: number = DAMAGED_WEIGHT): number[][] => {
  const chances = Array.from({ length: state.size }, () => Array(state.size).fill(0))
  const known = knownCells(state)
  const { misses: missKeys, hits: hitKeys } = known
  for (const ship of state.remaining) {
    const counts = Array.from({ length: state.size }, () => Array(state.size).fill(0))
    let total = 0
    for (const placement of placementsOf(state.size, ship.length)) {
      const weight = placementWeight(placement, ship, known, damagedWeight)
      if (!weight) continue
      total += weight
      for (const cell of placement) {
        if (!hitKeys.has(keyOf(cell)) && !missKeys.has(keyOf(cell))) {
          counts[cell.y][cell.x] += weight
        }
      }
    }
    if (total > 0) {
      counts.forEach((row, y) => row.forEach((count, x) => { chances[y][x] += count / total }))
    }
  }
  return chances
}
