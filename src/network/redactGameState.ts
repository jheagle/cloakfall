import treeloomMatrix from 'treeloom-matrix'
import siFunciona, { htmlEscape } from 'si-funciona'
import checkIfHitCell from '../utils/checkIfHitCell'
import labelTile from '../cells/labelTile'
import { roleFor } from '../attack/playerView'
import { getNameWhenDestroyed } from '../setup/gameOptions'
import { remotePlacementStage } from '../setup/remotePlacement'
import type { RemoteStage } from '../setup/remotePlacement'
import { PLAYER_CONTROLS_CLASS } from '../components/pieces/playerStats'
import type { DomItem } from 'treeloom/dist/domItem/types'
import type { Board, Player, Ship, Tile } from '../types'

/**
 * Take the sensor scan's shading (attack/heatHint.ts: each cell's border colour) off a board clone, for every viewer
 * but the attacker who switched it on. The scan only uses what everyone can see, so this hides nothing secret: it
 * keeps one player's hint, and its noise, off everyone else's screen.
 * @param board a clone, changed in place
 */
export const removeHeatShading = (board: Board): Board => {
  treeloomMatrix.getLayerPoints(board, 0).forEach(point => {
    const style = ((treeloomMatrix.getDomItemFromPoint(point, board) as Tile).attributes as { style?: { borderColor?: string } } | undefined)?.style
    if (style) {
      delete style.borderColor
    }
  })
  return board
}

/**
 * A redacted clone of a board: every tile is kept (same count, same tree position - nothing is removed, so it
 * stays renderable and clickable exactly like a local board), but hasShip is set to false on any tile that is
 * neither hit nor on the viewer's own board. Which cells to redact is read from the real board, matching the
 * rule the robot's own targeting already follows (see robot/densityTargets.ts's buildShotState), generalized
 * from "what the AI may read" to "what a remote viewer may be sent" - only the hidden tiles' hasShip is mutated
 * on the clone.
 *
 * setViewShip (src/cells/setViewShip.ts) also bakes a grey `backgroundColor` directly onto a ship tile's own
 * `attributes.style` the moment it is placed - meant for local play, where seeing your own ship as you place it
 * is the point. That baked style survives this clone untouched unless cleared here too, which would leak every
 * unhit ship's exact position through the rendered colour even with hasShip correctly hidden - clearing it only
 * for the same cells hasShip is cleared for keeps a legitimate hit's own red/white colouring (set afterwards by
 * colourHitCell, both colours equally public) untouched.
 * @param board
 * @param ownBoard whether the viewer this is being redacted for owns this board
 */
export const redactBoard = (board: Board, ownBoard: boolean): Board => {
  const clone = siFunciona.cloneObject(board) as Board
  treeloomMatrix.getLayerPoints(board, 0).forEach(point => {
    if (ownBoard || checkIfHitCell(point, board)) {
      return
    }
    const tile = treeloomMatrix.getDomItemFromPoint(point, clone) as Tile
    tile.hasShip = false
    const style = (tile.attributes as { style?: { backgroundColor?: string } } | undefined)?.style
    if (style) {
      delete style.backgroundColor
    }
    // The accessible name follows the colour (labelTile), so it is recomputed too: "B4, ship" must not survive either
    labelTile(tile)
  })
  return clone
}

/**
 * A ship, reduced to what is always public: its name, length and status - never its parts' positions. parts is
 * kept as an array of the right length (playerStats reads parts.length), but its entries are placeholders - a
 * ship's parts are the same Tile objects the board holds, so leaving them as-is on a redacted clone would leak
 * exact ship position through this second path even with the board's own tiles correctly redacted.
 * With the house rule "Name ships only when destroyed", a damaged ship's status is secret too: it reads as unhit.
 * @param ship
 * @param nameWhenDestroyed
 */
const redactShip = (ship: Ship, nameWhenDestroyed: boolean): Ship => ({
  name: ship.name,
  status: nameWhenDestroyed && ship.status > 0 ? 100 : ship.status,
  parts: ship.parts.map(() => ({} as Tile))
})

/** The class name of an item, if it has one - the same lightweight check used throughout this file. */
const classNameOf = (item: DomItem): string | undefined => (item.attributes as { className?: string } | undefined)?.className

/**
 * A clone of a panel with every one of its own controls (anything but its message, which is never secret - ship
 * sizes are public fleet knowledge, only position is hidden) disabled - used for a remote placement/ordering
 * panel that is not this viewer's own to interact with. Builds a new object rather than mutating the given one,
 * since it is already part of an outer clone (redactPlayer/redactGameBody) that must stay independent of the
 * real tree.
 * @param panel
 */
const disableControls = (panel: DomItem): DomItem => ({
  ...panel,
  children: panel.children.map(child => classNameOf(child)?.endsWith('-message')
    ? child
    : { ...child, attributes: { ...child.attributes, disabled: true } } as DomItem)
}) as DomItem

/**
 * The ordering panel as everyone but the host sees it: no buttons (only the host decides the order, and a disabled
 * button that never works looks like something you have to do), and a message that says who is choosing, so a guest
 * who has pressed Ready knows everyone is ready and the next move is the host's. Once the order is being drawn or is
 * set, everyone sees the same message.
 * @param panel the ordering panel's clone
 * @param hostName
 * @param stage
 */
export const guestOrderingPanel = (panel: DomItem, hostName: string, stage: RemoteStage | null): DomItem => {
  // Escaped: a name is whatever a player typed, and the message is HTML
  const host = htmlEscape(hostName)
  const waiting: Partial<Record<RemoteStage, string>> = {
    choosing: `All players are ready. ${host} is choosing who goes first.`,
    ordering: `All players are ready. ${host} is setting the order.`
  }
  const disabled = disableControls(panel)
  return {
    ...disabled,
    children: disabled.children.map(child => {
      if (classNameOf(child)?.endsWith('-message')) {
        const text = stage === null ? undefined : waiting[stage]
        return text === undefined ? child : { ...child, attributes: { ...child.attributes, innerHTML: text } } as DomItem
      }
      return { ...child, attributes: { ...child.attributes, style: { ...(child.attributes as { style?: object }).style, display: 'none' } } } as DomItem
    })
  } as DomItem
}

/**
 * A clone of a player's own stats panel with its player-controls entirely removed - used for anyone else's
 * own panel, as rendered for a viewer who is not that player. The only control remote play ever puts there is
 * the hint checkbox (the own-ships checkbox is solo-mode only, never present in a multiplayer game - see
 * playerStats.ts), which toggles THAT player's own showHint preference: hintListener.ts resolves whichever
 * player owns the clicked element, regardless of who actually clicked it, so left as-is a viewer could flip
 * another player's own hint setting from their own screen, and would see a checkbox that is really none of
 * their business in the first place. Name and ship list are never secret, so nothing else here needs touching.
 * @param stats
 */
const hidePlayerControls = (stats: DomItem): DomItem => ({
  ...stats,
  children: stats.children.filter(child => classNameOf(child) !== PLAYER_CONTROLS_CLASS)
}) as DomItem

/**
 * One player, redacted for a given viewer: a clone of the real player, with its board and fleet redacted per
 * redactBoard/redactShip (and the sensor scan's shading removed unless the viewer is the attacker who has it on), its own placement panel disabled, and its own hint checkbox removed entirely, all
 * unless this is that player's own viewer. A robot's style is left out. Everything else (name, colour, robot/human, overall status, whose
 * turn it is) passes through unchanged. children is kept in step with whichever of its own entries changed, by
 * index, rather than assumed to always be exactly [turn-badge, board, stats] - a remote game's own fourth
 * child (its placement panel) would otherwise silently be dropped.
 * @param player
 * @param viewer
 */
export const redactPlayer = (player: Player, viewer: Player): Player => {
  const clone = siFunciona.cloneObject(player) as Player
  // How a robot plays is for the players to find out
  clone.robotStyle = null
  const boardIndex = clone.children.indexOf(clone.board)
  clone.board = redactBoard(player.board, player === viewer)
  // The sensor scan's shading is for the attacker who switched it on, during their turn (heatHint.ts)
  if (!(viewer.attacker && viewer.showHint)) {
    removeHeatShading(clone.board)
  }
  if (boardIndex !== -1) {
    clone.children[boardIndex] = clone.board
  }
  const nameWhenDestroyed = getNameWhenDestroyed(player)
  clone.shipFleet = player.shipFleet.map(ship => redactShip(ship, nameWhenDestroyed))
  if (player !== viewer) {
    const panelIndex = clone.children.findIndex(child => classNameOf(child) === 'remote-placement-panel')
    if (panelIndex !== -1) {
      clone.children[panelIndex] = disableControls(clone.children[panelIndex])
    }
    const statsIndex = clone.children.indexOf(clone.playerStats)
    if (statsIndex !== -1) {
      clone.playerStats = hidePlayerControls(clone.playerStats)
      clone.children[statsIndex] = clone.playerStats
    }
  }
  return clone
}

/**
 * The whole game, redacted for one viewer: every player, each with their own board redacted according to whether
 * `viewer` owns it. This is what is safe to send to a remote client for `viewer`'s own connection - it contains
 * nothing about any board's hidden ship positions except the viewer's own, and - unlike a flat data snapshot -
 * it is still a real, renderable, clickable DomItem tree: a remote client can inflate and render it with the
 * exact same components local play already uses, and forward its clicks the same way.
 * @param players
 * @param viewer
 */
export const redactGameState = (players: Player[], viewer: Player): Player[] => players.map(player => redactPlayer(player, viewer))

/**
 * Reduces the boards wrapper to just `viewer`'s own player while placement is actively running - nobody else's
 * board or placement panel is sent at all, not just hidden with CSS. A first version of this function did
 * exactly that (hide via a `placing-hidden` class, every player still present, same shape as the server's own
 * tree), because trimming the array broke treeloom's own *position*-based forwarding at the time
 * (setForwardEvents/getItemByPath resolved a click by the index a tile sat at in the tree, which a joiner's own
 * trimmed view - always player 0 to themselves, never to the server - did not match: "remote player was unable
 * to click or update anything during placement", a real reported bug, not a guess). Forwarding resolves by a
 * stable id now instead (see treeloom's getItemById, treeloom#95), which does not care whether the two trees
 * are even the same shape, so the actual data-minimizing version is safe again - another player's own
 * placement never needs to reach a viewer's screen at all, closing the devtools-visible gap PR #132's
 * server-side ownership check already defends against independently (this is "also don't send it", not a
 * replacement for "also don't trust it").
 * @param players the real players, same order as redactedPlayers - redactPlayer's own siFunciona.cloneObject
 * means a redacted entry is never === viewer, even for viewer's own, so the real references are what decide
 * which one to keep
 * @param redactedPlayers
 * @param viewer
 */
const applyPlacingView = (players: Player[], redactedPlayers: Player[], viewer: Player): Player[] => redactedPlayers.filter((_, i) => players[i] === viewer)

/**
 * Marks each already-redacted player with which role they play in `viewer`'s own current view (see
 * playerView.ts's roleFor) - only ever adds a class, never touches the board/fleet data itself, which is
 * already correctly redacted either way. The new client-side CSS this enables is what actually turns a
 * `summary` role plainer (no highlighting, no animation) - nothing here removes any content.
 *
 * Takes the real (pre-redaction) players alongside their already-redacted clones, in the same order, rather
 * than deciding each role from the redacted list alone: redactPlayer's own siFunciona.cloneObject means a
 * redacted entry is never === viewer any more, even for viewer's own - roleFor's identity check needs the
 * real reference to ever resolve 'own' correctly.
 * @param players the real players, same order as redactedPlayers
 * @param redactedPlayers
 * @param viewer
 */
const applyPlayerView = (players: Player[], redactedPlayers: Player[], viewer: Player): Player[] => redactedPlayers.map((redacted, i) => ({
  ...redacted,
  attributes: { ...redacted.attributes, className: `player role-${roleFor(players[i], viewer)}` }
})) as Player[]

/**
 * A whole screen's worth of game state, redacted for one viewer - the boards wrapper's own children replaced with
 * redactGameState's result, and (for a remote game) the global ordering panel's own Random/Set order controls
 * disabled for anyone but the host - players[0] is always the room's host for as long as any game of theirs is
 * running (the host is always the first to join a room, and the whole room closes if they ever leave, so this
 * holds without needing to thread a separate host id through here). The final-score screen's own Play Again
 * button is left exactly as sent - any player may click it, since all it ever does for its own clicker is show
 * the room's own waiting room again, nothing that needs a host check. Everything else (the robots-only
 * show-all-ships control, if present) is kept as is, since none of it carries anything secret. This is what a
 * remote client actually renders and interacts with: the exact same markup local play already uses, inflated
 * from this instead of built fresh.
 *
 * While placement is actively running (remotePlacementStage(body) === 'placing'), only `viewer`'s own player
 * is sent at all (see applyPlacingView) - nobody else's board, panel or deadline reaches this viewer's screen
 * during placement. Every other stage (choosing/ordering/shuffling/chosen) still includes and shows everyone,
 * same as today - the host needs to see and click every player's board to set the order. Once placement is
 * over entirely (stage is null), applyPlayerView marks each player's role for this viewer, so the client's own
 * CSS can style a `summary` player plainer.
 * @param body
 * @param players
 * @param viewer
 */
export const redactGameBody = (body: DomItem, players: Player[], viewer: Player): DomItem => {
  const clone = siFunciona.cloneObject(body) as DomItem
  const boardsIndex = clone.children.findIndex(child => classNameOf(child) === 'boards')
  if (boardsIndex !== -1) {
    const stage = remotePlacementStage(body)
    const redacted = redactGameState(players, viewer)
    const withView = stage === 'placing'
      ? applyPlacingView(players, redacted, viewer)
      : stage === null
        ? applyPlayerView(players, redacted, viewer)
        : redacted
    clone.children[boardsIndex] = { ...clone.children[boardsIndex], children: withView } as unknown as DomItem
  }
  const orderingIndex = clone.children.findIndex(child => classNameOf(child) === 'remote-ordering')
  if (orderingIndex !== -1 && viewer !== players[0]) {
    clone.children[orderingIndex] = guestOrderingPanel(clone.children[orderingIndex], players[0].name, remotePlacementStage(body))
  }
  return clone
}
