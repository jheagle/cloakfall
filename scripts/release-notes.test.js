/**
 * @jest-environment node
 */
const { mkdtempSync, mkdirSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { notesFromSubjects, releaseNotes } = require('./release-notes')

describe('notesFromSubjects', () => {
  test('keeps what players see and counts the rest in one line', () => {
    const subjects = [
      'Reconnect to your seat after a reload, a locked phone or a network blip (CLOA-16) (#226)',
      'js-build-tools 10 and npm audit fix (#225)',
      'Dependencies: ws 8.23.1 everywhere (GHSA-37g9-w4hg-h9qr) and npm audit fix (#224)',
      'Bump terser from 5.51.2 to 5.51.4 (#223)',
      'Keep the screen awake in the waiting room and during a game (CLOA-42) (#219)',
      'README: put the lobby tag back after copying status.html (CLOA-37) (#217)',
      '2.4.1 (#216)',
      ''
    ]
    expect(notesFromSubjects(subjects)).toBe([
      '- Reconnect to your seat after a reload, a locked phone or a network blip (CLOA-16) (#226)',
      '- Keep the screen awake in the waiting room and during a game (CLOA-42) (#219)',
      '- Plus 5 behind-the-scenes updates (dependencies, tooling, docs).'
    ].join('\n'))
  })

  test('one hidden update is singular; nothing to show still says something', () => {
    expect(notesFromSubjects(['Fix the end screen (#1)', 'Bump x (#2)'])).toBe('- Fix the end screen (#1)\n- Plus 1 behind-the-scenes update (dependencies, tooling, docs).')
    expect(notesFromSubjects(['Bump x (#2)'])).toBe('- Plus 1 behind-the-scenes update (dependencies, tooling, docs).')
    expect(notesFromSubjects([])).toBe('- Behind-the-scenes updates only.')
  })
})

describe('releaseNotes', () => {
  test('a hand-written release-notes/<version>.md wins', () => {
    const root = mkdtempSync(join(tmpdir(), 'notes-'))
    mkdirSync(join(root, 'release-notes'))
    writeFileSync(join(root, 'release-notes', '9.9.9.md'), '\nYou can reconnect now.\n')
    expect(releaseNotes('v9.9.8', '9.9.9', root)).toBe('You can reconnect now.')
  })
})
