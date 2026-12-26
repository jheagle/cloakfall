/**
 * Copy status.html to the website, with the lobby server's address in it. This repo's page has none, for LAN and local
 * play. The website's own play.html has the address as a meta tag, so it's taken from there: one place to change it.
 * Part of `npm run site`. Before this (CLOA-56) every release's copy wiped the address, and it was put back by hand.
 */
const { readFileSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const lobbyTag = /<meta name="cloakfall-lobby" content="[^"]+">/

/**
 * The status page with the lobby tag of another page in its head.
 * @param {string} statusPage
 * @param {string} playPage
 * @returns {string}
 */
const withLobbyTag = (statusPage, playPage) => {
  const tag = playPage.match(lobbyTag)
  if (!tag) {
    throw new Error('The website\'s play.html has no cloakfall-lobby meta tag to copy')
  }
  if (lobbyTag.test(statusPage)) {
    return statusPage.replace(lobbyTag, () => tag[0])
  }
  // On its own line, before the styles, indented as they are
  const styles = statusPage.match(/^([ \t]*)<style>/m)
  if (!styles) {
    throw new Error('status.html has no <style> to put the cloakfall-lobby meta tag before')
  }
  return statusPage.replace(styles[0], () => `${styles[1]}${tag[0]}\n${styles[0]}`)
}

/**
 * Write the website's status.html.
 * @param {string} root This repo
 * @param {string} site The website's cloakfall folder
 */
const copyStatusPage = (root, site) => {
  const read = (...path) => readFileSync(join(...path), 'utf8')
  writeFileSync(join(site, 'status.html'), withLobbyTag(read(root, 'status.html'), read(site, 'play.html')))
}

if (require.main === module) {
  const root = join(__dirname, '..')
  copyStatusPage(root, join(root, '..', 'joshuaheagle.local', 'projects', 'cloakfall'))
}

module.exports = { copyStatusPage, withLobbyTag }
