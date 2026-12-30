# Host The Ninth Bell

[Back to the game](../README.md) · [Download v1.0](https://github.com/DarkStarStrix/the-ninth-bell/releases/download/v1.0/the-ninth-bell-web.zip)

The host sends files. The player's browser runs combat, physics, rendering and audio. A second player opening the same site gets a separate game on their device. There is no multiplayer server to configure.

## Choose a starting point

| Starting point | What to serve |
| --- | --- |
| Playable ZIP (v1.0) | Extract it and serve the directory containing `index.html` |
| Source checkout (earlier edition) | Run `npm ci` and `npm run build` with Node.js 24 or 26, then serve only `dist/` |
| Docker (earlier edition) | Build the supplied image. Its final stage contains Nginx and the static site. It listens on port 8080. |

To verify the playable ZIP on Linux, download [SHA256SUMS](https://github.com/DarkStarStrix/the-ninth-bell/releases/download/v1.0/SHA256SUMS) into the same directory and run `sha256sum -c SHA256SUMS`. On macOS use `shasum -a 256 -c SHA256SUMS`. In Windows PowerShell, compare `(Get-FileHash .\the-ninth-bell-web.zip -Algorithm SHA256).Hash` with the value in that file.

## Local play

In the directory with `index.html`, run one of these commands.

| Platform | Command |
| --- | --- |
| macOS or Linux with Python 3 | `python3 -m http.server 8080 --bind 127.0.0.1` |
| Windows with Python launcher | `py -3 -m http.server 8080 --bind 127.0.0.1` |

Go to [http://127.0.0.1:8080/](http://127.0.0.1:8080/). The server listens on your own computer. Use Ctrl+C to stop it. Reuse this exact address to see the same saves.

### Docker from source (earlier edition)

Run from the root of the source checkout.

```sh
docker build -t the-ninth-bell .
docker run --rm --name ninth-bell -p 127.0.0.1:8080:8080 the-ninth-bell
```

Open [the game](http://127.0.0.1:8080/). Stop with Ctrl+C in that terminal, or run `docker stop ninth-bell` in a second terminal. To use it behind an existing HTTPS reverse proxy on the host, point the proxy at the loopback URL. Keep the same public origin across upgrades.

## Share a site

1. Create a dedicated directory or site on a static HTTPS host. Upload the extracted ZIP contents or the contents of `dist/`. Keep the `assets/` directory, guides, credits and update note beside `index.html`. Keep the source checkout, local files and development server private.
2. Set `index.html` as the directory index. A subfolder such as `/bell/` works. Redirect `/bell` to `/bell/` so relative URLs resolve inside the folder. If a proxy mounts the container there, strip that prefix before forwarding.
3. Serve JavaScript, CSS and fonts with their usual MIME types. Return a real 404 for a missing asset. A rewrite that returns the title page for every request breaks the model loader. Enable compression for JavaScript and CSS.
4. Test the game, `guide.html`, `four-fangs.html` and `credits.txt` from the final address. Add `?cool` to start on Low graphics at a 30 FPS cap. Use a second browser profile to test a new player's experience.

### Updates and saves

Publish the entire release together. With a host that cannot switch folders atomically, upload new assets first, then the guide and update note, then `index.html`. Retain old hashed files until active clients have reloaded. Revalidate the index, update note and files with stable names, including the models. The included server uses `Cache-Control: no-cache` to allow revalidation.

The game checks its own index for updates during play. It tries to save at a quiet moment before reloading. Ask players to make a manual save before an upgrade. Keep the last working ZIP. Older releases may refuse newer saves.

Each browser profile stores progress in local storage by origin (protocol, hostname and port). Two paths on the same origin share storage. Give independent installations separate origins. Backing up the static server does not back up player saves.

## Verify a build

The default build and unit tests do not require a browser installation. The optional smoke test uses a fresh Playwright profile and a software WebGL renderer. It starts a new character, walks, saves, reloads and checks Continue. Run after `npm run build`.

```sh
npx playwright-core install chromium
npm run playtest
```

On a Linux build host lacking Chromium system libraries, install those prerequisites first. The smoke test can also target your own running site. Include its trailing slash.

```sh
npm run playtest -- "http://127.0.0.1:8080/?cool"
```

The optional `npm run build:stream` precomputes terrain and map data using Playwright Chromium. It replaces `dist/` and adds a large binary to the download. Use the ordinary build for static hosting. Run `node tools/check-stream.mjs` after a prepared build to test the cached, missing and corrupted data paths. Run `node tools/check-save-paths.mjs` against a built site to compare restored navigation with full regeneration.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| Blank page after opening the file | Open the HTTP or HTTPS address in a desktop browser with hardware acceleration and WebGL 2. |
| Loading stops on a shared host | Check the trailing slash and the first failed request in the browser's Network panel. A model request should return binary data. |
| Game feels slow or the laptop gets hot | Add `?cool`, lower the window resolution and press F3 to record frame times. The player device draws the game. |
| Continue is missing | Check browser profile, site address, port and storage settings. Try the original address before clearing anything. |
| Different releases appear together | Revalidate the index and stable filenames. Check whether the proxy caches an old response. |
