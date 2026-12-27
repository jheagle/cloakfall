import { defaultPlayerName, NAME_KEY, randomLobbyName, randomPlayerName, rememberPlayerName, uniqueName } from './randomNames'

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

describe('uniqueName (CLOA-3)', () => {
  test('a name already in the room gets the next number, in any case, within the name limit', () => {
    expect(uniqueName('Nova', ['Alice'])).toBe('Nova')
    expect(uniqueName('Nova', ['nova'])).toBe('Nova 2')
    expect(uniqueName('Nova', ['Nova', 'Nova 2'])).toBe('Nova 3')
    const long = 'x'.repeat(24)
    expect(uniqueName(long, [long])).toBe(`${'x'.repeat(22)} 2`)
  })
})
