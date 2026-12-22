# goldenStonks

A retro, N64-style first-person arena shooter that runs in the browser, starring Jimmy Stonks. Built with plain JavaScript and Three.js. All sounds, music, textures and models are generated in code, so there are no asset files.

## Run it

There is no build step. Open `index.html` in a browser, or serve the folder with any static web server.

You need an internet connection, because Three.js, Tailwind CSS and the fonts load from CDNs.

## Match modes

- **2v2 Squad Versus:** MI-6 Gold vs Red Syndicate
- **Co-op Syndicate Waves:** all agents against waves of enemies
- **Free-for-All Deathmatch:** every agent for themselves
- **Man With Aureate Gun:** fight over a one-shot gold pistol

## Controls

| Input | Action |
| --- | --- |
| WASD | Move |
| Mouse | Aim |
| Left click | Fire |
| Right click | Free-aim |
| Space | Jump |
| Shift | Toggle crouch |
| Caps Lock | Toggle sprint |
| 1-5 | Switch weapon |
| R | Reload |
| G | Place proximity mine |
| F | Open or close doors |
| Tab or P | Scoreboard / pause |
| Esc | Release mouse |

## Multiplayer status

Matches are currently single-player with bots. Room codes appear in the lobby, but they do not connect players yet. `js/net/network.js` is the starting point for adding a real server.

## Project layout

```text
index.html            page markup and script tags
css/style.css         CRT frame, lobby and HUD styles
js/config/            characters, weapons, match settings
js/net/               room codes and network adapter
js/audio/             sound effects and music
js/world/             textures, arena, character and weapon models
js/game/              match state, combat, player, bots, world systems
js/ui/                HUD and lobby
js/main.js            startup and animation loop
```

The scripts share global variables and load in the order listed in `index.html`, so add new files there too.
