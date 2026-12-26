import { randomLobbyName, randomPlayerName } from './randomNames'

/** A random name for a name field (components/layout/nameField.ts): a lobby name, or a player name. */
const randomNameFor = (input: HTMLInputElement): string => input.dataset.kind === 'lobby' ? randomLobbyName() : randomPlayerName()

/** The name fields' own controls (CLOA-3): select all on focus, so typing replaces the name; the dice for another
 * random name; × to clear it. Whether the event was one of them. */
const nameFieldControl = (e: Event): boolean => {
  const target = e.target as HTMLElement
  if (e.type === 'focus' && target instanceof HTMLInputElement) {
    target.select()
    return true
  }
  const field = target.dataset?.field
  const input = field ? target.ownerDocument.getElementById(field) as HTMLInputElement | null : null
  if (!input) {
    return false
  }
  if (target.classList.contains('name-dice')) {
    // No focus: on a phone that would open the keyboard for a name the player only wanted to re-roll
    input.value = randomNameFor(input)
  } else if (target.classList.contains('name-clear')) {
    input.value = ''
    input.focus()
  } else {
    return false
  }
  return true
}

export default nameFieldControl
