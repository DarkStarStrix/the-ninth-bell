# Attribution

Third-party assets and libraries in The Ninth Bell. The playable download includes credits and licence texts in credits.txt.

The world geometry (terrain, buildings, trees, bells, crystals, rocks) is generated in code. **All sound and music is synthesised in code. No samples or recordings are used.**

## Models and animations

### KayKit packs by Kay Lousberg

The packs use [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain). Credit is not required. It is given here with thanks. See [Kay Lousberg’s site](https://www.kaylousberg.com).

| Pack | Used for | Files in `public/assets/` |
| --- | --- | --- |
| [Adventurers 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0) | Player, villagers, bandits, weapons | `knight.glb`, `barbarian.glb`, `mage.glb`, `rogue.glb`, `hooded.glb`, part of `weapons.glb` |
| [Skeletons 1.0](https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Skeletons-1.0) | The undead, the animation library, some weapons | `sk_*.glb`, `anims.glb`, part of `weapons.glb` |
| [Dungeon Remastered 1.0](https://github.com/KayKit-Game-Assets/KayKit-Dungeon-Remastered-1.0) | Furniture, containers, dungeon props | `dungeon.glb` |
| [Halloween Bits 1.0](https://github.com/KayKit-Game-Assets/KayKit-Halloween-Bits-1.0) | Graveyard props | `graveyard.glb` |

`tools/build-assets.mjs` selects the models and animations the game uses, merges them into fewer files, removes unused animation tracks and converts textures to WebP. While running, the game recolours characters, mixes parts between them, and changes head and leg proportions.

### Fox

`public/assets/fox.glb`, from the [Khronos glTF Sample Assets](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/Fox).

| Part | Author | Licence |
| --- | --- | --- |
| Model | [PixelMannen](https://opengameart.org/content/fox-and-shiba) | [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) |
| Rigging and animation | [tomkranis](https://sketchfab.com/3d-models/low-poly-fox-by-pixelmannen-animated-371dea88d7e04a76af5763f2a36866bc) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Conversion to glTF | [@AsoboStudio and @scurest](https://github.com/KhronosGroup/glTF-Sample-Models/pull/150#issuecomment-406300118) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |

The file is shipped as downloaded. While running, the game reshapes and recolours it to make the wolves and the Grey Matron. Foxes keep the original look and are only scaled.

## Icons

The game uses 94 icons from [Game-icons.net](https://game-icons.net) under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). They come from the @iconify-json/game-icons package. The paths in src/data/icons.json use the game's text colour. These credits follow the [artist directories](https://github.com/game-icons/icons/tree/82d948812bfe3f269ef8f731dcdb07b08160edc4).

- **[Lorc](https://lorcblog.blogspot.com)** — bleeding-wound, breastplate, burning-embers, castle, cauldron, checked-shield, crossed-bones, crystal-growth, dragon-breath, dragon-head, dragon-spiral, dripping-blade, drop, electric-whip, feather, fire-wave, frozen-arrow, ghost-ally, heart-organ, hood, ice-bolt, ice-cube, ice-spear, lightning-arc, lightning-storm, lotus-flower, padlock, plain-dagger, pointy-hat, poison-bottle, ribbon, ringing-bell, robe, root-tip, rune-sword, scroll-unfurled, shadow-follower, shield-echoes, shield-reflect, skeleton-key, small-fire, snake-bite, snowflake-1, stone-block, stone-tablet, sword-clash, sword-slice, sword-spin, tornado, visored-helm, wax-seal, wind-hole, wind-slap, wolf-head
- **[Delapouite](https://delapouite.com)** — abdominal-armor, ancient-columns, animal-hide, bandit, bear-head, camping-tent, cave-entrance, church, fishing-boat, frozen-ring, health-potion, katana, leather-armor, magic-potion, menhir, mine-wagon, notebook, oak-leaf, prayer-beads, ring, rock-golem, sai, sheep, spiked-shield, stone-bridge, tired-eye, token, two-coins, two-handed-sword, village, watchtower, waterfall
- **Skoll** — crescent-blade, fangs, stiletto
- **[Sbed](https://opengameart.org/content/95-game-icons)** — tombstone
- **[Carl Olsen](https://twitter.com/unstoppableCarl)** — flame
- **[Faithtoken](https://fungustoken.deviantart.com)** — ore
- **[Willdabeast](https://wjbstories.blogspot.com)** — round-shield
- **Lucas** — shirt

## Fonts

All under the [SIL Open Font License 1.1](https://openfontlicense.org), unmodified, installed from [Fontsource](https://fontsource.org).

| Font | Copyright |
| --- | --- |
| [Alegreya](https://github.com/huertatipografica/Alegreya) | 2011 The Alegreya Project Authors |
| [Alegreya Sans SC](https://github.com/huertatipografica/Alegreya-Sans) | 2013 The Alegreya Sans Project Authors |
| [Grenze Gotisch](https://github.com/Omnibus-Type/Grenze-Gotisch) | 2020 The Grenze Gotisch Project Authors |

## Libraries in the game

| Library | Author | Licence |
| --- | --- | --- |
| [Three.js](https://github.com/mrdoob/three.js) 0.188 | Three.js authors | MIT |
| [Rapier](https://github.com/dimforge/rapier) 0.21 (`@dimforge/rapier3d-compat`) | Dimforge | Apache-2.0 |

Neither is modified.

## Development tools

These tools build and test the game. The playable download contains only the site files.

| Tool | Author | Licence |
| --- | --- | --- |
| [Vite](https://github.com/vitejs/vite) | Vite contributors | MIT |
| [Vitest](https://github.com/vitest-dev/vitest) | Vitest contributors | MIT |
| [TypeScript](https://github.com/microsoft/TypeScript) | Microsoft | Apache-2.0 |
| [Type definitions](https://github.com/DefinitelyTyped/DefinitelyTyped) for Three.js and Node.js | DefinitelyTyped contributors | MIT |
| [glTF Transform](https://github.com/donmccurdy/glTF-Transform) | Don McCurdy | MIT |
| [sharp](https://github.com/lovell/sharp) | Lovell Fuller | Apache-2.0 (its prebuilt libvips is LGPL-3.0-or-later) |
| [Playwright](https://github.com/microsoft/playwright) (`playwright-core`) | Microsoft | Apache-2.0 |
| [`@iconify-json/game-icons`](https://github.com/iconify/icon-sets) | Iconify, packaging the icons above | CC BY 3.0 |
