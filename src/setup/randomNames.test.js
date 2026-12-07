import { defaultPlayerName, NAME_KEY, randomLobbyName, randomPlayerName, rememberPlayerName } from './randomNames'

const memoryStore = () => {
  const values = new Map()
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)) }
}

describe('random names (CLOA-3)', () => {
  test('a player is an adjective and a noun, a lobby a prefix and a place, inside the lobby\'s limits', () => {
    expect(randomPlayerName(() => 0)).toBe('Silent Comet')
    expect(randomLobbyName(() => 0)).toBe('Nebula Lounge')
    for (let i = 0; i < 200; i++) {
      expect(randomPlayerName().length).toBeLessThanOrEqual(24)
      expect(randomLobbyName().length).toBeLessThanOrEqual(40)
    }
  })

  test('the player\'s own name, once used, is filled in instead of a random one', () => {
    const store = memoryStore()
    expect(defaultPlayerName(store, () => 0)).toBe('Silent Comet')
    rememberPlayerName('Joshua', store)
    expect(store.getItem(NAME_KEY)).toBe('Joshua')
    expect(defaultPlayerName(store, () => 0)).toBe('Joshua')
  })

  test('no storage, or storage that throws, still gives a name', () => {
    expect(defaultPlayerName(null, () => 0)).toBe('Silent Comet')
    const broken = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('denied') } }
    expect(defaultPlayerName(broken, () => 0)).toBe('Silent Comet')
    expect(() => rememberPlayerName('x', broken)).not.toThrow()
  })
})
