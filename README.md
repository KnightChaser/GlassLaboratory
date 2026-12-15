# Glass Laboratory

A realistic, playable first-person 3D glass destruction sandbox built with TypeScript, Vite, Three.js, Rapier3D (`@dimforge/rapier3d-compat`), `d3-delaunay`, and the Web Audio API.

## Launch Instructions

```bash
npm install
npm run dev
```

Open `http://localhost:5173` in a desktop web browser.

For a production build:

```bash
npm run build
npm run preview
```

## Controls

- **W A S D**: Walk (`Shift` to sprint)
- **Mouse**: Move to look around without holding a button. If Pointer Lock is unavailable, hold Alt to reposition the cursor without turning. Press Esc to pause camera control.
- **Click / E**: Pick up the fire extinguisher
- **Hold Left-Click**: Charge throw & release to throw
- **Right-Click / G**: Drop gently
- **R**: Reset the room
- **M**: Toggle audio mute
- **F3** toggles FPS, frame time, movable bodies (awake and sleeping), physics totals, extinguisher state and camera position.
- **F4** independently toggles Rapier collider outlines and body axes through surfaces. Decorative meshes without colliders are excluded. Both overlays start off and survive room resets.

### Live body budget

Open F3 to adjust the total Rapier body limit from 200 to 20,000. Use the slider with a free cursor or press [ and ] for steps of 100, Shift with either key for 1,000, and Home or End for the endpoints. R keeps the setting. Reload restores 213.

Fixed and sleeping bodies count. Lowering the cap preserves debris and blocks further subdivision until there is room. Raising it allows future splits. Pane complexity and minimum shard size still apply. High counts can slow physics and F4 rendering considerably.

## Asset Credits

See [CREDITS.md](./CREDITS.md) for the CC0 HDRI environment map and procedural texture/audio details.
