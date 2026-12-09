# Common

An original single-player voxel sandbox that runs in the browser. No build step, no dependencies, no downloaded assets: every texture and sound is generated in code.

![Common](docs/screenshot.png)

## Run it

Serve the folder with any static file server and open it:

```bash
npx http-server . -p 8080
```

Then visit `http://localhost:8080`. It also works on any static host (for example GitHub Pages). A browser with WebGL2 is required.

## What is in it

- Endless procedural terrain: oceans, shores, meadows, oak and birch woods, pinewoods, dunes, frostland, highlands, caves, magma and ore veins
- Smooth sky and block lighting with ambient occlusion, day/night cycle, sun, moon, stars, clouds, fog, translucent water
- Survival mode (health, air, fall damage, tools with durability, workbench and kiln recipes) and Creative mode (all blocks, flying)
- About 60 blocks and 23 items, falling sand and gravel, water that fills gaps
- Worlds saved in the browser (IndexedDB), with seeds
- Settings for render distance, field of view, mouse sensitivity, volume, day length, clouds and view bobbing

## Controls

| Key | Action |
| --- | --- |
| W A S D | Move |
| Space | Jump / swim up (double-tap to fly in Creative) |
| Ctrl or double-tap W | Sprint |
| Shift | Sneak / fly down |
| Left / right / middle click | Break / place or use / pick block |
| 1-9, wheel | Hotbar |
| E | Inventory and crafting |
| F3 | Debug info |
| Esc | Pause |

## Not in yet

Multiplayer, creatures, farming, redstone-style machines, flowing liquids and music.

## Layout

`src/worldgen.js` terrain, `src/world.js` chunks and lighting, `src/mesher.js` geometry, `src/renderer.js` WebGL2, `src/textures.js` pixel art, `src/blocks.js` blocks, items and recipes, `src/player.js` physics, `src/ui.js` menus and inventory, `src/main.js` game loop.
