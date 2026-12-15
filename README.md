# Glass Laboratory

A realistic, playable first-person 3D glass destruction sandbox built with TypeScript, Vite, Three.js, Rapier3D (`@dimforge/rapier3d-compat`), and the Web Audio API.

## Launch Instructions

```bash
npm ci
npm run dev
```

Open `http://localhost:5173` in a desktop web browser.

Use Node 22.16 or newer for the test suite. To run the tests, build, verify the distribution and preview it locally, run

```bash
npm run check
npm run preview
```

## Controls

- **W A S D**: Walk (`Shift` to sprint)
- **Mouse**: Move to look around without holding a button. If Pointer Lock is unavailable, hold Alt to reposition the cursor without turning. Press Esc to pause camera control.
- **Click / E**: Pick up the fire extinguisher
- **Hold Left-Click**: Charge throw & release to throw
- **Right-Click / G**: Drop gently
- **F** retrieves the extinguisher and resets the player while preserving damage and debris.
- **R** resets the room and clears all glass damage.
- **M**: Toggle audio mute
- **F3** toggles FPS, frame time, movable bodies (awake and sleeping), physics totals, extinguisher state and camera position.
- **F4** independently toggles Rapier collider outlines and body axes through surfaces. Decorative meshes without colliders are excluded. Both overlays start off and survive room resets.

### Live body budget

Open F3 to adjust the total Rapier body limit from 200 to 20,000. Use the slider with a free cursor or press [ and ] for steps of 100, Shift with either key for 1,000, and Home or End for the endpoints. R keeps the setting. Reload restores 213.

Fixed and sleeping bodies count. Lowering the cap preserves debris and blocks further subdivision until there is room. Raising it allows future splits. Pane complexity and minimum shard size still apply. High counts can slow physics and F4 rendering considerably.

## Asset Credits

All current media uses [documented CC0 sources](./CREDITS.md). The production check verifies the reviewed media hashes. Older Git history includes replaced media. Distribute a clean build or current source snapshot. See [release checks](./docs/ROADMAP.md#15--release-preparation) for browser diagnostics. Serve the build from the site root because asset URLs begin with /assets/.
