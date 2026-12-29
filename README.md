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
- **Surprise:** picks one of the five modes at random on each match launch, including rematch. The lobby keeps Surprise selected.

## Loadouts

- **Espionage:** S-9 silenced pistol and KF-7 rifle, 2 mines
- **Dual SMGs:** S-9, KF-7, and Dual ZMG-9MM, 2 mines
- **Magnum + Mines:** S-9 and Cougar Magnum, 4 mines
- **Surprise:** picks one of the three loadouts at random on each match launch, including rematch. The lobby keeps Surprise selected.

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

On launch or rematch the game tries to lock the mouse. Browsers may still require one click, especially for a guest whose round starts from the host. That click locks the mouse and does not fire. If lock fails, click the arena to retry.

Mines arm after a short delay. Only an enemy of the mine owner can trigger a mine, by walking onto it or shooting it. The owner and teammates do not set it off. Once an enemy triggers it, the blast damages everyone in range, including teammates.

When a human is eliminated, a 10 second timer starts. Press Space or click Respawn Now to return early. If nobody chooses, the game respawns that player automatically so a dead player cannot sit out the fight.

## Multiplayer

Solo play against bots works with no signaling server.

A player can Host a lobby and share a code. Up to 4 humans can sit in a room. Solo play still fills empty slots with bots. With two or more humans, the host can choose **Bots: Balance Only** (default) or **Bots: Fill All**. Balance Only keeps every human and adds a bot only when a squad round would otherwise be uneven: two humans play 1v1, three humans play 2v2 with one bot teammate, and four humans play 2v2 with no bots. Free-for-all, Aureate Gun, You Only Live Twice, and co-op add no AI teammates in Balance Only. Surprise rematches rebuild that roster after the mode is chosen, so a 2v2 round can be followed by a humans-only free-for-all. Each human can type a session player tag in the lobby. Other players see that tag on the roster, scoreboard, and debrief. Tags are not accounts and last only for the current browser session. A blank tag falls back to the character name. Bots keep their character names. Game traffic is peer-to-peer over WebRTC data channels. A tiny signaling websocket only helps browsers find each other.

If the signaling websocket drops after players are connected, the live match continues over WebRTC. Connected players can finish and rematch. New players need a newly hosted room. The client sends `{ "type": "ping" }` every 25 seconds; `/signal` should answer `{ "type": "pong" }`.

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

Match model: host-authoritative with client prediction. If the host leaves, guests return to their own lobby. Guests can Leave Room during a hosted match. The host can launch only after occupied human seats have both data channels open. New joins during play or debrief are rejected with `match_in_progress`.

Signaling messages used by the game:

- Client: `host`, `join`, `signal`, `leave`, `ping`, and host-only `room_state` `{ matchInProgress }`
- Server: `hosted`, `joined`, `peer_joined`, `peer_left`, `signal`, `error`, `pong`
- Join errors: `unknown_code`, `room_full`, `already_in_room`, `not_host`, `match_in_progress`

If the website signaling server does not implement `room_state`, the host still rejects a late WebRTC peer with a reliable `match_busy` message and the guest leaves. Keep `/signal` compatible with that fallback.

Game data channels:

- Reliable: lobby, launch, lobby return, discrete actions, match end, slot updates
- Unreliable: movement/look/held auto fire, snapshots

Each round carries a `roundId`. Guests render the host `match_end` result instead of recalculating victory.

## Local handoff checks

These checks were run against the local static server and `tools/signal-stub.mjs`:

- `/health` returned `200` and `ok`. Local scripts, CSS, fonts, and Three.js loaded without a CDN.
- With signaling stopped, Host and Join failed clearly and solo vs bots still launched.
- Solo play climbed a crate, walked both ramps, collected a weapon, respawned, stripped the pickup, and reached debrief.
- Two clients shared Surprise rolls, rematched three times, and returned to the lobby together. Surprise re-rolled on rematch and stayed selected in the lobby.
- Player tags entered in the lobby appeared for the other client, then on the match scoreboard and debrief. A guest could not rename the host seat.
- All five modes launched for two clients plus bots. Guest co-op waves appeared.
- Mine splash damaged owner and teammate, awarded a kill only for the enemy, and License to Kill mines were lethal in range.
- Invalid codes, late joins, fifth clients, guest leave/bot takeover, and host leave all recovered to a usable lobby.
- Four independent browser clients entered and finished the same match.
- Closing signaling mid-match left the connected players in the fight, and a rematch still launched.
- Hiding the host tab for 60 seconds kept the guest match clock moving.
- With about 150 ms of added channel delay, guest crouch held, weapon switches stuck, and walking did not rubber-band.
- Guest clients received damage, explosion, door, slap, pickup, hit, and elimination feedback.
- Malformed host snapshots did not crash the guest or render injected markup.
- Solo lobbies show `SOLO` until a room is actually hosted.

Playtest checks for this roster and bot pass:

```text
npm run test:roster
npm run test:bot-aim
```

Manual checks:

- Solo launch still fills three bots and defaults AI to Operative.
- Two humans, Balance Only, squad: 1v1 and no bots. Fill All restores 2v2.
- Three humans, Surprise: a squad round is 2v2 with one bot; the next free-for-all has only the three humans; a later squad round adds the bot again.
- Host Start / Rematch tries to lock the mouse. Guest launch shows Click to lock mouse if the browser blocks automatic capture. Esc releases. The lock click does not fire.
- Standing and crouching players should take fewer bot headshots than the old 00-Agent default.

Still owned by the website workspace: HTTPS hosting, production `/health`, same-origin `wss://<host>/signal`, and a real match plus rematch from two different networks. Local tests do not prove internet connectivity. TURN is not included.

Website signaling and hosting requirements:

- `/signal` must accept WebSocket upgrades, answer `ping` with `pong`, and keep idle proxies open longer than 25 seconds.
- Serve HTML and JavaScript with revalidation so players do not mix old and new versions.
- Test a match and rematch from two different networks before announcing the game.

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
js/net/               room codes, signaling, WebRTC adapter, hidden-tab ticker
js/audio/             sound effects and music
js/world/             textures, arena, character and weapon models
js/game/              match state, combat, player, bots, world systems
js/ui/                HUD and lobby
js/main.js            startup and animation loop
tools/signal-stub.mjs local signaling stub for smoke tests
tools/roster-test.mjs  roster and Surprise rematch checks
tools/bot-aim-test.mjs bot aim height checks
```

The scripts share global variables and load in the order listed in `index.html`, so add new files there too.

## Rebuilding Tailwind CSS

Production does not need Node. After changing class names in `index.html` or `js/**/*.js`:

```text
npx --yes tailwindcss@3.4.17 -c tailwind.config.js -i css/input.css -o css/tailwind.css --minify
```
