# goldenStonks

A retro, N64-style first-person arena shooter that runs in the browser, starring Jimmy Stonks. Built with plain JavaScript and Three.js r128. Sounds, music, textures, and models are generated in code. Three.js, Tailwind CSS, and the Share Tech Mono / VT323 fonts are vendored in this repo, so the game does not need a CDN.

## Run it

Serve the folder with a static web server. Do not rely on opening `index.html` as a `file://` page.

```text
npx --yes serve .
```

Then open the URL that `serve` prints. `/health` returns `200` with body `ok`, even if WebGL is unavailable.

Desktop with pointer lock is the supported target. Touch controls exist, but mouse look and pointer lock are the intended controls.

## Match modes

- **2v2 Squad Versus:** MI-6 Gold vs Red Syndicate
- **Co-op Syndicate Waves:** all agents against waves of enemies
- **Free-for-All Deathmatch:** every agent for themselves
- **Man With Aureate Gun:** fight over a one-shot gold pistol
- **You Only Live Twice:** every agent has 2 lives; last agent standing wins
- **Surprise:** picks one of the five modes at random on each launch

## Loadouts

- **Espionage:** S-9 silenced pistol and KF-7 rifle, 2 mines
- **Dual SMGs:** S-9, KF-7, and Dual ZMG-9MM, 2 mines
- **Magnum + Mines:** S-9 and Cougar Magnum, 4 mines
- **Surprise:** picks one of the three loadouts at random on each launch

The Aureate Gun is a fifth arena weapon. It appears only in Man With Aureate Gun, on the catwalk.

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Look. Auto-aim pulls toward a nearby visible enemy unless free-aim is held |
| Left click | Fire |
| Right click | Free-aim. The crosshair appears only in this mode |
| Space | Jump, or respawn while dead |
| Shift | Toggle crouch |
| V | Slap |
| 1-5 | Switch weapon |
| R | Reload |
| G | Place proximity mine |
| F | Open or close doors |
| Tab or P | Scoreboard / pause |
| Esc | Release mouse |

Mines arm after a short delay. Only an enemy of the mine owner can trigger a mine, by walking onto it or shooting it. The owner and teammates do not set it off. Once an enemy triggers it, the blast damages everyone in range, including teammates.

When a human is eliminated, a 10 second timer starts. Press Space or click Respawn Now to return early. If nobody chooses, the game respawns that player automatically so a dead player cannot sit out the fight.

## Multiplayer

Solo play against bots works with no signaling server.

A player can Host a lobby and share a code. Others Join that code. Up to 4 humans can sit in a room. Empty slots fill with bots when the host launches. Game traffic is peer-to-peer over WebRTC data channels. A tiny signaling websocket only helps browsers find each other.

The browser connects with same-origin URL math:

```javascript
const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
const signalUrl = `${proto}//${location.host}/signal`;
```

On localhost, if the static server cannot upgrade `/signal`, the client may use a local signaling stub:

```text
node tools/signal-stub.mjs
```

The stub listens on `ws://127.0.0.1:8787` and is only for local smoke tests. Production signaling is provided later by the website host at `/signal`. The signaling process does not simulate matches, bots, hits, or physics.

Match model: host-authoritative with client prediction. If the host leaves, guests return to their own lobby.

## Project layout

```text
index.html            page markup and script tags
health                static health check body: ok
css/style.css         CRT frame, lobby and HUD styles
css/tailwind.css      built Tailwind CSS
css/fonts/            local Share Tech Mono and VT323
img/                  cover art and favicon
js/vendor/three.min.js  Three.js r128
js/config/            characters, weapons, match settings
js/net/               room codes, signaling, WebRTC adapter
js/audio/             sound effects and music
js/world/             textures, arena, character and weapon models
js/game/              match state, combat, player, bots, world systems
js/ui/                HUD and lobby
js/main.js            startup and animation loop
tools/signal-stub.mjs local signaling stub for smoke tests
```

The scripts share global variables and load in the order listed in `index.html`, so add new files there too.

## Rebuilding Tailwind CSS

Production does not need Node. After changing class names in `index.html` or `js/**/*.js`:

```text
npx --yes tailwindcss@3.4.17 -c tailwind.config.js -i css/input.css -o css/tailwind.css --minify
```
