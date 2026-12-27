import treeloom from 'treeloom'
import { releaseNotesUrl, version } from '../../version'
import { aboutSection } from './credits'
import { EXTRA_SHOT_LABELS, HINT_LABELS } from '../../setup/gameChoices'
import nameField from './nameField'
import type { DomItem } from 'treeloom/dist/domItem/types'

const listener = (listenerFunc: string) => [{ listenerFunc, listenerArgs: {}, listenerOptions: false }]

/** A select's options from their labels, with one chosen at first. */
const options = (labels: Record<string, string>, chosen: string) => Object.entries(labels).map(([value, label]) =>
  ({ nodeName: 'option', attributes: { value, ...(value === chosen ? { selected: true } : {}), innerHTML: label } }))

/** The sensor-scan choices, the same for a local game and an online one. */
const hintOptions = () => options(HINT_LABELS, 'optional')

/** The choices for the house rule "Shots each turn". */
const extraShotOptions = () => options(EXTRA_SHOT_LABELS, 'off')

/** The way back to the first screen from any depth, at the end of each lobby screen (Back goes one screen back). The
 * waiting room's Leave is its own. */
const toMainMenu = (listenerFunc: string) =>
  ({ nodeName: 'button', attributes: { className: 'to-main-menu', type: 'button', innerHTML: 'Main menu' }, eventListeners: { click: listener(listenerFunc) } })

/** A waiting-room setting tells the guests when the host changes it. */
const tellsGuests = { change: listener('remoteListener') }

/**
 * The entry screen. It shows the game types (presets) first. Choosing one reveals the lobby, which is the form for the
 * game: how many humans and robots, the hint setting, and who goes first. Multiplayer asks where to play before that.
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
                { nodeName: 'div', attributes: { className: 'remote-choice-status' } },
                toMainMenu('remoteListener')
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'remote-host-form', style: { display: 'none' } },
              children: [
                { nodeName: 'button', attributes: { className: 'remote-sub-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Host a Game' } },
                nameField({ id: 'remote-room-name', label: 'Lobby Name', kind: 'lobby', max: 40, listenerFunc: 'remoteListener' }),
                nameField({ id: 'remote-host-name', label: 'Your Name', kind: 'player', max: 24, listenerFunc: 'remoteListener' }),
                { nodeName: 'button', attributes: { className: 'remote-host-submit', type: 'button', innerHTML: 'Create' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'div', attributes: { className: 'remote-host-status' } },
                toMainMenu('remoteListener')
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
                { nodeName: 'div', attributes: { className: 'remote-code-status' } },
                toMainMenu('remoteListener')
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'remote-join-confirm', style: { display: 'none' } },
              children: [
                { nodeName: 'button', attributes: { className: 'remote-sub-back', type: 'button', innerHTML: 'Back' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'h2', attributes: { className: 'lobby-title', innerHTML: 'Join a Game' } },
                { nodeName: 'p', attributes: { className: 'remote-join-message' } },
                nameField({ id: 'remote-join-name', label: 'Your Name', kind: 'player', max: 24, listenerFunc: 'remoteListener' }),
                { nodeName: 'button', attributes: { className: 'remote-join-submit', type: 'button', innerHTML: 'Join' }, eventListeners: { click: listener('remoteListener') } },
                { nodeName: 'div', attributes: { className: 'remote-join-status' } },
                toMainMenu('remoteListener')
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
                      eventListeners: tellsGuests,
                      children: hintOptions()
                    }
                  ]
                },
                {
                  nodeName: 'div',
                  attributes: { className: 'form-group' },
                  children: [
                    { nodeName: 'label', attributes: { for: 'waiting-room-name-when-destroyed', innerText: 'Name ships only when destroyed' } },
                    { nodeName: 'input', attributes: { id: 'waiting-room-name-when-destroyed', name: 'waiting-room-name-when-destroyed', type: 'checkbox' }, eventListeners: tellsGuests }
                  ]
                },
                {
                  nodeName: 'div',
                  attributes: { className: 'form-group' },
                  children: [
                    { nodeName: 'label', attributes: { for: 'waiting-room-extra-shot', innerText: 'Shots each turn' } },
                    { nodeName: 'select', attributes: { id: 'waiting-room-extra-shot', name: 'waiting-room-extra-shot' }, eventListeners: tellsGuests, children: extraShotOptions() }
                  ]
                },
                {
                  nodeName: 'div',
                  attributes: { className: 'form-group' },
                  children: [
                    { nodeName: 'label', attributes: { for: 'waiting-room-robots', innerText: 'Robots (fill empty seats)' } },
                    { nodeName: 'input', attributes: { id: 'waiting-room-robots', name: 'waiting-room-robots', type: 'number', value: 0, min: 0, max: 0 }, eventListeners: tellsGuests }
                  ]
                },
                { nodeName: 'button', attributes: { className: 'waiting-room-start', type: 'button', innerHTML: 'Start Game' }, eventListeners: { click: listener('remoteListener') } }
              ]
            },
            // What the host has chosen, for the guests
            { nodeName: 'ul', attributes: { className: 'waiting-room-settings', 'aria-label': 'Game settings', style: { display: 'none' } } },
            { nodeName: 'div', attributes: { className: 'waiting-room-status' } },
            { nodeName: 'button', attributes: { className: 'waiting-room-leave', type: 'button', innerHTML: 'Leave to main menu' }, eventListeners: { click: listener('remoteListener') } }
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
                  children: hintOptions()
                }
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'form-group rules-group' },
              children: [
                { nodeName: 'label', attributes: { for: 'name-when-destroyed', innerText: 'Name ships only when destroyed' } },
                { nodeName: 'input', attributes: { id: 'name-when-destroyed', name: 'name-when-destroyed', type: 'checkbox' } }
              ]
            },
            {
              nodeName: 'div',
              attributes: { className: 'form-group rules-group' },
              children: [
                { nodeName: 'label', attributes: { for: 'extra-shot', innerText: 'Shots each turn' } },
                { nodeName: 'select', attributes: { id: 'extra-shot', name: 'extra-shot' }, children: extraShotOptions() }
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
            },
            toMainMenu('presetListener')
          ]
        }
      ]
    }
  ]
})

export default mainMenu
