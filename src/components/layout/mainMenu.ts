import treeloom from 'treeloom'
import { releaseNotesUrl, version } from '../../version'
import { aboutSection } from './credits'
import type { DomItem } from 'treeloom/dist/domItem/types'

const listener = (listenerFunc: string) => [{ listenerFunc, listenerArgs: {}, listenerOptions: false }]

/**
 * A name field for the online forms (CLOA-3): filled with a random or remembered name when its form opens
 * (remoteListener.ts), all selected on focus so typing replaces it, with a dice button for another random name and a ×
 * to clear it. maxlength is the lobby's own limit (server/validate.ts), so a name can't be too long.
 * @param id
 * @param label
 * @param kind
 * @param max
 */
const nameField = (id: string, label: string, kind: 'player' | 'lobby', max: number): object => ({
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
          attributes: { id, name: id, type: 'text', required: '', maxlength: max, autocomplete: 'off', className: 'random-name', 'data-kind': kind },
          eventListeners: { focus: listener('remoteListener') }
        },
        { nodeName: 'button', attributes: { className: 'name-dice', type: 'button', 'data-field': id, 'aria-label': `New random ${kind === 'lobby' ? 'lobby name' : 'name'}`, title: 'New random name', innerHTML: '&#127922;' }, eventListeners: { click: listener('remoteListener') } },
        { nodeName: 'button', attributes: { className: 'name-clear', type: 'button', 'data-field': id, 'aria-label': `Clear ${label.toLowerCase()}`, title: 'Clear', innerHTML: '&times;' }, eventListeners: { click: listener('remoteListener') } }
      ]
    }
  ]
})

/**
 * The entry screen: Solo or Multiplayer, and a quiet button for the robots' demo. Multiplayer asks next: on this device or
 * online. A game on this device then shows the lobby, which is the form for the game: how many humans and robots, the hint
 * setting, and who goes first.
 */
const mainMenu = (): DomItem => treeloom.createDomItem({
  nodeName: 'div',
  attributes: {
    className: 'main-menu'
  },
  children: [
    {
      nodeName: 'div',
      attributes: {
        className: 'content'
      },
      children: [
        { nodeName: 'p', attributes: { className: 'tagline', textContent: 'Every fleet is cloaked. Fire blind into the dark. The last fleet still hidden wins.' } },
        // Which version is running, with its release notes and the online server's status (both open in a new tab, so
        // the game itself is kept)
        {
          nodeName: 'p',
          attributes: {
            className: 'version-line',
            innerHTML: `v${version} · <a href="${releaseNotesUrl()}" target="_blank" rel="noopener" data-track="whats-new">What's new</a> · ` +
              '<a href="status.html" target="_blank" rel="noopener" data-track="server-status">Server status</a>'
          }
        },
        // Who made the game, and what it counts (credits.ts)
        aboutSection(),
        {
          nodeName: 'div',
          attributes: {
            className: 'presets'
          },
          children: [
            { nodeName: 'button', attributes: { className: 'preset-solo', type: 'button', innerHTML: 'Solo (you against robots)' }, eventListeners: { click: listener('presetListener') } },
            { nodeName: 'button', attributes: { className: 'choose-multiplayer', type: 'button', innerHTML: 'Multiplayer' }, eventListeners: { click: listener('presetListener') } },
            { nodeName: 'button', attributes: { className: 'preset-robots', type: 'button', innerHTML: 'Watch a robot demo' }, eventListeners: { click: listener('presetListener') } }
          ]
        },
        {
          nodeName: 'div',
          attributes: { className: 'multi-choice', style: { display: 'none' } },
          children: [
            { nodeName: 'button', attributes: { className: 'multi-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('presetListener') } },
            { nodeName: 'h2', attributes: { innerHTML: 'Multiplayer' } },
            { nodeName: 'button', attributes: { className: 'preset-multi', type: 'button', innerHTML: 'On this device (2 to 4 players)' }, eventListeners: { click: listener('presetListener') } },
            { nodeName: 'button', attributes: { className: 'preset-remote', type: 'button', innerHTML: 'Online' }, eventListeners: { click: listener('remoteListener') } }
          ]
        },
        {
          nodeName: 'div',
          attributes: {
            className: 'remote-entry',
            style: { display: 'none' }
          },
          children: [
            {
              nodeName: 'div',
              attributes: { className: 'remote-choice' },
              children: [
                { nodeName: 'button', attributes: { className: 'remote-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Online Multiplayer' } },
                { nodeName: 'button', attributes: { className: 'remote-choice-host', type: 'button', innerHTML: 'Host a Game' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'button', attributes: { className: 'remote-choice-join', type: 'button', innerHTML: 'Join a Game' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'div', attributes: { className: 'remote-choice-status' } }
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'remote-host-form', style: { display: 'none' } },
              children: [
                { nodeName: 'button', attributes: { className: 'remote-sub-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Host a Game' } },
                nameField('remote-room-name', 'Lobby Name', 'lobby', 40),
                nameField('remote-host-name', 'Your Name', 'player', 24),
                { nodeName: 'button', attributes: { className: 'remote-host-submit', type: 'button', innerHTML: 'Create' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'div', attributes: { className: 'remote-host-status' } }
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'remote-code-entry', style: { display: 'none' } },
              children: [
                { nodeName: 'button', attributes: { className: 'remote-sub-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Join a Game' } },
                {
                  nodeName: 'div',
                  attributes: { className: 'form-group' },
                  children: [
                    { nodeName: 'label', attributes: { for: 'remote-code', innerText: 'Room Code' } },
                    { nodeName: 'input', attributes: { id: 'remote-code', name: 'remote-code', type: 'text', maxlength: 4 } }
                  ]
                },
                { nodeName: 'button', attributes: { className: 'remote-code-submit', type: 'button', innerHTML: 'Find Room' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'div', attributes: { className: 'remote-code-status' } }
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'remote-join-confirm', style: { display: 'none' } },
              children: [
                { nodeName: 'button', attributes: { className: 'remote-sub-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Join a Game' } },
                { nodeName: 'p', attributes: { className: 'remote-join-message' } },
                nameField('remote-join-name', 'Your Name', 'player', 24),
                { nodeName: 'button', attributes: { className: 'remote-join-submit', type: 'button', innerHTML: 'Join' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'div', attributes: { className: 'remote-join-status' } }
              ]
            }
          ]
        },
        {
          nodeName: 'div',
          attributes: {
            className: 'waiting-room',
            style: { display: 'none' }
          },
          children: [
            { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Waiting Room' } },
            { nodeName: 'div', attributes: { className: 'waiting-room-name' } },
            { nodeName: 'div', attributes: { className: 'waiting-room-code' } },
            { nodeName: 'ul', attributes: { className: 'waiting-room-players' } },
            {
              nodeName: 'div',
              attributes: { className: 'waiting-room-host-controls', style: { display: 'none' } },
              children: [
                {
                  nodeName: 'div',
                  attributes: { className: 'form-group' },
                  children: [
                    { nodeName: 'label', attributes: { for: 'waiting-room-hints', innerText: 'Sensor scans (hints)' } },
                    {
                      nodeName: 'select',
                      attributes: { id: 'waiting-room-hints', name: 'waiting-room-hints' },
                      children: [
                        { nodeName: 'option', attributes: { value: 'off', innerHTML: 'Off' } },
                        { nodeName: 'option', attributes: { value: 'optional', selected: true, innerHTML: 'Optional (each player chooses)' } },
                        { nodeName: 'option', attributes: { value: 'on', innerHTML: 'On for everyone' } }
                      ]
                    }
                  ]
                },
                {
                  nodeName: 'div',
                  attributes: { className: 'form-group' },
                  children: [
                    { nodeName: 'label', attributes: { for: 'waiting-room-robots', innerText: 'Robots (fill empty seats)' } },
                    { nodeName: 'input', attributes: { id: 'waiting-room-robots', name: 'waiting-room-robots', type: 'number', value: 0, min: 0, max: 0 } }
                  ]
                },
                { nodeName: 'button', attributes: { className: 'waiting-room-start', type: 'button', innerHTML: 'Start Game' }, eventListeners: { click: listener('remoteListener') } }
              ]
            },
            { nodeName: 'div', attributes: { className: 'waiting-room-status' } },
            { nodeName: 'button', attributes: { className: 'waiting-room-leave', type: 'button', innerHTML: 'Leave' }, eventListeners: { click: listener('remoteListener') } }
          ]
        },
        {
          nodeName: 'form',
          attributes: {
            name: 'mainMenuForm',
            className: 'main-menu-form',
            style: { display: 'none' }
          },
          eventListeners: {
            submit: listener('beginRound')
          },
          children: [
            { nodeName: 'button', attributes: { className: 'lobby-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('presetListener') } },
            {
              nodeName: 'h2',
              attributes: {
                className: 'lobby-title',
                innerHTML: 'Lobby'
              }
            },
            {
              nodeName: 'div',
              attributes: {
                className: 'human-group'
              },
              children: [
                { nodeName: 'label', attributes: { for: 'human-players', innerText: 'Humans' } },
                { nodeName: 'input', attributes: { id: 'human-players', name: 'human-players', type: 'number', value: 0, min: 0, max: 4, required: '' } }
              ]
            },
            {
              nodeName: 'div',
              attributes: {
                className: 'form-group'
              },
              children: [
                { nodeName: 'label', attributes: { for: 'robot-players', innerText: 'Robots' } },
                { nodeName: 'input', attributes: { id: 'robot-players', name: 'robot-players', type: 'number', value: 0, min: 0, max: 4, required: '' } }
              ]
            },
            {
              nodeName: 'div',
              attributes: {
                className: 'form-group hints-group'
              },
              children: [
                { nodeName: 'label', attributes: { for: 'hint-setting', innerText: 'Sensor scans (hints)' } },
                {
                  nodeName: 'select',
                  attributes: { id: 'hint-setting', name: 'hint-setting' },
                  children: [
                    { nodeName: 'option', attributes: { value: 'off', innerHTML: 'Off' } },
                    { nodeName: 'option', attributes: { value: 'optional', selected: true, innerHTML: 'Optional (each player chooses)' } },
                    { nodeName: 'option', attributes: { value: 'on', innerHTML: 'On for everyone' } }
                  ]
                }
              ]
            },
            {
              nodeName: 'div',
              attributes: {
                className: 'first-group'
              },
              children: [
                {
                  nodeName: 'label',
                  attributes: {
                    for: 'first-go-first',
                    innerText: 'First Player Starts'
                  }
                },
                {
                  nodeName: 'input',
                  attributes: {
                    id: 'first-go-first',
                    name: 'first-go-first',
                    type: 'checkbox'
                  }
                }
              ]
            },
            {
              nodeName: 'input',
              attributes: {
                type: 'submit',
                value: 'Start'
              }
            }
          ]
        }
      ]
    }
  ]
})

export default mainMenu
