# The Ninth Bell · Dragon Arms

**[Play in your browser](https://darkstarstrix.github.io/the-ninth-bell/)** · [Low power · 30 FPS](https://darkstarstrix.github.io/the-ninth-bell/?cool) · [Read the field guide](https://darkstarstrix.github.io/the-ninth-bell/guide.html)

**An action RPG for one player in a desktop browser.** The bells keep the dead at rest. This morning every bell in the Vale is silent. Take four blades down the road to Wrenhollow and find the missing bell-ringer.

[Download the playable ZIP](https://github.com/DarkStarStrix/the-ninth-bell/releases/download/v1.0.0-alpha.1/the-ninth-bell-web.zip) · [Hosting guide](docs/HOSTING.md) · [Report a playtest](https://github.com/DarkStarStrix/the-ninth-bell/issues/new?template=playtest.md)

![Alaric at the overlook above Wrenhollow. A gold marker leads to the village.](public/assets/field/road.jpg)

## Host your own copy

You need a desktop browser with WebGL 2 and hardware acceleration, a keyboard and a mouse. The game runs on your device. A self-hosted copy needs only a static file server. There are no accounts or GPU rentals.

1. Download **the-ninth-bell-web.zip** from the [alpha release](https://github.com/DarkStarStrix/the-ninth-bell/releases/tag/v1.0.0-alpha.1). The separate *Source code* downloads are for developers.
2. Extract it and open a terminal in the directory containing `index.html`.
3. Start a local web server with Python 3. On Windows use `py -3` in place of `python3`.

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open [the game](http://127.0.0.1:8080/), [low-power mode](http://127.0.0.1:8080/?cool) or [the illustrated field guide](http://127.0.0.1:8080/guide.html). Keep the server open while you play. Press Ctrl+C to stop it. Opening the HTML file directly from disk will fail.

**Prefer Docker?** Clone the game and run these commands, then use the same links.

```sh
git clone https://github.com/DarkStarStrix/the-ninth-bell.git
cd the-ninth-bell
docker build -t the-ninth-bell .
docker run --rm -p 127.0.0.1:8080:8080 the-ninth-bell
```

For a site your friends can visit, [publish the extracted files to a static host](docs/HOSTING.md#share-a-site). Everyone gets their own single-player adventure.

## Your first morning

Choose **New game**. Tale offers a wider deflection window. Adventurer is the standard difficulty. Press **N** to take Pell’s lesson or **L** to go straight to the road. Follow the gold diamond to Maud on the village green. Ring a bell with **E** to add it to your map.

| Action | Default control |
| --- | --- |
| Move, sprint, jump | WASD, hold Shift, Space |
| Look, zoom | Mouse, wheel |
| Talk, open, ring a bell | E |
| Strike, charge a heavy cut | Tap or hold left mouse |
| Guard, deflect | Hold right mouse, or press just before impact |
| Dodge, lock on | Left Ctrl, Q |
| Select a sword, cycle, sheathe | 1–4, Tab, Backquote |
| Chant fire, ice, wind or thunder | Z, X, V, B |
| Dispel or cancel a chant | U |
| Commands, suggested art, last art | F, T, Y |
| Heal, dive, surface | R, hold O, Space |
| Equipment, Dragon Arms, journal, map | I, K, J, M |
| Quick save, pause and manual saves | F5, Esc |

**Your progress stays in this browser profile, on this site.** The public demo and a self-hosted copy have separate saves. Use the same protocol, hostname and port when you return. F5 writes the rolling autosave. Use a manual slot before leaving. Clearing site data can erase your progress.

## Beyond Wrenhollow

![The Wind Dragon Sedgewing in the High Boughs](public/assets/field/sedgewing.jpg)

- Learn from six teachers, invest Dragon Points and press Seals into the Dragon Scroll.
- Hunt the four elemental dragons, descend into the Drowned Choir and enter the Bell Foundry. The [dragon field notes](https://darkstarstrix.github.io/the-ninth-bell/four-fangs.html) contain encounter hints and spoilers.
- Temper a blade up to +10. Return to a dragon's arena for a timed Bell Trial.
- Discover two endings. After the credits, keep exploring or archive your character in a free slot and begin a harder Second Journey.

## Build from source

Use Node.js 24 LTS or 26 and npm. The processed models, animations, icons and fonts needed by the game are included or installed through the lockfile.

```sh
npm ci
npm run dev
```

Open the URL printed by Vite, normally [localhost:5199](http://localhost:5199). The development server is intended for local work. To type-check, run the tests and serve a production build locally, run

```sh
npm test
npm run build
npm run preview
```

The build produces `dist/`. Preview normally uses [localhost:5198](http://localhost:5198). See [hosting and verification](docs/HOSTING.md) for browser tests, subfolder installs, updates and troubleshooting.

## Playtest priorities

The alpha uses stylized models. For feedback, tell us where you lost the objective, where a hit felt late or where the frame rate dropped. **F3** shows frame timing. Keep personal saves and credentials out of public issues.

The game code uses the [MIT licence](LICENSE). Models, animation, icons, fonts and libraries have their own [credits and licences](ATTRIBUTION.md). Keep `credits.txt` with the files you serve.
