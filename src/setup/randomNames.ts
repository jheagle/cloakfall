/**
 * Random, space-themed default names for the online forms (CLOA-3), so a host or a guest can just press Create or Join:
 * a player is an adjective and a noun ("Silent Comet"), a lobby a prefix and a place ("Nebula Lounge"). The player's
 * own name, once used, is remembered on this device and filled in instead.
 */

const ADJECTIVES = ['Silent', 'Cosmic', 'Stellar', 'Lunar', 'Solar', 'Rogue', 'Hidden', 'Swift', 'Crimson', 'Frozen',
  'Distant', 'Bright', 'Shadow', 'Quantum', 'Orbital', 'Galactic', 'Wandering', 'Radiant', 'Phantom', 'Iron']
const NOUNS = ['Comet', 'Nova', 'Pulsar', 'Quasar', 'Meteor', 'Orbit', 'Nebula', 'Voyager', 'Falcon', 'Ranger',
  'Pilot', 'Captain', 'Drifter', 'Specter', 'Raven', 'Wolf', 'Star', 'Eclipse', 'Horizon', 'Asteroid']
const LOBBY_PREFIXES = ['Nebula', 'Orion', 'Andromeda', 'Asteroid', 'Galaxy', 'Starlight', 'Cosmos', 'Eclipse', 'Comet',
  'Supernova', 'Meteor', 'Saturn', 'Jupiter', 'Mars', 'Lunar', 'Solar', 'Deep Space', 'Black Hole', 'Stardust', 'Zenith']
const LOBBY_PLACES = ['Lounge', 'Battle', 'Zone', 'Station', 'Outpost', 'Arena', 'Hangar', 'Base', 'Harbor', 'Sector']

/** The localStorage key that remembers the player's own name on this device. */
export const NAME_KEY = 'cloakfall-name'

const pick = <T>(list: T[], random: () => number): T => list[Math.floor(random() * list.length)]

/** A random player name, like "Silent Comet" (at most 19 characters, inside the lobby's 24). */
export const randomPlayerName = (random: () => number = Math.random): string => `${pick(ADJECTIVES, random)} ${pick(NOUNS, random)}`

/** A random lobby name, like "Nebula Lounge" (at most 18 characters, inside the lobby's 40). */
export const randomLobbyName = (random: () => number = Math.random): string => `${pick(LOBBY_PREFIXES, random)} ${pick(LOBBY_PLACES, random)}`

/** The page's localStorage, or null where there is none (or reading it throws). */
const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null
  } catch {
    return null
  }
}

/** The player's remembered name, or a random one. */
export const defaultPlayerName = (store: Storage | null = storage(), random: () => number = Math.random): string => {
  try {
    const saved = store?.getItem(NAME_KEY)?.trim()
    if (saved) {
      return saved
    }
  } catch {}
  return randomPlayerName(random)
}

/** Remember the name the player used (after a room took it). */
export const rememberPlayerName = (name: string, store: Storage | null = storage()): void => {
  try {
    store?.setItem(NAME_KEY, name)
  } catch {}
}

/**
 * A name told apart from the others in the game or room (CLOA-3): "Nova", then "Nova 2", "Nova 3"... (any case counts
 * as the same), shortened to keep within `max` characters.
 * @param name
 * @param taken
 * @param max
 */
export const uniqueName = (name: string, taken: string[], max: number = 24): string => {
  const used = new Set(taken.map(other => other.toLowerCase()))
  if (!used.has(name.toLowerCase())) {
    return name
  }
  for (let number = 2; ; number++) {
    const suffix = ` ${number}`
    const candidate = `${name.slice(0, max - suffix.length).trimEnd()}${suffix}`
    if (!used.has(candidate.toLowerCase())) {
      return candidate
    }
  }
}
