/**
 * The notes for a GitHub Release (what the game's "What's new" link opens), written for players. release-it runs it
 * (.release-it.json's github.releaseNotes) with the last tag and the new version:
 *
 *   node scripts/release-notes.js v2.4.1 2.5.0
 *
 * A hand-written release-notes/<version>.md wins when there is one. Otherwise the notes are the merged PRs since the
 * last tag, without the ones players never see (dependency bumps, tooling, docs, tests, CI, release commits), and one
 * line counting those. Before this (CLOA-4) the notes were every commit, which got too long to open as a URL.
 */
const { execFileSync } = require('node:child_process')
const { existsSync, readFileSync } = require('node:fs')
const { join } = require('node:path')

/** Commit subjects players never see a change from. */
const BEHIND_THE_SCENES = [
  /^Bump /i, // Dependabot
  /^Dependencies\b/i,
  /\bjs-build-tools\b/i,
  /\bnpm audit\b/i,
  /^(README|Docs?|CI|Tests?|Lint|Build|Chore|Release)\b/i,
  /^v?\d+\.\d+\.\d+\b/ // the release commits themselves
]

/**
 * The player-facing notes from commit subjects: one line each for what players see, then a count of the rest.
 * @param {string[]} subjects
 * @returns {string}
 */
const notesFromSubjects = subjects => {
  const shown = subjects.filter(subject => subject.trim() && !BEHIND_THE_SCENES.some(pattern => pattern.test(subject)))
  const hidden = subjects.filter(subject => subject.trim()).length - shown.length
  const lines = shown.map(subject => `- ${subject.trim()}`)
  if (hidden) {
    lines.push(`- Plus ${hidden} behind-the-scenes update${hidden === 1 ? '' : 's'} (dependencies, tooling, docs).`)
  }
  return lines.length ? lines.join('\n') : '- Behind-the-scenes updates only.'
}

/**
 * The notes for this release: release-notes/<version>.md if written, otherwise from the commits since lastTag.
 * @param {string} lastTag
 * @param {string} version
 * @param {string} [root]
 * @returns {string}
 */
const releaseNotes = (lastTag, version, root = join(__dirname, '..')) => {
  const written = join(root, 'release-notes', `${version}.md`)
  if (version && existsSync(written)) {
    return readFileSync(written, 'utf8').trim()
  }
  const range = lastTag ? `${lastTag}..HEAD` : 'HEAD'
  const log = execFileSync('git', ['log', '--no-merges', '--format=%s', range], { cwd: root, encoding: 'utf8' })
  return notesFromSubjects(log.split('\n'))
}

if (require.main === module) {
  process.stdout.write(`${releaseNotes(process.argv[2], process.argv[3])}\n`)
}

module.exports = { notesFromSubjects, releaseNotes }
