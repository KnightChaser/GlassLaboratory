# Glass Laboratory

Throw a fire extinguisher through an architectural window in a first-person browser sandbox. Light impacts grow cracks. Stronger hits break the pane along those seams, and unsupported glass falls away. Recover the extinguisher with **F** to hit the remaining glass or break loose shards into smaller pieces.

![Sunlit laboratory with an intact window and a red extinguisher on the floor](docs/screenshots/room.jpg)

| Moments after impact | Settled debris outside the window |
| --- | --- |
| ![Fracture seams spreading around the opening](docs/screenshots/fracture.jpg) | ![Loose glass shards on the concrete below the sill](docs/screenshots/debris.jpg) |

## Quick start

Use Node.js 22.16 or newer and a desktop browser with WebGL 2. The simulation uses Three.js, Rapier at 120 Hz and spatial Web Audio. TypeScript and Vite handle the build.

```bash
npm ci
npm run dev
```

Open `http://localhost:5173` in a desktop web browser.

To run the tests, build, verify the distribution and preview it locally, run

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

## Performance

The v1.0.0 production ZIP is **64.4 MiB** including local media. Extract it and serve the directory containing `index.html` at the site root over HTTP or HTTPS. Asset paths start with `/assets/`.

The earlier [Goal 11 benchmark](docs/ROADMAP.md) measured a dense settled scene at 480 × 270 over 300 frames. The median frame interval was **16.6 ms** and the 95th percentile was **29.2 ms**. The current build also renders planar reflections. Full-resolution gameplay varies with hardware, and the first fracture can briefly stall rendering.

Press **F3** to check frame time on your machine. Leave **F4** off while measuring. For a repeatable comparison, open [the benchmark](http://localhost:5173/tests/benchmark.html) on the development server and select **Benchmark**, then **300 frames**.

## Asset credits

All current media uses [documented CC0 sources](./CREDITS.md). The production check verifies the reviewed media hashes. Older Git history includes replaced media. Distribute a clean build or current source snapshot. See [release checks](./docs/ROADMAP.md#15--release-preparation) for browser diagnostics.
