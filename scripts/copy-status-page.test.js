/**
 * @jest-environment node
 */
const { mkdtempSync, readFileSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join } = require('node:path')
const { copyStatusPage, withLobbyTag } = require('./copy-status-page')

const tag = '<meta name="cloakfall-lobby" content="https://lobby.example.com">'
const play = `<head>\n    ${tag}\n</head>`

describe('the website\'s status page', () => {
  test('is this repo\'s page plus one line: the lobby tag from the website\'s play.html', () => {
    const root = join(__dirname, '..')
    const site = mkdtempSync(join(tmpdir(), 'cloakfall-site-'))
    writeFileSync(join(site, 'play.html'), play)
    copyStatusPage(root, site)
    const lines = readFileSync(join(site, 'status.html'), 'utf8').split('\n')
    const at = lines.indexOf(`    ${tag}`)
    expect(at).toBeGreaterThan(0)
    expect(at).toBeLessThan(lines.indexOf('</head>'))
    expect(lines.filter((_, line) => line !== at).join('\n')).toBe(readFileSync(join(root, 'status.html'), 'utf8'))
  })

  test('running it on a page that has a tag changes the address, and adds no second one', () => {
    expect(withLobbyTag(`<head>\n${tag.replace('lobby.', 'old.')}\n<style>`, play)).toBe(`<head>\n${tag}\n<style>`)
  })

  test('stops when there is no address to copy, or nowhere to put it', () => {
    expect(() => withLobbyTag('<style>', '<head></head>')).toThrow('play.html has no cloakfall-lobby')
    expect(() => withLobbyTag('<head></head>', play)).toThrow('status.html has no <style>')
  })
})
