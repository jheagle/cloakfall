# Cloakfall

[![tests](https://github.com/jheagle/cloakfall/actions/workflows/tests.yml/badge.svg?branch=main)](https://github.com/jheagle/cloakfall/actions/workflows/tests.yml)

Every fleet is cloaked. Fire blind into the dark. The last fleet still hidden wins.

Cloakfall is a hidden-fleet grid game in a dark sector of space: 2 to 4 fleets, any mix of players and robots, in a
free-for-all where the robots hunt each other too. Play it solo against robots, hot-seat on one screen, online with
friends, or just watch the robots play. It is fully keyboard playable (Tab onto a board, arrow keys, Enter to fire) and
screen-reader friendly: every cell is named by its coordinate and what it shows ("B4, miss").

Play it at https://joshuaheagle.com/projects/cloakfall/play.html (docs: https://joshuaheagle.com/projects/cloakfall/docs/).

Built with TypeScript on [treeloom](https://github.com/jheagle/treeloom) (the page as data) and
[treeloom-matrix](https://github.com/jheagle/treeloom-matrix) (the grids), with a socket.io lobby server for online play.

*Formerly "Battleship": renamed in November 2026, since that name is Hasbro's trademark. The rules of the classic
pencil-and-paper game are free to use; the name, and Hasbro's own rules text, are not.*

## Icons

`icons/icon.svg` is the source: a cloaked ship fading into the dark, its nose caught by a flare. The PNGs and
`favicon.ico` (16, 32 and 48 px) in `icons/` are rendered from it with sharp, the same way the website builds its own
icons (`scripts/build-icons.mjs` there). Re-render them after changing the SVG.

## Running locally

Solo, hot-seat and robots-only play are just the static page - nothing to run, open the built page
(e.g. http://cloakfall.local) in a browser.

Online Multiplayer additionally needs the lobby server running:

```
npm run serve:lobby
```

This compiles (`npm run build:lobby`) and starts `server/lobbyServer.ts` on port 3002. The page itself still needs to
be served separately (same as local play) - this is just the socket.io server it talks to for room hosting/joining and
the remote game itself. By default the page looks for it on port 3002 of the host it was loaded from (`lobbyUrl` in
`src/network/lobbySocket.ts`), so another device on the same network can join: open the page from this machine's
LAN address (e.g. `http://192.168.1.20:8080/`) on both, with ports 8080 and 3002 reachable from the network.

A page served somewhere else can name a hosted lobby instead, with a meta tag in its `<head>`:

```html
<meta name="cloakfall-lobby" content="https://cloakfall.joshuaheagle.com">
```

The tag's origin is used when it is an `http:` or `https:` URL (any path or query is dropped); anything else is ignored
and the page falls back to its own host on port 3002. `status.html` follows the same rule, so it checks the same
server. This repo's own `index.html` and `status.html` have no tag, for LAN and local play; the website's copy of the
game adds it.

## Running the lobby in Docker

The `Dockerfile` builds an image with just the compiled lobby server and its production dependencies, running as the
image's non-root `node` user on port 3002 (it writes nothing to disk, so it can run with a read-only filesystem):

```
docker build -t cloakfall-lobby .
docker run --rm -p 3002:3002 cloakfall-lobby
curl http://localhost:3002/status
```

## Releasing to joshuaheagle.com

A release has two halves that go live separately: the game page on the website (GitHub Pages) and the lobby server on
the VPS. Do both, or online games run one version's page against another version's server.

Release with `npm run release -- --no-increment` on `main` (not `npx release-it`): the script hands release-it a GitHub
token from `gh auth token`, so it creates the GitHub Release itself instead of opening a browser URL. The Release's notes
(what the game's "What's new" link shows) come from `scripts/release-notes.js`: the merged PRs since the last tag that
players can see, plus one line counting dependency, tooling and docs updates. To write them by hand instead, add
`release-notes/<version>.md` before releasing. Preview: `node scripts/release-notes.js v<last> <new>`.

After the release:

1. **Website copy.** The website checkout must sit next to this repo (`../joshuaheagle.local`), up to date and with its
   packages installed. Then:
   ```
   npm run site
   cd ../joshuaheagle.local && npm test
   ```
   It builds the game, copies it, makes the docs and updates the links in `play.html` to the new files. `status.html`
   gets the lobby server's address from the site's `play.html`, so nothing needs editing by hand.
   Open a website PR with `projects/cloakfall/` (bundle, CSS, `play.html` fingerprints, docs). Once it's merged, check
   `play.html` loads the new `cloakfall.js?v=...` and the bundle's `exports.version` is the new version.
2. **Lobby server** (`cloakfall.joshuaheagle.com`: a VPS running this repo's `Dockerfile` behind a reverse proxy). On
   the server's checkout, pull, rebuild the image and restart the container (see
   [Running the lobby in Docker](#running-the-lobby-in-docker)):
   ```
   git pull && docker build -t cloakfall-lobby . && docker compose up -d
   ```
   Check `https://cloakfall.joshuaheagle.com/status` reports the new version. (The maintainer's host details are kept
   privately.)

The lobby needs redeploying for every release, even one with no server changes: `/status` reports the version, and the
server holds shared game code too. 2026-11-19: the lobby was still on 2.1.0 after 2.1.1 shipped, so online games missed
2.1.1's turn-order names.

## Play events (GoatCounter)

The website's copy of the game counts anonymous play events with [GoatCounter](https://www.goatcounter.com/help/events)
(`src/track.ts`), to see how people play and what to fix. It only happens on a page that loads GoatCounter's script
(`<script data-goatcounter=...>`); this repo's own `index.html`, the tests and the server send nothing. Events never
contain a player's name or anything typed, and each one counts every time it happens (not once per visitor).

| Event | When |
|---|---|
| `cloakfall-menu-<mode>` | a game type chosen on the main menu (`solo`, `multi`, `robots`, `online`) |
| `cloakfall-start-<mode>` | a game starts (Restart and Play Again included); the intro's demo game is never counted |
| `cloakfall-players-<mode>-<h>h-<r>r`, `cloakfall-hints-<mode>-<setting>` | the settings it started with |
| `cloakfall-finish-<mode>`, `cloakfall-turns-<mode>-<range>` | it reached the final score, and roughly how many turns it took (local games) |
| `cloakfall-finish-solo-won` / `-lost` | single player: whether the human won |
| `cloakfall-abandon-<mode>-<how>` | left before the end: `restart`, `quit`, `leave` (online) or `close` (tab closed, best effort) |
| `cloakfall-online-host`, `cloakfall-online-join` | an online room created or joined |
| `cloakfall-online-resume` | a reloaded page took its seat back (CLOA-16) |
| `cloakfall-hint-checkbox-on` / `-off` | the hint checkbox switched (local games) |
| `cloakfall-link-whats-new`, `cloakfall-link-server-status` | a menu link opened (any link with `data-track`) |
| `cloakfall-error`, `cloakfall-error-promise` | an uncaught error (titled with file and line, at most 5 per page) |

### The lobby's usage log

The lobby server writes one JSON line per online event to its output (`server/usage.ts`), next to its start-up line:
rooms created and joined, games started (humans, robots, hints, whether it was a restart), finished (minutes, turns)
or stopped early (restart, back to the lobby, the host leaving, idle), players leaving, and rooms closing. A player whose
connection drops keeps their seat for 10 minutes (`seatGraceMs`) to reconnect; they count as leaving only when they
leave on purpose or that time runs out. Never a
name, a room code or a network address. In Docker they're in the container's log, e.g.
`docker logs <container> | grep '"usage"'`; a recreated container starts a new log. `GET /status` also has `totals`
since the server started (rooms created, games started / finished / stopped, players who left mid-game).

## Checking full games in a browser

Three scripts play a whole game in a real headless Chromium (Playwright) against the built page, and fail when the game
doesn't reach its final score or a page has an error (uncaught errors, console errors, failed requests). Build first:

```
npm run build
npm run e2e:robots    # Robots only (~2 min)
npm run e2e:hotseat   # local multiplayer, two players on one screen (~2 min)
npm run e2e:online    # online: starts the lobby server, a host and a guest page (~1.5 min)
npm run e2e           # all three
```

Players shoot at random cells. Each turn waits for the game itself (a shot showing, whose turn the badge says) rather
than fixed pauses, so the online game's two-part updates (the shot, then the turn change) don't trip it.
`npm run e2e:online` also reports how much of the guest's page each shot changes (elements added, attribute writes),
to compare rendering changes. `E2E_LIMIT_MS` changes how long a game may take; `E2E_DEBUG=1` logs each online turn. The
online check needs port 3002 free (no lobby server already running). They use js-build-tools' page tools
(`watchPage`, `clickLabel`, `trackMutations`, `serveStatic`); a browser binary is needed once per machine:
`npx playwright install chromium`.
## Members

<dl>
<dt><a href="#version">version</a></dt>
<dd><p>This build&#39;s version, kept equal to package.json&#39;s by scripts/write-version.mjs (run on every release).</p>
</dd>
<dt><a href="#RELEASES_URL">RELEASES_URL</a></dt>
<dd><p>Where the game&#39;s releases are published, each with its notes.</p>
</dd>
<dt><a href="#hasTrait">hasTrait</a></dt>
<dd><p>The typed version of treeloom&#39;s hasTrait, it narrows an item to the trait it was checked for.</p>
</dd>
<dt><a href="#colours">colours</a></dt>
<dd><p>Cloakfall&#39;s look in one place: the colours a board cell can show. Every fleet is cloaked in a dark sector of
space; a shot that finds nothing is a dim scatter of empty space, a hit is a bright flare, and a player&#39;s own
visible ships are silver.</p>
<p>Colour is never the only signal: a shot cell also gets data-shot (hit / miss), which the CSS marks with a shape
(a cross for a hit, a dot for a miss), since a hit and a shown ship differ mostly by hue.</p>
<p>These are the only states a player can see on a board, so the cell names a screen reader hears (labelTile) and the
remote redaction of hidden ships (redactBoard) both read them from here.</p>
</dd>
<dt><a href="#gameName">gameName</a></dt>
<dd><p>The game&#39;s name, as players see it.</p>
</dd>
<dt><a href="#TURN_DEADLINE_EVENT">TURN_DEADLINE_EVENT</a></dt>
<dd><p>The event that tells the banner when the current turn runs out (detail: { deadline: number | null }, a Date.now()
time, or null for no limit), sent on the document. Online games send it from the server&#39;s pushes
(network/remoteGame.ts).</p>
</dd>
<dt><a href="#FLASH_MS">FLASH_MS</a></dt>
<dd><p>How long the struck cell flashes.</p>
</dd>
<dt><a href="#ONE_BOARD_MAX_WIDTH_PX">ONE_BOARD_MAX_WIDTH_PX</a></dt>
<dd><p>Wider than this, every board is shown (side by side); narrower, one opponent at a time.</p>
</dd>
<dt><a href="#ONE_BOARD_MAX_HEIGHT_PX">ONE_BOARD_MAX_HEIGHT_PX</a></dt>
<dd><p>Shorter than this is a phone too, however wide: a phone held sideways (an iPhone Air is 912 x 420) has no room
for every board, so it gets the phone layout as well.</p>
</dd>
<dt><a href="#PHONE_MEDIA">PHONE_MEDIA</a></dt>
<dd><p>The media query for the phone layout: one opponent&#39;s board at a time, and the viewer&#39;s own in a drawer. The
stylesheets use the same numbers (layouts-custom.sass).</p>
</dd>
<dt><a href="#FLEET_LIST_MEDIA">FLEET_LIST_MEDIA</a></dt>
<dd><p>Phones with room under the opponent&#39;s board for its fleet list (CLOA-39): upright and at least 640px tall. Shorter
phones, and any held sideways, give that room to the board, so the list is hidden there (the bar names hits).</p>
</dd>
<dt><a href="#NO_FLEET_LIST_MEDIA">NO_FLEET_LIST_MEDIA</a></dt>
<dd><p>The phones that are not FLEET_LIST_MEDIA: held sideways, or upright but shorter than 640px.</p>
</dd>
<dt><a href="#SHOT_ALERT_MS">SHOT_ALERT_MS</a></dt>
<dd><p>How long a player&#39;s entry says &quot;Hit&quot; / &quot;Miss&quot; after a shot lands on their board.</p>
</dd>
<dt><a href="#OWN_BOARD_EVENT">OWN_BOARD_EVENT</a></dt>
<dd><p>The event the bar sends on <main> when the viewer&#39;s own board opens or closes (detail: { open }): on a phone, its
drawer; on a wide screen, where it is docked and always in view, open whenever there is one. Local multiplayer
listens (setup/ownBoardReveal.ts).</p>
</dd>
<dt><a href="#HINTS_SEEN_KEY">HINTS_SEEN_KEY</a></dt>
<dd><p>The localStorage key that remembers the hints were seen on this device.</p>
</dd>
<dt><a href="#MIRRORED_CONTROLS">MIRRORED_CONTROLS</a></dt>
<dd><p>The controls the panel offers, in order: only those the current game actually has are shown. The sensor scan is in
the viewer&#39;s own panel when the game&#39;s hint setting is &quot;optional&quot; (playerStats.ts); &quot;Show all ships&quot; is robots-only
(showShipsControl.ts).</p>
</dd>
<dt><a href="#GAME_ACTIONS_QUERY">GAME_ACTIONS_QUERY</a></dt>
<dd><p>The event the menu sends on <main> when it opens, to ask which game actions apply right now: the game fills in
detail.actions (setup/gameActions.ts). Nobody answering means no &quot;Game&quot; section.</p>
</dd>
<dt><a href="#GAME_ACTION_EVENT">GAME_ACTION_EVENT</a></dt>
<dd><p>The event the menu sends on <main> once the viewer has confirmed an action, or flipped a setting: detail:
{ action } (its id), plus { checked } for a setting.</p>
</dd>
<dt><a href="#PLACEMENT_TIMEOUT_MS">PLACEMENT_TIMEOUT_MS</a></dt>
<dd><p>How long players have to finish placing before any still-pending ships are placed at random for them.</p>
</dd>
<dt><a href="#lastRoomState">lastRoomState</a></dt>
<dd><p>The room&#39;s own last known state (its code, name, host, and players) - kept up to date by renderRoomState
below regardless of whether the waiting room is currently shown, so Play Again (see remotePlayAgainListener.ts)
can show it again for everyone once a game ends, without a fresh server round trip to ask for it again.</p>
</dd>
<dt><a href="#pendingJoinCode">pendingJoinCode</a></dt>
<dd><p>The room code a successful peek (see peekAndConfirm) found - remembered so the Join confirm panel&#39;s own
submit can join it without needing its own room-code field.</p>
</dd>
<dt><a href="#NAME_KEY">NAME_KEY</a></dt>
<dd><p>The localStorage key that remembers the player&#39;s own name on this device.</p>
</dd>
<dt><a href="#playerColours">playerColours</a></dt>
<dd><p>The colour each player is identified by, in the order they are created. They are bright enough to read on the dark
background, and distinct from one another.</p>
</dd>
<dt><a href="#ORDER_PICK_CLASS">ORDER_PICK_CLASS</a></dt>
<dd><p>The class of each player&#39;s name button on the turn-order screen, and how placementListener tells it apart.</p>
</dd>
<dt><a href="#LOCAL_TURN_MS">LOCAL_TURN_MS</a></dt>
<dd><p>How long a human has for a turn when the local turn timer is on: the same as an online game&#39;s (server/gameplay.ts).</p>
</dd>
<dt><a href="#NO_HOUSE_RULES">NO_HOUSE_RULES</a></dt>
<dd><p>Every house rule off: the game as it is without them.</p>
</dd>
<dt><a href="#HINT_LABELS">HINT_LABELS</a></dt>
<dd><p>Each sensor-scan setting, in words: the choices for a local game and an online one, and what guests see.</p>
</dd>
<dt><a href="#EXTRA_SHOT_LABELS">EXTRA_SHOT_LABELS</a></dt>
<dd><p>The same for the house rule &quot;Shots each turn&quot;.</p>
</dd>
<dt><a href="#defaultShipSpecs">defaultShipSpecs</a></dt>
<dd><p>Create a default fleet using the standard fleet lengths (5, 4, 3, 3, 2).</p>
</dd>
<dt><a href="#DAMAGED_WEIGHT">DAMAGED_WEIGHT</a></dt>
<dd><p>Extra weight for placements which explain a ship that is already damaged, relative to a fresh ship.</p>
</dd>
<dt><a href="#ADJACENT_WEIGHT">ADJACENT_WEIGHT</a></dt>
<dd><p>Extra weight for an unattacked cell next to a hit on a ship which is not yet sunk, the partial-hit follow-up.</p>
</dd>
<dt><a href="#ROBOT_TURN_MS">ROBOT_TURN_MS</a></dt>
<dd><p>How long a robot takes over its turn before it fires, so its shots can be followed (the pace three 400 ms stages of
the robot&#39;s thinking used to set; the robots-only pace setting, CLOA-9, will make this adjustable).</p>
</dd>
<dt><a href="#ROBOT_NEXT_SHOT_MS">ROBOT_NEXT_SHOT_MS</a></dt>
<dd><p>The same for each shot after its first in Salvo: at full length five shots would take six seconds.</p>
</dd>
<dt><a href="#LOBBY_PORT">LOBBY_PORT</a></dt>
<dd><p>The lobby server&#39;s port (server/lobbyServer.ts).</p>
</dd>
<dt><a href="#LOBBY_META_NAME">LOBBY_META_NAME</a></dt>
<dd><p>The meta tag a page can name its lobby with: <meta name="cloakfall-lobby" content="https://lobby.example.com">.</p>
</dd>
<dt><a href="#seat">seat</a></dt>
<dd><p>This page&#39;s seat in its room (CLOA-16): its id (how the room&#39;s state names this player) and the token that takes it
back after the connection drops.</p>
</dd>
<dt><a href="#SEAT_STORAGE_KEY">SEAT_STORAGE_KEY</a></dt>
<dd><p>Where the seat is kept so a reloaded page can take it back: sessionStorage, which survives a reload (or a phone
bringing a discarded tab back) but not closing the tab, so a closed tab is a player who left (the seat is freed once
seatGraceMs runs out). Never sent anywhere but to the lobby, and only by resumeSeat.</p>
</dd>
<dt><a href="#UNREACHABLE_ERROR">UNREACHABLE_ERROR</a></dt>
<dd><p>What a lobby call resolves with when the server never answers (not running, unreachable, or too slow). Shown as
HTML: it links to the status page (status.html, next to the game), which checks the server itself, in a new tab so
the game&#39;s own screen is kept.</p>
</dd>
<dt><a href="#DEMO_ROBOTS">DEMO_ROBOTS</a></dt>
<dd><p>How many robots play the demo game behind the menu.</p>
</dd>
<dt><a href="#RESTART_MS">RESTART_MS</a></dt>
<dd><p>The pause after a demo game is won, before the next one starts.</p>
</dd>
<dt><a href="#demoRoot">demoRoot</a></dt>
<dd><p>The demo game currently running, if any.</p>
</dd>
<dt><a href="#PLAYER_CONTROLS_CLASS">PLAYER_CONTROLS_CLASS</a></dt>
<dd><p>The class of a player&#39;s own controls (the sensor-scan checkbox today; the in-game control panel later). In online
play, controls inside it belong to that player alone: the lobby lets their owner use them at any time, even when it
is someone else&#39;s turn, and nobody else at all (lobbyServer.ts&#39;s gameAction; redactGameState.ts removes them from
everyone else&#39;s view).</p>
</dd>
<dt><a href="#CREDIT_LINKS">CREDIT_LINKS</a></dt>
<dd><p>Where the game&#39;s credits point. Absolute, so they work from the repo&#39;s own page too, not only the website&#39;s copy.</p>
</dd>
<dt><a href="#HIT_PAUSE_MS">HIT_PAUSE_MS</a></dt>
<dd><p>How long a shot&#39;s result stays in view before the turn passes, in local multiplayer: there the whole screen switches
to the next player&#39;s point of view at once, so without a pause the shooter never saw where their shot landed. Other
games keep their pace: a robot takes its own time before firing (computerAttack&#39;s ROBOT_TURN_MS), and online every
player keeps their own view.</p>
</dd>
<dt><a href="#EVEN_START_SHOTS">EVEN_START_SHOTS</a></dt>
<dd><p>The shots on the first turn of a Salvo game with the even start. In games between two robots, the player who goes first
won 54% with it, and 63% without (CLOA-54).</p>
</dd>
</dl>

## Constants

<dl>
<dt><a href="#waiting">waiting</a></dt>
<dd><p>Events waiting for count.js, which loads async; dropped if it never comes (blocked, offline).</p>
</dd>
<dt><a href="#ignored">ignored</a></dt>
<dd><p>Roots whose games are never counted: the intro&#39;s demo game behind the menu.</p>
</dd>
<dt><a href="#inProgress">inProgress</a></dt>
<dd><p>Games started and not yet finished or left, per page root: what a quit, restart or closed tab abandons.</p>
</dd>
<dt><a href="#controlPanel_1">controlPanel_1</a></dt>
<dd><p>The &quot;Main menu&quot; button above the board while ships are placed and the turn order is chosen (CLOA-62): the player bar
and its ☰ menu only come with the first turn, so until then the only way out was to reload the page.</p>
<p>Like the bar it lives outside the game&#39;s tree, so online its taps aren&#39;t forwarded to the server. It offers what the ☰
menu does for leaving (&quot;Quit to main menu&quot;, online &quot;Leave game&quot;), with the same question first, through the same
events (setup/gameActions.ts).</p>
</dd>
<dt><a href="#PANELS">PANELS</a></dt>
<dd><p>The panels of the steps before the first turn: placing ships and choosing the order, local and online.</p>
</dd>
<dt><a href="#pending">pending</a></dt>
<dd><p>The pending random shot, per game root: whose turn it is waiting on, and its timer.</p>
</dd>
<dt><a href="#BOLD_AFTER">BOLD_AFTER</a></dt>
<dd><p>How many ships a bolder robot loses before it goes for the leader.</p>
</dd>
<dt><a href="#fullRenderForwarding">fullRenderForwarding</a></dt>
<dd><p>Whether forwarding was on when each root&#39;s game was last rendered in full; only set while a remote game is shown.
A push can be reconciled into what is rendered only when forwarding hasn&#39;t changed since: treeloom decides whether
a listener forwards to the server or runs locally when it binds it, and reconcile keeps every unchanged listener
bound as it was.</p>
</dd>
<dt><a href="#tellsGuests">tellsGuests</a></dt>
<dd><p>A waiting-room setting tells the guests when the host changes it.</p>
</dd>
<dt><a href="#setViewShip">setViewShip</a></dt>
<dd><p>Set a visible ship part at the given coordinates (shown in the theme&#39;s ship colour).</p>
</dd>
<dt><a href="#setHit">setHit</a></dt>
<dd><p>Mark the cell at the given coordinates as hit.</p>
</dd>
<dt><a href="#setHiddenShip">setHiddenShip</a></dt>
<dd><p>Set a hidden ship part at the given coordinates (not shown, the default cell styling still applies).</p>
</dd>
<dt><a href="#colourWords">colourWords</a></dt>
<dd><p>What a tile&#39;s background colour shows, in words. The colours are the only state a player can see on a board (see
colourHitCell, setViewShip, shadeShips), so the words come from the colour, never from hasShip: a hidden ship must
not be announced to a screen reader any more than it is shown on screen.</p>
</dd>
<dt><a href="#ATTACKER_LOCK_MS">ATTACKER_LOCK_MS</a></dt>
<dd><p>How long a human attacker&#39;s own lock stays on once their turn starts. This used to be 400ms to match a
board-resize animation (sass/game-pieces.sass&#39;s old per-turn <code>.matrix</code> resize, confirmed via git history -
<code>d1be1695</code>); that resize was removed later and nothing on <code>.player</code> itself has ever had a CSS transition to
wait out, so the original value outlived the thing it was timed to. It stays non-zero, just much shorter, for
the one real job it still does in local hot-seat: attackFleet.ts&#39;s guard only blocks attacking the <em>current</em>
attacker&#39;s own board, so without this lock a human could rapid-click several different victims inside what
should be a single turn. Remote play already blocks the same thing independently, by socket identity
(lobbyServer.ts&#39;s gameAction handler), so this is redundant there - but it costs nothing to keep uniform.</p>
</dd>
</dl>

## Functions

<dl>
<dt><a href="#acquire">acquire()</a></dt>
<dd><p>Take the lock if it is wanted, the tab is showing and we don&#39;t hold one already. Failures are ignored.</p>
</dd>
<dt><a href="#keepAwake">keepAwake(keep)</a></dt>
<dd><p>Say whether the screen should stay awake: true on entering a waiting room or starting a game, false on going
back to the menu.</p>
</dd>
<dt><a href="#releaseNotesUrl">releaseNotesUrl(forVersion)</a></dt>
<dd><p>The release notes (&quot;what&#39;s new&quot;) for a version.</p>
</dd>
<dt><a href="#pageCounts">pageCounts()</a></dt>
<dd><p>Whether this page counts at all: the website&#39;s copy loads count.js with a data-goatcounter attribute.</p>
</dd>
<dt><a href="#eventPath">eventPath(name)</a></dt>
<dd><p>An event name made safe and stable: lower case, letters, digits and dashes only.</p>
</dd>
<dt><a href="#track">track(name, title)</a></dt>
<dd><p>Count one event. Does nothing on a page without the counter.</p>
</dd>
<dt><a href="#ignoreGames">ignoreGames(root)</a></dt>
<dd><p>Never count games on this root (the intro&#39;s demo, which robots play behind the menu).</p>
</dd>
<dt><a href="#turnsBucket">turnsBucket(turns)</a></dt>
<dd><p>A game&#39;s turns, rounded down into a few ranges so the dashboard groups them.</p>
</dd>
<dt><a href="#trackGameStart">trackGameStart(root, mode, settings)</a></dt>
<dd><p>A game started: its mode, and the settings it started with.</p>
</dd>
<dt><a href="#trackGameEnd">trackGameEnd(root, turns, outcome)</a></dt>
<dd><p>A game reached its final score.</p>
</dd>
<dt><a href="#trackAbandon">trackAbandon(root, how)</a></dt>
<dd><p>A game in progress was left: restarted, ended to change its settings, quit to the menu, left (online), or the tab closed. Nothing is counted
when no game is in progress (the final score, the menu).</p>
</dd>
<dt><a href="#trackErrors">trackErrors()</a></dt>
<dd><p>Count the page&#39;s uncaught errors (at most 5 per page), titled with where they happened, not their message.</p>
</dd>
<dt><a href="#trackLinks">trackLinks()</a></dt>
<dd><p>Count clicks on links marked with data-track (e.g. What&#39;s new), through one listener on the document.</p>
</dd>
<dt><a href="#queueTimeout">queueTimeout(item, fn, time, ...args)</a></dt>
<dd><p>The timed queue the given item&#39;s game runs on: steps queued here run one after another, after their delay. Each
game has its own queue (see gameSession), so two games&#39; turn changes, robot attacks, and animations never interleave,
and a step queued for a game that has since been stopped is skipped.</p>
</dd>
<dt><a href="#turnText">turnText(players)</a></dt>
<dd><p>What the banner says for a turn: the viewer&#39;s own (&quot;Your turn, Ann&quot;: in local multiplayer the player holding the
device; &quot;Your turn, Ann: choose a target&quot; with two or more boards to fire at), someone else&#39;s while the viewer
waits, or, with no viewer at all (robots only), who is firing. Null between turns (nobody firing), when the banner
keeps what it said. When a hit gave the attacker another shot, or in Salvo they have several (attack/extraShot.ts),
it says so.</p>
</dd>
<dt><a href="#secondsLeft">secondsLeft()</a></dt>
<dd><p>Seconds left until a deadline, never below 0.</p>
</dd>
<dt><a href="#createTurnBanner">createTurnBanner(doc)</a></dt>
<dd><p>Build the banner (not yet in the page: the bar places it).</p>
</dd>
<dt><a href="#hitShipOf">hitShipOf(cell)</a></dt>
<dd><p>The ship a hit cell names, or undefined (a miss, or a cell without the names).</p>
</dd>
<dt><a href="#createShotWatcher">createShotWatcher()</a></dt>
<dd><p>Track the shot cells already seen. The first scan of a game only records what is there (a game shown part-way
through, e.g. an online player arriving, must not flash every old shot at once); every later one returns what is new.</p>
</dd>
<dt><a href="#flashShot">flashShot(shot, reducedMotion)</a></dt>
<dd><p>Flash a cell that was just shot: a bright ring that fades, bigger for a hit. With reduced motion, the ring only (no
growing). Does nothing where the Web Animations API isn&#39;t there.</p>
</dd>
<dt><a href="#alive">alive()</a></dt>
<dd><p>Whether a player is still in the game.</p>
</dd>
<dt><a href="#boardToShow">boardToShow(players, state)</a></dt>
<dd><p>Which board to show (an index), or null when there is nothing to choose between. During the viewer&#39;s own turn: the
one they chose while it can still be fired at, else the first target. Otherwise (someone else&#39;s turn, or a game
with no human, robots only): the board the latest shot landed on, else the one they chose, else the first
opponent still alive. The viewer&#39;s own board is never one of these (it is always shown).</p>
</dd>
<dt><a href="#nextBarState">nextBarState(players, state)</a></dt>
<dd><p>The state after a refresh: the shot counts now, and which board to follow - the one a new shot landed on, unless
it is the viewer&#39;s own turn (then they are choosing, and their own shots don&#39;t move the view) or the shot was on
their own board (always shown anyway).</p>
</dd>
<dt><a href="#inPlay">inPlay(players, wasInPlay)</a></dt>
<dd><p>Whether the game is being played, as opposed to the menu, placing ships, choosing the order, or the end. It starts
when someone first has the turn, and lasts until the boards go, someone wins, or ships are being placed again (a
restart): between two turns there is a moment when nobody has the turn, which must not hide the bar or forget
what the viewer chose.</p>
</dd>
<dt><a href="#readPlayers">readPlayers(main)</a></dt>
<dd><p>Read the players from the rendered page: .boards&#39; .player children, with their stats&#39; data attributes.</p>
</dd>
<dt><a href="#oneBoardCss">oneBoardCss(shown)</a></dt>
<dd><p>The stylesheet that shows one opponent&#39;s board on a phone (narrow, or short: held sideways): every other player&#39;s board but the viewer&#39;s own
is hidden, the boards&#39; own stats lists give way to the bar unless there is room for them (FLEET_LIST_MEDIA), and another player&#39;s own controls (their sensor-scan
box, in local multiplayer) aren&#39;t shown on their board.</p>
</dd>
<dt><a href="#statusText">statusText()</a></dt>
<dd><p>The words for a player&#39;s status in the bar.</p>
</dd>
<dt><a href="#setText">setText()</a></dt>
<dd><p>Set a text only when it differs, so an unchanged entry isn&#39;t touched at all.</p>
</dd>
<dt><a href="#createEntry">createEntry(player, actions)</a></dt>
<dd><p>One entry&#39;s elements: a button with the player&#39;s name, status and a &quot;firing&quot; marker (shown only on the attacker&#39;s
entry). An opponent&#39;s shows their board; the viewer&#39;s own opens their board&#39;s drawer on a phone. Built once per
player and then updated in place (updateEntry).</p>
</dd>
<dt><a href="#setAttribute">setAttribute()</a></dt>
<dd><p>Set an attribute only when it differs (or remove it, for null).</p>
</dd>
<dt><a href="#shotAlertText">shotAlertText(alert)</a></dt>
<dd><p>What a player&#39;s entry says for a shot that just landed on their board: &quot;Miss&quot;, or the ship a hit struck and its hits
so far (&quot;Hit: Cruiser 1/3&quot;), &quot;Sunk: Cruiser&quot; for the hit that sinks it, or just &quot;Hit&quot; when the cell names no ship.</p>
</dd>
<dt><a href="#ownShotAlert">ownShotAlert(alert)</a></dt>
<dd><p>The viewer&#39;s own entry says which of their ships was hit and shows its pips (a block per part, hit ones marked)
rather than a count: &quot;Cruiser&quot; then the pips, &quot;Sunk: Cruiser&quot; with them crossed out. Other entries keep the
words alone (shotAlertText). Returns the words and the number of pips to mark hit, of how many (none for a miss or
an unnamed hit).</p>
</dd>
<dt><a href="#setPips">setPips(pips, hits, size)</a></dt>
<dd><p>Show a ship&#39;s pips in an entry&#39;s alert: one span per part, the first <code>hits</code> of them marked (is-hit), and the whole
row crossed out once every part is hit (is-sunk). Rebuilt only when the counts change.</p>
</dd>
<dt><a href="#ownShotAnnouncement">ownShotAnnouncement(alert)</a></dt>
<dd><p>What a screen reader hears when a shot lands on the viewer&#39;s own fleet (their board may be out of sight in its
drawer): which ship was hit and how badly, or that it sank.</p>
</dd>
<dt><a href="#updateEntry">updateEntry(item, player, shown, ownOpen, alert)</a></dt>
<dd><p>Bring an entry up to date, changing only what differs.</p>
</dd>
<dt><a href="#renderBar">renderBar(list, players, shown, ownOpen, actions, alerts)</a></dt>
<dd><p>Show one entry per player, the viewer&#39;s own first: the entries are rebuilt only when the players themselves change (a new game, or whose
own entry it is, as in local multiplayer); otherwise each is updated in place, so a turn change touches a few
texts and attributes rather than the whole bar.</p>
</dd>
<dt><a href="#installPlayerBar">installPlayerBar(main)</a></dt>
<dd><p>Add the player bar to the page and keep it in step with <main>. Returns a function that removes it again.</p>
<p>On a phone it also opens and closes the drawer the viewer&#39;s own board lives in (the CSS in layouts-custom.sass
moves the role-own board into it, and dims the page around it): body.own-board-open. It closes on Escape, on a tap
outside it, when the game ends, and when the board it shows stops being the viewer&#39;s (local multiplayer: every
turn, so nobody sees another player&#39;s ships by accident). A tap outside only closes it: it never reaches the board
underneath, so closing the drawer can&#39;t fire a shot.</p>
</dd>
<dt><a href="#isSettingUp">isSettingUp()</a></dt>
<dd><p>Whether a step before the first turn is on screen: one of its panels is there and not hidden.</p>
</dd>
<dt><a href="#leaveAction">leaveAction()</a></dt>
<dd><p>The action which leaves the game, if the game offers one now.</p>
</dd>
<dt><a href="#installLeaveGame">installLeaveGame(main)</a></dt>
<dd><p>Add the button to the page, above the game, shown only while the game is being set up. Returns a function that
removes it again.</p>
</dd>
<dt><a href="#wasSeen">wasSeen()</a></dt>
<dd><p>Read &quot;seen&quot;, treating a store that throws (private mode, blocked storage) as never seen.</p>
</dd>
<dt><a href="#markSeen">markSeen()</a></dt>
<dd><p>Remember &quot;seen&quot;; a store that throws just means the hints may show again next time.</p>
</dd>
<dt><a href="#hintLines">hintLines(players)</a></dt>
<dd><p>The hints for this game, in order. Only what applies: picking an opponent only with two or more to choose from,
the own fleet only when the viewer has one.</p>
</dd>
<dt><a href="#myTurn">myTurn()</a></dt>
<dd><p>Whether it is the viewer&#39;s own turn: they have a board to fire at.</p>
</dd>
<dt><a href="#createFirstGameHints">createFirstGameHints(doc, store)</a></dt>
<dd><p>Build the hints card (not yet in the page: the bar places it).</p>
</dd>
<dt><a href="#defaultStore">defaultStore()</a></dt>
<dd><p>The page&#39;s localStorage, or null where there is none (or reading it throws).</p>
</dd>
<dt><a href="#scanLabel">scanLabel()</a></dt>
<dd><p>The sensor scan&#39;s switch: when scans are limited (attack/scans.ts), how many are left.</p>
</dd>
<dt><a href="#createControlPanel">createControlPanel(main, onHelp)</a></dt>
<dd><p>Build the ☰ button and its panel (not yet in the page: the bar places them).</p>
</dd>
<dt><a href="#getLowStatusItems">getLowStatusItems(items)</a></dt>
<dd><p>Given an array of items, return all items which have the lowest status property</p>
</dd>
<dt><a href="#getBrokenShipsPlayers">getBrokenShipsPlayers(players)</a></dt>
<dd><p>Return all of the players which have broken ships.</p>
</dd>
<dt><a href="#getBrokenItems">getBrokenItems(items)</a></dt>
<dd><p>Given an array of items, return all of the items which have a status less than 100, but more than 0</p>
</dd>
<dt><a href="#getAllNonHitCells">getAllNonHitCells(matrix)</a></dt>
<dd><p>Get all points which were not yet hit in the matrix.</p>
</dd>
<dt><a href="#getALowStatusItem">getALowStatusItem(items)</a></dt>
<dd><p>Given an array of items, return the item with the lowest status property (at the end of the array)</p>
</dd>
<dt><a href="#filterAdjacentPoints">filterAdjacentPoints(pnt)</a></dt>
<dd><p>Used to generate &#39;checkerboard&#39; style attack by only attacking every non-edge-touching cell</p>
</dd>
<dt><a href="#checkIfShipCell">checkIfShipCell(pnt, matrix)</a></dt>
<dd><p>Return the hasShip tile boolean at the specified point.</p>
</dd>
<dt><a href="#checkIfHitCell">checkIfHitCell(pnt, matrix)</a></dt>
<dd><p>Return the isHit tile boolean at the specified point.</p>
</dd>
<dt><a href="#clearBody">clearBody(parent)</a></dt>
<dd><p>Remove everything from the page: whatever screen was showing (the menu, a finished game&#39;s final scores, or a game
in progress), so a new one can be built on a blank page.</p>
</dd>
<dt><a href="#applyInitialLocalView">applyInitialLocalView(players, mode)</a></dt>
<dd><p>Set every player&#39;s role for robots-only/watch, the one mode whose view never changes by turn at all - nobody
is ever &quot;own&quot;, so there is nothing for updatePlayer.ts&#39;s own per-turn hook to recompute (see its own comment).
Solo&#39;s &quot;own&quot; viewer is also fixed (always the human) but its opponents&#39; target/summary split still depends on
whose turn it actually is (robots attack each other too, not just the human), so solo is recomputed on every
turn the same way hot-seat is - see updatePlayer.ts - not set up here. Remote&#39;s own per-socket roles are
applied separately, per viewer, by redactGameState.ts - never here, on the one shared server tree.</p>
</dd>
<dt><a href="#startRound">startRound(order, firstGoesFirst)</a></dt>
<dd><p>Pick the first attacker, and let a robot start if it is one.</p>
</dd>
<dt><a href="#startNewGame">startNewGame(parent, humans, robots, firstGoesFirst, hints, placementStarter, onPlayersBuilt)</a></dt>
<dd><p>Build the players, place their ships, and start the round. Shared by beginRound (reading these settings from the
lobby form) and playAgain (reading them from the settings the last game was started with) - either way, this is
the one place a round actually begins. A remote game passes startRemotePlacement (simultaneous per-player
placement, no handoff) in place of the default, and onPlayersBuilt to set each player&#39;s real name before
anything is ever rendered or pushed - see server/gameplay.ts. Local play needs neither: a human types their own
name during their own handoff screen (see placement.ts&#39;s nameInput), since there is nothing to know upfront.</p>
</dd>
<dt><a href="#startMenu">startMenu(parent)</a></dt>
<dd><p>The entry function</p>
</dd>
<dt><a href="#update">update(item, attributes)</a></dt>
<dd><p>Update an item&#39;s attributes in place on the real element.</p>
</dd>
<dt><a href="#show">show(item, shown)</a></dt>
<dd><p>Show or hide an item by its display style.</p>
</dd>
<dt><a href="#showScreen">showScreen(menu, screen)</a></dt>
<dd><p>Show one of the menu&#39;s screens and hide the others.</p>
</dd>
<dt><a href="#showLobby">showLobby(menu, preset, values)</a></dt>
<dd><p>Show the lobby for a game type, inside an already-rendered main menu: sets its title and field limits from the
preset, fills in the given values (or the preset&#39;s own defaults), and reveals it in place of the game types.</p>
</dd>
<dt><a href="#showLastLobby">showLastLobby(page)</a></dt>
<dd><p>Back to the lobby, with the settings of this page&#39;s last game already filled in, so they can be changed before playing
again - unlike the main menu button, which goes all the way back to choosing the game type.</p>
</dd>
<dt><a href="#returnToLobby">returnToLobby(e, button)</a></dt>
<dd><p>The final score&#39;s Change Settings button.</p>
</dd>
<dt><a href="#restart">restart(e, button)</a></dt>
<dd></dd>
<dt><a href="#remotePlayAgainListener">remotePlayAgainListener(e, target)</a></dt>
<dd><p>The final-score screen&#39;s Play Again button, for a remote game - any player can click it (there is nothing
destructive about asking to see the waiting room again), not just the host. Leaves the finished game
(stopping forwarding, clearing the rendered tree - see remoteGame.ts&#39;s leaveRemoteGame) and shows the same
room&#39;s own waiting room again, with the same players and the same host, using the room&#39;s own last known
state (see remoteListener.ts&#39;s getLastRoomState - kept current throughout, not just while the waiting room
is visible, so no fresh server round trip is needed here). From there, the host starts a new round exactly
the way they started the first one - server/lobbyServer.ts&#39;s startGame handler already allows a room&#39;s own
game to restart once it has actually ended.</p>
<p>This only ever runs client-side, with forwarding already turned off for this exact reason (see
remoteGame.ts&#39;s enterRemoteGame) - the server&#39;s own copy of this listener name is a trivial stand-in, never
meant to actually run.</p>
</dd>
<dt><a href="#remotePlacementListener">remotePlacementListener(e, target)</a></dt>
<dd><p>The remote placement/ordering panels&#39; own buttons - each player&#39;s Randomise/Clear/Ready, and the host-only Random/
Set order. Told apart by class name, same pattern as local placement&#39;s own placementListener.</p>
</dd>
<dt><a href="#isRemoteSessionActive">isRemoteSessionActive()</a></dt>
<dd><p>Whether a remote placement/ordering phase is running for this item&#39;s game - so a board click during it is
routed here instead of to a normal attack (see attackListener.ts).</p>
</dd>
<dt><a href="#cancelRemotePlacement">cancelRemotePlacement()</a></dt>
<dd><p>Cancel this game&#39;s own placement/ordering session, if one is still running, clearing its pending
auto-finish timer and forgetting it. Without this, a room abandoned (or ended some other way, e.g.
onGameOver - see server/gameplay.ts) while still placing/ordering leaves its own 60-second timer pending;
<code>unref()</code> keeps that alone from holding the process open, but it can still fire later against an
already-torn-down root, crashing on whatever stale assumption autoFinishPlacement/beginOrdering makes about
its shape. Safe to call even when no session is running (normal completion already deletes its own via
finishOrdering).</p>
</dd>
<dt><a href="#isHostOnlyStage">isHostOnlyStage()</a></dt>
<dd><p>Whether only the host may act right now - every stage except placing itself (see server/lobbyServer.ts).</p>
</dd>
<dt><a href="#remotePlacementStage">remotePlacementStage()</a></dt>
<dd><p>The current remote placement/ordering stage for this item&#39;s game, or null once the round has actually
started (no session is running any more - see finishOrdering, which deletes it). redactGameState.ts&#39;s own
redactGameBody reads this to decide whether a viewer&#39;s own push should include every player (ordering,
where the host needs to see and click everyone) or only their own (placing itself, see the plan this
served - every other player&#39;s board/fleet/placement panel never need to reach a still-placing viewer).</p>
</dd>
<dt><a href="#renderPanel">renderPanel()</a></dt>
<dd><p>Refresh one player&#39;s own placement panel to match their current state.</p>
</dd>
<dt><a href="#showStart">showStart()</a></dt>
<dd><p>Mark which cells a ship-in-progress could end on, same visual as local placement&#39;s own showStart.</p>
</dd>
<dt><a href="#orderingMessage">orderingMessage(stage, order)</a></dt>
<dd><p>What the ordering panel says at each stage (the host&#39;s view; everyone else&#39;s is redactGameState&#39;s guestOrderingPanel).
HTML: names are escaped.</p>
</dd>
<dt><a href="#startRemotePlacement">startRemotePlacement(players, body, done, onTimerChange)</a></dt>
<dd><p>Begin a remote game&#39;s placement phase: every human places their own ships on their own board at the same
time - no handoff, no &quot;look away&quot;. <code>done</code> runs once the order is set, with the order play will take.
<code>onTimerChange</code> runs whenever the deadline below actually fires and changes state on its own - every other
state change in this module happens inside a function a dispatched/forwarded click calls directly, which the
server&#39;s own broadcast-after-dispatch already covers; the deadline is the one change that happens on a raw
timer with nothing else watching for it, so without this hook a client that lets it expire sees nothing at
all, even though the server&#39;s own state has already moved on.
A robot filling an empty remote seat (see server/gameplay.ts&#39;s startRoomGame) already has its fleet placed
by buildPlayers.ts, same as local play&#39;s own robots - it is seeded ready here immediately, never waiting on
a ready-up that nothing would ever drive, and never gets a placement panel of its own.</p>
</dd>
<dt><a href="#placeRemoteShip">placeRemoteShip(tile, board)</a></dt>
<dd><p>A click on a player&#39;s own board during placement: the first click sets where a ship starts, the second where
it ends (an invalid second click is refused and the start is forgotten) - exactly local placement&#39;s own
two-click mechanic, just resolved from the clicked board&#39;s own owner instead of a shared &quot;current player&quot;.</p>
</dd>
<dt><a href="#pickOrderPlayer">pickOrderPlayer()</a></dt>
<dd><p>A click on a player&#39;s board, or a tap on their name, while the order is being set (see beginOrderSet) - adds them
to the order.</p>
</dd>
<dt><a href="#pickRemoteOrder">pickRemoteOrder()</a></dt>
<dd><p>A tap on a player&#39;s name while the order is being set - the same as clicking their board.</p>
</dd>
<dt><a href="#handleRemoteBoardClick">handleRemoteBoardClick()</a></dt>
<dd><p>A board click while a remote placement/ordering phase is running - routed by the current stage.</p>
</dd>
<dt><a href="#beginOrdering">beginOrdering()</a></dt>
<dd><p>Once every player is ready (or the timer below fires), hide their panels and show the ordering choice.</p>
</dd>
<dt><a href="#autoFinishPlacement">autoFinishPlacement()</a></dt>
<dd><p>Any player still not ready when the deadline passes has their remaining ships placed for them at random.</p>
</dd>
<dt><a href="#readyRemotePlayer">readyRemotePlayer()</a></dt>
<dd><p>The Ready button: locks a player&#39;s own fleet in once nothing is left pending.</p>
</dd>
<dt><a href="#randomiseRemoteShips">randomiseRemoteShips()</a></dt>
<dd><p>The Randomise button: re-rolls just this player&#39;s own remaining fleet, same as local placement&#39;s own version.</p>
</dd>
<dt><a href="#clearRemoteShips">clearRemoteShips()</a></dt>
<dd><p>The Clear button: takes every ship off this player&#39;s board, to place them all again (CLOA-23).</p>
</dd>
<dt><a href="#beginOrderSet">beginOrderSet()</a></dt>
<dd><p>The Set order button: from here, clicking each player&#39;s board in turn (see pickOrderPlayer) sets the order.</p>
</dd>
<dt><a href="#highlightOnly">highlightOnly()</a></dt>
<dd><p>Outline one player&#39;s panel, and clear the outline from the others - the random order&#39;s own shuffle animation.</p>
</dd>
<dt><a href="#shuffle">shuffle()</a></dt>
<dd><p>A shuffled copy of the players, in a random order - identical to local placement&#39;s own version.</p>
</dd>
<dt><a href="#chooseOrderRandom">chooseOrderRandom()</a></dt>
<dd><p>The Random button: a short highlight passes over the players, then lands on a full random order.</p>
</dd>
<dt><a href="#finishOrdering">finishOrdering()</a></dt>
<dd><p>The order is set (either way) - show it briefly, then begin the round.</p>
</dd>
<dt><a href="#getLastRoomState">getLastRoomState()</a></dt>
<dd><p>The current room&#39;s own last known state, if this connection has ever been in one.</p>
</dd>
<dt><a href="#showSubPanel">showSubPanel()</a></dt>
<dd><p>Show exactly one of remote-entry&#39;s own four sub-panels (see mainMenu.ts), hiding the other three. Its empty name
fields are filled first (CLOA-3), so the form can be sent as it is.</p>
</dd>
<dt><a href="#fillName">fillName()</a></dt>
<dd><p>Fill an empty name field: the player&#39;s remembered name, or a random one.</p>
</dd>
<dt><a href="#peekAndConfirm">peekAndConfirm()</a></dt>
<dd><p>Look up a room by code (without joining it - see lobbySocket.ts&#39;s peekRoom) and move to the Join confirm
panel showing whose game it is, or fall back to the code-entry panel with the error shown inline if it could
not be found. The code-entry panel (with the code already filled in) shows immediately, before the lookup
even resolves, so a direct link lands on something straight away rather than a blank wait.</p>
</dd>
<dt><a href="#takeSeatBack">takeSeatBack(menu, entry, roomCode)</a></dt>
<dd><p>This page was in this room before it reloaded (a pull-to-refresh, a browser that dropped the tab): take its seat
back with the kept token and show the waiting room (a game on, its first push follows and shows it). A seat that&#39;s
gone falls back to joining the room by its code, as a shared link does.</p>
</dd>
<dt><a href="#showRemoteEntry">showRemoteEntry()</a></dt>
<dd><p>Show the remote entry area - either the Host/Join choice (no code yet, Multiplayer&#39;s
Online button), or (a shared join link - see main.ts) straight to the Join confirm panel
once that code&#39;s own room has been found.</p>
</dd>
<dt><a href="#renderRoomState">renderRoomState()</a></dt>
<dd><p>Replace the waiting room&#39;s player list, lobby name, room code and host controls with a freshly-received
room state.</p>
</dd>
<dt><a href="#leaveToPresets">leaveToPresets()</a></dt>
<dd><p>Leave whatever room is open and show the game types again, clearing any status message - or, with a
message (the room closed on its own), show it on the Host/Join choice panel instead of the tiles.</p>
</dd>
<dt><a href="#fillSettings">fillSettings()</a></dt>
<dd><p>The waiting room is a new form each time it&#39;s shown: put the room&#39;s settings back in the host&#39;s, after a game (as a
local game&#39;s lobby does, returnToLobby.ts) or a reload. A new room has none yet, and starts with the usual ones.</p>
</dd>
<dt><a href="#readSettings">readSettings()</a></dt>
<dd><p>What the host&#39;s form in the waiting room says now.</p>
</dd>
<dt><a href="#seatLost">seatLost(root, message)</a></dt>
<dd><p>This page lost its seat for good: it didn&#39;t come back in time, the room closed meanwhile, or another tab or device
took it. Leave whatever is on screen (the game too) and show why on the Host/Join choice.</p>
</dd>
<dt><a href="#remoteListener">remoteListener(e, target)</a></dt>
<dd><p>Multiplayer&#39;s Online button, its Host/Join choice and forms, and the waiting room it leads to. Room/presence
only - actual gameplay over the socket is a separate, later piece.</p>
</dd>
<dt><a href="#remoteLeaveListener">remoteLeaveListener(e, target)</a></dt>
<dd><p>The final-score screen&#39;s Leave button, for a remote game - any player can click it, same as Play Again
(there is nothing destructive about leaving). Unlike Play Again, this takes just its own clicker all the way
back to the main menu: leaves the finished game (stopping forwarding, clearing the rendered tree - see
remoteGame.ts&#39;s leaveRemoteGame), disconnects this connection&#39;s own lobby socket and clears the shared <code>?room=</code>
link from the address bar (the same cleanup remoteListener.ts&#39;s own leaveToPresets does for the waiting
room&#39;s Leave button), and shows a freshly rendered menu - whose default screen is the game-type tiles, not
the waiting room.</p>
<p>This only ever runs client-side, with forwarding already turned off for this exact reason (see
remoteGame.ts&#39;s enterRemoteGame) - the server&#39;s own copy of this listener name is a trivial stand-in, never
meant to actually run (see server/gameplay.ts&#39;s buildIsolatedRoot).</p>
</dd>
<dt><a href="#leaveOnlineGame">leaveOnlineGame(root)</a></dt>
<dd><p>Leave the online game this page is in and go back to the main menu (see remoteLeaveListener). Also the game menu&#39;s
Leave game (setup/gameActions.ts), mid-game included: the server takes a player who disconnects out of the room
(their turns then time out to random shots), and closes the room for everyone when the host does.</p>
</dd>
<dt><a href="#randomPlayerName">randomPlayerName()</a></dt>
<dd><p>A random player name, like &quot;Silent Comet&quot; (at most 19 characters, inside the lobby&#39;s 24).</p>
</dd>
<dt><a href="#randomLobbyName">randomLobbyName()</a></dt>
<dd><p>A random lobby name, like &quot;Nebula Lounge&quot; (at most 18 characters, inside the lobby&#39;s 40).</p>
</dd>
<dt><a href="#storage">storage()</a></dt>
<dd><p>The page&#39;s localStorage, or null where there is none (or reading it throws).</p>
</dd>
<dt><a href="#defaultPlayerName">defaultPlayerName()</a></dt>
<dd><p>The player&#39;s remembered name, or a random one.</p>
</dd>
<dt><a href="#rememberPlayerName">rememberPlayerName()</a></dt>
<dd><p>Remember the name the player used (after a room took it).</p>
</dd>
<dt><a href="#uniqueName">uniqueName(name, taken, max)</a></dt>
<dd><p>A name told apart from the others in the game or room (CLOA-3): &quot;Nova&quot;, then &quot;Nova 2&quot;, &quot;Nova 3&quot;... (any case counts
as the same), shortened to keep within <code>max</code> characters.</p>
</dd>
<dt><a href="#presetListener">presetListener(e, target)</a></dt>
<dd><p>The choices on the entry screen. A game type shows its lobby (see showLobby); Multiplayer asks first where to play.
Back goes one screen back, Main menu all the way. The buttons are told apart by their class names, so one listener handles all of them.</p>
</dd>
<dt><a href="#playerColour">playerColour(index)</a></dt>
<dd><p>The colour for the player at this position in the game.</p>
</dd>
<dt><a href="#playAgain">playAgain(e, button)</a></dt>
<dd><p>Play again with the same settings as the game that just ended: the same humans, robots, who goes first, and hint
setting. Only the settings carry over, not the fleets or the board state - a new game still places its ships,
for multiplayer same as the first time.</p>
</dd>
<dt><a href="#placementListener">placementListener(e, target)</a></dt>
<dd><p>The placement buttons: Continue (after the handoff), Randomise, Clear, Done, Random and Set order, and each player&#39;s name
on the turn-order screen (orderPicks.ts, local and online alike). They are told apart by class name.</p>
</dd>
<dt><a href="#nameInput">nameInput()</a></dt>
<dd><p>The name field on the placement panel.</p>
</dd>
<dt><a href="#fillName">fillName(session)</a></dt>
<dd><p>Fill in a name for the current player. Alone, it&#39;s the one remembered on this device. With several players, it&#39;s the one
from their last game on this page; for a first game, the remembered one for the first player and random ones for the
others. Nobody gets a name another player here has.</p>
</dd>
<dt><a href="#readName">readName(session, player)</a></dt>
<dd><p>Save the name in the field for a player. When it was cleared, the default name (Player N) is kept.</p>
</dd>
<dt><a href="#isPlacing">isPlacing()</a></dt>
<dd><p>Whether a placement phase is running for this item&#39;s game, so board clicks are placements rather than attacks.</p>
</dd>
<dt><a href="#startPlacement">startPlacement(players, body, done)</a></dt>
<dd><p>Show the panel and start with the first human&#39;s handoff. <code>done</code> runs once the round is ready to start, with the order
the players will take turns in. With several players that order is chosen here; otherwise it is the seat order.</p>
</dd>
<dt><a href="#setStatsShown">setStatsShown(players, shown)</a></dt>
<dd><p>Show or hide every player&#39;s stats (health, and the hint checkbox), which are not wanted during placement.</p>
</dd>
<dt><a href="#keepFocusInPanel">keepFocusInPanel(session)</a></dt>
<dd><p>Keep keyboard focus somewhere real when the panel hides the control that had it: the first control still shown in
the panel. A hidden focused button leaves focus nowhere (WebKit then ignores Tab until the page is clicked).</p>
</dd>
<dt><a href="#showOnly">showOnly(session, player)</a></dt>
<dd><p>Show only this player&#39;s board, or with null hide every board.</p>
</dd>
<dt><a href="#showAll">showAll()</a></dt>
<dd><p>Show every board, so the players can see and click each other&#39;s.</p>
</dd>
<dt><a href="#placingMessage">placingMessage(next, anyPlaced)</a></dt>
<dd><p>What to do next while placing (CLOA-23): placing by hand comes first, Randomise is the shortcut, and a placed ship can
be picked up to move or turn it. Shared with online placement (remotePlacement.ts).</p>
</dd>
<dt><a href="#continueTurn">continueTurn(item)</a></dt>
<dd><p>Continue: from a handoff it starts that player&#39;s placement; from the ready screen it starts the round.</p>
</dd>
<dt><a href="#showStart">showStart(session, point, size)</a></dt>
<dd><p>Show where a ship has started, and the cells it could end on: every cell in a straight line from the start which would
be a valid placement. Clicking the start again, or any other cell which is not valid, cancels the start. With no start
(null) every mark is removed.</p>
</dd>
<dt><a href="#startedMessage">startedMessage(board, start, ship)</a></dt>
<dd><p>What to tell a player who tapped a ship&#39;s first cell: where it can end, or that it doesn&#39;t fit from there. The same for
a local game and an online one (remotePlacement.ts), as are the two below.</p>
</dd>
<dt><a href="#cancelledMessage">cancelledMessage()</a></dt>
<dd><p>After the start was tapped again, which cancels it.</p>
</dd>
<dt><a href="#invalidMessage">invalidMessage()</a></dt>
<dd><p>After an end the ship can&#39;t have.</p>
</dd>
<dt><a href="#pickedUpMessage">pickedUpMessage()</a></dt>
<dd><p>After a placed ship was tapped, to move or turn it.</p>
</dd>
<dt><a href="#placeCell">placeCell(tile, board)</a></dt>
<dd><p>A click on a board: during placement, the first click sets where a ship starts and the second where it ends (an
invalid second click is refused and the start is forgotten). While the order is being set, a click picks that player.</p>
</dd>
<dt><a href="#randomise">randomise(item)</a></dt>
<dd><p>Clear the current player&#39;s board, then place their whole fleet at random.</p>
</dd>
<dt><a href="#clearShips">clearShips(item)</a></dt>
<dd><p>Clear: take every ship off the current player&#39;s board, to place them all again (CLOA-23).</p>
</dd>
<dt><a href="#hideShips">hideShips(player)</a></dt>
<dd><p>Hide a player&#39;s ships again: during placement they are shaded so the player can see them, and in play they must not be.</p>
</dd>
<dt><a href="#showReady">showReady(session)</a></dt>
<dd><p>Every human has placed. With several players, the boards are shown again and they choose who goes first. With one
human, or robots only, the boards are hidden and everyone is asked to confirm. The ships are cleared while no board
is showing, so they cannot be seen fading out.</p>
</dd>
<dt><a href="#chooseOrder">chooseOrder(item)</a></dt>
<dd><p>Set the order by tapping the players&#39; names: each tap adds that player to the end of the order.</p>
</dd>
<dt><a href="#pickPlayer">pickPlayer(session, board)</a></dt>
<dd><p>Add a clicked board&#39;s player to the end of the order, and finish once everyone is in it.</p>
</dd>
<dt><a href="#pickOrder">pickOrder(item, player)</a></dt>
<dd><p>A tap on a player&#39;s name while the order is being set: add them to it (the same as clicking their board).</p>
</dd>
<dt><a href="#showOrder">showOrder(session)</a></dt>
<dd><p>Show the order which has been set, and wait for Continue to start.</p>
</dd>
<dt><a href="#randomOrder">randomOrder(item)</a></dt>
<dd><p>Random: a short highlight passes over the players, then lands on a full random order.</p>
</dd>
<dt><a href="#shuffle">shuffle(players)</a></dt>
<dd><p>A shuffled copy of the players, in a random order.</p>
</dd>
<dt><a href="#highlightOnly">highlightOnly(session, chosen)</a></dt>
<dd><p>Outline one player&#39;s panel, and clear the outline from the others.</p>
</dd>
<dt><a href="#reorderBoards">reorderBoards(order)</a></dt>
<dd><p>Put the boards in turn order, so the page reads in the order play will go in, and turns follow it. The game&#39;s tree and
the page are both reordered: moving a panel with treeloom would detach it from the page.</p>
</dd>
<dt><a href="#startRound">startRound(session, order)</a></dt>
<dd><p>The round starts: every board and its stats are shown in turn order, and the placement panel goes.</p>
</dd>
<dt><a href="#finishTurn">finishTurn(item)</a></dt>
<dd><p>The player is happy with their fleet: the next human places, or, after the last, everyone is asked to confirm.</p>
</dd>
<dt><a href="#isValidPlacement">isValidPlacement(board, start, end, length)</a></dt>
<dd><p>Whether a ship of this length can go from start to end: a straight horizontal or vertical line of exactly that many
cells, inside the board, and not touching a ship which is already there.</p>
</dd>
<dt><a href="#placeShip">placeShip(board, shipInfo, start, end, view)</a></dt>
<dd><p>Place a ship from the player&#39;s chosen start and end points, if the placement is valid. Returns false if it is not.</p>
</dd>
<dt><a href="#clearBoard">clearBoard(board)</a></dt>
<dd><p>Take every ship off a board, leaving the cells as water (Clear, and Randomise before it places a new fleet).</p>
</dd>
<dt><a href="#liftShip">liftShip(fleet, board, point)</a></dt>
<dd><p>Pick a placed ship up again (CLOA-23): the ship with a part on this point leaves the fleet and the board, and its
spec comes back so it can be placed again, moved or turned. Null when no ship is there.</p>
</dd>
<dt><a href="#revealOwnShips">revealOwnShips(players, open)</a></dt>
<dd><p>Local multiplayer (hot-seat) only: a player&#39;s ships stay hidden in play, since others share the screen, but show on
their own board while they have it open on their own turn. Not during placement, which shows the placing player&#39;s
ships itself. Every human&#39;s ships are hidden first, so the last
player&#39;s never stay shown after the device is passed on.</p>
</dd>
<dt><a href="#listenForOwnBoard">listenForOwnBoard(root)</a></dt>
<dd><p>Listen for the player bar&#39;s own-board event (OWN_BOARD_EVENT) on the game&#39;s <main>, once per page. It acts only in a local
multiplayer game: single player always shows the human&#39;s own ships, robots-only has no own board, and an online
game (rendered from the server&#39;s pushes, root.forwardEvents set) has the server decide what each player sees.</p>
</dd>
<dt><a href="#orderPick">orderPick()</a></dt>
<dd><p>A player&#39;s name button for the turn-order screen: while the order is chosen, every player is shown as just this
(their board and stats are hidden, see game-pieces.sass), and tapping it adds them to the order. Hidden the rest of
the time. One listener serves local and online play: online, the click is forwarded to the server like any other.</p>
</dd>
<dt><a href="#ordinal">ordinal(place)</a></dt>
<dd><p>The word for a place in the order: 1st, 2nd, 3rd, then 4th and so on.</p>
</dd>
<dt><a href="#setOrderBadge">setOrderBadge(player, text)</a></dt>
<dd><p>The label above a player&#39;s name (or board), which shows their place in the order; &#39;&#39; clears it.</p>
</dd>
<dt><a href="#showOrderPicks">showOrderPicks(players, shown, pickable)</a></dt>
<dd><p>Show every player as a name button (shown), or as their board again. A button can be tapped only while
<code>pickable</code> says so for its player: during Set order, for anyone not yet in the order.</p>
</dd>
<dt><a href="#randomNameFor">randomNameFor()</a></dt>
<dd><p>A random name for a name field (components/layout/nameField.ts): a lobby name, or a player name.</p>
</dd>
<dt><a href="#nameFieldControl">nameFieldControl()</a></dt>
<dd><p>The name fields&#39; own controls (CLOA-3): select all on focus, so typing replaces the name; the dice for another
random name; × to clear it. Whether the event was one of them.</p>
</dd>
<dt><a href="#tellDeadline">tellDeadline()</a></dt>
<dd><p>Tell the turn banner when this turn runs out (null: no limit).</p>
</dd>
<dt><a href="#stop">stop()</a></dt>
<dd><p>Cancel the root&#39;s pending random shot, if any, and tell the banner there is no limit now.</p>
</dd>
<dt><a href="#start">start(root, player)</a></dt>
<dd><p>Start a human&#39;s turn clock: when it runs out, a random shot is fired for them (randomAttack, as an online game&#39;s
server does), unless the turn has ended or the game was stopped (quit, restart) in the meantime.</p>
</dd>
<dt><a href="#syncLocalTurnTimer">syncLocalTurnTimer(player)</a></dt>
<dd><p>Keep the local turn clock in step with a player whose attacker flag just changed (updatePlayer.ts). A human&#39;s turn
starts it when the timer is on; any other start (a robot) or the end of the clocked player&#39;s turn stops it. Online
games keep their own server-side clock (session.onAttackerChanged), so nothing happens there.</p>
</dd>
<dt><a href="#setLocalTurnTimer">setLocalTurnTimer(root, on)</a></dt>
<dd><p>Switch the local turn timer on or off (the game menu): it applies at once to the human whose turn it is (a fresh full
turn), and stays as set for the next games on this page.</p>
</dd>
<dt><a href="#validPlacements">validPlacements(matrix, shipLength)</a></dt>
<dd><p>Every straight, horizontal or vertical, start and end point of a ship of this length which fits on the board without
touching a ship already there. Ships only go along one axis for now (no diagonals, z is always 0) - treeloom-matrix&#39;s
getLinesOfLength enumerates every line the geometry allows, and only knows about shape, not what occupies a cell,
so the blocked-cell filter (and any future direction, if diagonal or 3D ships ever arrive) stays here.</p>
</dd>
<dt><a href="#generateStartEnd">generateStartEnd(matrix, shipLength)</a></dt>
<dd><p>Pick a start and end point for a ship of the given length, at random from every placement that fits. Throws if no
placement fits, rather than searching forever.</p>
</dd>
<dt><a href="#generateRandomFleet">generateRandomFleet(ships, matrix, view)</a></dt>
<dd><p>Create a series of randomly placed ships based on the provided shipLengths.
The optional parameter view will set the visibility of the ships.</p>
</dd>
<dt><a href="#getSession">getSession(item)</a></dt>
<dd><p>The session for whichever game <code>item</code> belongs to - any DomItem in that game&#39;s tree, or its root itself, works the
same way. A game gets its own session the first time anything asks for it, and it is garbage-collected along with
its root once nothing else references the game any more - there is nothing to explicitly tear down.</p>
</dd>
<dt><a href="#stopGame">stopGame(item)</a></dt>
<dd><p>Stop the game running on this root, mid-game included: every step already queued for it (a robot&#39;s next shot, a
turn change) is skipped instead of run, any placement in progress is dropped, and the attack lock is released. The
root keeps its settings, so a new game can start on it (startNewGame calls this first).</p>
</dd>
<dt><a href="#gameLayout">gameLayout(doc)</a></dt>
<dd><p>The page&#39;s landmarks: a header with the page&#39;s h1 (visually hidden, so the game looks the same, but a screen reader
user can find the page by its heading) and the main element the game renders into. Reuses them when the page
already has them (a re-run, or a page which provides its own main or h1), creating them at the top of the body
otherwise. header is null when the page brought its own h1.</p>
</dd>
<dt><a href="#gameRoot">gameRoot(listeners)</a></dt>
<dd><p>The game&#39;s root, like treeloom&#39;s documentDomItem, but its body is the page&#39;s main element rather than the body
itself, so everything the game renders is inside the main landmark. The tree keeps the same shape (root -&gt; body -&gt;
[boards, panels]), which remote play relies on (see remoteGame.ts); the server builds its rooms&#39; roots the same way
(gameplay.ts&#39;s buildIsolatedRoot).</p>
</dd>
<dt><a href="#presetForMode">presetForMode(mode)</a></dt>
<dd><p>The preset for a given game mode, so the lobby can be shown for it without a preset button having been clicked.</p>
</dd>
<dt><a href="#scanLimit">scanLimit(hints)</a></dt>
<dd><p>How many sensor scans each player gets in a game with this setting, or null for no limit.</p>
</dd>
<dt><a href="#playersChooseScans">playersChooseScans(hints)</a></dt>
<dd><p>Whether each human has their own checkbox for the sensor scan with this setting: Optional, with or without a limit.</p>
</dd>
<dt><a href="#getNameWhenDestroyed">getNameWhenDestroyed(item)</a></dt>
<dd><p>The house rule &quot;Name ships only when destroyed&quot; (CLOA-28): a hit says only that it is one, and its ship is named once
its last part is hit. Until then nothing may tell which ship was hit: not the fleet list, not the player&#39;s
percentage, not what the server sends, and the robots and the sensor scan don&#39;t know it either.</p>
</dd>
<dt><a href="#describeSettings">describeSettings(settings)</a></dt>
<dd><p>A room&#39;s settings as lines of text, for the guests in its waiting room.</p>
</dd>
<dt><a href="#isOnline">isOnline()</a></dt>
<dd><p>Whether this page is showing an online game (rendered from the server&#39;s pushes: remoteGame.ts sets forwarding).</p>
</dd>
<dt><a href="#gameActionsFor">gameActionsFor(root)</a></dt>
<dd><p>The game menu&#39;s &quot;Game&quot; section for what is on screen now. Local games (single player, local multiplayer, robots
only): Restart with the same settings, Change settings (its lobby, filled in), and Quit to the main menu. Online, the host: Restart (a new game for everyone,
same settings) and Return to lobby (everyone back to the waiting room), both through the server&#39;s hostGameAction;
everyone: Leave game, which for the host ends it for everyone (the server closes a room its host leaves).</p>
</dd>
<dt><a href="#runGameAction">runGameAction(root, action, checked)</a></dt>
<dd><p>Do what the viewer confirmed in the game menu.</p>
</dd>
<dt><a href="#listenForGameActions">listenForGameActions(root)</a></dt>
<dd><p>Answer the game menu (view/controlPanel.ts) on the game&#39;s <main>, once per page: which actions apply, and running
the one confirmed.</p>
</dd>
<dt><a href="#buildShip">buildShip(shipInfo, line, matrix, view)</a></dt>
<dd><p>Generate a ship with the provided line of points.
The visibility of the ship on the board is determined by the view parameter.</p>
</dd>
<dt><a href="#buildPlayers">buildPlayers(humans, root, robots, players)</a></dt>
<dd><p>Create players and associated properties.
Takes an integer for the number of players to generate.
Returns an array of players.
WARNING: This is a recursive function.</p>
</dd>
<dt><a href="#beginRound">beginRound(e, mainForm)</a></dt>
<dd><p>Logic for setting up and starting a new round from the lobby form.</p>
</dd>
<dt><a href="#remainingHitPoints">remainingHitPoints(player)</a></dt>
<dd><p>The hits still needed to sink a player&#39;s unsunk ships: the unhit parts of every ship which is not yet sunk.</p>
</dd>
<dt><a href="#best">best(players, score, highest)</a></dt>
<dd><p>The players with the lowest score, or with the highest when <code>highest</code> is set.</p>
</dd>
<dt><a href="#afloat">afloat(players)</a></dt>
<dd><p>The players still afloat, or everyone when none is.</p>
</dd>
<dt><a href="#eliminationRule">eliminationRule(players)</a></dt>
<dd><p>Elimination first: attack the player with the fewest hits still needed to sink everything they have left, so the
robot knocks them out soonest. Ties are picked at random.</p>
</dd>
<dt><a href="#leaderRule">leaderRule(players)</a></dt>
<dd><p>The leader first: attack the player with the most hits still needed, so nobody gets away with letting the others fight.</p>
</dd>
<dt><a href="#anyoneRule">anyoneRule(players)</a></dt>
<dd><p>Anyone who is still in the game.</p>
</dd>
<dt><a href="#hitChanceRule">hitChanceRule(players)</a></dt>
<dd><p>Hit chance first: attack the player whose best cell has the highest chance of holding a ship part. Not used by the game
yet. In simulation it prolongs games, because it favours boards with more ship left, but a game style which scores hits
may want it.</p>
</dd>
<dt><a href="#victimRuleFor">victimRuleFor(robot)</a></dt>
<dd><p>Whom a robot goes for, by its style (robotStyles.ts). It only uses what every player can see, and its own fleet.</p>
</dd>
<dt><a href="#selectTargetPlayer">selectTargetPlayer(players, rule)</a></dt>
<dd><p>Choose which player to attack, using the rule of the robot&#39;s style (elimination without one).</p>
</dd>
<dt><a href="#selectTargetCoordinate">selectTargetCoordinate(victim, isRisky)</a></dt>
<dd><p>Choose which coordinate to attack, in layers: the density model first, then the checkerboard over every unattacked
cell. Nothing is drawn while choosing: only the shot shows (only the current attacker is highlighted).</p>
</dd>
<dt><a href="#riskyTarget">riskyTarget(heat, random)</a></dt>
<dd><p>The gambler&#39;s square: any that may hold a ship, where one twice as likely as another is picked four times as often.
So it mostly follows up on a hit, but not always.</p>
</dd>
<dt><a href="#pickRobotStyle">pickRobotStyle(players)</a></dt>
<dd><p>A random style for the next robot of a game: one that no other robot in it has, while there are any.</p>
</dd>
<dt><a href="#shade">shade(intensity)</a></dt>
<dd><p>A faint yellow for the weakest cells up to a solid one for the strongest, so the spread of the scores shows.</p>
</dd>
<dt><a href="#paint">paint(victim, point, color)</a></dt>
<dd><p>Colour one cell&#39;s border (the sensor scan&#39;s shading, or back to normal).</p>
</dd>
<dt><a href="#buildShotState">buildShotState(victim)</a></dt>
<dd><p>Build what the robot is allowed to know about a victim: which cells were attacked, which of those were hits (the
hit parts of each ship, not the position of any part still unhit), and how many parts each unsunk ship has.
With the house rule &quot;Name ships only when destroyed&quot;, the hits on unsunk ships are known, but not whose they are.
Hit or miss is read from the ship parts&#39; isHit flags, never from a tile&#39;s hasShip.</p>
</dd>
<dt><a href="#refineTies">refineTies(cells)</a></dt>
<dd><p>Among cells tied at the top score, prefer the checkerboard pattern used to find ships quickly. The partial-hit
follow-up is not handled here: it is extra weight inside scoreTargets, so it is already part of the score.</p>
</dd>
<dt><a href="#densityChoices">densityChoices(victim)</a></dt>
<dd><p>The density model&#39;s picture of the board: every unattacked cell with a score, shaded by how far it is from the top
score (<code>heat</code>, for display), and the cells the robot chooses from (<code>targets</code>: the highest, narrowed to the
checkerboard among them). <code>targets</code> is never empty while a ship remains.</p>
</dd>
<dt><a href="#densityTargets">densityTargets(victim)</a></dt>
<dd><p>The attack points the density model considers most likely to hold a ship part, or an empty array when there is none.</p>
</dd>
<dt><a href="#bestHitChance">bestHitChance(victim)</a></dt>
<dd><p>The best chance that a shot at this player&#39;s board hits a ship: the highest per-cell hit chance.</p>
</dd>
<dt><a href="#placementWeight">placementWeight(placement, ship, known, damagedWeight)</a></dt>
<dd><p>How much a placement counts for a ship: 0 when the ship can&#39;t be there, 1 when it can, and more when it explains
hits. It must avoid misses, cover all of the ship&#39;s own known hits, and touch no hit known to be another ship&#39;s. An
unnamed hit may be this ship&#39;s: each one covered adds weight, but not all of its cells can be hit, or it had sunk.</p>
</dd>
<dt><a href="#scoreTargets">scoreTargets(state, damagedWeight, adjacentWeight)</a></dt>
<dd><p>Score every cell by how many ways the remaining ships could still cover it. Each ship contributes every placement
consistent with what is known: it avoids misses, covers all of its own known hits, and touches no other ship&#39;s hit.
Cells already attacked score zero. Unattacked cells next to a hit on an unsunk ship then get the adjacent weight on top.</p>
</dd>
<dt><a href="#bestTargets">bestTargets(scores)</a></dt>
<dd><p>The unattacked cells which have the highest score. Empty when no score is above zero.</p>
</dd>
<dt><a href="#hitChances">hitChances(state, damagedWeight)</a></dt>
<dd><p>The chance that each unattacked cell holds a part of some remaining ship. Each ship&#39;s placements are weighted as in
scoreTargets, then turned into a share of that ship&#39;s total, so a ship counts once however many placements it has.
Not used by the game&#39;s robot yet: it is kept for game styles where the chance of a hit matters more than elimination.</p>
</dd>
<dt><a href="#computerAttack">computerAttack(player, players, wait)</a></dt>
<dd><p>Main AI logic for computer to attack, selects a target then performs attack function.</p>
</dd>
<dt><a href="#clearChildren">clearChildren()</a></dt>
<dd><p>Remove every one of a parent&#39;s children - the same pattern startNewGame&#39;s clearBody uses locally.</p>
</dd>
<dt><a href="#localDeadline">localDeadline()</a></dt>
<dd><p>A server deadline moved onto this device&#39;s clock: the time left when the push was sent, from now. The server stamps
each push with its own clock (data-server-now), so a device clock that is off by N s no longer shows N s too many or
too few (CLOA-19). The push&#39;s travel time (usually well under a second) is not taken off. Without a stamp (an older
server), the deadline is used as it is.</p>
</dd>
<dt><a href="#deadlineOf">deadlineOf()</a></dt>
<dd><p>Whichever deadline a pushed body actually carries right now, placement or turn - an empty string (the
lingering, no-longer-relevant state left behind once that phase ends) is falsy, same as it being absent
altogether, so both read the same way here. On this device&#39;s clock (localDeadline).</p>
</dd>
<dt><a href="#isGameOver">isGameOver()</a></dt>
<dd><p>Whether a pushed body is the final-score screen (see remoteFinalScore.ts) - the one point in a remote
game&#39;s own lifecycle where forwarding has to come back off, so its Play Again button&#39;s click runs as a real
local listener instead of being forwarded into a game that is already over.</p>
</dd>
<dt><a href="#finalScoreOnly">finalScoreOnly()</a></dt>
<dd><p>A pushed body, reduced to just its final-scores child - server/gameplay.ts&#39;s own onGameOver hook already
clears everything else before a game-over push ever goes out, but rendering only ever what this module
itself has confirmed is the final-score screen, regardless of whatever else might be sitting alongside it,
means a future regression upstream (something left in the body that still references a listener name the
real client only ever registers as a forwarder, like remotePlacementListener) clears the whole page with
nothing on it, instead of just failing to show the one thing that is actually safe to show.</p>
</dd>
<dt><a href="#ensureCountdownElement">ensureCountdownElement()</a></dt>
<dd><p>Create the countdown element if there is not already a live one in the page - not just a non-null reference:
something else clearing the page for a fresh game (without going through leaveRemoteGame) can detach the old
one from the document while this module&#39;s own reference to it lives on.</p>
</dd>
<dt><a href="#showCornerCountdown">showCornerCountdown()</a></dt>
<dd><p>Start, update, or stop the corner countdown (now only for placing ships), as each new deadline comes in.</p>
</dd>
<dt><a href="#tellTurnDeadline">tellTurnDeadline()</a></dt>
<dd><p>Tell the turn banner (view/turnBanner.ts) when the current turn runs out, or that it has no limit (null).</p>
</dd>
<dt><a href="#setCountdownDeadline">setCountdownDeadline(info)</a></dt>
<dd><p>Show each new deadline (or its absence) as a push brings it: a turn&#39;s in the turn banner, beside whose turn it is;
placing ships&#39; and choosing the order&#39;s in the corner countdown (the banner is only there during play).</p>
</dd>
<dt><a href="#stopCountdown">stopCountdown()</a></dt>
<dd><p>Remove the countdown entirely - called once the remote game is left.</p>
</dd>
<dt><a href="#boardsIn">boardsIn()</a></dt>
<dd><p>Every board (treeloom-matrix matrix) within an item, in tree order.</p>
</dd>
<dt><a href="#focusedCell">focusedCell(root)</a></dt>
<dd><p>The cell which has keyboard focus, as the index of its board among the rendered boards and its point, so focus can
be put back on the same cell after a re-render; null when focus is not on a board cell.</p>
</dd>
<dt><a href="#inflateBody">inflateBody(redactedBody, focus)</a></dt>
<dd><p>Inflate a redacted body, with the boards&#39; keyboard navigation (navigableGrid) put back: it is function listeners,
which json drops. The Tab stop stays on the cell that had focus. Its listeners run locally even while events are
forwarded (treeloom only forwards named listeners), and Enter / Space click the cell, which is forwarded like a
mouse click.</p>
</dd>
<dt><a href="#renderFresh">renderFresh(root, redactedBody)</a></dt>
<dd><p>Replace the root&#39;s own body content with a freshly-inflated redacted body&#39;s children, rendered directly as the
body&#39;s own children - not nested one level deeper under some other wrapper - so a path captured from this tree
(getItemPath) and one resolved against the server&#39;s own root (getItemByPath) agree: both are root -&gt; body -&gt;
[boards, placement panel], the exact shape redactGameBody sends.</p>
</dd>
<dt><a href="#renderChanges">renderChanges(root, redactedBody)</a></dt>
<dd><p>Update what is rendered to match a push, changing only what differs (treeloom&#39;s reconcile): elements, focus and
keyboard navigation stay where they are. The push&#39;s top level is a <body> while the game renders into the root&#39;s
own body (a <main> in a browser, see gameRoot), so only the push&#39;s children are reconciled into root.body: the
inflated top item takes everything else from root.body (its node name, attributes, data; the structure fields
reconcile keeps from existing anyway), so root.body itself is unchanged.
Should reconcile ever throw (it refuses a top-level node mismatch, which this rules out), the push is rendered in
full instead, so the page never stays on a stale state.</p>
</dd>
<dt><a href="#renderInto">renderInto(root, redactedBody)</a></dt>
<dd><p>Show a push: reconciled into what is already rendered when it can be (same game, forwarding unchanged), otherwise
rendered in full (the first push, and the switches between a game and its final scores).</p>
</dd>
<dt><a href="#stopForwarding">stopForwarding()</a></dt>
<dd><p>Stop forwarding (and the countdown, which can&#39;t be running once the game has ended anyway) without touching
whatever is currently rendered - used once the game is actually over, so the final score screen&#39;s own Play
Again button (already rendered by the same push that triggered this) resolves to a real local listener on
its next click instead of being forwarded into a game that no longer exists.</p>
</dd>
<dt><a href="#enterRemoteGame">enterRemoteGame(root, firstUpdate)</a></dt>
<dd><p>Start rendering and interacting with a remote game, reusing the app&#39;s own existing root rather than a second
one (a second documentDomItem() would claim the same real document.head/body the app&#39;s own root already has -
exactly the collision the server&#39;s own per-room roots had to avoid, see server/gameplay.ts). Every click/change
on the rendered tree is forwarded to the server instead of run locally (setForwardEvents) - the server&#39;s own
receiveForwardedEvent resolves and dispatches it, and the resulting gameUpdate is reconciled into this same tree.
Leaving the lobby&#39;s own listeners (presetListener, remoteListener, ...) alone is safe because the lobby&#39;s own
markup is no longer in the tree by the time this runs - clearChildren above already removed it.</p>
<p>Forwarding comes back off once the game actually ends (see isGameOver/stopForwarding) - the final-score
screen&#39;s own Play Again button needs to run as a real local listener, not a forwarded one - and back on
again for whatever the next gameUpdate turns out to be once Play Again succeeds and a fresh game starts.</p>
</dd>
<dt><a href="#leaveRemoteGame">leaveRemoteGame()</a></dt>
<dd><p>Stop forwarding and clear whatever the remote game last rendered, so the root can go back to running locally.</p>
</dd>
<dt><a href="#removeHeatShading">removeHeatShading(board)</a></dt>
<dd><p>Take the sensor scan&#39;s shading (attack/heatHint.ts: each cell&#39;s border colour) off a board clone, for every viewer
but the attacker who switched it on. The scan only uses what everyone can see, so this hides nothing secret: it
keeps one player&#39;s hint, and its noise, off everyone else&#39;s screen.</p>
</dd>
<dt><a href="#redactBoard">redactBoard(board, ownBoard)</a></dt>
<dd><p>A redacted clone of a board: every tile is kept (same count, same tree position - nothing is removed, so it
stays renderable and clickable exactly like a local board), but hasShip is set to false on any tile that is
neither hit nor on the viewer&#39;s own board. Which cells to redact is read from the real board, matching the
rule the robot&#39;s own targeting already follows (see robot/densityTargets.ts&#39;s buildShotState), generalized
from &quot;what the AI may read&quot; to &quot;what a remote viewer may be sent&quot; - only the hidden tiles&#39; hasShip is mutated
on the clone.</p>
<p>setViewShip (src/cells/setViewShip.ts) also bakes a grey <code>backgroundColor</code> directly onto a ship tile&#39;s own
<code>attributes.style</code> the moment it is placed - meant for local play, where seeing your own ship as you place it
is the point. That baked style survives this clone untouched unless cleared here too, which would leak every
unhit ship&#39;s exact position through the rendered colour even with hasShip correctly hidden - clearing it only
for the same cells hasShip is cleared for keeps a legitimate hit&#39;s own red/white colouring (set afterwards by
colourHitCell, both colours equally public) untouched.</p>
</dd>
<dt><a href="#redactShip">redactShip(ship, nameWhenDestroyed)</a></dt>
<dd><p>A ship, reduced to what is always public: its name, length and status - never its parts&#39; positions. parts is
kept as an array of the right length (playerStats reads parts.length), but its entries are placeholders - a
ship&#39;s parts are the same Tile objects the board holds, so leaving them as-is on a redacted clone would leak
exact ship position through this second path even with the board&#39;s own tiles correctly redacted.
With the house rule &quot;Name ships only when destroyed&quot;, a damaged ship&#39;s status is secret too: it reads as unhit.</p>
</dd>
<dt><a href="#classNameOf">classNameOf()</a></dt>
<dd><p>The class name of an item, if it has one - the same lightweight check used throughout this file.</p>
</dd>
<dt><a href="#disableControls">disableControls(panel)</a></dt>
<dd><p>A clone of a panel with every one of its own controls (anything but its message, which is never secret - ship
sizes are public fleet knowledge, only position is hidden) disabled - used for a remote placement/ordering
panel that is not this viewer&#39;s own to interact with. Builds a new object rather than mutating the given one,
since it is already part of an outer clone (redactPlayer/redactGameBody) that must stay independent of the
real tree.</p>
</dd>
<dt><a href="#guestOrderingPanel">guestOrderingPanel(panel, hostName, stage)</a></dt>
<dd><p>The ordering panel as everyone but the host sees it: no buttons (only the host decides the order, and a disabled
button that never works looks like something you have to do), and a message that says who is choosing, so a guest
who has pressed Ready knows everyone is ready and the next move is the host&#39;s. Once the order is being drawn or is
set, everyone sees the same message.</p>
</dd>
<dt><a href="#hidePlayerControls">hidePlayerControls(stats)</a></dt>
<dd><p>A clone of a player&#39;s own stats panel with its player-controls entirely removed - used for anyone else&#39;s
own panel, as rendered for a viewer who is not that player. The only control remote play ever puts there is
the hint checkbox (the own-ships checkbox is solo-mode only, never present in a multiplayer game - see
playerStats.ts), which toggles THAT player&#39;s own showHint preference: hintListener.ts resolves whichever
player owns the clicked element, regardless of who actually clicked it, so left as-is a viewer could flip
another player&#39;s own hint setting from their own screen, and would see a checkbox that is really none of
their business in the first place. Name and ship list are never secret, so nothing else here needs touching.</p>
</dd>
<dt><a href="#redactPlayer">redactPlayer(player, viewer)</a></dt>
<dd><p>One player, redacted for a given viewer: a clone of the real player, with its board and fleet redacted per
redactBoard/redactShip (and the sensor scan&#39;s shading removed unless the viewer is the attacker who has it on), its own placement panel disabled, and its own hint checkbox removed entirely, all
unless this is that player&#39;s own viewer. A robot&#39;s style is left out. Everything else (name, colour, robot/human, overall status, whose
turn it is) passes through unchanged. children is kept in step with whichever of its own entries changed, by
index, rather than assumed to always be exactly [turn-badge, board, stats] - a remote game&#39;s own fourth
child (its placement panel) would otherwise silently be dropped.</p>
</dd>
<dt><a href="#redactGameState">redactGameState(players, viewer)</a></dt>
<dd><p>The whole game, redacted for one viewer: every player, each with their own board redacted according to whether
<code>viewer</code> owns it. This is what is safe to send to a remote client for <code>viewer</code>&#39;s own connection - it contains
nothing about any board&#39;s hidden ship positions except the viewer&#39;s own, and - unlike a flat data snapshot -
it is still a real, renderable, clickable DomItem tree: a remote client can inflate and render it with the
exact same components local play already uses, and forward its clicks the same way.</p>
</dd>
<dt><a href="#applyPlacingView">applyPlacingView(players, redactedPlayers, viewer)</a></dt>
<dd><p>Reduces the boards wrapper to just <code>viewer</code>&#39;s own player while placement is actively running - nobody else&#39;s
board or placement panel is sent at all, not just hidden with CSS. A first version of this function did
exactly that (hide via a <code>placing-hidden</code> class, every player still present, same shape as the server&#39;s own
tree), because trimming the array broke treeloom&#39;s own <em>position</em>-based forwarding at the time
(setForwardEvents/getItemByPath resolved a click by the index a tile sat at in the tree, which a joiner&#39;s own
trimmed view - always player 0 to themselves, never to the server - did not match: &quot;remote player was unable
to click or update anything during placement&quot;, a real reported bug, not a guess). Forwarding resolves by a
stable id now instead (see treeloom&#39;s getItemById, treeloom#95), which does not care whether the two trees
are even the same shape, so the actual data-minimizing version is safe again - another player&#39;s own
placement never needs to reach a viewer&#39;s screen at all, closing the devtools-visible gap PR #132&#39;s
server-side ownership check already defends against independently (this is &quot;also don&#39;t send it&quot;, not a
replacement for &quot;also don&#39;t trust it&quot;).</p>
</dd>
<dt><a href="#applyPlayerView">applyPlayerView(players, redactedPlayers, viewer)</a></dt>
<dd><p>Marks each already-redacted player with which role they play in <code>viewer</code>&#39;s own current view (see
playerView.ts&#39;s roleFor) - only ever adds a class, never touches the board/fleet data itself, which is
already correctly redacted either way. The new client-side CSS this enables is what actually turns a
<code>summary</code> role plainer (no highlighting, no animation) - nothing here removes any content.</p>
<p>Takes the real (pre-redaction) players alongside their already-redacted clones, in the same order, rather
than deciding each role from the redacted list alone: redactPlayer&#39;s own siFunciona.cloneObject means a
redacted entry is never === viewer any more, even for viewer&#39;s own - roleFor&#39;s identity check needs the
real reference to ever resolve &#39;own&#39; correctly.</p>
</dd>
<dt><a href="#redactGameBody">redactGameBody(body, players, viewer)</a></dt>
<dd><p>A whole screen&#39;s worth of game state, redacted for one viewer - the boards wrapper&#39;s own children replaced with
redactGameState&#39;s result, and (for a remote game) the global ordering panel&#39;s own Random/Set order controls
disabled for anyone but the host - players[0] is always the room&#39;s host for as long as any game of theirs is
running (the host is always the first to join a room, and the whole room closes if they ever leave, so this
holds without needing to thread a separate host id through here). The final-score screen&#39;s own Play Again
button is left exactly as sent - any player may click it, since all it ever does for its own clicker is show
the room&#39;s own waiting room again, nothing that needs a host check. Everything else (the robots-only
show-all-ships control, if present) is kept as is, since none of it carries anything secret. This is what a
remote client actually renders and interacts with: the exact same markup local play already uses, inflated
from this instead of built fresh.</p>
<p>While placement is actively running (remotePlacementStage(body) === &#39;placing&#39;), only <code>viewer</code>&#39;s own player
is sent at all (see applyPlacingView) - nobody else&#39;s board, panel or deadline reaches this viewer&#39;s screen
during placement. Every other stage (choosing/ordering/shuffling/chosen) still includes and shows everyone,
same as today - the host needs to see and click every player&#39;s board to set the order. Once placement is
over entirely (stage is null), applyPlayerView marks each player&#39;s role for this viewer, so the client&#39;s own
CSS can style a <code>summary</code> player plainer.</p>
</dd>
<dt><a href="#configuredLobbyUrl">configuredLobbyUrl(doc)</a></dt>
<dd><p>The lobby URL a page names in its cloakfall-lobby meta tag, or null when it names none (no tag, no document).</p>
</dd>
<dt><a href="#lobbyUrl">lobbyUrl(location, configured)</a></dt>
<dd><p>The lobby server&#39;s URL. A page that names its lobby with a cloakfall-lobby meta tag (the website&#39;s copy of the game,
against the hosted lobby) uses that tag&#39;s origin, when it is an http: or https: URL; anything else in the tag is ignored. Without
one, it is port 3002 on the host the page was loaded from, so a phone that opened the game from the laptop&#39;s LAN
address (<a href="http://192.168.x.y:8080">http://192.168.x.y:8080</a>) reaches the laptop&#39;s lobby (npm run serve:lobby), not itself. Outside a page (Node,
tests), or for a page opened from a file, it is localhost.</p>
</dd>
<dt><a href="#storedSeat">storedSeat()</a></dt>
<dd><p>The seat a page kept for this room, if any (a reload takes it back: see resumeSeat).</p>
</dd>
<dt><a href="#keepSeat">keepSeat()</a></dt>
<dd><p>Remember the seat a room answer gave this page (create, join, resume), or forget it (null).</p>
</dd>
<dt><a href="#getSeatId">getSeatId()</a></dt>
<dd><p>This page&#39;s seat id in its room, once it has one: compare with RoomState&#39;s hostId to tell whether this page hosts.</p>
</dd>
<dt><a href="#afterReconnect">afterReconnect()</a></dt>
<dd><p>What happens after the connection came back on its own and the seat was asked for again (see watchReconnects).</p>
</dd>
<dt><a href="#onReconnect">onReconnect()</a></dt>
<dd><p>Be told when the dropped connection came back and the seat was taken back (the room&#39;s state) or is gone (an error:
it waited too long, or the room closed). Replaces any previous listener.</p>
</dd>
<dt><a href="#watchReconnects">watchReconnects(connection)</a></dt>
<dd><p>Take the seat back each time the connection comes back by itself (socket.io reconnects after a network blip or a
phone waking up, with a new socket id). The first connect is skipped: nothing was lost yet.</p>
</dd>
<dt><a href="#connectLobbySocket">connectLobbySocket(url)</a></dt>
<dd><p>The lobby socket, connecting on first use. A test can connect it to its own ephemeral server before triggering any
UI action, by calling this directly with that server&#39;s URL - the UI&#39;s own calls below then reuse that connection.</p>
</dd>
<dt><a href="#setLobbyTimeout">setLobbyTimeout(ms)</a></dt>
<dd><p>How long a lobby call waits for the server&#39;s answer before giving up with UNREACHABLE_ERROR (default 8 seconds).
Tests shorten it.</p>
</dd>
<dt><a href="#request">request(event, payload)</a></dt>
<dd><p>Send a lobby call and resolve with the server&#39;s answer, or with <code>{ error: UNREACHABLE_ERROR }</code> if none arrives in
time. Without the timeout, socket.io buffers the call while it keeps trying to connect, so an unreachable lobby left
the screen on &quot;Looking up room...&quot; forever. A call that timed out is dropped from socket.io&#39;s buffer, so it is not
sent later if the connection comes back.</p>
</dd>
<dt><a href="#disconnectLobbySocket">disconnectLobbySocket()</a></dt>
<dd><p>Leave the room on purpose (its seat is freed at once, not kept for a comeback), close the lobby socket and forget
it and the seat, so the next connectLobbySocket call starts fresh.</p>
</dd>
<dt><a href="#seated">seated()</a></dt>
<dd><p>The answer to a call that seats this page (create, join, resume): its seat is kept, and the room&#39;s state passed on
without it.</p>
</dd>
<dt><a href="#resumeSeat">resumeSeat()</a></dt>
<dd><p>Take a seat back with its token (after a reload, or the connection dropping): the room&#39;s state, with <code>playing</code>
true when its game is on (its first push follows), or an error when the seat is gone.</p>
</dd>
<dt><a href="#onSeatTaken">onSeatTaken()</a></dt>
<dd><p>Be told if this seat was taken by another tab or device (it resumed with the same token); this connection is
closed by the server. Replaces any previous listener.</p>
</dd>
<dt><a href="#createRoom">createRoom()</a></dt>
<dd><p>Create a room as its host, resolving with the room&#39;s state once the server acknowledges it, or an error.</p>
</dd>
<dt><a href="#peekRoom">peekRoom()</a></dt>
<dd><p>Look up a room&#39;s own lobby name and host&#39;s name by its code, without joining it - lets a joiner see whose
game it is before they commit their own name (see mainMenu.ts&#39;s remote-join-confirm).</p>
</dd>
<dt><a href="#joinRoom">joinRoom()</a></dt>
<dd><p>Join an existing room by its code, resolving with the room&#39;s state, or an error if it could not be joined.</p>
</dd>
<dt><a href="#onRoomUpdate">onRoomUpdate()</a></dt>
<dd><p>Be told whenever the room&#39;s state changes (a player joins or leaves). Replaces any previous listener rather
than adding another - Play Again (see remotePlayAgainListener.ts) re-enters the same waiting room, which
would otherwise register a fresh listener each time, piling up duplicate renders on every room update.</p>
</dd>
<dt><a href="#onRoomClosed">onRoomClosed()</a></dt>
<dd><p>Be told if the host leaves, closing the room for everyone still in it. Replaces any previous listener, for
the same reason as onRoomUpdate above.</p>
</dd>
<dt><a href="#sendRoomSettings">sendRoomSettings()</a></dt>
<dd><p>The host&#39;s settings in the waiting room, for the guests to see. Nothing waits for the answer: starting the game sends
them again.</p>
</dd>
<dt><a href="#startGame">startGame()</a></dt>
<dd><p>The host starts the game: every connected player becomes a human player, in the room&#39;s own join order, and
<code>robots</code> (if any) fill whatever seats are still empty - the server validates this against the room&#39;s actual
remaining capacity.</p>
</dd>
<dt><a href="#onGameUpdate">onGameUpdate()</a></dt>
<dd><p>Be told whenever the game&#39;s state changes - the redacted view of the whole screen, for this connection alone.
Replaces any previous listener rather than adding another - a rematch (see remotePlayAgainListener.ts,
server/lobbyServer.ts&#39;s relaxed startGame guard) re-enters a second real game on the same connection, which
would otherwise leave the first game&#39;s own render loop listening alongside the new one, forever.</p>
</dd>
<dt><a href="#offGameUpdate">offGameUpdate()</a></dt>
<dd><p>Stop listening for game updates (leaving a game), without connecting a socket that isn&#39;t there. A stopped game&#39;s
late push must never be drawn over whatever comes next (the waiting room, the menu).</p>
</dd>
<dt><a href="#hostGameAction">hostGameAction()</a></dt>
<dd><p>The host&#39;s game menu, mid-game: end the game for everyone and go back to the waiting room (&#39;lobby&#39;), or start
a new one with the same settings (&#39;restart&#39;). See server/lobbyServer.ts&#39;s hostGameAction.</p>
</dd>
<dt><a href="#onBackToLobby">onBackToLobby()</a></dt>
<dd><p>Be told when the host has ended the game and everyone goes back to the waiting room (with the room&#39;s state).
Replaces any previous listener.</p>
</dd>
<dt><a href="#sendGameAction">sendGameAction()</a></dt>
<dd><p>Forward a user interaction to the server instead of running its listener locally - see setForwardEvents.</p>
</dd>
<dt><a href="#menuShowing">menuShowing(doc)</a></dt>
<dd><p>Whether the main menu is showing: the demo only plays behind it, and stops once a real game replaces it.</p>
</dd>
<dt><a href="#introLayer">introLayer(doc)</a></dt>
<dd><p>The decorative layer behind the menu the demo game renders into. It is hidden from screen readers and inert, so its
boards are never announced, focused or clicked: it is scenery, not part of the page.</p>
</dd>
<dt><a href="#demoGameRoot">demoGameRoot(listeners, layer)</a></dt>
<dd><p>A game root of its own whose body is the demo layer, the same way the server gives every room its own root (see
server/gameplay.ts&#39;s buildIsolatedRoot): its own session, queue and boards, independent of the player&#39;s game.</p>
</dd>
<dt><a href="#playDemo">playDemo(root)</a></dt>
<dd><p>Play one robots-only game, with every ship shown so the hits land on something visible.</p>
</dd>
<dt><a href="#prefersReducedMotion">prefersReducedMotion()</a></dt>
<dd><p>Whether the player asked for less motion: the demo is then a still frame (boards and ships, no shots).</p>
</dd>
<dt><a href="#stopIntroDemo">stopIntroDemo()</a></dt>
<dd><p>Stop the demo and clear its layer.</p>
</dd>
<dt><a href="#startIntroDemo">startIntroDemo(listeners)</a></dt>
<dd><p>Robots play a real game of Cloakfall behind the menu, using the game&#39;s own code, and start another after each win.
With prefers-reduced-motion it is a still frame instead: the boards and their ships, and no shots.
Every step of the demo runs on its own queue, which stops it as soon as the menu is gone (a real game started), so
nothing needs to remember to stop it; showing the menu again (startMenu) starts a fresh one.</p>
</dd>
<dt><a href="#waterTile">waterTile()</a></dt>
<dd><p>Set the style for tiles representing water: a default (unhit, shipless) tile with an empty point, ready to be given
its real point when the board is built.</p>
</dd>
<dt><a href="#shipTile">shipTile()</a></dt>
<dd><p>Set status and custom properties for tiles that have a ship</p>
</dd>
<dt><a href="#ship">ship(name)</a></dt>
<dd><p>Store properties of a ship which includes an array of all associated ship tiles.</p>
</dd>
<dt><a href="#shipHits">shipHits(ship)</a></dt>
<dd><p>How many of a ship&#39;s parts are hit, from its health (status is the share of parts not hit).</p>
</dd>
<dt><a href="#shipLine">shipLine(ship, nameWhenDestroyed)</a></dt>
<dd><p>One ship&#39;s line in a fleet list: its name, then one pip per part, hit ones marked (CLOA-39). A sunk ship&#39;s line is
crossed out (the is-sunk class). The pips are drawn by CSS, so a screen reader hears the words in the hidden span.</p>
</dd>
<dt><a href="#playerStats">playerStats(player, status, item)</a></dt>
<dd><p>The defined attributes for each player. The name and status run across the top; the player&#39;s checkboxes are stacked
on the left, and the ship list is on the right.</p>
</dd>
<dt><a href="#playerSet">playerSet(board, name)</a></dt>
<dd><p>Store the player attributes. board and shipFleet start as placeholders (an empty object, an empty array); they are
given their real values once the board is built (see buildPlayers).</p>
</dd>
<dt><a href="#hitTile">hitTile()</a></dt>
<dd><p>Set the status of the tile to hit.</p>
</dd>
<dt><a href="#gameTile">gameTile()</a></dt>
<dd><p>Default properties for a tile in Cloakfall.</p>
</dd>
<dt><a href="#showShipsControl">showShipsControl()</a></dt>
<dd><p>The one control for the robots-only game: a single checkbox to show every ship on every board, rather than one per
board. It sits above the boards.</p>
</dd>
<dt><a href="#remotePlacementPanel">remotePlacementPanel()</a></dt>
<dd><p>Each player&#39;s own placement controls, rendered as part of their own subtree (not one shared panel at the body
level, like local hot-seat&#39;s placementPanel) - so every connected player places their own ships on their own
board whenever they want, with no &quot;look away&quot; handoff. Redacted per viewer (see redactGameState.ts): only the
owning player&#39;s own copy is ever enabled - everyone else&#39;s is always disabled, showing only ready/not-ready.</p>
</dd>
<dt><a href="#remoteOrderingPanel">remoteOrderingPanel()</a></dt>
<dd><p>How the turn order is decided once every player has placed: the host picks Random or Set order (clicking each
player&#39;s board in turn); everyone else sees the exact same status message, with no controls of their own.
Enforced server-side (see server/lobbyServer.ts&#39;s gameAction handler, which rejects a non-host&#39;s action during
any stage but placing), not just by these buttons being disabled on a non-host&#39;s own redacted copy.</p>
</dd>
<dt><a href="#remoteFinalScore">remoteFinalScore(players)</a></dt>
<dd><p>The final score screen for a remote room&#39;s game: the same public score cards local hot-seat shows (see
finalScore.ts), plus Play Again (see remotePlayAgainListener.ts) and Leave (see remoteLeaveListener.ts) -
both open to every player, neither destructive, so there is no need to restrict who can press either one.
Local hot-seat&#39;s own separate &quot;Change Settings&quot; button has no remote equivalent: Play Again already returns
everyone to the waiting room, where the host can change the hint setting before starting again, so a second
button offering the same trip would be redundant.</p>
</dd>
<dt><a href="#placementPanel">placementPanel(message)</a></dt>
<dd><p>The panel shown during the placement phase: a message for whoever is placing, and their buttons. Each button has one
class name, which is how the layer finds it and how one listener tells them apart (see placementListener).</p>
</dd>
<dt><a href="#nameField">nameField(options)</a></dt>
<dd><p>A name field (CLOA-3): filled with a random or remembered name when its screen opens, all selected on focus so typing
replaces it, with a dice button for another random name and a × to clear it.</p>
</dd>
<dt><a href="#options">options()</a></dt>
<dd><p>A select&#39;s options from their labels, with one chosen at first.</p>
</dd>
<dt><a href="#hintOptions">hintOptions()</a></dt>
<dd><p>The sensor-scan choices, the same for a local game and an online one.</p>
</dd>
<dt><a href="#extraShotOptions">extraShotOptions()</a></dt>
<dd><p>The choices for the house rule &quot;Shots each turn&quot;.</p>
</dd>
<dt><a href="#toMainMenu">toMainMenu()</a></dt>
<dd><p>The way back to the first screen from any depth, at the end of each lobby screen (Back goes one screen back). The
waiting room&#39;s Leave is its own.</p>
</dd>
<dt><a href="#mainMenu">mainMenu()</a></dt>
<dd><p>The entry screen. It shows the game types (presets) first. Choosing one reveals the lobby, which is the form for the
game: how many humans and robots, the hint setting, and who goes first. Multiplayer asks where to play before that.</p>
</dd>
<dt><a href="#finalScore">finalScore(players)</a></dt>
<dd><p>Display the final scores after a game has ended, with three ways to go on: Play Again (same settings,
places ships again), Change Settings (back to the lobby, pre-filled with this game&#39;s settings), and Main Menu
(back to choosing the game type).</p>
</dd>
<dt><a href="#link">link(href, text, track)</a></dt>
<dd><p>A link that opens in a new tab (so the game is kept), counted as a play event when clicked (data-track, see
track.ts&#39;s trackLinks).</p>
</dd>
<dt><a href="#aboutSection">aboutSection()</a></dt>
<dd><p>The main menu&#39;s About: who made the game, where to find more of their work and the game&#39;s code, and what the game
counts. A <details>, so it stays one line until opened and needs no listener.</p>
</dd>
<dt><a href="#creditLine">creditLine(track)</a></dt>
<dd><p>One line under the final scores: who made the game, and where to find more.</p>
</dd>
<dt><a href="#boards">boards(players)</a></dt>
<dd><p>Wrapper div for player data / boards</p>
</dd>
<dt><a href="#update3dCell">update3dCell(config, matrix, x, y, z, isRobot)</a></dt>
<dd><p>Given a cell and new config data, update the data of the cell</p>
</dd>
<dt><a href="#shadeShips">shadeShips(player, shown)</a></dt>
<dd><p>Show or hide a player&#39;s ships on their board. Ships which have been hit keep the colour they were given when hit, so
only the parts not yet hit change.</p>
</dd>
<dt><a href="#setShip">setShip(matrix, point, view)</a></dt>
<dd><p>Set a specified point to be part of a ship</p>
</dd>
<dt><a href="#coordinateName">coordinateName(point)</a></dt>
<dd><p>A tile&#39;s coordinate as players call it: the column as a letter, the row as a number, so (0, 0) is A1 and (9, 9) J10.</p>
</dd>
<dt><a href="#tileLabel">tileLabel(tile)</a></dt>
<dd><p>A tile&#39;s accessible name: its coordinate, then what its colour shows, e.g. &quot;B4&quot;, &quot;B4, miss&quot;, &quot;C7, hit&quot;, and for a
named hit its ship: &quot;C7, hit, Cruiser&quot; or &quot;C7, hit, Cruiser, sunk&quot;.</p>
</dd>
<dt><a href="#labelTile">labelTile(tile)</a></dt>
<dd><p>Set a tile&#39;s accessible name from what it currently shows (call it before updateElement, so the element gets it).</p>
</dd>
<dt><a href="#labelBoardTiles">labelBoardTiles(board)</a></dt>
<dd><p>Name every tile of a board.</p>
</dd>
<dt><a href="#labelBoard">labelBoard(player)</a></dt>
<dd><p>Name a player&#39;s board after the player (the name can change during placement, see updatePlayerStats).</p>
</dd>
<dt><a href="#configureHtml">configureHtml(config, isRobot)</a></dt>
<dd><p>Update view based on actions performed</p>
</dd>
<dt><a href="#colourHitCell">colourHitCell(config)</a></dt>
<dd><p>Colour a cell once it has been hit: a flare for a ship, dim empty space for a miss (see theme.ts). Cells only have a
style object once something has resized or highlighted them, so it is created here when it is missing.</p>
</dd>
<dt><a href="#markBoard">markBoard(victim, attackable)</a></dt>
<dd><p>Mark the cells of a board which can still be attacked: the ones not yet hit. The class is what the stylesheet uses to
show a target cursor and a highlight when hovered. Tiles keep their own class (&#39;column&#39;), so only this is added.</p>
</dd>
<dt><a href="#showValidTargets">showValidTargets(victim)</a></dt>
<dd><p>Show a human which cells of the board they are attacking can still be hit.</p>
</dd>
<dt><a href="#clearValidTargets">clearValidTargets(victim)</a></dt>
<dd><p>Remove the markers when the turn passes.</p>
</dd>
<dt><a href="#hitPause">hitPause(attacker)</a></dt>
<dd><p>The pause before the turn passes after this attacker&#39;s shot: HIT_PAUSE_MS in local multiplayer, none otherwise.
Online rooms run the same game code on the server (their session has onAttackerChanged), so they are told apart.</p>
</dd>
<dt><a href="#updateScore">updateScore(hitShip, sunkShip, players)</a></dt>
<dd><p>Update all game stats after each player round: pass the turn (after a short pause in local multiplayer, with the
attack lock on so nothing else can be fired meanwhile), or end the game. In Salvo, or with the house rule
for a hit, the shooter may have another shot first (extraShot.ts).</p>
</dd>
<dt><a href="#updatePlayerStats">updatePlayerStats(player, status)</a></dt>
<dd></dd>
<dt><a href="#countShot">countShot(player, hitShip, sunkShip)</a></dt>
<dd><p>Count a shot in the shooter&#39;s stats.</p>
</dd>
<dt><a href="#applyTurnView">applyTurnView(player)</a></dt>
<dd><p>Local-only role recompute (never remote, which always sets onAttackerChanged above - that&#39;s what tells
hot-seat&#39;s own &#39;multi&#39; apart from a remote room&#39;s identical GameMode). Hot-seat: the physical &quot;whoever&#39;s
turn it is&quot; is this mode&#39;s own &quot;own&quot; viewer, re-marked every turn so the role-based layout (see
localPlayerView.ts) follows whoever is currently holding the screen, human or robot. Solo: &quot;own&quot; is
always the one human, but target/summary still needs recomputing every turn - robots attack each other
too, not just the human, so a robot&#39;s own role genuinely changes depending on whose turn it actually is.
Robots-only needs no recompute at all - see startNewGame.ts&#39;s own one-time setup, never &quot;own&quot; either way.</p>
</dd>
<dt><a href="#updatePlayer">updatePlayer(player, hitShip, sunkShip)</a></dt>
<dd><p>Track player stats such as attacks and turns</p>
</dd>
<dt><a href="#shipsListener">shipsListener(e, target)</a></dt>
<dd><p>The robots-only game&#39;s &quot;Show all ships&quot; control: shows or hides the ships on every board at once. (Single player&#39;s
own &quot;Show my ships&quot; checkbox is gone: the human&#39;s own ships always show.)</p>
</dd>
<dt><a href="#scansLeft">scansLeft(player, item)</a></dt>
<dd><p>How many sensor scans a player has left in this game, or null when they are not limited (CLOA-10).</p>
</dd>
<dt><a href="#useScan">useScan(player)</a> ⇒</dt>
<dd><p>Use one of a player&#39;s scans for the turn they are on. It lasts the whole turn: switching the scan off and on again
in the same turn doesn&#39;t use another.</p>
</dd>
<dt><a href="#endScan">endScan(player)</a></dt>
<dd><p>A player&#39;s turn is over: a limited scan ends with it, so the next one is only used when they ask for it again.
Without a limit the scan stays on for their next turns, as they left it.</p>
</dd>
<dt><a href="#salvoShots">salvoShots(player)</a></dt>
<dd><p>How many shots a player gets for the turn that starts now in Salvo: one for each ship they still have, or
EVEN_START_SHOTS on the game&#39;s very first turn with the even start. Without Salvo 0, for not counted. It&#39;s set once a
turn, before the turn is counted.</p>
</dd>
<dt><a href="#randomAttack">randomAttack(attacker, players)</a></dt>
<dd><p>Attack a random still-unhit cell on a random still-afloat opponent&#39;s board - no targeting logic at all,
unlike computerAttack.ts&#39;s own density-based choice (this is deliberately the dumbest possible fallback, not
a robot&#39;s turn). Used when a human player&#39;s own turn-timeout deadline expires in a remote game (see
server/gameplay.ts) instead of leaving everyone else waiting on them indefinitely.</p>
</dd>
<dt><a href="#roleFor">roleFor(player, viewer)</a></dt>
<dd><p>Which role <code>player</code> plays in <code>viewer</code>&#39;s own current view: their own board, a board they can actually
attack right now, or everyone else (not their turn, or already eliminated) - still a real board, just
styled plainer, no highlighting or animation (see redactGameState.ts&#39;s applyPlayerView, which is the one
place this actually changes anything sent or rendered). Independent of local vs remote - whatever renders
a player&#39;s own screen, remote today, local single-player later, decides what to draw for each role; this
only decides which role applies.</p>
</dd>
<dt><a href="#applyLocalPlayerView">applyLocalPlayerView(players, viewer)</a></dt>
<dd><p>Marks every player with which role they play in <code>viewer</code>&#39;s own current view (see playerView.ts&#39;s roleFor) -
the local-play counterpart to redactGameState.ts&#39;s applyPlayerView, which does the same thing for a remote
viewer&#39;s own redacted clone. Local play never redacts data, so this mutates the real tree directly, the same
way updatePlayer.ts already mutates a player&#39;s own outline/box-shadow style. Only ever changes a className,
never touches board/fleet data.</p>
<p><code>viewer === null</code> means nobody is &quot;own&quot; (robots-only/watch - there is no human playing) - every player gets
role-summary unconditionally.</p>
</dd>
<dt><a href="#hintListener">hintListener(e, target)</a></dt>
<dd><p>The hint checkbox in a human&#39;s panel: switching it on shows the heat map at once if it is their turn. When scans are
limited, that uses one; switched on before their turn, it is used when the turn starts (updatePlayer).</p>
</dd>
<dt><a href="#victimsOf">victimsOf(player)</a></dt>
<dd><p>The boards a player is attacking: every other player&#39;s board.</p>
</dd>
<dt><a href="#showHeatHint">showHeatHint(victim)</a></dt>
<dd><p>Shade a board&#39;s cells by the robot&#39;s weighting, as a hint to a human about where a ship may be. The weighting only
uses what a player can already see: attacked cells, hit parts and the lengths of unsunk ships.</p>
</dd>
<dt><a href="#clearHeatHint">clearHeatHint(victim)</a></dt>
<dd><p>Put a board&#39;s cells back to their normal border.</p>
</dd>
<dt><a href="#getNextAttacker">getNextAttacker(attacker, players, hitShip)</a></dt>
<dd><p>Based on the current attacker and list of players, return the next attacker.</p>
</dd>
<dt><a href="#findNextAttacker">findNextAttacker(attacker, players, attackerIndex)</a></dt>
<dd></dd>
<dt><a href="#hasAnotherShot">hasAnotherShot(shooter, hitShip)</a></dt>
<dd><p>Whether the shooter has another shot in the same turn after this one: in Salvo while there are shots left, or for a hit
by the house rule for it (CLOA-57).</p>
</dd>
<dt><a href="#keepTurn">keepTurn(shooter, hitShip, sunkShip, players)</a></dt>
<dd><p>Give the shooter another shot instead of passing the turn: everything a turn&#39;s start sets up for the next shot, but
it&#39;s still the same turn, so it isn&#39;t counted again and a limited sensor scan stays on.</p>
</dd>
<dt><a href="#endGame">endGame(winner)</a></dt>
<dd><p>Final state once a game is won (only one player remains). Local hot-seat&#39;s own finalScore screen (Play Again,
Change Settings, Main Menu) assumes one physical screen controlling the whole game - a remote room&#39;s own game
session overrides this via onGameOver (see gameSession.ts, server/gameplay.ts) with something that makes
sense for several independent, already-forwarding clients instead.</p>
</dd>
<dt><a href="#getAttackLock">getAttackLock(item)</a></dt>
<dd><p>Whether attacks are being ignored right now for the given item&#39;s game: the board is locked while the turn changes
over. Shared by the code which starts and ends a turn and the code which takes an attack. Each game has its own
lock (see gameSession), so one game&#39;s turn change never blocks another&#39;s.</p>
</dd>
<dt><a href="#attackListener">attackListener(e, target)</a></dt>
<dd><p>target is the board the listener was attached to (see buildPlayers): a DomItem here, like every listener&#39;s target,
but really always a Board. During the placement phase a click places a ship rather than attacking - local
hot-seat&#39;s own handoff-based placement, or (for a remote game) simultaneous per-player placement/ordering;
exactly one of the two is ever active for a given game, never both.</p>
</dd>
<dt><a href="#nameHitShip">nameHitShip(cell, ship)</a></dt>
<dd><p>Name the ship a hit struck, on the hit cell itself: its name, and how many of its parts are hit so far out of its
size (Cruiser, 1 of 3). The player bar shows it as the shot lands (view/shotWatcher.ts, view/playerBar.ts). Only a
hit cell carries these, and a hit is public: ship names and sizes are public fleet knowledge (the online redaction
sends them to everyone, network/redactGameState.ts), and a hit cell is sent as it is, so this never reveals where an
unhit part is.</p>
</dd>
<dt><a href="#markSunk">markSunk(ship, except)</a></dt>
<dd><p>Give every cell of a ship that just sank the sunk look (matrix.sass&#39;s [data-sunk]): every part is hit by then, so
this reveals nothing new, only which hits belong together (CLOA-39).</p>
</dd>
<dt><a href="#attackFleet">attackFleet(target)</a></dt>
<dd><p>Perform attack on an enemy board / cell</p>
</dd>
</dl>

<a name="version"></a>

## version
This build's version, kept equal to package.json's by scripts/write-version.mjs (run on every release).

**Kind**: global variable  
<a name="RELEASES_URL"></a>

## RELEASES\_URL
Where the game's releases are published, each with its notes.

**Kind**: global variable  
<a name="hasTrait"></a>

## hasTrait
The typed version of treeloom's hasTrait, it narrows an item to the trait it was checked for.

**Kind**: global variable  
<a name="colours"></a>

## colours
Cloakfall's look in one place: the colours a board cell can show. Every fleet is cloaked in a dark sector of
space; a shot that finds nothing is a dim scatter of empty space, a hit is a bright flare, and a player's own
visible ships are silver.

Colour is never the only signal: a shot cell also gets data-shot (hit / miss), which the CSS marks with a shape
(a cross for a hit, a dot for a miss), since a hit and a shown ship differ mostly by hue.

These are the only states a player can see on a board, so the cell names a screen reader hears (labelTile) and the
remote redaction of hidden ships (redactBoard) both read them from here.

**Kind**: global variable  

* [colours](#colours)
    * [.hit](#colours.hit)
    * [.miss](#colours.miss)
    * [.ship](#colours.ship)

<a name="colours.hit"></a>

### colours.hit
A shot that hit a ship: a bright orange flare.

**Kind**: static property of [<code>colours</code>](#colours)  
<a name="colours.miss"></a>

### colours.miss
A shot into empty space: slate (3.9:1 against an unshot cell).

**Kind**: static property of [<code>colours</code>](#colours)  
<a name="colours.ship"></a>

### colours.ship
A player's own ship, when shown (placement, "Show my ships").

**Kind**: static property of [<code>colours</code>](#colours)  
<a name="gameName"></a>

## gameName
The game's name, as players see it.

**Kind**: global variable  
<a name="TURN_DEADLINE_EVENT"></a>

## TURN\_DEADLINE\_EVENT
The event that tells the banner when the current turn runs out (detail: { deadline: number | null }, a Date.now()
time, or null for no limit), sent on the document. Online games send it from the server's pushes
(network/remoteGame.ts).

**Kind**: global variable  
<a name="FLASH_MS"></a>

## FLASH\_MS
How long the struck cell flashes.

**Kind**: global variable  
<a name="ONE_BOARD_MAX_WIDTH_PX"></a>

## ONE\_BOARD\_MAX\_WIDTH\_PX
Wider than this, every board is shown (side by side); narrower, one opponent at a time.

**Kind**: global variable  
<a name="ONE_BOARD_MAX_HEIGHT_PX"></a>

## ONE\_BOARD\_MAX\_HEIGHT\_PX
Shorter than this is a phone too, however wide: a phone held sideways (an iPhone Air is 912 x 420) has no room
for every board, so it gets the phone layout as well.

**Kind**: global variable  
<a name="PHONE_MEDIA"></a>

## PHONE\_MEDIA
The media query for the phone layout: one opponent's board at a time, and the viewer's own in a drawer. The
stylesheets use the same numbers (layouts-custom.sass).

**Kind**: global variable  
<a name="FLEET_LIST_MEDIA"></a>

## FLEET\_LIST\_MEDIA
Phones with room under the opponent's board for its fleet list (CLOA-39): upright and at least 640px tall. Shorter
phones, and any held sideways, give that room to the board, so the list is hidden there (the bar names hits).

**Kind**: global variable  
<a name="NO_FLEET_LIST_MEDIA"></a>

## NO\_FLEET\_LIST\_MEDIA
The phones that are not FLEET_LIST_MEDIA: held sideways, or upright but shorter than 640px.

**Kind**: global variable  
<a name="SHOT_ALERT_MS"></a>

## SHOT\_ALERT\_MS
How long a player's entry says "Hit" / "Miss" after a shot lands on their board.

**Kind**: global variable  
<a name="OWN_BOARD_EVENT"></a>

## OWN\_BOARD\_EVENT
The event the bar sends on <main> when the viewer's own board opens or closes (detail: { open }): on a phone, its
drawer; on a wide screen, where it is docked and always in view, open whenever there is one. Local multiplayer
listens (setup/ownBoardReveal.ts).

**Kind**: global variable  
<a name="HINTS_SEEN_KEY"></a>

## HINTS\_SEEN\_KEY
The localStorage key that remembers the hints were seen on this device.

**Kind**: global variable  
<a name="MIRRORED_CONTROLS"></a>

## MIRRORED\_CONTROLS
The controls the panel offers, in order: only those the current game actually has are shown. The sensor scan is in
the viewer's own panel when the game's hint setting is "optional" (playerStats.ts); "Show all ships" is robots-only
(showShipsControl.ts).

**Kind**: global variable  
<a name="GAME_ACTIONS_QUERY"></a>

## GAME\_ACTIONS\_QUERY
The event the menu sends on <main> when it opens, to ask which game actions apply right now: the game fills in
detail.actions (setup/gameActions.ts). Nobody answering means no "Game" section.

**Kind**: global variable  
<a name="GAME_ACTION_EVENT"></a>

## GAME\_ACTION\_EVENT
The event the menu sends on <main> once the viewer has confirmed an action, or flipped a setting: detail:
{ action } (its id), plus { checked } for a setting.

**Kind**: global variable  
<a name="PLACEMENT_TIMEOUT_MS"></a>

## PLACEMENT\_TIMEOUT\_MS
How long players have to finish placing before any still-pending ships are placed at random for them.

**Kind**: global variable  
<a name="lastRoomState"></a>

## lastRoomState
The room's own last known state (its code, name, host, and players) - kept up to date by renderRoomState
below regardless of whether the waiting room is currently shown, so Play Again (see remotePlayAgainListener.ts)
can show it again for everyone once a game ends, without a fresh server round trip to ask for it again.

**Kind**: global variable  
<a name="pendingJoinCode"></a>

## pendingJoinCode
The room code a successful peek (see peekAndConfirm) found - remembered so the Join confirm panel's own
submit can join it without needing its own room-code field.

**Kind**: global variable  
<a name="NAME_KEY"></a>

## NAME\_KEY
The localStorage key that remembers the player's own name on this device.

**Kind**: global variable  
<a name="playerColours"></a>

## playerColours
The colour each player is identified by, in the order they are created. They are bright enough to read on the dark
background, and distinct from one another.

**Kind**: global variable  
<a name="ORDER_PICK_CLASS"></a>

## ORDER\_PICK\_CLASS
The class of each player's name button on the turn-order screen, and how placementListener tells it apart.

**Kind**: global variable  
<a name="LOCAL_TURN_MS"></a>

## LOCAL\_TURN\_MS
How long a human has for a turn when the local turn timer is on: the same as an online game's (server/gameplay.ts).

**Kind**: global variable  
<a name="NO_HOUSE_RULES"></a>

## NO\_HOUSE\_RULES
Every house rule off: the game as it is without them.

**Kind**: global variable  
<a name="HINT_LABELS"></a>

## HINT\_LABELS
Each sensor-scan setting, in words: the choices for a local game and an online one, and what guests see.

**Kind**: global variable  
<a name="EXTRA_SHOT_LABELS"></a>

## EXTRA\_SHOT\_LABELS
The same for the house rule "Shots each turn".

**Kind**: global variable  
<a name="defaultShipSpecs"></a>

## defaultShipSpecs
Create a default fleet using the standard fleet lengths (5, 4, 3, 3, 2).

**Kind**: global variable  

| Param |
| --- |
| matrix | 
| view | 

<a name="DAMAGED_WEIGHT"></a>

## DAMAGED\_WEIGHT
Extra weight for placements which explain a ship that is already damaged, relative to a fresh ship.

**Kind**: global variable  
<a name="ADJACENT_WEIGHT"></a>

## ADJACENT\_WEIGHT
Extra weight for an unattacked cell next to a hit on a ship which is not yet sunk, the partial-hit follow-up.

**Kind**: global variable  
<a name="ROBOT_TURN_MS"></a>

## ROBOT\_TURN\_MS
How long a robot takes over its turn before it fires, so its shots can be followed (the pace three 400 ms stages of
the robot's thinking used to set; the robots-only pace setting, CLOA-9, will make this adjustable).

**Kind**: global variable  
<a name="ROBOT_NEXT_SHOT_MS"></a>

## ROBOT\_NEXT\_SHOT\_MS
The same for each shot after its first in Salvo: at full length five shots would take six seconds.

**Kind**: global variable  
<a name="LOBBY_PORT"></a>

## LOBBY\_PORT
The lobby server's port (server/lobbyServer.ts).

**Kind**: global variable  
<a name="LOBBY_META_NAME"></a>

## LOBBY\_META\_NAME
The meta tag a page can name its lobby with: <meta name="cloakfall-lobby" content="https://lobby.example.com">.

**Kind**: global variable  
<a name="seat"></a>

## seat
This page's seat in its room (CLOA-16): its id (how the room's state names this player) and the token that takes it
back after the connection drops.

**Kind**: global variable  
<a name="SEAT_STORAGE_KEY"></a>

## SEAT\_STORAGE\_KEY
Where the seat is kept so a reloaded page can take it back: sessionStorage, which survives a reload (or a phone
bringing a discarded tab back) but not closing the tab, so a closed tab is a player who left (the seat is freed once
seatGraceMs runs out). Never sent anywhere but to the lobby, and only by resumeSeat.

**Kind**: global variable  
<a name="UNREACHABLE_ERROR"></a>

## UNREACHABLE\_ERROR
What a lobby call resolves with when the server never answers (not running, unreachable, or too slow). Shown as
HTML: it links to the status page (status.html, next to the game), which checks the server itself, in a new tab so
the game's own screen is kept.

**Kind**: global variable  
<a name="DEMO_ROBOTS"></a>

## DEMO\_ROBOTS
How many robots play the demo game behind the menu.

**Kind**: global variable  
<a name="RESTART_MS"></a>

## RESTART\_MS
The pause after a demo game is won, before the next one starts.

**Kind**: global variable  
<a name="demoRoot"></a>

## demoRoot
The demo game currently running, if any.

**Kind**: global variable  
<a name="PLAYER_CONTROLS_CLASS"></a>

## PLAYER\_CONTROLS\_CLASS
The class of a player's own controls (the sensor-scan checkbox today; the in-game control panel later). In online
play, controls inside it belong to that player alone: the lobby lets their owner use them at any time, even when it
is someone else's turn, and nobody else at all (lobbyServer.ts's gameAction; redactGameState.ts removes them from
everyone else's view).

**Kind**: global variable  
<a name="CREDIT_LINKS"></a>

## CREDIT\_LINKS
Where the game's credits point. Absolute, so they work from the repo's own page too, not only the website's copy.

**Kind**: global variable  
<a name="HIT_PAUSE_MS"></a>

## HIT\_PAUSE\_MS
How long a shot's result stays in view before the turn passes, in local multiplayer: there the whole screen switches
to the next player's point of view at once, so without a pause the shooter never saw where their shot landed. Other
games keep their pace: a robot takes its own time before firing (computerAttack's ROBOT_TURN_MS), and online every
player keeps their own view.

**Kind**: global variable  
<a name="EVEN_START_SHOTS"></a>

## EVEN\_START\_SHOTS
The shots on the first turn of a Salvo game with the even start. In games between two robots, the player who goes first
won 54% with it, and 63% without (CLOA-54).

**Kind**: global variable  
<a name="waiting"></a>

## waiting
Events waiting for count.js, which loads async; dropped if it never comes (blocked, offline).

**Kind**: global constant  
<a name="ignored"></a>

## ignored
Roots whose games are never counted: the intro's demo game behind the menu.

**Kind**: global constant  
<a name="inProgress"></a>

## inProgress
Games started and not yet finished or left, per page root: what a quit, restart or closed tab abandons.

**Kind**: global constant  
<a name="controlPanel_1"></a>

## controlPanel\_1
The "Main menu" button above the board while ships are placed and the turn order is chosen (CLOA-62): the player bar
and its ☰ menu only come with the first turn, so until then the only way out was to reload the page.

Like the bar it lives outside the game's tree, so online its taps aren't forwarded to the server. It offers what the ☰
menu does for leaving ("Quit to main menu", online "Leave game"), with the same question first, through the same
events (setup/gameActions.ts).

**Kind**: global constant  
<a name="PANELS"></a>

## PANELS
The panels of the steps before the first turn: placing ships and choosing the order, local and online.

**Kind**: global constant  
<a name="pending"></a>

## pending
The pending random shot, per game root: whose turn it is waiting on, and its timer.

**Kind**: global constant  
<a name="BOLD_AFTER"></a>

## BOLD\_AFTER
How many ships a bolder robot loses before it goes for the leader.

**Kind**: global constant  
<a name="fullRenderForwarding"></a>

## fullRenderForwarding
Whether forwarding was on when each root's game was last rendered in full; only set while a remote game is shown.
A push can be reconciled into what is rendered only when forwarding hasn't changed since: treeloom decides whether
a listener forwards to the server or runs locally when it binds it, and reconcile keeps every unchanged listener
bound as it was.

**Kind**: global constant  
<a name="tellsGuests"></a>

## tellsGuests
A waiting-room setting tells the guests when the host changes it.

**Kind**: global constant  
<a name="setViewShip"></a>

## setViewShip
Set a visible ship part at the given coordinates (shown in the theme's ship colour).

**Kind**: global constant  
<a name="setHit"></a>

## setHit
Mark the cell at the given coordinates as hit.

**Kind**: global constant  
<a name="setHiddenShip"></a>

## setHiddenShip
Set a hidden ship part at the given coordinates (not shown, the default cell styling still applies).

**Kind**: global constant  
<a name="colourWords"></a>

## colourWords
What a tile's background colour shows, in words. The colours are the only state a player can see on a board (see
colourHitCell, setViewShip, shadeShips), so the words come from the colour, never from hasShip: a hidden ship must
not be announced to a screen reader any more than it is shown on screen.

**Kind**: global constant  
<a name="ATTACKER_LOCK_MS"></a>

## ATTACKER\_LOCK\_MS
How long a human attacker's own lock stays on once their turn starts. This used to be 400ms to match a
board-resize animation (sass/game-pieces.sass's old per-turn `.matrix` resize, confirmed via git history -
`d1be1695`); that resize was removed later and nothing on `.player` itself has ever had a CSS transition to
wait out, so the original value outlived the thing it was timed to. It stays non-zero, just much shorter, for
the one real job it still does in local hot-seat: attackFleet.ts's guard only blocks attacking the *current*
attacker's own board, so without this lock a human could rapid-click several different victims inside what
should be a single turn. Remote play already blocks the same thing independently, by socket identity
(lobbyServer.ts's gameAction handler), so this is redundant there - but it costs nothing to keep uniform.

**Kind**: global constant  
<a name="acquire"></a>

## acquire()
Take the lock if it is wanted, the tab is showing and we don't hold one already. Failures are ignored.

**Kind**: global function  
<a name="keepAwake"></a>

## keepAwake(keep)
Say whether the screen should stay awake: true on entering a waiting room or starting a game, false on going
back to the menu.

**Kind**: global function  

| Param |
| --- |
| keep | 

<a name="releaseNotesUrl"></a>

## releaseNotesUrl(forVersion)
The release notes ("what's new") for a version.

**Kind**: global function  

| Param | Description |
| --- | --- |
| forVersion | Defaults to this build's own. |

<a name="pageCounts"></a>

## pageCounts()
Whether this page counts at all: the website's copy loads count.js with a data-goatcounter attribute.

**Kind**: global function  
<a name="eventPath"></a>

## eventPath(name)
An event name made safe and stable: lower case, letters, digits and dashes only.

**Kind**: global function  

| Param |
| --- |
| name | 

<a name="track"></a>

## track(name, title)
Count one event. Does nothing on a page without the counter.

**Kind**: global function  

| Param | Description |
| --- | --- |
| name | e.g. 'start-solo'; becomes cloakfall-start-solo |
| title | a short description shown next to it on the dashboard (never user text) |

<a name="ignoreGames"></a>

## ignoreGames(root)
Never count games on this root (the intro's demo, which robots play behind the menu).

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="turnsBucket"></a>

## turnsBucket(turns)
A game's turns, rounded down into a few ranges so the dashboard groups them.

**Kind**: global function  

| Param |
| --- |
| turns | 

<a name="trackGameStart"></a>

## trackGameStart(root, mode, settings)
A game started: its mode, and the settings it started with.

**Kind**: global function  

| Param | Description |
| --- | --- |
| root | the page's game root |
| mode |  |
| settings | humans, robots and the hint setting (online: the robots and hints the host chose) |

<a name="trackGameEnd"></a>

## trackGameEnd(root, turns, outcome)
A game reached its final score.

**Kind**: global function  

| Param | Description |
| --- | --- |
| root |  |
| turns | every turn taken in the game, all players together (unknown online) |
| outcome | single player only: whether the human won |

<a name="trackAbandon"></a>

## trackAbandon(root, how)
A game in progress was left: restarted, ended to change its settings, quit to the menu, left (online), or the tab closed. Nothing is counted
when no game is in progress (the final score, the menu).

**Kind**: global function  

| Param |
| --- |
| root | 
| how | 

<a name="trackErrors"></a>

## trackErrors()
Count the page's uncaught errors (at most 5 per page), titled with where they happened, not their message.

**Kind**: global function  
<a name="trackLinks"></a>

## trackLinks()
Count clicks on links marked with data-track (e.g. What's new), through one listener on the document.

**Kind**: global function  
<a name="queueTimeout"></a>

## queueTimeout(item, fn, time, ...args)
The timed queue the given item's game runs on: steps queued here run one after another, after their delay. Each
game has its own queue (see gameSession), so two games' turn changes, robot attacks, and animations never interleave,
and a step queued for a game that has since been stopped is skipped.

**Kind**: global function  

| Param | Default |
| --- | --- |
| item |  | 
| fn |  | 
| time | <code>0</code> | 
| ...args |  | 

<a name="turnText"></a>

## turnText(players)
What the banner says for a turn: the viewer's own ("Your turn, Ann": in local multiplayer the player holding the
device; "Your turn, Ann: choose a target" with two or more boards to fire at), someone else's while the viewer
waits, or, with no viewer at all (robots only), who is firing. Null between turns (nobody firing), when the banner
keeps what it said. When a hit gave the attacker another shot, or in Salvo they have several (attack/extraShot.ts),
it says so.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="secondsLeft"></a>

## secondsLeft()
Seconds left until a deadline, never below 0.

**Kind**: global function  
<a name="createTurnBanner"></a>

## createTurnBanner(doc)
Build the banner (not yet in the page: the bar places it).

**Kind**: global function  

| Param |
| --- |
| doc | 

<a name="hitShipOf"></a>

## hitShipOf(cell)
The ship a hit cell names, or undefined (a miss, or a cell without the names).

**Kind**: global function  

| Param |
| --- |
| cell | 

<a name="createShotWatcher"></a>

## createShotWatcher()
Track the shot cells already seen. The first scan of a game only records what is there (a game shown part-way
through, e.g. an online player arriving, must not flash every old shot at once); every later one returns what is new.

**Kind**: global function  
<a name="flashShot"></a>

## flashShot(shot, reducedMotion)
Flash a cell that was just shot: a bright ring that fades, bigger for a hit. With reduced motion, the ring only (no
growing). Does nothing where the Web Animations API isn't there.

**Kind**: global function  

| Param |
| --- |
| shot | 
| reducedMotion | 

<a name="alive"></a>

## alive()
Whether a player is still in the game.

**Kind**: global function  
<a name="boardToShow"></a>

## boardToShow(players, state)
Which board to show (an index), or null when there is nothing to choose between. During the viewer's own turn: the
one they chose while it can still be fired at, else the first target. Otherwise (someone else's turn, or a game
with no human, robots only): the board the latest shot landed on, else the one they chose, else the first
opponent still alive. The viewer's own board is never one of these (it is always shown).

**Kind**: global function  

| Param |
| --- |
| players | 
| state | 

<a name="nextBarState"></a>

## nextBarState(players, state)
The state after a refresh: the shot counts now, and which board to follow - the one a new shot landed on, unless
it is the viewer's own turn (then they are choosing, and their own shots don't move the view) or the shot was on
their own board (always shown anyway).

**Kind**: global function  

| Param |
| --- |
| players | 
| state | 

<a name="inPlay"></a>

## inPlay(players, wasInPlay)
Whether the game is being played, as opposed to the menu, placing ships, choosing the order, or the end. It starts
when someone first has the turn, and lasts until the boards go, someone wins, or ships are being placed again (a
restart): between two turns there is a moment when nobody has the turn, which must not hide the bar or forget
what the viewer chose.

**Kind**: global function  

| Param | Default | Description |
| --- | --- | --- |
| players |  |  |
| wasInPlay | <code>false</code> | what this returned last time |

<a name="readPlayers"></a>

## readPlayers(main)
Read the players from the rendered page: .boards' .player children, with their stats' data attributes.

**Kind**: global function  

| Param |
| --- |
| main | 

<a name="oneBoardCss"></a>

## oneBoardCss(shown)
The stylesheet that shows one opponent's board on a phone (narrow, or short: held sideways): every other player's board but the viewer's own
is hidden, the boards' own stats lists give way to the bar unless there is room for them (FLEET_LIST_MEDIA), and another player's own controls (their sensor-scan
box, in local multiplayer) aren't shown on their board.

**Kind**: global function  

| Param |
| --- |
| shown | 

<a name="statusText"></a>

## statusText()
The words for a player's status in the bar.

**Kind**: global function  
<a name="setText"></a>

## setText()
Set a text only when it differs, so an unchanged entry isn't touched at all.

**Kind**: global function  
<a name="createEntry"></a>

## createEntry(player, actions)
One entry's elements: a button with the player's name, status and a "firing" marker (shown only on the attacker's
entry). An opponent's shows their board; the viewer's own opens their board's drawer on a phone. Built once per
player and then updated in place (updateEntry).

**Kind**: global function  

| Param |
| --- |
| player | 
| actions | 

<a name="setAttribute"></a>

## setAttribute()
Set an attribute only when it differs (or remove it, for null).

**Kind**: global function  
<a name="shotAlertText"></a>

## shotAlertText(alert)
What a player's entry says for a shot that just landed on their board: "Miss", or the ship a hit struck and its hits
so far ("Hit: Cruiser 1/3"), "Sunk: Cruiser" for the hit that sinks it, or just "Hit" when the cell names no ship.

**Kind**: global function  

| Param |
| --- |
| alert | 

<a name="ownShotAlert"></a>

## ownShotAlert(alert)
The viewer's own entry says which of their ships was hit and shows its pips (a block per part, hit ones marked)
rather than a count: "Cruiser" then the pips, "Sunk: Cruiser" with them crossed out. Other entries keep the
words alone (shotAlertText). Returns the words and the number of pips to mark hit, of how many (none for a miss or
an unnamed hit).

**Kind**: global function  

| Param |
| --- |
| alert | 

<a name="setPips"></a>

## setPips(pips, hits, size)
Show a ship's pips in an entry's alert: one span per part, the first `hits` of them marked (is-hit), and the whole
row crossed out once every part is hit (is-sunk). Rebuilt only when the counts change.

**Kind**: global function  

| Param |
| --- |
| pips | 
| hits | 
| size | 

<a name="ownShotAnnouncement"></a>

## ownShotAnnouncement(alert)
What a screen reader hears when a shot lands on the viewer's own fleet (their board may be out of sight in its
drawer): which ship was hit and how badly, or that it sank.

**Kind**: global function  

| Param |
| --- |
| alert | 

<a name="updateEntry"></a>

## updateEntry(item, player, shown, ownOpen, alert)
Bring an entry up to date, changing only what differs.

**Kind**: global function  

| Param | Description |
| --- | --- |
| item |  |
| player |  |
| shown |  |
| ownOpen | whether the viewer's own board's drawer is open, or null where there is no drawer (wide screens) |
| alert | a shot that just landed on this player's board, shown for a moment (shotAlertText), or undefined |

<a name="renderBar"></a>

## renderBar(list, players, shown, ownOpen, actions, alerts)
Show one entry per player, the viewer's own first: the entries are rebuilt only when the players themselves change (a new game, or whose
own entry it is, as in local multiplayer); otherwise each is updated in place, so a turn change touches a few
texts and attributes rather than the whole bar.

**Kind**: global function  

| Param | Description |
| --- | --- |
| list |  |
| players |  |
| shown |  |
| ownOpen |  |
| actions |  |
| alerts | shots that just landed, by player id (shotWatcher.ts) |

<a name="installPlayerBar"></a>

## installPlayerBar(main)
Add the player bar to the page and keep it in step with <main>. Returns a function that removes it again.

On a phone it also opens and closes the drawer the viewer's own board lives in (the CSS in layouts-custom.sass
moves the role-own board into it, and dims the page around it): body.own-board-open. It closes on Escape, on a tap
outside it, when the game ends, and when the board it shows stops being the viewer's (local multiplayer: every
turn, so nobody sees another player's ships by accident). A tap outside only closes it: it never reaches the board
underneath, so closing the drawer can't fire a shot.

**Kind**: global function  

| Param | Description |
| --- | --- |
| main | the game's <main> (setup/gameRoot.ts) |


* [installPlayerBar(main)](#installPlayerBar)
    * [~showNewShots()](#installPlayerBar..showNewShots)
    * [~tellOwnBoard()](#installPlayerBar..tellOwnBoard)
    * [~setDrawer()](#installPlayerBar..setDrawer)
    * [~choose()](#installPlayerBar..choose)
    * [~toggleOwn()](#installPlayerBar..toggleOwn)

<a name="installPlayerBar..showNewShots"></a>

### installPlayerBar~showNewShots()
Show the shots that just landed: flash each cell, and mark its player's entry for a moment.

**Kind**: inner method of [<code>installPlayerBar</code>](#installPlayerBar)  
<a name="installPlayerBar..tellOwnBoard"></a>

### installPlayerBar~tellOwnBoard()
Tell the game whether the viewer's own board is open: the drawer on a phone; docked on a wide screen, so open
whenever there is one. Local multiplayer shows that player's ships only while it is (ownBoardReveal.ts).

**Kind**: inner method of [<code>installPlayerBar</code>](#installPlayerBar)  
<a name="installPlayerBar..setDrawer"></a>

### installPlayerBar~setDrawer()
Open or close the own board's drawer (a no-op when it is already that way).

**Kind**: inner method of [<code>installPlayerBar</code>](#installPlayerBar)  
<a name="installPlayerBar..choose"></a>

### installPlayerBar~choose()
The viewer picked a board: show it from now on (until the action moves on), and bring it into view.

**Kind**: inner method of [<code>installPlayerBar</code>](#installPlayerBar)  
<a name="installPlayerBar..toggleOwn"></a>

### installPlayerBar~toggleOwn()
The viewer's own entry: open/close the drawer on a phone; on a wide screen the board is always there, so go to it.

**Kind**: inner method of [<code>installPlayerBar</code>](#installPlayerBar)  
<a name="isSettingUp"></a>

## isSettingUp()
Whether a step before the first turn is on screen: one of its panels is there and not hidden.

**Kind**: global function  
<a name="leaveAction"></a>

## leaveAction()
The action which leaves the game, if the game offers one now.

**Kind**: global function  
<a name="installLeaveGame"></a>

## installLeaveGame(main)
Add the button to the page, above the game, shown only while the game is being set up. Returns a function that
removes it again.

**Kind**: global function  

| Param | Description |
| --- | --- |
| main | the game's <main> (setup/gameRoot.ts) |

<a name="wasSeen"></a>

## wasSeen()
Read "seen", treating a store that throws (private mode, blocked storage) as never seen.

**Kind**: global function  
<a name="markSeen"></a>

## markSeen()
Remember "seen"; a store that throws just means the hints may show again next time.

**Kind**: global function  
<a name="hintLines"></a>

## hintLines(players)
The hints for this game, in order. Only what applies: picking an opponent only with two or more to choose from,
the own fleet only when the viewer has one.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="myTurn"></a>

## myTurn()
Whether it is the viewer's own turn: they have a board to fire at.

**Kind**: global function  
<a name="createFirstGameHints"></a>

## createFirstGameHints(doc, store)
Build the hints card (not yet in the page: the bar places it).

**Kind**: global function  

| Param | Description |
| --- | --- |
| doc |  |
| store | where "seen" is remembered (localStorage by default, null for nowhere) |

<a name="defaultStore"></a>

## defaultStore()
The page's localStorage, or null where there is none (or reading it throws).

**Kind**: global function  
<a name="scanLabel"></a>

## scanLabel()
The sensor scan's switch: when scans are limited (attack/scans.ts), how many are left.

**Kind**: global function  
<a name="createControlPanel"></a>

## createControlPanel(main, onHelp)
Build the ☰ button and its panel (not yet in the page: the bar places them).

**Kind**: global function  

| Param | Description |
| --- | --- |
| main | the game's <main> |
| onHelp | what the menu's last button, "How to play", does (firstGameHints.ts); no button without it |


* [createControlPanel(main, onHelp)](#createControlPanel)
    * [~panelButton()](#createControlPanel..panelButton)
    * [~askFirst()](#createControlPanel..askFirst)
    * [~showGameActions()](#createControlPanel..showGameActions)

<a name="createControlPanel..panelButton"></a>

### createControlPanel~panelButton()
A button in the panel.

**Kind**: inner method of [<code>createControlPanel</code>](#createControlPanel)  
<a name="createControlPanel..askFirst"></a>

### createControlPanel~askFirst()
Ask before acting, in the panel itself: the question, then the action's own word and Cancel. Cancel goes back to
the list, with focus on the action again.

**Kind**: inner method of [<code>createControlPanel</code>](#createControlPanel)  
<a name="createControlPanel..showGameActions"></a>

### createControlPanel~showGameActions()
The "Game" section: whatever the game says applies now (none: the section isn't shown).

**Kind**: inner method of [<code>createControlPanel</code>](#createControlPanel)  
<a name="getLowStatusItems"></a>

## getLowStatusItems(items)
Given an array of items, return all items which have the lowest status property

**Kind**: global function  

| Param |
| --- |
| items | 

<a name="getBrokenShipsPlayers"></a>

## getBrokenShipsPlayers(players)
Return all of the players which have broken ships.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="getBrokenItems"></a>

## getBrokenItems(items)
Given an array of items, return all of the items which have a status less than 100, but more than 0

**Kind**: global function  

| Param |
| --- |
| items | 

<a name="getAllNonHitCells"></a>

## getAllNonHitCells(matrix)
Get all points which were not yet hit in the matrix.

**Kind**: global function  

| Param |
| --- |
| matrix | 

<a name="getALowStatusItem"></a>

## getALowStatusItem(items)
Given an array of items, return the item with the lowest status property (at the end of the array)

**Kind**: global function  

| Param |
| --- |
| items | 

<a name="filterAdjacentPoints"></a>

## filterAdjacentPoints(pnt)
Used to generate 'checkerboard' style attack by only attacking every non-edge-touching cell

**Kind**: global function  

| Param |
| --- |
| pnt | 

<a name="checkIfShipCell"></a>

## checkIfShipCell(pnt, matrix)
Return the hasShip tile boolean at the specified point.

**Kind**: global function  

| Param |
| --- |
| pnt | 
| matrix | 

<a name="checkIfHitCell"></a>

## checkIfHitCell(pnt, matrix)
Return the isHit tile boolean at the specified point.

**Kind**: global function  

| Param |
| --- |
| pnt | 
| matrix | 

<a name="clearBody"></a>

## clearBody(parent)
Remove everything from the page: whatever screen was showing (the menu, a finished game's final scores, or a game
in progress), so a new one can be built on a blank page.

**Kind**: global function  

| Param |
| --- |
| parent | 

<a name="applyInitialLocalView"></a>

## applyInitialLocalView(players, mode)
Set every player's role for robots-only/watch, the one mode whose view never changes by turn at all - nobody
is ever "own", so there is nothing for updatePlayer.ts's own per-turn hook to recompute (see its own comment).
Solo's "own" viewer is also fixed (always the human) but its opponents' target/summary split still depends on
whose turn it actually is (robots attack each other too, not just the human), so solo is recomputed on every
turn the same way hot-seat is - see updatePlayer.ts - not set up here. Remote's own per-socket roles are
applied separately, per viewer, by redactGameState.ts - never here, on the one shared server tree.

**Kind**: global function  

| Param |
| --- |
| players | 
| mode | 

<a name="startRound"></a>

## startRound(order, firstGoesFirst)
Pick the first attacker, and let a robot start if it is one.

**Kind**: global function  

| Param | Description |
| --- | --- |
| order |  |
| firstGoesFirst | undefined when the order was chosen, so the first player of it goes first |

<a name="startNewGame"></a>

## startNewGame(parent, humans, robots, firstGoesFirst, hints, placementStarter, onPlayersBuilt)
Build the players, place their ships, and start the round. Shared by beginRound (reading these settings from the
lobby form) and playAgain (reading them from the settings the last game was started with) - either way, this is
the one place a round actually begins. A remote game passes startRemotePlacement (simultaneous per-player
placement, no handoff) in place of the default, and onPlayersBuilt to set each player's real name before
anything is ever rendered or pushed - see server/gameplay.ts. Local play needs neither: a human types their own
name during their own handoff screen (see placement.ts's nameInput), since there is nothing to know upfront.

**Kind**: global function  

| Param |
| --- |
| parent | 
| humans | 
| robots | 
| firstGoesFirst | 
| hints | 
| placementStarter | 
| onPlayersBuilt | 

<a name="startMenu"></a>

## startMenu(parent)
The entry function

**Kind**: global function  

| Param |
| --- |
| parent | 

<a name="update"></a>

## update(item, attributes)
Update an item's attributes in place on the real element.

**Kind**: global function  

| Param |
| --- |
| item | 
| attributes | 

<a name="show"></a>

## show(item, shown)
Show or hide an item by its display style.

**Kind**: global function  

| Param |
| --- |
| item | 
| shown | 

<a name="showScreen"></a>

## showScreen(menu, screen)
Show one of the menu's screens and hide the others.

**Kind**: global function  

| Param |
| --- |
| menu | 
| screen | 

<a name="showLobby"></a>

## showLobby(menu, preset, values)
Show the lobby for a game type, inside an already-rendered main menu: sets its title and field limits from the
preset, fills in the given values (or the preset's own defaults), and reveals it in place of the game types.

**Kind**: global function  

| Param |
| --- |
| menu | 
| preset | 
| values | 

<a name="showLastLobby"></a>

## showLastLobby(page)
Back to the lobby, with the settings of this page's last game already filled in, so they can be changed before playing
again - unlike the main menu button, which goes all the way back to choosing the game type.

**Kind**: global function  

| Param |
| --- |
| page | 

<a name="returnToLobby"></a>

## returnToLobby(e, button)
The final score's Change Settings button.

**Kind**: global function  

| Param |
| --- |
| e | 
| button | 

<a name="restart"></a>

## restart(e, button)
**Kind**: global function  

| Param |
| --- |
| e | 
| button | 

<a name="remotePlayAgainListener"></a>

## remotePlayAgainListener(e, target)
The final-score screen's Play Again button, for a remote game - any player can click it (there is nothing
destructive about asking to see the waiting room again), not just the host. Leaves the finished game
(stopping forwarding, clearing the rendered tree - see remoteGame.ts's leaveRemoteGame) and shows the same
room's own waiting room again, with the same players and the same host, using the room's own last known
state (see remoteListener.ts's getLastRoomState - kept current throughout, not just while the waiting room
is visible, so no fresh server round trip is needed here). From there, the host starts a new round exactly
the way they started the first one - server/lobbyServer.ts's startGame handler already allows a room's own
game to restart once it has actually ended.

This only ever runs client-side, with forwarding already turned off for this exact reason (see
remoteGame.ts's enterRemoteGame) - the server's own copy of this listener name is a trivial stand-in, never
meant to actually run.

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="remotePlacementListener"></a>

## remotePlacementListener(e, target)
The remote placement/ordering panels' own buttons - each player's Randomise/Clear/Ready, and the host-only Random/
Set order. Told apart by class name, same pattern as local placement's own placementListener.

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="isRemoteSessionActive"></a>

## isRemoteSessionActive()
Whether a remote placement/ordering phase is running for this item's game - so a board click during it is
routed here instead of to a normal attack (see attackListener.ts).

**Kind**: global function  
<a name="cancelRemotePlacement"></a>

## cancelRemotePlacement()
Cancel this game's own placement/ordering session, if one is still running, clearing its pending
auto-finish timer and forgetting it. Without this, a room abandoned (or ended some other way, e.g.
onGameOver - see server/gameplay.ts) while still placing/ordering leaves its own 60-second timer pending;
`unref()` keeps that alone from holding the process open, but it can still fire later against an
already-torn-down root, crashing on whatever stale assumption autoFinishPlacement/beginOrdering makes about
its shape. Safe to call even when no session is running (normal completion already deletes its own via
finishOrdering).

**Kind**: global function  
<a name="isHostOnlyStage"></a>

## isHostOnlyStage()
Whether only the host may act right now - every stage except placing itself (see server/lobbyServer.ts).

**Kind**: global function  
<a name="remotePlacementStage"></a>

## remotePlacementStage()
The current remote placement/ordering stage for this item's game, or null once the round has actually
started (no session is running any more - see finishOrdering, which deletes it). redactGameState.ts's own
redactGameBody reads this to decide whether a viewer's own push should include every player (ordering,
where the host needs to see and click everyone) or only their own (placing itself, see the plan this
served - every other player's board/fleet/placement panel never need to reach a still-placing viewer).

**Kind**: global function  
<a name="renderPanel"></a>

## renderPanel()
Refresh one player's own placement panel to match their current state.

**Kind**: global function  
<a name="showStart"></a>

## showStart()
Mark which cells a ship-in-progress could end on, same visual as local placement's own showStart.

**Kind**: global function  
<a name="orderingMessage"></a>

## orderingMessage(stage, order)
What the ordering panel says at each stage (the host's view; everyone else's is redactGameState's guestOrderingPanel).
HTML: names are escaped.

**Kind**: global function  

| Param | Description |
| --- | --- |
| stage |  |
| order | the players in the order set so far |

<a name="startRemotePlacement"></a>

## startRemotePlacement(players, body, done, onTimerChange)
Begin a remote game's placement phase: every human places their own ships on their own board at the same
time - no handoff, no "look away". `done` runs once the order is set, with the order play will take.
`onTimerChange` runs whenever the deadline below actually fires and changes state on its own - every other
state change in this module happens inside a function a dispatched/forwarded click calls directly, which the
server's own broadcast-after-dispatch already covers; the deadline is the one change that happens on a raw
timer with nothing else watching for it, so without this hook a client that lets it expire sees nothing at
all, even though the server's own state has already moved on.
A robot filling an empty remote seat (see server/gameplay.ts's startRoomGame) already has its fleet placed
by buildPlayers.ts, same as local play's own robots - it is seeded ready here immediately, never waiting on
a ready-up that nothing would ever drive, and never gets a placement panel of its own.

**Kind**: global function  

| Param |
| --- |
| players | 
| body | 
| done | 
| onTimerChange | 

<a name="placeRemoteShip"></a>

## placeRemoteShip(tile, board)
A click on a player's own board during placement: the first click sets where a ship starts, the second where
it ends (an invalid second click is refused and the start is forgotten) - exactly local placement's own
two-click mechanic, just resolved from the clicked board's own owner instead of a shared "current player".

**Kind**: global function  

| Param |
| --- |
| tile | 
| board | 

<a name="pickOrderPlayer"></a>

## pickOrderPlayer()
A click on a player's board, or a tap on their name, while the order is being set (see beginOrderSet) - adds them
to the order.

**Kind**: global function  
<a name="pickRemoteOrder"></a>

## pickRemoteOrder()
A tap on a player's name while the order is being set - the same as clicking their board.

**Kind**: global function  
<a name="handleRemoteBoardClick"></a>

## handleRemoteBoardClick()
A board click while a remote placement/ordering phase is running - routed by the current stage.

**Kind**: global function  
<a name="beginOrdering"></a>

## beginOrdering()
Once every player is ready (or the timer below fires), hide their panels and show the ordering choice.

**Kind**: global function  
<a name="autoFinishPlacement"></a>

## autoFinishPlacement()
Any player still not ready when the deadline passes has their remaining ships placed for them at random.

**Kind**: global function  
<a name="readyRemotePlayer"></a>

## readyRemotePlayer()
The Ready button: locks a player's own fleet in once nothing is left pending.

**Kind**: global function  
<a name="randomiseRemoteShips"></a>

## randomiseRemoteShips()
The Randomise button: re-rolls just this player's own remaining fleet, same as local placement's own version.

**Kind**: global function  
<a name="clearRemoteShips"></a>

## clearRemoteShips()
The Clear button: takes every ship off this player's board, to place them all again (CLOA-23).

**Kind**: global function  
<a name="beginOrderSet"></a>

## beginOrderSet()
The Set order button: from here, clicking each player's board in turn (see pickOrderPlayer) sets the order.

**Kind**: global function  
<a name="highlightOnly"></a>

## highlightOnly()
Outline one player's panel, and clear the outline from the others - the random order's own shuffle animation.

**Kind**: global function  
<a name="shuffle"></a>

## shuffle()
A shuffled copy of the players, in a random order - identical to local placement's own version.

**Kind**: global function  
<a name="chooseOrderRandom"></a>

## chooseOrderRandom()
The Random button: a short highlight passes over the players, then lands on a full random order.

**Kind**: global function  
<a name="finishOrdering"></a>

## finishOrdering()
The order is set (either way) - show it briefly, then begin the round.

**Kind**: global function  
<a name="getLastRoomState"></a>

## getLastRoomState()
The current room's own last known state, if this connection has ever been in one.

**Kind**: global function  
<a name="showSubPanel"></a>

## showSubPanel()
Show exactly one of remote-entry's own four sub-panels (see mainMenu.ts), hiding the other three. Its empty name
fields are filled first (CLOA-3), so the form can be sent as it is.

**Kind**: global function  
<a name="fillName"></a>

## fillName()
Fill an empty name field: the player's remembered name, or a random one.

**Kind**: global function  
<a name="peekAndConfirm"></a>

## peekAndConfirm()
Look up a room by code (without joining it - see lobbySocket.ts's peekRoom) and move to the Join confirm
panel showing whose game it is, or fall back to the code-entry panel with the error shown inline if it could
not be found. The code-entry panel (with the code already filled in) shows immediately, before the lookup
even resolves, so a direct link lands on something straight away rather than a blank wait.

**Kind**: global function  
<a name="takeSeatBack"></a>

## takeSeatBack(menu, entry, roomCode)
This page was in this room before it reloaded (a pull-to-refresh, a browser that dropped the tab): take its seat
back with the kept token and show the waiting room (a game on, its first push follows and shows it). A seat that's
gone falls back to joining the room by its code, as a shared link does.

**Kind**: global function  

| Param |
| --- |
| menu | 
| entry | 
| roomCode | 

<a name="showRemoteEntry"></a>

## showRemoteEntry()
Show the remote entry area - either the Host/Join choice (no code yet, Multiplayer's
Online button), or (a shared join link - see main.ts) straight to the Join confirm panel
once that code's own room has been found.

**Kind**: global function  
<a name="renderRoomState"></a>

## renderRoomState()
Replace the waiting room's player list, lobby name, room code and host controls with a freshly-received
room state.

**Kind**: global function  
<a name="leaveToPresets"></a>

## leaveToPresets()
Leave whatever room is open and show the game types again, clearing any status message - or, with a
message (the room closed on its own), show it on the Host/Join choice panel instead of the tiles.

**Kind**: global function  
<a name="fillSettings"></a>

## fillSettings()
The waiting room is a new form each time it's shown: put the room's settings back in the host's, after a game (as a
local game's lobby does, returnToLobby.ts) or a reload. A new room has none yet, and starts with the usual ones.

**Kind**: global function  
<a name="readSettings"></a>

## readSettings()
What the host's form in the waiting room says now.

**Kind**: global function  
<a name="seatLost"></a>

## seatLost(root, message)
This page lost its seat for good: it didn't come back in time, the room closed meanwhile, or another tab or device
took it. Leave whatever is on screen (the game too) and show why on the Host/Join choice.

**Kind**: global function  

| Param |
| --- |
| root | 
| message | 

<a name="remoteListener"></a>

## remoteListener(e, target)
Multiplayer's Online button, its Host/Join choice and forms, and the waiting room it leads to. Room/presence
only - actual gameplay over the socket is a separate, later piece.

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="remoteLeaveListener"></a>

## remoteLeaveListener(e, target)
The final-score screen's Leave button, for a remote game - any player can click it, same as Play Again
(there is nothing destructive about leaving). Unlike Play Again, this takes just its own clicker all the way
back to the main menu: leaves the finished game (stopping forwarding, clearing the rendered tree - see
remoteGame.ts's leaveRemoteGame), disconnects this connection's own lobby socket and clears the shared `?room=`
link from the address bar (the same cleanup remoteListener.ts's own leaveToPresets does for the waiting
room's Leave button), and shows a freshly rendered menu - whose default screen is the game-type tiles, not
the waiting room.

This only ever runs client-side, with forwarding already turned off for this exact reason (see
remoteGame.ts's enterRemoteGame) - the server's own copy of this listener name is a trivial stand-in, never
meant to actually run (see server/gameplay.ts's buildIsolatedRoot).

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="leaveOnlineGame"></a>

## leaveOnlineGame(root)
Leave the online game this page is in and go back to the main menu (see remoteLeaveListener). Also the game menu's
Leave game (setup/gameActions.ts), mid-game included: the server takes a player who disconnects out of the room
(their turns then time out to random shots), and closes the room for everyone when the host does.

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="randomPlayerName"></a>

## randomPlayerName()
A random player name, like "Silent Comet" (at most 19 characters, inside the lobby's 24).

**Kind**: global function  
<a name="randomLobbyName"></a>

## randomLobbyName()
A random lobby name, like "Nebula Lounge" (at most 18 characters, inside the lobby's 40).

**Kind**: global function  
<a name="storage"></a>

## storage()
The page's localStorage, or null where there is none (or reading it throws).

**Kind**: global function  
<a name="defaultPlayerName"></a>

## defaultPlayerName()
The player's remembered name, or a random one.

**Kind**: global function  
<a name="rememberPlayerName"></a>

## rememberPlayerName()
Remember the name the player used (after a room took it).

**Kind**: global function  
<a name="uniqueName"></a>

## uniqueName(name, taken, max)
A name told apart from the others in the game or room (CLOA-3): "Nova", then "Nova 2", "Nova 3"... (any case counts
as the same), shortened to keep within `max` characters.

**Kind**: global function  

| Param | Default |
| --- | --- |
| name |  | 
| taken |  | 
| max | <code>24</code> | 

<a name="presetListener"></a>

## presetListener(e, target)
The choices on the entry screen. A game type shows its lobby (see showLobby); Multiplayer asks first where to play.
Back goes one screen back, Main menu all the way. The buttons are told apart by their class names, so one listener handles all of them.

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="playerColour"></a>

## playerColour(index)
The colour for the player at this position in the game.

**Kind**: global function  

| Param |
| --- |
| index | 

<a name="playAgain"></a>

## playAgain(e, button)
Play again with the same settings as the game that just ended: the same humans, robots, who goes first, and hint
setting. Only the settings carry over, not the fleets or the board state - a new game still places its ships,
for multiplayer same as the first time.

**Kind**: global function  

| Param |
| --- |
| e | 
| button | 

<a name="placementListener"></a>

## placementListener(e, target)
The placement buttons: Continue (after the handoff), Randomise, Clear, Done, Random and Set order, and each player's name
on the turn-order screen (orderPicks.ts, local and online alike). They are told apart by class name.

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="nameInput"></a>

## nameInput()
The name field on the placement panel.

**Kind**: global function  
<a name="fillName"></a>

## fillName(session)
Fill in a name for the current player. Alone, it's the one remembered on this device. With several players, it's the one
from their last game on this page; for a first game, the remembered one for the first player and random ones for the
others. Nobody gets a name another player here has.

**Kind**: global function  

| Param |
| --- |
| session | 

<a name="readName"></a>

## readName(session, player)
Save the name in the field for a player. When it was cleared, the default name (Player N) is kept.

**Kind**: global function  

| Param |
| --- |
| session | 
| player | 

<a name="isPlacing"></a>

## isPlacing()
Whether a placement phase is running for this item's game, so board clicks are placements rather than attacks.

**Kind**: global function  
<a name="startPlacement"></a>

## startPlacement(players, body, done)
Show the panel and start with the first human's handoff. `done` runs once the round is ready to start, with the order
the players will take turns in. With several players that order is chosen here; otherwise it is the seat order.

**Kind**: global function  

| Param |
| --- |
| players | 
| body | 
| done | 

<a name="setStatsShown"></a>

## setStatsShown(players, shown)
Show or hide every player's stats (health, and the hint checkbox), which are not wanted during placement.

**Kind**: global function  

| Param |
| --- |
| players | 
| shown | 

<a name="keepFocusInPanel"></a>

## keepFocusInPanel(session)
Keep keyboard focus somewhere real when the panel hides the control that had it: the first control still shown in
the panel. A hidden focused button leaves focus nowhere (WebKit then ignores Tab until the page is clicked).

**Kind**: global function  

| Param |
| --- |
| session | 

<a name="showOnly"></a>

## showOnly(session, player)
Show only this player's board, or with null hide every board.

**Kind**: global function  

| Param |
| --- |
| session | 
| player | 

<a name="showAll"></a>

## showAll()
Show every board, so the players can see and click each other's.

**Kind**: global function  
<a name="placingMessage"></a>

## placingMessage(next, anyPlaced)
What to do next while placing (CLOA-23): placing by hand comes first, Randomise is the shortcut, and a placed ship can
be picked up to move or turn it. Shared with online placement (remotePlacement.ts).

**Kind**: global function  

| Param | Description |
| --- | --- |
| next | the next ship to place, if any |
| anyPlaced | whether a ship is already on the board |

<a name="continueTurn"></a>

## continueTurn(item)
Continue: from a handoff it starts that player's placement; from the ready screen it starts the round.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="showStart"></a>

## showStart(session, point, size)
Show where a ship has started, and the cells it could end on: every cell in a straight line from the start which would
be a valid placement. Clicking the start again, or any other cell which is not valid, cancels the start. With no start
(null) every mark is removed.

**Kind**: global function  

| Param |
| --- |
| session | 
| point | 
| size | 

<a name="startedMessage"></a>

## startedMessage(board, start, ship)
What to tell a player who tapped a ship's first cell: where it can end, or that it doesn't fit from there. The same for
a local game and an online one (remotePlacement.ts), as are the two below.

**Kind**: global function  

| Param |
| --- |
| board | 
| start | 
| ship | 

<a name="cancelledMessage"></a>

## cancelledMessage()
After the start was tapped again, which cancels it.

**Kind**: global function  
<a name="invalidMessage"></a>

## invalidMessage()
After an end the ship can't have.

**Kind**: global function  
<a name="pickedUpMessage"></a>

## pickedUpMessage()
After a placed ship was tapped, to move or turn it.

**Kind**: global function  
<a name="placeCell"></a>

## placeCell(tile, board)
A click on a board: during placement, the first click sets where a ship starts and the second where it ends (an
invalid second click is refused and the start is forgotten). While the order is being set, a click picks that player.

**Kind**: global function  

| Param | Description |
| --- | --- |
| tile |  |
| board | the board that was clicked |

<a name="randomise"></a>

## randomise(item)
Clear the current player's board, then place their whole fleet at random.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="clearShips"></a>

## clearShips(item)
Clear: take every ship off the current player's board, to place them all again (CLOA-23).

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="hideShips"></a>

## hideShips(player)
Hide a player's ships again: during placement they are shaded so the player can see them, and in play they must not be.

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="showReady"></a>

## showReady(session)
Every human has placed. With several players, the boards are shown again and they choose who goes first. With one
human, or robots only, the boards are hidden and everyone is asked to confirm. The ships are cleared while no board
is showing, so they cannot be seen fading out.

**Kind**: global function  

| Param |
| --- |
| session | 

<a name="chooseOrder"></a>

## chooseOrder(item)
Set the order by tapping the players' names: each tap adds that player to the end of the order.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="pickPlayer"></a>

## pickPlayer(session, board)
Add a clicked board's player to the end of the order, and finish once everyone is in it.

**Kind**: global function  

| Param |
| --- |
| session | 
| board | 

<a name="pickOrder"></a>

## pickOrder(item, player)
A tap on a player's name while the order is being set: add them to it (the same as clicking their board).

**Kind**: global function  

| Param |
| --- |
| item | 
| player | 

<a name="showOrder"></a>

## showOrder(session)
Show the order which has been set, and wait for Continue to start.

**Kind**: global function  

| Param |
| --- |
| session | 

<a name="randomOrder"></a>

## randomOrder(item)
Random: a short highlight passes over the players, then lands on a full random order.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="shuffle"></a>

## shuffle(players)
A shuffled copy of the players, in a random order.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="highlightOnly"></a>

## highlightOnly(session, chosen)
Outline one player's panel, and clear the outline from the others.

**Kind**: global function  

| Param |
| --- |
| session | 
| chosen | 

<a name="reorderBoards"></a>

## reorderBoards(order)
Put the boards in turn order, so the page reads in the order play will go in, and turns follow it. The game's tree and
the page are both reordered: moving a panel with treeloom would detach it from the page.

**Kind**: global function  

| Param |
| --- |
| order | 

<a name="startRound"></a>

## startRound(session, order)
The round starts: every board and its stats are shown in turn order, and the placement panel goes.

**Kind**: global function  

| Param |
| --- |
| session | 
| order | 

<a name="finishTurn"></a>

## finishTurn(item)
The player is happy with their fleet: the next human places, or, after the last, everyone is asked to confirm.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="isValidPlacement"></a>

## isValidPlacement(board, start, end, length)
Whether a ship of this length can go from start to end: a straight horizontal or vertical line of exactly that many
cells, inside the board, and not touching a ship which is already there.

**Kind**: global function  

| Param |
| --- |
| board | 
| start | 
| end | 
| length | 

<a name="placeShip"></a>

## placeShip(board, shipInfo, start, end, view)
Place a ship from the player's chosen start and end points, if the placement is valid. Returns false if it is not.

**Kind**: global function  

| Param | Default |
| --- | --- |
| board |  | 
| shipInfo |  | 
| start |  | 
| end |  | 
| view | <code>true</code> | 

<a name="clearBoard"></a>

## clearBoard(board)
Take every ship off a board, leaving the cells as water (Clear, and Randomise before it places a new fleet).

**Kind**: global function  

| Param |
| --- |
| board | 

<a name="liftShip"></a>

## liftShip(fleet, board, point)
Pick a placed ship up again (CLOA-23): the ship with a part on this point leaves the fleet and the board, and its
spec comes back so it can be placed again, moved or turned. Null when no ship is there.

**Kind**: global function  

| Param | Description |
| --- | --- |
| fleet | the player's ships, changed in place |
| board |  |
| point |  |

<a name="revealOwnShips"></a>

## revealOwnShips(players, open)
Local multiplayer (hot-seat) only: a player's ships stay hidden in play, since others share the screen, but show on
their own board while they have it open on their own turn. Not during placement, which shows the placing player's
ships itself. Every human's ships are hidden first, so the last
player's never stay shown after the device is passed on.

**Kind**: global function  

| Param |
| --- |
| players | 
| open | 

<a name="listenForOwnBoard"></a>

## listenForOwnBoard(root)
Listen for the player bar's own-board event (OWN_BOARD_EVENT) on the game's <main>, once per page. It acts only in a local
multiplayer game: single player always shows the human's own ships, robots-only has no own board, and an online
game (rendered from the server's pushes, root.forwardEvents set) has the server decide what each player sees.

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="orderPick"></a>

## orderPick()
A player's name button for the turn-order screen: while the order is chosen, every player is shown as just this
(their board and stats are hidden, see game-pieces.sass), and tapping it adds them to the order. Hidden the rest of
the time. One listener serves local and online play: online, the click is forwarded to the server like any other.

**Kind**: global function  
<a name="ordinal"></a>

## ordinal(place)
The word for a place in the order: 1st, 2nd, 3rd, then 4th and so on.

**Kind**: global function  

| Param |
| --- |
| place | 

<a name="setOrderBadge"></a>

## setOrderBadge(player, text)
The label above a player's name (or board), which shows their place in the order; '' clears it.

**Kind**: global function  

| Param |
| --- |
| player | 
| text | 

<a name="showOrderPicks"></a>

## showOrderPicks(players, shown, pickable)
Show every player as a name button (shown), or as their board again. A button can be tapped only while
`pickable` says so for its player: during Set order, for anyone not yet in the order.

**Kind**: global function  

| Param |
| --- |
| players | 
| shown | 
| pickable | 

<a name="randomNameFor"></a>

## randomNameFor()
A random name for a name field (components/layout/nameField.ts): a lobby name, or a player name.

**Kind**: global function  
<a name="nameFieldControl"></a>

## nameFieldControl()
The name fields' own controls (CLOA-3): select all on focus, so typing replaces the name; the dice for another
random name; × to clear it. Whether the event was one of them.

**Kind**: global function  
<a name="tellDeadline"></a>

## tellDeadline()
Tell the turn banner when this turn runs out (null: no limit).

**Kind**: global function  
<a name="stop"></a>

## stop()
Cancel the root's pending random shot, if any, and tell the banner there is no limit now.

**Kind**: global function  
<a name="start"></a>

## start(root, player)
Start a human's turn clock: when it runs out, a random shot is fired for them (randomAttack, as an online game's
server does), unless the turn has ended or the game was stopped (quit, restart) in the meantime.

**Kind**: global function  

| Param |
| --- |
| root | 
| player | 

<a name="syncLocalTurnTimer"></a>

## syncLocalTurnTimer(player)
Keep the local turn clock in step with a player whose attacker flag just changed (updatePlayer.ts). A human's turn
starts it when the timer is on; any other start (a robot) or the end of the clocked player's turn stops it. Online
games keep their own server-side clock (session.onAttackerChanged), so nothing happens there.

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="setLocalTurnTimer"></a>

## setLocalTurnTimer(root, on)
Switch the local turn timer on or off (the game menu): it applies at once to the human whose turn it is (a fresh full
turn), and stays as set for the next games on this page.

**Kind**: global function  

| Param |
| --- |
| root | 
| on | 

<a name="validPlacements"></a>

## validPlacements(matrix, shipLength)
Every straight, horizontal or vertical, start and end point of a ship of this length which fits on the board without
touching a ship already there. Ships only go along one axis for now (no diagonals, z is always 0) - treeloom-matrix's
getLinesOfLength enumerates every line the geometry allows, and only knows about shape, not what occupies a cell,
so the blocked-cell filter (and any future direction, if diagonal or 3D ships ever arrive) stays here.

**Kind**: global function  

| Param |
| --- |
| matrix | 
| shipLength | 

<a name="generateStartEnd"></a>

## generateStartEnd(matrix, shipLength)
Pick a start and end point for a ship of the given length, at random from every placement that fits. Throws if no
placement fits, rather than searching forever.

**Kind**: global function  

| Param |
| --- |
| matrix | 
| shipLength | 

<a name="generateRandomFleet"></a>

## generateRandomFleet(ships, matrix, view)
Create a series of randomly placed ships based on the provided shipLengths.
The optional parameter view will set the visibility of the ships.

**Kind**: global function  

| Param | Default |
| --- | --- |
| ships |  | 
| matrix |  | 
| view | <code>false</code> | 

<a name="getSession"></a>

## getSession(item)
The session for whichever game `item` belongs to - any DomItem in that game's tree, or its root itself, works the
same way. A game gets its own session the first time anything asks for it, and it is garbage-collected along with
its root once nothing else references the game any more - there is nothing to explicitly tear down.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="stopGame"></a>

## stopGame(item)
Stop the game running on this root, mid-game included: every step already queued for it (a robot's next shot, a
turn change) is skipped instead of run, any placement in progress is dropped, and the attack lock is released. The
root keeps its settings, so a new game can start on it (startNewGame calls this first).

**Kind**: global function  

| Param | Description |
| --- | --- |
| item | the root, or anything in its tree |

<a name="gameLayout"></a>

## gameLayout(doc)
The page's landmarks: a header with the page's h1 (visually hidden, so the game looks the same, but a screen reader
user can find the page by its heading) and the main element the game renders into. Reuses them when the page
already has them (a re-run, or a page which provides its own main or h1), creating them at the top of the body
otherwise. header is null when the page brought its own h1.

**Kind**: global function  

| Param |
| --- |
| doc | 

<a name="gameRoot"></a>

## gameRoot(listeners)
The game's root, like treeloom's documentDomItem, but its body is the page's main element rather than the body
itself, so everything the game renders is inside the main landmark. The tree keeps the same shape (root -> body ->
[boards, panels]), which remote play relies on (see remoteGame.ts); the server builds its rooms' roots the same way
(gameplay.ts's buildIsolatedRoot).

**Kind**: global function  

| Param |
| --- |
| listeners | 

<a name="presetForMode"></a>

## presetForMode(mode)
The preset for a given game mode, so the lobby can be shown for it without a preset button having been clicked.

**Kind**: global function  

| Param |
| --- |
| mode | 

<a name="scanLimit"></a>

## scanLimit(hints)
How many sensor scans each player gets in a game with this setting, or null for no limit.

**Kind**: global function  

| Param |
| --- |
| hints | 

<a name="playersChooseScans"></a>

## playersChooseScans(hints)
Whether each human has their own checkbox for the sensor scan with this setting: Optional, with or without a limit.

**Kind**: global function  

| Param |
| --- |
| hints | 

<a name="getNameWhenDestroyed"></a>

## getNameWhenDestroyed(item)
The house rule "Name ships only when destroyed" (CLOA-28): a hit says only that it is one, and its ship is named once
its last part is hit. Until then nothing may tell which ship was hit: not the fleet list, not the player's
percentage, not what the server sends, and the robots and the sensor scan don't know it either.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="describeSettings"></a>

## describeSettings(settings)
A room's settings as lines of text, for the guests in its waiting room.

**Kind**: global function  

| Param |
| --- |
| settings | 

<a name="isOnline"></a>

## isOnline()
Whether this page is showing an online game (rendered from the server's pushes: remoteGame.ts sets forwarding).

**Kind**: global function  
<a name="gameActionsFor"></a>

## gameActionsFor(root)
The game menu's "Game" section for what is on screen now. Local games (single player, local multiplayer, robots
only): Restart with the same settings, Change settings (its lobby, filled in), and Quit to the main menu. Online, the host: Restart (a new game for everyone,
same settings) and Return to lobby (everyone back to the waiting room), both through the server's hostGameAction;
everyone: Leave game, which for the host ends it for everyone (the server closes a room its host leaves).

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="runGameAction"></a>

## runGameAction(root, action, checked)
Do what the viewer confirmed in the game menu.

**Kind**: global function  

| Param | Default | Description |
| --- | --- | --- |
| root |  |  |
| action |  |  |
| checked | <code>false</code> | a setting's new value (the turn timer) |

<a name="listenForGameActions"></a>

## listenForGameActions(root)
Answer the game menu (view/controlPanel.ts) on the game's <main>, once per page: which actions apply, and running
the one confirmed.

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="buildShip"></a>

## buildShip(shipInfo, line, matrix, view)
Generate a ship with the provided line of points.
The visibility of the ship on the board is determined by the view parameter.

**Kind**: global function  

| Param | Default |
| --- | --- |
| shipInfo |  | 
| line |  | 
| matrix |  | 
| view | <code>false</code> | 

<a name="buildPlayers"></a>

## buildPlayers(humans, root, robots, players)
Create players and associated properties.
Takes an integer for the number of players to generate.
Returns an array of players.
WARNING: This is a recursive function.

**Kind**: global function  

| Param | Default | Description |
| --- | --- | --- |
| humans |  |  |
| root |  | the game's own root, since a player isn't attached to it yet at this point - see playerStats |
| robots | <code>0</code> |  |
| players |  |  |

<a name="beginRound"></a>

## beginRound(e, mainForm)
Logic for setting up and starting a new round from the lobby form.

**Kind**: global function  

| Param |
| --- |
| e | 
| mainForm | 

<a name="remainingHitPoints"></a>

## remainingHitPoints(player)
The hits still needed to sink a player's unsunk ships: the unhit parts of every ship which is not yet sunk.

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="best"></a>

## best(players, score, highest)
The players with the lowest score, or with the highest when `highest` is set.

**Kind**: global function  

| Param | Default |
| --- | --- |
| players |  | 
| score |  | 
| highest | <code>false</code> | 

<a name="afloat"></a>

## afloat(players)
The players still afloat, or everyone when none is.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="eliminationRule"></a>

## eliminationRule(players)
Elimination first: attack the player with the fewest hits still needed to sink everything they have left, so the
robot knocks them out soonest. Ties are picked at random.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="leaderRule"></a>

## leaderRule(players)
The leader first: attack the player with the most hits still needed, so nobody gets away with letting the others fight.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="anyoneRule"></a>

## anyoneRule(players)
Anyone who is still in the game.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="hitChanceRule"></a>

## hitChanceRule(players)
Hit chance first: attack the player whose best cell has the highest chance of holding a ship part. Not used by the game
yet. In simulation it prolongs games, because it favours boards with more ship left, but a game style which scores hits
may want it.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="victimRuleFor"></a>

## victimRuleFor(robot)
Whom a robot goes for, by its style (robotStyles.ts). It only uses what every player can see, and its own fleet.

**Kind**: global function  

| Param |
| --- |
| robot | 

<a name="selectTargetPlayer"></a>

## selectTargetPlayer(players, rule)
Choose which player to attack, using the rule of the robot's style (elimination without one).

**Kind**: global function  

| Param |
| --- |
| players | 
| rule | 

<a name="selectTargetCoordinate"></a>

## selectTargetCoordinate(victim, isRisky)
Choose which coordinate to attack, in layers: the density model first, then the checkerboard over every unattacked
cell. Nothing is drawn while choosing: only the shot shows (only the current attacker is highlighted).

**Kind**: global function  

| Param | Default | Description |
| --- | --- | --- |
| victim |  |  |
| isRisky | <code>false</code> | take a less likely square now and then (the gambler) |

<a name="riskyTarget"></a>

## riskyTarget(heat, random)
The gambler's square: any that may hold a ship, where one twice as likely as another is picked four times as often.
So it mostly follows up on a hit, but not always.

**Kind**: global function  

| Param | Description |
| --- | --- |
| heat | the squares that may hold a ship, at least one |
| random | from 0 up to 1 |

<a name="pickRobotStyle"></a>

## pickRobotStyle(players)
A random style for the next robot of a game: one that no other robot in it has, while there are any.

**Kind**: global function  

| Param | Description |
| --- | --- |
| players | the players so far |

<a name="shade"></a>

## shade(intensity)
A faint yellow for the weakest cells up to a solid one for the strongest, so the spread of the scores shows.

**Kind**: global function  

| Param |
| --- |
| intensity | 

<a name="paint"></a>

## paint(victim, point, color)
Colour one cell's border (the sensor scan's shading, or back to normal).

**Kind**: global function  

| Param |
| --- |
| victim | 
| point | 
| color | 

<a name="buildShotState"></a>

## buildShotState(victim)
Build what the robot is allowed to know about a victim: which cells were attacked, which of those were hits (the
hit parts of each ship, not the position of any part still unhit), and how many parts each unsunk ship has.
With the house rule "Name ships only when destroyed", the hits on unsunk ships are known, but not whose they are.
Hit or miss is read from the ship parts' isHit flags, never from a tile's hasShip.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="refineTies"></a>

## refineTies(cells)
Among cells tied at the top score, prefer the checkerboard pattern used to find ships quickly. The partial-hit
follow-up is not handled here: it is extra weight inside scoreTargets, so it is already part of the score.

**Kind**: global function  

| Param |
| --- |
| cells | 

<a name="densityChoices"></a>

## densityChoices(victim)
The density model's picture of the board: every unattacked cell with a score, shaded by how far it is from the top
score (`heat`, for display), and the cells the robot chooses from (`targets`: the highest, narrowed to the
checkerboard among them). `targets` is never empty while a ship remains.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="densityTargets"></a>

## densityTargets(victim)
The attack points the density model considers most likely to hold a ship part, or an empty array when there is none.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="bestHitChance"></a>

## bestHitChance(victim)
The best chance that a shot at this player's board hits a ship: the highest per-cell hit chance.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="placementWeight"></a>

## placementWeight(placement, ship, known, damagedWeight)
How much a placement counts for a ship: 0 when the ship can't be there, 1 when it can, and more when it explains
hits. It must avoid misses, cover all of the ship's own known hits, and touch no hit known to be another ship's. An
unnamed hit may be this ship's: each one covered adds weight, but not all of its cells can be hit, or it had sunk.

**Kind**: global function  

| Param |
| --- |
| placement | 
| ship | 
| known | 
| damagedWeight | 

<a name="scoreTargets"></a>

## scoreTargets(state, damagedWeight, adjacentWeight)
Score every cell by how many ways the remaining ships could still cover it. Each ship contributes every placement
consistent with what is known: it avoids misses, covers all of its own known hits, and touches no other ship's hit.
Cells already attacked score zero. Unattacked cells next to a hit on an unsunk ship then get the adjacent weight on top.

**Kind**: global function  

| Param |
| --- |
| state | 
| damagedWeight | 
| adjacentWeight | 

<a name="bestTargets"></a>

## bestTargets(scores)
The unattacked cells which have the highest score. Empty when no score is above zero.

**Kind**: global function  

| Param |
| --- |
| scores | 

<a name="hitChances"></a>

## hitChances(state, damagedWeight)
The chance that each unattacked cell holds a part of some remaining ship. Each ship's placements are weighted as in
scoreTargets, then turned into a share of that ship's total, so a ship counts once however many placements it has.
Not used by the game's robot yet: it is kept for game styles where the chance of a hit matters more than elimination.

**Kind**: global function  

| Param |
| --- |
| state | 
| damagedWeight | 

<a name="computerAttack"></a>

## computerAttack(player, players, wait)
Main AI logic for computer to attack, selects a target then performs attack function.

**Kind**: global function  

| Param | Description |
| --- | --- |
| player |  |
| players |  |
| wait | how long it takes before firing |

<a name="clearChildren"></a>

## clearChildren()
Remove every one of a parent's children - the same pattern startNewGame's clearBody uses locally.

**Kind**: global function  
<a name="localDeadline"></a>

## localDeadline()
A server deadline moved onto this device's clock: the time left when the push was sent, from now. The server stamps
each push with its own clock (data-server-now), so a device clock that is off by N s no longer shows N s too many or
too few (CLOA-19). The push's travel time (usually well under a second) is not taken off. Without a stamp (an older
server), the deadline is used as it is.

**Kind**: global function  
<a name="deadlineOf"></a>

## deadlineOf()
Whichever deadline a pushed body actually carries right now, placement or turn - an empty string (the
lingering, no-longer-relevant state left behind once that phase ends) is falsy, same as it being absent
altogether, so both read the same way here. On this device's clock (localDeadline).

**Kind**: global function  
<a name="isGameOver"></a>

## isGameOver()
Whether a pushed body is the final-score screen (see remoteFinalScore.ts) - the one point in a remote
game's own lifecycle where forwarding has to come back off, so its Play Again button's click runs as a real
local listener instead of being forwarded into a game that is already over.

**Kind**: global function  
<a name="finalScoreOnly"></a>

## finalScoreOnly()
A pushed body, reduced to just its final-scores child - server/gameplay.ts's own onGameOver hook already
clears everything else before a game-over push ever goes out, but rendering only ever what this module
itself has confirmed is the final-score screen, regardless of whatever else might be sitting alongside it,
means a future regression upstream (something left in the body that still references a listener name the
real client only ever registers as a forwarder, like remotePlacementListener) clears the whole page with
nothing on it, instead of just failing to show the one thing that is actually safe to show.

**Kind**: global function  
<a name="ensureCountdownElement"></a>

## ensureCountdownElement()
Create the countdown element if there is not already a live one in the page - not just a non-null reference:
something else clearing the page for a fresh game (without going through leaveRemoteGame) can detach the old
one from the document while this module's own reference to it lives on.

**Kind**: global function  
<a name="showCornerCountdown"></a>

## showCornerCountdown()
Start, update, or stop the corner countdown (now only for placing ships), as each new deadline comes in.

**Kind**: global function  
<a name="tellTurnDeadline"></a>

## tellTurnDeadline()
Tell the turn banner (view/turnBanner.ts) when the current turn runs out, or that it has no limit (null).

**Kind**: global function  
<a name="setCountdownDeadline"></a>

## setCountdownDeadline(info)
Show each new deadline (or its absence) as a push brings it: a turn's in the turn banner, beside whose turn it is;
placing ships' and choosing the order's in the corner countdown (the banner is only there during play).

**Kind**: global function  

| Param |
| --- |
| info | 

<a name="stopCountdown"></a>

## stopCountdown()
Remove the countdown entirely - called once the remote game is left.

**Kind**: global function  
<a name="boardsIn"></a>

## boardsIn()
Every board (treeloom-matrix matrix) within an item, in tree order.

**Kind**: global function  
<a name="focusedCell"></a>

## focusedCell(root)
The cell which has keyboard focus, as the index of its board among the rendered boards and its point, so focus can
be put back on the same cell after a re-render; null when focus is not on a board cell.

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="inflateBody"></a>

## inflateBody(redactedBody, focus)
Inflate a redacted body, with the boards' keyboard navigation (navigableGrid) put back: it is function listeners,
which json drops. The Tab stop stays on the cell that had focus. Its listeners run locally even while events are
forwarded (treeloom only forwards named listeners), and Enter / Space click the cell, which is forwarded like a
mouse click.

**Kind**: global function  

| Param |
| --- |
| redactedBody | 
| focus | 

<a name="renderFresh"></a>

## renderFresh(root, redactedBody)
Replace the root's own body content with a freshly-inflated redacted body's children, rendered directly as the
body's own children - not nested one level deeper under some other wrapper - so a path captured from this tree
(getItemPath) and one resolved against the server's own root (getItemByPath) agree: both are root -> body ->
[boards, placement panel], the exact shape redactGameBody sends.

**Kind**: global function  

| Param |
| --- |
| root | 
| redactedBody | 

<a name="renderChanges"></a>

## renderChanges(root, redactedBody)
Update what is rendered to match a push, changing only what differs (treeloom's reconcile): elements, focus and
keyboard navigation stay where they are. The push's top level is a <body> while the game renders into the root's
own body (a <main> in a browser, see gameRoot), so only the push's children are reconciled into root.body: the
inflated top item takes everything else from root.body (its node name, attributes, data; the structure fields
reconcile keeps from existing anyway), so root.body itself is unchanged.
Should reconcile ever throw (it refuses a top-level node mismatch, which this rules out), the push is rendered in
full instead, so the page never stays on a stale state.

**Kind**: global function  

| Param |
| --- |
| root | 
| redactedBody | 

<a name="renderInto"></a>

## renderInto(root, redactedBody)
Show a push: reconciled into what is already rendered when it can be (same game, forwarding unchanged), otherwise
rendered in full (the first push, and the switches between a game and its final scores).

**Kind**: global function  

| Param |
| --- |
| root | 
| redactedBody | 

<a name="stopForwarding"></a>

## stopForwarding()
Stop forwarding (and the countdown, which can't be running once the game has ended anyway) without touching
whatever is currently rendered - used once the game is actually over, so the final score screen's own Play
Again button (already rendered by the same push that triggered this) resolves to a real local listener on
its next click instead of being forwarded into a game that no longer exists.

**Kind**: global function  
<a name="enterRemoteGame"></a>

## enterRemoteGame(root, firstUpdate)
Start rendering and interacting with a remote game, reusing the app's own existing root rather than a second
one (a second documentDomItem() would claim the same real document.head/body the app's own root already has -
exactly the collision the server's own per-room roots had to avoid, see server/gameplay.ts). Every click/change
on the rendered tree is forwarded to the server instead of run locally (setForwardEvents) - the server's own
receiveForwardedEvent resolves and dispatches it, and the resulting gameUpdate is reconciled into this same tree.
Leaving the lobby's own listeners (presetListener, remoteListener, ...) alone is safe because the lobby's own
markup is no longer in the tree by the time this runs - clearChildren above already removed it.

Forwarding comes back off once the game actually ends (see isGameOver/stopForwarding) - the final-score
screen's own Play Again button needs to run as a real local listener, not a forwarded one - and back on
again for whatever the next gameUpdate turns out to be once Play Again succeeds and a fresh game starts.

**Kind**: global function  

| Param | Description |
| --- | --- |
| root |  |
| firstUpdate | the redacted body already received (the game has already started by the time this is called) |

<a name="leaveRemoteGame"></a>

## leaveRemoteGame()
Stop forwarding and clear whatever the remote game last rendered, so the root can go back to running locally.

**Kind**: global function  
<a name="removeHeatShading"></a>

## removeHeatShading(board)
Take the sensor scan's shading (attack/heatHint.ts: each cell's border colour) off a board clone, for every viewer
but the attacker who switched it on. The scan only uses what everyone can see, so this hides nothing secret: it
keeps one player's hint, and its noise, off everyone else's screen.

**Kind**: global function  

| Param | Description |
| --- | --- |
| board | a clone, changed in place |

<a name="redactBoard"></a>

## redactBoard(board, ownBoard)
A redacted clone of a board: every tile is kept (same count, same tree position - nothing is removed, so it
stays renderable and clickable exactly like a local board), but hasShip is set to false on any tile that is
neither hit nor on the viewer's own board. Which cells to redact is read from the real board, matching the
rule the robot's own targeting already follows (see robot/densityTargets.ts's buildShotState), generalized
from "what the AI may read" to "what a remote viewer may be sent" - only the hidden tiles' hasShip is mutated
on the clone.

setViewShip (src/cells/setViewShip.ts) also bakes a grey `backgroundColor` directly onto a ship tile's own
`attributes.style` the moment it is placed - meant for local play, where seeing your own ship as you place it
is the point. That baked style survives this clone untouched unless cleared here too, which would leak every
unhit ship's exact position through the rendered colour even with hasShip correctly hidden - clearing it only
for the same cells hasShip is cleared for keeps a legitimate hit's own red/white colouring (set afterwards by
colourHitCell, both colours equally public) untouched.

**Kind**: global function  

| Param | Description |
| --- | --- |
| board |  |
| ownBoard | whether the viewer this is being redacted for owns this board |

<a name="redactShip"></a>

## redactShip(ship, nameWhenDestroyed)
A ship, reduced to what is always public: its name, length and status - never its parts' positions. parts is
kept as an array of the right length (playerStats reads parts.length), but its entries are placeholders - a
ship's parts are the same Tile objects the board holds, so leaving them as-is on a redacted clone would leak
exact ship position through this second path even with the board's own tiles correctly redacted.
With the house rule "Name ships only when destroyed", a damaged ship's status is secret too: it reads as unhit.

**Kind**: global function  

| Param |
| --- |
| ship | 
| nameWhenDestroyed | 

<a name="classNameOf"></a>

## classNameOf()
The class name of an item, if it has one - the same lightweight check used throughout this file.

**Kind**: global function  
<a name="disableControls"></a>

## disableControls(panel)
A clone of a panel with every one of its own controls (anything but its message, which is never secret - ship
sizes are public fleet knowledge, only position is hidden) disabled - used for a remote placement/ordering
panel that is not this viewer's own to interact with. Builds a new object rather than mutating the given one,
since it is already part of an outer clone (redactPlayer/redactGameBody) that must stay independent of the
real tree.

**Kind**: global function  

| Param |
| --- |
| panel | 

<a name="guestOrderingPanel"></a>

## guestOrderingPanel(panel, hostName, stage)
The ordering panel as everyone but the host sees it: no buttons (only the host decides the order, and a disabled
button that never works looks like something you have to do), and a message that says who is choosing, so a guest
who has pressed Ready knows everyone is ready and the next move is the host's. Once the order is being drawn or is
set, everyone sees the same message.

**Kind**: global function  

| Param | Description |
| --- | --- |
| panel | the ordering panel's clone |
| hostName |  |
| stage |  |

<a name="hidePlayerControls"></a>

## hidePlayerControls(stats)
A clone of a player's own stats panel with its player-controls entirely removed - used for anyone else's
own panel, as rendered for a viewer who is not that player. The only control remote play ever puts there is
the hint checkbox (the own-ships checkbox is solo-mode only, never present in a multiplayer game - see
playerStats.ts), which toggles THAT player's own showHint preference: hintListener.ts resolves whichever
player owns the clicked element, regardless of who actually clicked it, so left as-is a viewer could flip
another player's own hint setting from their own screen, and would see a checkbox that is really none of
their business in the first place. Name and ship list are never secret, so nothing else here needs touching.

**Kind**: global function  

| Param |
| --- |
| stats | 

<a name="redactPlayer"></a>

## redactPlayer(player, viewer)
One player, redacted for a given viewer: a clone of the real player, with its board and fleet redacted per
redactBoard/redactShip (and the sensor scan's shading removed unless the viewer is the attacker who has it on), its own placement panel disabled, and its own hint checkbox removed entirely, all
unless this is that player's own viewer. A robot's style is left out. Everything else (name, colour, robot/human, overall status, whose
turn it is) passes through unchanged. children is kept in step with whichever of its own entries changed, by
index, rather than assumed to always be exactly [turn-badge, board, stats] - a remote game's own fourth
child (its placement panel) would otherwise silently be dropped.

**Kind**: global function  

| Param |
| --- |
| player | 
| viewer | 

<a name="redactGameState"></a>

## redactGameState(players, viewer)
The whole game, redacted for one viewer: every player, each with their own board redacted according to whether
`viewer` owns it. This is what is safe to send to a remote client for `viewer`'s own connection - it contains
nothing about any board's hidden ship positions except the viewer's own, and - unlike a flat data snapshot -
it is still a real, renderable, clickable DomItem tree: a remote client can inflate and render it with the
exact same components local play already uses, and forward its clicks the same way.

**Kind**: global function  

| Param |
| --- |
| players | 
| viewer | 

<a name="applyPlacingView"></a>

## applyPlacingView(players, redactedPlayers, viewer)
Reduces the boards wrapper to just `viewer`'s own player while placement is actively running - nobody else's
board or placement panel is sent at all, not just hidden with CSS. A first version of this function did
exactly that (hide via a `placing-hidden` class, every player still present, same shape as the server's own
tree), because trimming the array broke treeloom's own *position*-based forwarding at the time
(setForwardEvents/getItemByPath resolved a click by the index a tile sat at in the tree, which a joiner's own
trimmed view - always player 0 to themselves, never to the server - did not match: "remote player was unable
to click or update anything during placement", a real reported bug, not a guess). Forwarding resolves by a
stable id now instead (see treeloom's getItemById, treeloom#95), which does not care whether the two trees
are even the same shape, so the actual data-minimizing version is safe again - another player's own
placement never needs to reach a viewer's screen at all, closing the devtools-visible gap PR #132's
server-side ownership check already defends against independently (this is "also don't send it", not a
replacement for "also don't trust it").

**Kind**: global function  

| Param | Description |
| --- | --- |
| players | the real players, same order as redactedPlayers - redactPlayer's own siFunciona.cloneObject means a redacted entry is never === viewer, even for viewer's own, so the real references are what decide which one to keep |
| redactedPlayers |  |
| viewer |  |

<a name="applyPlayerView"></a>

## applyPlayerView(players, redactedPlayers, viewer)
Marks each already-redacted player with which role they play in `viewer`'s own current view (see
playerView.ts's roleFor) - only ever adds a class, never touches the board/fleet data itself, which is
already correctly redacted either way. The new client-side CSS this enables is what actually turns a
`summary` role plainer (no highlighting, no animation) - nothing here removes any content.

Takes the real (pre-redaction) players alongside their already-redacted clones, in the same order, rather
than deciding each role from the redacted list alone: redactPlayer's own siFunciona.cloneObject means a
redacted entry is never === viewer any more, even for viewer's own - roleFor's identity check needs the
real reference to ever resolve 'own' correctly.

**Kind**: global function  

| Param | Description |
| --- | --- |
| players | the real players, same order as redactedPlayers |
| redactedPlayers |  |
| viewer |  |

<a name="redactGameBody"></a>

## redactGameBody(body, players, viewer)
A whole screen's worth of game state, redacted for one viewer - the boards wrapper's own children replaced with
redactGameState's result, and (for a remote game) the global ordering panel's own Random/Set order controls
disabled for anyone but the host - players[0] is always the room's host for as long as any game of theirs is
running (the host is always the first to join a room, and the whole room closes if they ever leave, so this
holds without needing to thread a separate host id through here). The final-score screen's own Play Again
button is left exactly as sent - any player may click it, since all it ever does for its own clicker is show
the room's own waiting room again, nothing that needs a host check. Everything else (the robots-only
show-all-ships control, if present) is kept as is, since none of it carries anything secret. This is what a
remote client actually renders and interacts with: the exact same markup local play already uses, inflated
from this instead of built fresh.

While placement is actively running (remotePlacementStage(body) === 'placing'), only `viewer`'s own player
is sent at all (see applyPlacingView) - nobody else's board, panel or deadline reaches this viewer's screen
during placement. Every other stage (choosing/ordering/shuffling/chosen) still includes and shows everyone,
same as today - the host needs to see and click every player's board to set the order. Once placement is
over entirely (stage is null), applyPlayerView marks each player's role for this viewer, so the client's own
CSS can style a `summary` player plainer.

**Kind**: global function  

| Param |
| --- |
| body | 
| players | 
| viewer | 

<a name="configuredLobbyUrl"></a>

## configuredLobbyUrl(doc)
The lobby URL a page names in its cloakfall-lobby meta tag, or null when it names none (no tag, no document).

**Kind**: global function  

| Param | Description |
| --- | --- |
| doc | The page's document: the global one by default, null when there is none. |

<a name="lobbyUrl"></a>

## lobbyUrl(location, configured)
The lobby server's URL. A page that names its lobby with a cloakfall-lobby meta tag (the website's copy of the game,
against the hosted lobby) uses that tag's origin, when it is an http: or https: URL; anything else in the tag is ignored. Without
one, it is port 3002 on the host the page was loaded from, so a phone that opened the game from the laptop's LAN
address (http://192.168.x.y:8080) reaches the laptop's lobby (npm run serve:lobby), not itself. Outside a page (Node,
tests), or for a page opened from a file, it is localhost.

**Kind**: global function  

| Param | Description |
| --- | --- |
| location | The page's location: the global one by default, null when there is none. |
| configured | The lobby URL the page names: its meta tag's by default, null for none. |

<a name="storedSeat"></a>

## storedSeat()
The seat a page kept for this room, if any (a reload takes it back: see resumeSeat).

**Kind**: global function  
<a name="keepSeat"></a>

## keepSeat()
Remember the seat a room answer gave this page (create, join, resume), or forget it (null).

**Kind**: global function  
<a name="getSeatId"></a>

## getSeatId()
This page's seat id in its room, once it has one: compare with RoomState's hostId to tell whether this page hosts.

**Kind**: global function  
<a name="afterReconnect"></a>

## afterReconnect()
What happens after the connection came back on its own and the seat was asked for again (see watchReconnects).

**Kind**: global function  
<a name="onReconnect"></a>

## onReconnect()
Be told when the dropped connection came back and the seat was taken back (the room's state) or is gone (an error:
it waited too long, or the room closed). Replaces any previous listener.

**Kind**: global function  
<a name="watchReconnects"></a>

## watchReconnects(connection)
Take the seat back each time the connection comes back by itself (socket.io reconnects after a network blip or a
phone waking up, with a new socket id). The first connect is skipped: nothing was lost yet.

**Kind**: global function  

| Param |
| --- |
| connection | 

<a name="connectLobbySocket"></a>

## connectLobbySocket(url)
The lobby socket, connecting on first use. A test can connect it to its own ephemeral server before triggering any
UI action, by calling this directly with that server's URL - the UI's own calls below then reuse that connection.

**Kind**: global function  

| Param |
| --- |
| url | 

<a name="setLobbyTimeout"></a>

## setLobbyTimeout(ms)
How long a lobby call waits for the server's answer before giving up with UNREACHABLE_ERROR (default 8 seconds).
Tests shorten it.

**Kind**: global function  

| Param |
| --- |
| ms | 

<a name="request"></a>

## request(event, payload)
Send a lobby call and resolve with the server's answer, or with `{ error: UNREACHABLE_ERROR }` if none arrives in
time. Without the timeout, socket.io buffers the call while it keeps trying to connect, so an unreachable lobby left
the screen on "Looking up room..." forever. A call that timed out is dropped from socket.io's buffer, so it is not
sent later if the connection comes back.

**Kind**: global function  

| Param |
| --- |
| event | 
| payload | 

<a name="disconnectLobbySocket"></a>

## disconnectLobbySocket()
Leave the room on purpose (its seat is freed at once, not kept for a comeback), close the lobby socket and forget
it and the seat, so the next connectLobbySocket call starts fresh.

**Kind**: global function  
<a name="seated"></a>

## seated()
The answer to a call that seats this page (create, join, resume): its seat is kept, and the room's state passed on
without it.

**Kind**: global function  
<a name="resumeSeat"></a>

## resumeSeat()
Take a seat back with its token (after a reload, or the connection dropping): the room's state, with `playing`
true when its game is on (its first push follows), or an error when the seat is gone.

**Kind**: global function  
<a name="onSeatTaken"></a>

## onSeatTaken()
Be told if this seat was taken by another tab or device (it resumed with the same token); this connection is
closed by the server. Replaces any previous listener.

**Kind**: global function  
<a name="createRoom"></a>

## createRoom()
Create a room as its host, resolving with the room's state once the server acknowledges it, or an error.

**Kind**: global function  
<a name="peekRoom"></a>

## peekRoom()
Look up a room's own lobby name and host's name by its code, without joining it - lets a joiner see whose
game it is before they commit their own name (see mainMenu.ts's remote-join-confirm).

**Kind**: global function  
<a name="joinRoom"></a>

## joinRoom()
Join an existing room by its code, resolving with the room's state, or an error if it could not be joined.

**Kind**: global function  
<a name="onRoomUpdate"></a>

## onRoomUpdate()
Be told whenever the room's state changes (a player joins or leaves). Replaces any previous listener rather
than adding another - Play Again (see remotePlayAgainListener.ts) re-enters the same waiting room, which
would otherwise register a fresh listener each time, piling up duplicate renders on every room update.

**Kind**: global function  
<a name="onRoomClosed"></a>

## onRoomClosed()
Be told if the host leaves, closing the room for everyone still in it. Replaces any previous listener, for
the same reason as onRoomUpdate above.

**Kind**: global function  
<a name="sendRoomSettings"></a>

## sendRoomSettings()
The host's settings in the waiting room, for the guests to see. Nothing waits for the answer: starting the game sends
them again.

**Kind**: global function  
<a name="startGame"></a>

## startGame()
The host starts the game: every connected player becomes a human player, in the room's own join order, and
`robots` (if any) fill whatever seats are still empty - the server validates this against the room's actual
remaining capacity.

**Kind**: global function  
<a name="onGameUpdate"></a>

## onGameUpdate()
Be told whenever the game's state changes - the redacted view of the whole screen, for this connection alone.
Replaces any previous listener rather than adding another - a rematch (see remotePlayAgainListener.ts,
server/lobbyServer.ts's relaxed startGame guard) re-enters a second real game on the same connection, which
would otherwise leave the first game's own render loop listening alongside the new one, forever.

**Kind**: global function  
<a name="offGameUpdate"></a>

## offGameUpdate()
Stop listening for game updates (leaving a game), without connecting a socket that isn't there. A stopped game's
late push must never be drawn over whatever comes next (the waiting room, the menu).

**Kind**: global function  
<a name="hostGameAction"></a>

## hostGameAction()
The host's game menu, mid-game: end the game for everyone and go back to the waiting room ('lobby'), or start
a new one with the same settings ('restart'). See server/lobbyServer.ts's hostGameAction.

**Kind**: global function  
<a name="onBackToLobby"></a>

## onBackToLobby()
Be told when the host has ended the game and everyone goes back to the waiting room (with the room's state).
Replaces any previous listener.

**Kind**: global function  
<a name="sendGameAction"></a>

## sendGameAction()
Forward a user interaction to the server instead of running its listener locally - see setForwardEvents.

**Kind**: global function  
<a name="menuShowing"></a>

## menuShowing(doc)
Whether the main menu is showing: the demo only plays behind it, and stops once a real game replaces it.

**Kind**: global function  

| Param |
| --- |
| doc | 

<a name="introLayer"></a>

## introLayer(doc)
The decorative layer behind the menu the demo game renders into. It is hidden from screen readers and inert, so its
boards are never announced, focused or clicked: it is scenery, not part of the page.

**Kind**: global function  

| Param |
| --- |
| doc | 

<a name="demoGameRoot"></a>

## demoGameRoot(listeners, layer)
A game root of its own whose body is the demo layer, the same way the server gives every room its own root (see
server/gameplay.ts's buildIsolatedRoot): its own session, queue and boards, independent of the player's game.

**Kind**: global function  

| Param | Description |
| --- | --- |
| listeners | the real game's listeners (named listeners on the demo's boards must resolve) |
| layer |  |

<a name="playDemo"></a>

## playDemo(root)
Play one robots-only game, with every ship shown so the hits land on something visible.

**Kind**: global function  

| Param |
| --- |
| root | 

<a name="prefersReducedMotion"></a>

## prefersReducedMotion()
Whether the player asked for less motion: the demo is then a still frame (boards and ships, no shots).

**Kind**: global function  
<a name="stopIntroDemo"></a>

## stopIntroDemo()
Stop the demo and clear its layer.

**Kind**: global function  
<a name="startIntroDemo"></a>

## startIntroDemo(listeners)
Robots play a real game of Cloakfall behind the menu, using the game's own code, and start another after each win.
With prefers-reduced-motion it is a still frame instead: the boards and their ships, and no shots.
Every step of the demo runs on its own queue, which stops it as soon as the menu is gone (a real game started), so
nothing needs to remember to stop it; showing the menu again (startMenu) starts a fresh one.

**Kind**: global function  

| Param |
| --- |
| listeners | 

<a name="waterTile"></a>

## waterTile()
Set the style for tiles representing water: a default (unhit, shipless) tile with an empty point, ready to be given
its real point when the board is built.

**Kind**: global function  
<a name="shipTile"></a>

## shipTile()
Set status and custom properties for tiles that have a ship

**Kind**: global function  
<a name="ship"></a>

## ship(name)
Store properties of a ship which includes an array of all associated ship tiles.

**Kind**: global function  

| Param |
| --- |
| name | 

<a name="shipHits"></a>

## shipHits(ship)
How many of a ship's parts are hit, from its health (status is the share of parts not hit).

**Kind**: global function  

| Param |
| --- |
| ship | 

<a name="shipLine"></a>

## shipLine(ship, nameWhenDestroyed)
One ship's line in a fleet list: its name, then one pip per part, hit ones marked (CLOA-39). A sunk ship's line is
crossed out (the is-sunk class). The pips are drawn by CSS, so a screen reader hears the words in the hidden span.

**Kind**: global function  

| Param | Default | Description |
| --- | --- | --- |
| ship |  |  |
| nameWhenDestroyed | <code>false</code> | the house rule (gameOptions.ts): a ship that isn't destroyed shows its size, not its hits |

<a name="playerStats"></a>

## playerStats(player, status, item)
The defined attributes for each player. The name and status run across the top; the player's checkboxes are stacked
on the left, and the ship list is on the right.

**Kind**: global function  

| Param | Description |
| --- | --- |
| player |  |
| status |  |
| item | any item already attached to the game's root, to read its settings from - defaults to player, which works once the player is rendered, but not for the first call from buildPlayers (before anything is attached) |

<a name="playerSet"></a>

## playerSet(board, name)
Store the player attributes. board and shipFleet start as placeholders (an empty object, an empty array); they are
given their real values once the board is built (see buildPlayers).

**Kind**: global function  

| Param |
| --- |
| board | 
| name | 

<a name="hitTile"></a>

## hitTile()
Set the status of the tile to hit.

**Kind**: global function  
<a name="gameTile"></a>

## gameTile()
Default properties for a tile in Cloakfall.

**Kind**: global function  
<a name="showShipsControl"></a>

## showShipsControl()
The one control for the robots-only game: a single checkbox to show every ship on every board, rather than one per
board. It sits above the boards.

**Kind**: global function  
<a name="remotePlacementPanel"></a>

## remotePlacementPanel()
Each player's own placement controls, rendered as part of their own subtree (not one shared panel at the body
level, like local hot-seat's placementPanel) - so every connected player places their own ships on their own
board whenever they want, with no "look away" handoff. Redacted per viewer (see redactGameState.ts): only the
owning player's own copy is ever enabled - everyone else's is always disabled, showing only ready/not-ready.

**Kind**: global function  
<a name="remoteOrderingPanel"></a>

## remoteOrderingPanel()
How the turn order is decided once every player has placed: the host picks Random or Set order (clicking each
player's board in turn); everyone else sees the exact same status message, with no controls of their own.
Enforced server-side (see server/lobbyServer.ts's gameAction handler, which rejects a non-host's action during
any stage but placing), not just by these buttons being disabled on a non-host's own redacted copy.

**Kind**: global function  
<a name="remoteFinalScore"></a>

## remoteFinalScore(players)
The final score screen for a remote room's game: the same public score cards local hot-seat shows (see
finalScore.ts), plus Play Again (see remotePlayAgainListener.ts) and Leave (see remoteLeaveListener.ts) -
both open to every player, neither destructive, so there is no need to restrict who can press either one.
Local hot-seat's own separate "Change Settings" button has no remote equivalent: Play Again already returns
everyone to the waiting room, where the host can change the hint setting before starting again, so a second
button offering the same trip would be redundant.

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="placementPanel"></a>

## placementPanel(message)
The panel shown during the placement phase: a message for whoever is placing, and their buttons. Each button has one
class name, which is how the layer finds it and how one listener tells them apart (see placementListener).

**Kind**: global function  

| Param |
| --- |
| message | 

<a name="nameField"></a>

## nameField(options)
A name field (CLOA-3): filled with a random or remembered name when its screen opens, all selected on focus so typing
replaces it, with a dice button for another random name and a × to clear it.

**Kind**: global function  

| Param |
| --- |
| options | 

<a name="options"></a>

## options()
A select's options from their labels, with one chosen at first.

**Kind**: global function  
<a name="hintOptions"></a>

## hintOptions()
The sensor-scan choices, the same for a local game and an online one.

**Kind**: global function  
<a name="extraShotOptions"></a>

## extraShotOptions()
The choices for the house rule "Shots each turn".

**Kind**: global function  
<a name="toMainMenu"></a>

## toMainMenu()
The way back to the first screen from any depth, at the end of each lobby screen (Back goes one screen back). The
waiting room's Leave is its own.

**Kind**: global function  
<a name="mainMenu"></a>

## mainMenu()
The entry screen. It shows the game types (presets) first. Choosing one reveals the lobby, which is the form for the
game: how many humans and robots, the hint setting, and who goes first. Multiplayer asks where to play before that.

**Kind**: global function  
<a name="finalScore"></a>

## finalScore(players)
Display the final scores after a game has ended, with three ways to go on: Play Again (same settings,
places ships again), Change Settings (back to the lobby, pre-filled with this game's settings), and Main Menu
(back to choosing the game type).

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="link"></a>

## link(href, text, track)
A link that opens in a new tab (so the game is kept), counted as a play event when clicked (data-track, see
track.ts's trackLinks).

**Kind**: global function  

| Param |
| --- |
| href | 
| text | 
| track | 

<a name="aboutSection"></a>

## aboutSection()
The main menu's About: who made the game, where to find more of their work and the game's code, and what the game
counts. A <details>, so it stays one line until opened and needs no listener.

**Kind**: global function  
<a name="creditLine"></a>

## creditLine(track)
One line under the final scores: who made the game, and where to find more.

**Kind**: global function  

| Param | Default | Description |
| --- | --- | --- |
| track | <code>credit-final</code> | the data-track name, so the menu's and each final score's clicks can be told apart |

<a name="boards"></a>

## boards(players)
Wrapper div for player data / boards

**Kind**: global function  

| Param |
| --- |
| players | 

<a name="update3dCell"></a>

## update3dCell(config, matrix, x, y, z, isRobot)
Given a cell and new config data, update the data of the cell

**Kind**: global function  

| Param | Default |
| --- | --- |
| config |  | 
| matrix |  | 
| x |  | 
| y |  | 
| z |  | 
| isRobot | <code>false</code> | 

<a name="shadeShips"></a>

## shadeShips(player, shown)
Show or hide a player's ships on their board. Ships which have been hit keep the colour they were given when hit, so
only the parts not yet hit change.

**Kind**: global function  

| Param |
| --- |
| player | 
| shown | 

<a name="setShip"></a>

## setShip(matrix, point, view)
Set a specified point to be part of a ship

**Kind**: global function  

| Param |
| --- |
| matrix | 
| point | 
| view | 

<a name="coordinateName"></a>

## coordinateName(point)
A tile's coordinate as players call it: the column as a letter, the row as a number, so (0, 0) is A1 and (9, 9) J10.

**Kind**: global function  

| Param |
| --- |
| point | 

<a name="tileLabel"></a>

## tileLabel(tile)
A tile's accessible name: its coordinate, then what its colour shows, e.g. "B4", "B4, miss", "C7, hit", and for a
named hit its ship: "C7, hit, Cruiser" or "C7, hit, Cruiser, sunk".

**Kind**: global function  

| Param |
| --- |
| tile | 

<a name="labelTile"></a>

## labelTile(tile)
Set a tile's accessible name from what it currently shows (call it before updateElement, so the element gets it).

**Kind**: global function  

| Param |
| --- |
| tile | 

<a name="labelBoardTiles"></a>

## labelBoardTiles(board)
Name every tile of a board.

**Kind**: global function  

| Param |
| --- |
| board | 

<a name="labelBoard"></a>

## labelBoard(player)
Name a player's board after the player (the name can change during placement, see updatePlayerStats).

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="configureHtml"></a>

## configureHtml(config, isRobot)
Update view based on actions performed

**Kind**: global function  

| Param |
| --- |
| config | 
| isRobot | 

<a name="colourHitCell"></a>

## colourHitCell(config)
Colour a cell once it has been hit: a flare for a ship, dim empty space for a miss (see theme.ts). Cells only have a
style object once something has resized or highlighted them, so it is created here when it is missing.

**Kind**: global function  

| Param |
| --- |
| config | 

<a name="markBoard"></a>

## markBoard(victim, attackable)
Mark the cells of a board which can still be attacked: the ones not yet hit. The class is what the stylesheet uses to
show a target cursor and a highlight when hovered. Tiles keep their own class ('column'), so only this is added.

**Kind**: global function  

| Param |
| --- |
| victim | 
| attackable | 

<a name="showValidTargets"></a>

## showValidTargets(victim)
Show a human which cells of the board they are attacking can still be hit.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="clearValidTargets"></a>

## clearValidTargets(victim)
Remove the markers when the turn passes.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="hitPause"></a>

## hitPause(attacker)
The pause before the turn passes after this attacker's shot: HIT_PAUSE_MS in local multiplayer, none otherwise.
Online rooms run the same game code on the server (their session has onAttackerChanged), so they are told apart.

**Kind**: global function  

| Param |
| --- |
| attacker | 

<a name="updateScore"></a>

## updateScore(hitShip, sunkShip, players)
Update all game stats after each player round: pass the turn (after a short pause in local multiplayer, with the
attack lock on so nothing else can be fired meanwhile), or end the game. In Salvo, or with the house rule
for a hit, the shooter may have another shot first (extraShot.ts).

**Kind**: global function  

| Param |
| --- |
| hitShip | 
| sunkShip | 
| players | 

<a name="updatePlayerStats"></a>

## updatePlayerStats(player, status)
**Kind**: global function  

| Param |
| --- |
| player | 
| status | 

<a name="countShot"></a>

## countShot(player, hitShip, sunkShip)
Count a shot in the shooter's stats.

**Kind**: global function  

| Param | Default |
| --- | --- |
| player |  | 
| hitShip | <code>false</code> | 
| sunkShip | <code>0</code> | 

<a name="applyTurnView"></a>

## applyTurnView(player)
Local-only role recompute (never remote, which always sets onAttackerChanged above - that's what tells
hot-seat's own 'multi' apart from a remote room's identical GameMode). Hot-seat: the physical "whoever's
turn it is" is this mode's own "own" viewer, re-marked every turn so the role-based layout (see
localPlayerView.ts) follows whoever is currently holding the screen, human or robot. Solo: "own" is
always the one human, but target/summary still needs recomputing every turn - robots attack each other
too, not just the human, so a robot's own role genuinely changes depending on whose turn it actually is.
Robots-only needs no recompute at all - see startNewGame.ts's own one-time setup, never "own" either way.

**Kind**: global function  

| Param | Description |
| --- | --- |
| player | whose turn it is |

<a name="updatePlayer"></a>

## updatePlayer(player, hitShip, sunkShip)
Track player stats such as attacks and turns

**Kind**: global function  

| Param | Default |
| --- | --- |
| player |  | 
| hitShip |  | 
| sunkShip | <code>0</code> | 

<a name="shipsListener"></a>

## shipsListener(e, target)
The robots-only game's "Show all ships" control: shows or hides the ships on every board at once. (Single player's
own "Show my ships" checkbox is gone: the human's own ships always show.)

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="scansLeft"></a>

## scansLeft(player, item)
How many sensor scans a player has left in this game, or null when they are not limited (CLOA-10).

**Kind**: global function  

| Param | Description |
| --- | --- |
| player |  |
| item | any item already attached to the game's root, for a player who isn't yet (see playerStats.ts) |

<a name="useScan"></a>

## useScan(player) ⇒
Use one of a player's scans for the turn they are on. It lasts the whole turn: switching the scan off and on again
in the same turn doesn't use another.

**Kind**: global function  
**Returns**: whether they may scan this turn  

| Param |
| --- |
| player | 

<a name="endScan"></a>

## endScan(player)
A player's turn is over: a limited scan ends with it, so the next one is only used when they ask for it again.
Without a limit the scan stays on for their next turns, as they left it.

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="salvoShots"></a>

## salvoShots(player)
How many shots a player gets for the turn that starts now in Salvo: one for each ship they still have, or
EVEN_START_SHOTS on the game's very first turn with the even start. Without Salvo 0, for not counted. It's set once a
turn, before the turn is counted.

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="randomAttack"></a>

## randomAttack(attacker, players)
Attack a random still-unhit cell on a random still-afloat opponent's board - no targeting logic at all,
unlike computerAttack.ts's own density-based choice (this is deliberately the dumbest possible fallback, not
a robot's turn). Used when a human player's own turn-timeout deadline expires in a remote game (see
server/gameplay.ts) instead of leaving everyone else waiting on them indefinitely.

**Kind**: global function  

| Param |
| --- |
| attacker | 
| players | 

<a name="roleFor"></a>

## roleFor(player, viewer)
Which role `player` plays in `viewer`'s own current view: their own board, a board they can actually
attack right now, or everyone else (not their turn, or already eliminated) - still a real board, just
styled plainer, no highlighting or animation (see redactGameState.ts's applyPlayerView, which is the one
place this actually changes anything sent or rendered). Independent of local vs remote - whatever renders
a player's own screen, remote today, local single-player later, decides what to draw for each role; this
only decides which role applies.

**Kind**: global function  

| Param |
| --- |
| player | 
| viewer | 

<a name="applyLocalPlayerView"></a>

## applyLocalPlayerView(players, viewer)
Marks every player with which role they play in `viewer`'s own current view (see playerView.ts's roleFor) -
the local-play counterpart to redactGameState.ts's applyPlayerView, which does the same thing for a remote
viewer's own redacted clone. Local play never redacts data, so this mutates the real tree directly, the same
way updatePlayer.ts already mutates a player's own outline/box-shadow style. Only ever changes a className,
never touches board/fleet data.

`viewer === null` means nobody is "own" (robots-only/watch - there is no human playing) - every player gets
role-summary unconditionally.

**Kind**: global function  

| Param |
| --- |
| players | 
| viewer | 

<a name="hintListener"></a>

## hintListener(e, target)
The hint checkbox in a human's panel: switching it on shows the heat map at once if it is their turn. When scans are
limited, that uses one; switched on before their turn, it is used when the turn starts (updatePlayer).

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="victimsOf"></a>

## victimsOf(player)
The boards a player is attacking: every other player's board.

**Kind**: global function  

| Param |
| --- |
| player | 

<a name="showHeatHint"></a>

## showHeatHint(victim)
Shade a board's cells by the robot's weighting, as a hint to a human about where a ship may be. The weighting only
uses what a player can already see: attacked cells, hit parts and the lengths of unsunk ships.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="clearHeatHint"></a>

## clearHeatHint(victim)
Put a board's cells back to their normal border.

**Kind**: global function  

| Param |
| --- |
| victim | 

<a name="getNextAttacker"></a>

## getNextAttacker(attacker, players, hitShip)
Based on the current attacker and list of players, return the next attacker.

**Kind**: global function  

| Param |
| --- |
| attacker | 
| players | 
| hitShip | 

<a name="findNextAttacker"></a>

## findNextAttacker(attacker, players, attackerIndex)
**Kind**: global function  

| Param |
| --- |
| attacker | 
| players | 
| attackerIndex | 

<a name="hasAnotherShot"></a>

## hasAnotherShot(shooter, hitShip)
Whether the shooter has another shot in the same turn after this one: in Salvo while there are shots left, or for a hit
by the house rule for it (CLOA-57).

**Kind**: global function  

| Param | Description |
| --- | --- |
| shooter |  |
| hitShip | whether the shot hit |

<a name="keepTurn"></a>

## keepTurn(shooter, hitShip, sunkShip, players)
Give the shooter another shot instead of passing the turn: everything a turn's start sets up for the next shot, but
it's still the same turn, so it isn't counted again and a limited sensor scan stays on.

**Kind**: global function  

| Param | Description |
| --- | --- |
| shooter |  |
| hitShip |  |
| sunkShip |  |
| players | the players still in the game |

<a name="endGame"></a>

## endGame(winner)
Final state once a game is won (only one player remains). Local hot-seat's own finalScore screen (Play Again,
Change Settings, Main Menu) assumes one physical screen controlling the whole game - a remote room's own game
session overrides this via onGameOver (see gameSession.ts, server/gameplay.ts) with something that makes
sense for several independent, already-forwarding clients instead.

**Kind**: global function  

| Param |
| --- |
| winner | 

<a name="getAttackLock"></a>

## getAttackLock(item)
Whether attacks are being ignored right now for the given item's game: the board is locked while the turn changes
over. Shared by the code which starts and ends a turn and the code which takes an attack. Each game has its own
lock (see gameSession), so one game's turn change never blocks another's.

**Kind**: global function  

| Param |
| --- |
| item | 

<a name="attackListener"></a>

## attackListener(e, target)
target is the board the listener was attached to (see buildPlayers): a DomItem here, like every listener's target,
but really always a Board. During the placement phase a click places a ship rather than attacking - local
hot-seat's own handoff-based placement, or (for a remote game) simultaneous per-player placement/ordering;
exactly one of the two is ever active for a given game, never both.

**Kind**: global function  

| Param |
| --- |
| e | 
| target | 

<a name="nameHitShip"></a>

## nameHitShip(cell, ship)
Name the ship a hit struck, on the hit cell itself: its name, and how many of its parts are hit so far out of its
size (Cruiser, 1 of 3). The player bar shows it as the shot lands (view/shotWatcher.ts, view/playerBar.ts). Only a
hit cell carries these, and a hit is public: ship names and sizes are public fleet knowledge (the online redaction
sends them to everyone, network/redactGameState.ts), and a hit cell is sent as it is, so this never reveals where an
unhit part is.

**Kind**: global function  

| Param | Description |
| --- | --- |
| cell | the cell just hit |
| ship | the ship it belongs to |

<a name="markSunk"></a>

## markSunk(ship, except)
Give every cell of a ship that just sank the sunk look (matrix.sass's [data-sunk]): every part is hit by then, so
this reveals nothing new, only which hits belong together (CLOA-39).

**Kind**: global function  

| Param | Description |
| --- | --- |
| ship | the ship that sank |
| except | a cell rendered by its own path (the one just hit: configureHtml renders it, after a pause for a robot) |

<a name="attackFleet"></a>

## attackFleet(target)
Perform attack on an enemy board / cell

**Kind**: global function  

| Param |
| --- |
| target | 

