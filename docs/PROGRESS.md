# Glass Laboratory — Progress Log

## Historical notes for Goals 01–06
- **Core Sandbox**: Three.js + Rapier3D (`@dimforge/rapier3d-compat`) + `d3-delaunay` Voronoi glass fracture + Web Audio API.
- **External Environment & PBR Textures**:
  - Integrated `urban_courtyard_4k.exr` via `EXRLoader` for realistic IBL reflections and exterior backdrop.
  - Integrated real PBR textures for plaster walls (`plaster_diff.jpg`), worn oak floor (`wood_diff.jpg`), concrete sill (`concrete_diff.jpg`, `concrete_rough.jpg`), anodized metal (`metal_color.png`, `metal_rough.png`), and glass surface smudges (`glass_smudges.jpg`).
- **External Recorded Audio & Room IR**:
  - Integrated recorded room impulse response (`room_ir.wav`) into `ConvolverNode`.
  - Integrated recorded glass shatter (`shatter_1.wav`, `shatter_2.mp3`, `shatter_3.mp3`), glass debris (`debris_1.mp3`, `debris_2.mp3`), extinguisher impacts (`ext_impact_heavy.mp3`, `ext_impact_light.wav`), throw whoosh (`whoosh.mp3`), and subtle looping room tone (`room_tone.mp3`).
- **Spawn Framing**: Adjusted spawn position and pedestal placement so both the glass window and fire extinguisher are visible immediately on entry.
- **Rendering Correctness (Goal 01)**:
  - Eliminated coplanar Z-fighting between the front wall, aluminum window frame, stone windowsill, and exterior deck in `RoomBuilder.ts`.
  - Removed `transparent: true` from transmissive `MeshPhysicalMaterial`s in `GlassWindow.ts` so `depthWrite` remains enabled without sorting glitches.
  - Inset glass pane and fracture bounds by `4mm` from the frame and disabled `castShadow` on thin glass shards to eliminate self-shadowing stripes.
- **Environmental Realism (Goal 02)**:
  - Exported `korean_fire_extinguisher_01_4k.blend` to `public/assets/models/fire_extinguisher.glb` via Blender 5.3 and integrated it in `FireExtinguisher.ts` (scaled to `0.54m`, aligned to physics collider).
  - Rebalanced lighting in `RoomBuilder.ts` and `main.ts` (`toneMappingExposure = 0.94`, `environmentIntensity = 0.42`, directional sunlight `3.8` with `shadow.radius = 2.5`) for natural daylight contrast.
  - Added world-space box UV scaling (`scaleBoxUVs`) for consistent plaster wall scale, concrete-textured exterior deck/parapet, and exterior balcony railing.
- **Glass Fidelity (Goal 03)**:
  - Upgraded `GlassFracture.ts` with jaggedized polygon edges (`jaggedizePolygon`), 1-segment edge bevels, normalized pane UVs, tighter localized punch-through `holeRadius` (`0.28..0.54m`), and a `1024x640` procedural spiderweb crack `bumpMap` + `roughnessMap` (`createSpiderwebCrackTextures`).
  - Upgraded `GlassWindow.ts` with `attachedShardMat` (applying the spiderweb crack maps to frame-retained remnants), specular green-tinted fractured `edgeMat`, `28` dynamic micro-splinters on impact, and `hitAttachedShard` for secondary damage.

- **Acoustic Realism (Goal 04)**:
  - Overhauled `AudioEngine.ts` to use 100% recorded samples routed through a `DynamicsCompressorNode` (`-12dB` threshold, `6:1` ratio) and `room_ir.wav` `ConvolverNode`.
  - Added recorded wooden floor footsteps (`footstep_1..3`), extinguisher handling (`ext_handling.flac`), throw whooshes (`whoosh.mp3`, `whoosh_heavy.mp3`), layered primary/secondary glass shatter (`glass_hit_1.ogg` + `shatter_1..5`), shard clinks (`debris_1..2`, `shatter_4/5` tails), and material-aware extinguisher impacts (wood vs. concrete + broken glass crunch).
- **Physical Interaction (Goal 05)**:
  - Tuned extinguisher (`density: 4.2`, `friction: 0.68`, `restitution: 0.12`, `angularDamping: 0.45`) and shard (`friction: 0.65`, `restitution: 0.14`) physics in `PhysicsWorld.ts`, and added exterior terrace boundary colliders in `RoomBuilder.ts`.
  - Added weighted spring-damped carry with look-inertia lag, inherited player velocity + forward-pitch tumble on throw, and `F`-key / `[F] Retrieve` extinguisher recovery in `FirstPersonController.ts`, `HUD.ts`, and `main.ts`.
  - Added `nudgeShardsNear` in `GlassWindow.ts` so walking over settled indoor shards gently disturbs them.
- **Integrated Polish (Goal 06)**:
  - Pre-allocated `attachedShardMat` in `GlassWindow.ts`, called `renderer.compile(scene, camera)` in `main.ts`, and optimized spiderweb crack texture (`512x320`) + shard count (`~65` + `14` micro-splinters) to eliminate the shatter shader hitch.
  - Added a compound square base cuboid collider to `createExtinguisherBody` in `PhysicsWorld.ts` so the extinguisher's rectangular stand never clips into floors or walls.
  - Extended floor, ceiling, and side walls in `RoomBuilder.ts` and tightened `sun.shadow.bias` / `normalBias` to eliminate corner light-leak seams.

## Known Remaining Items
- Subjective audio balance and loudness should be verified by listening in a desktop browser.
- A faint 1px shadow-bias seam can still appear at the rear-right upper wall corner under certain angles.

## Goal 07 — Fracture coherence

Radial and transverse cuts define the glass meshes, crack highlights, colliders and support graph. Each hit releases nearby pieces and any glass disconnected from the frame. Attached glass renders in a batch. Loose shards retain the pane material and 12 mm thickness.

Verified center, offset and repeated collisions, side views, debris and reset in the browser. Checked area and seam coverage across 300 randomized panes. Later impacts release existing pieces without subdividing them. Support uses connectivity without simulating stress or fatigue.

## Goal 08 — Physical consistency

The 120 Hz simulation uses a 6 kg extinguisher (gameplay estimate) and 2,500 kg/m³ glass. The grip drives a dynamic body. Impact audio uses incoming normal speed at solver contacts. Only real glass contacts trigger debris clinks. Fracture transfer and the grip are tuned approximations. Catch-up is capped at 100 ms per rendered frame.

Run the physics checks with `node --experimental-strip-types --test tests/physics.mjs` on Node 22.6+. Browser diagnostics covered carry, drop, recovery, reset and six alternating throws. All loose shards settled in the final series. Audio event routing was tested without subjective mix calibration.

## Secondary debris fracture

Direct extinguisher strikes at 2.1 m/s or faster can split loose shards of at least 12 cm². Fresh pieces have a 120 ms grace period. The later F3 budget defaults to 213 total bodies, including 21 non-glass bodies. Breaks pair a short shatter and thud at one audio timestamp. Ordinary clinks use debris recordings only. Additional cross-cracks share the attached glass batch.

Browser checks covered gentle and hard drops, subsequent pane damage and reset. Run both suites with Node 22.6+ using `node --experimental-strip-types --test tests/physics.mjs tests/fracture.mjs`.

## Follow-up checks — debris and sound

- Profile sustained frame times with repeated crushing near the 192-piece limit. A stable initial fragment count alone does not establish the cost of persistent debris.
- Listen for balance between the short shatter, metal thud and clinks on headphones and speakers. Matching Web Audio start times only verifies scheduling.

## Goal 09 — Optical and lighting polish

The retained pane now has sidewalls only at exposed cuts. The room uses matching PBR maps, strip and window area lights, contact shading and batched architectural details. The street panorama lights the scene behind a modeled courtyard and separate sky.

Nine matched browser views included grazing glass, broken edges, settled debris and a sun-off check. Frontal draw calls fell from 51 to 32 intact and 147 to 129 fractured. These are submission counts, not frame-time measurements. Screen-space transmission cannot resolve all overlapping layers. Floor contact shading approximates footprints and the exterior uses repeated bays.


## Goal 12 — Acoustic realism

Kept existing recordings and shortened thud tails to avoid false bounces. Limited simultaneous clinks and aligned their attacks. The browser comparison measured peak RMS of 0.080–0.086 for four impact surfaces, 0.00484 during motion and 0.00006 at rest. The window path changed from pane to clear and back after reset. These are sample readings, not calibrated loudness. Motion is synthesized and obstruction uses one straight path.

## Goal 13 — Structural refinement

The seeded 13 m/s angled strike left 87 pieces attached. After one second 74 remained, with attached area down from 6.606 to 5.610 square metres. At two seconds the count held and no loose centres remained within 2 cm of the pane above 0.85 m. Three 4.19 m/s solver contacts still produced two cracks then a break. Nine Node tests passed.

## Goal 14 — Optical refinement

Verified moving reflections, grazing glass, settled shards, varied courtyard bays and matte rear trim at 480 × 270 and 960 × 540. The final 960 × 540 comparison measured median/p95 frame intervals of 4.3/16.6 ms with environment lighting alone and 4.4/16.8 ms with planar reflections over 60 samples each. Browser scheduling varies. The probe normally refreshes at most 30 times per second and omits glass to avoid recursive rendering. Build and nine tests passed.

## Goal 15 — Release preparation

Centralized impact rules and extracted attached geometry. Removed unused Delaunay packages. npm run check passed 12 tests, the build, 34 asset comparisons and three notices. The browser replay produced 142 pieces twice. The collision series broke on the third 4.19 m/s strike. The budget sequence retained 7.1013 m². Across 30 resets, sampled counts stayed at 22 bodies, 23 colliders, 33 geometries, 31 textures and 30 programs. The production preview loaded with debug controls. Asset review continued below.

## CC0 media replacement

Replaced the old smudge map and twelve audio files. The browser decoded 19 recordings. Reflection, grazing, replay and overlap checks passed. The release check now verifies the 34 reviewed media files in both source and build against docs/media-sha256.json.
