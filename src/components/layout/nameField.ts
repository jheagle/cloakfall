import type { DomItemConfig } from 'treeloom/dist/domItem/types'

export interface NameFieldOptions {
  /** The input's id, name and class. */
  id: string
  label: string
  kind: 'player' | 'lobby'
  /** The longest name. Online it's the lobby's own limit (server/validate.ts). */
  max: number
  /** The listener of the screen it's on, which passes its events to nameFieldControl (setup/nameFieldControl.ts). */
  listenerFunc: string
}

/**
 * A name field (CLOA-3): filled with a random or remembered name when its screen opens, all selected on focus so typing
 * replaces it, with a dice button for another random name and a × to clear it.
 * @param options
 */
const nameField = ({ id, label, kind, max, listenerFunc }: NameFieldOptions): DomItemConfig => {
  const listener = [{ listenerFunc, listenerArgs: {}, listenerOptions: false }]
  return {
    nodeName: 'div',
    attributes: { className: 'form-group name-field' },
    children: [
      { nodeName: 'label', attributes: { for: id, innerText: label } },
      {
        nodeName: 'div',
        attributes: { className: 'name-row' },
        children: [
          {
            nodeName: 'input',
            attributes: { id, name: id, type: 'text', required: '', maxlength: max, autocomplete: 'off', className: `random-name ${id}`, 'data-kind': kind },
            eventListeners: { focus: listener }
          },
          { nodeName: 'button', attributes: { className: 'name-dice', type: 'button', 'data-field': id, 'aria-label': `New random ${kind === 'lobby' ? 'lobby name' : 'name'}`, title: 'New random name', innerHTML: '&#127922;' }, eventListeners: { click: listener } },
          { nodeName: 'button', attributes: { className: 'name-clear', type: 'button', 'data-field': id, 'aria-label': `Clear ${label.toLowerCase()}`, title: 'Clear', innerHTML: '&times;' }, eventListeners: { click: listener } }
        ]
      }
    ]
  }
}

export default nameField
