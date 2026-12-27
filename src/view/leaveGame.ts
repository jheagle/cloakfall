/**
 * The "Main menu" button above the board while ships are placed and the turn order is chosen (CLOA-62): the player bar
 * and its ☰ menu only come with the first turn, so until then the only way out was to reload the page.
 *
 * Like the bar it lives outside the game's tree, so online its taps aren't forwarded to the server. It offers what the ☰
 * menu does for leaving ("Quit to main menu", online "Leave game"), with the same question first, through the same
 * events (setup/gameActions.ts).
 */
import { GAME_ACTION_EVENT, GAME_ACTIONS_QUERY } from './controlPanel'
import type { GameAction } from './controlPanel'

/** The panels of the steps before the first turn: placing ships and choosing the order, local and online. */
const PANELS = '.placement, .remote-placement-panel, .remote-ordering'

/** Whether a step before the first turn is on screen: one of its panels is there and not hidden. */
export const isSettingUp = (main: Element): boolean =>
  Array.from(main.querySelectorAll<HTMLElement>(PANELS)).some(panel => !panel.closest('[style*="display: none"]'))

/** The action which leaves the game, if the game offers one now. */
const leaveAction = (main: Element): GameAction | undefined => {
  const query = new CustomEvent<{ actions: GameAction[] }>(GAME_ACTIONS_QUERY, { detail: { actions: [] } })
  main.dispatchEvent(query)
  return query.detail.actions.find(({ id }) => id === 'quit' || id === 'leave')
}

/**
 * Add the button to the page, above the game, shown only while the game is being set up. Returns a function that
 * removes it again.
 * @param main the game's <main> (setup/gameRoot.ts)
 */
export const installLeaveGame = (main: HTMLElement): (() => void) => {
  const doc = main.ownerDocument
  const element = doc.createElement('nav')
  element.className = 'leave-game'
  element.setAttribute('aria-label', 'Leave the game')
  element.hidden = true

  const createButton = (text: string, className: string, onClick: () => void): HTMLButtonElement => {
    const button = doc.createElement('button')
    button.type = 'button'
    button.className = className
    button.textContent = text
    button.addEventListener('click', onClick)
    return button
  }

  const question = doc.createElement('div')
  question.className = 'leave-game-question'
  question.hidden = true

  const setOpen = (open: boolean): void => {
    question.hidden = !open
    opener.setAttribute('aria-expanded', String(open))
  }
  const cancel = (): void => {
    setOpen(false)
    opener.focus()
  }
  const ask = (): void => {
    const action = leaveAction(main)
    if (!action) {
      return
    }
    const text = doc.createElement('p')
    text.textContent = action.confirm ?? ''
    const yes = createButton(action.confirmLabel ?? action.label, 'leave-game-yes', () => {
      setOpen(false)
      main.dispatchEvent(new CustomEvent(GAME_ACTION_EVENT, { detail: { action: action.id } }))
    })
    question.replaceChildren(text, yes, createButton('Cancel', 'leave-game-no', cancel))
    setOpen(true)
    yes.focus()
  }
  const opener = createButton('Main menu', 'leave-game-open', () => question.hidden ? ask() : cancel())
  opener.setAttribute('aria-expanded', 'false')
  element.append(opener, question)
  element.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !question.hidden) {
      cancel()
    }
  })
  main.before(element)

  const refresh = (): void => {
    const shown = isSettingUp(main)
    if (element.hidden === !shown) {
      return
    }
    element.hidden = !shown
    doc.body.classList.toggle('is-setting-up', shown)
    setOpen(false)
    if (shown) {
      // The lobby may have been scrolled down to its Start button: the board and this button are at the top
      doc.documentElement.scrollTop = 0
    }
  }
  // Before the next paint, so it never shows a moment too long or too late
  const observer = new MutationObserver(refresh)
  observer.observe(main, { subtree: true, childList: true, attributes: true, attributeFilter: ['style'] })
  refresh()

  return () => {
    observer.disconnect()
    element.remove()
    doc.body.classList.remove('is-setting-up')
  }
}

export default installLeaveGame
