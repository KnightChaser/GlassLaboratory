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

## Asset Credits

See [CREDITS.md](./CREDITS.md) for the CC0 HDRI environment map and procedural texture/audio details.
