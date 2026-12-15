# Glass Laboratory roadmap

Keep the single room, extinguisher, recorded audio, recovery and reset. Commit changes locally. See [Progress](PROGRESS.md) for earlier decisions and [Guidelines](GUIDELINES.md) for verification.

**Release candidate prepared locally.** Publication is pending asset clearance. See [credits](../CREDITS.md).

## 10 — Progressive glass damage (complete)

A tap below 1.15 m/s gives contact audio. Stronger hits grow cracks along actual fracture seams while the pane stays solid. Damage accumulates most strongly within 24 cm. A fresh pane opens immediately at 6.4 m/s. These are gameplay thresholds. F retains damage and R clears it. In the browser, three real 4.19 m/s contacts cracked, extended and then opened the pane. An offset strike preserved earlier damage. Duplicate contacts within 90 ms are filtered.

## 11 — Performance and resource stability (complete)

Convex triangle fans replace general extrusion. Loose faces and edges share two draws. Sleeping transforms and unchanged shadow batches skip updates. Idle collision steps skip sorting.

Run npm run dev and open /tests/benchmark.html. Use Benchmark, then 300 frames, then 30 resets. Collision series launches the extinguisher through Rapier. The stress fixture directly subdivides loose glass. Use npm test for the current regression suite.

| 480 × 270 browser fixture | Before | After |
|---|---:|---:|
| Intact draw calls | 32 | 32 |
| Falling draw calls | 154 | 36 |
| Dense settled draw calls (192 total pieces) | 247 | 37 |
| First fracture CPU time | 62.2 ms | 44.9 ms |
| Dense settled median / p95 (20 frames) | 16.8 / 29.3 ms | 12.5 / 25.2 ms |

Extended dense run measured 16.6 ms median and 29.2 ms p95 over 300 frames. A sleeping piece moved 0.172 m after an impulse. Resets 1–30 returned to 22 bodies, 23 colliders, 33 geometries, 21 textures and 25 shader programs. These counts do not measure GPU or heap bytes. Timing varies with scheduling, viewport and hardware. A first-break hitch remains possible. Profile full-resolution play before targeting a particular FPS.

## 12 — Acoustic realism (implemented)

Contact speed, impulse and material shape recorded impacts. Slip and rolling drive one filtered noise loop. Exterior sounds are filtered through the wall or retained glass and pass through actual openings. Run /tests/audio.html on the dev server for a listening comparison. Physical speaker and headphone balance still needs a listening pass.

## 13 — Structural refinement (implemented)

Shared seam length, orientation, frame contact and accumulated damage limit the weight each path supports. Disconnected glass releases immediately. Overloaded regions release after 0.10–0.65 seconds. In /tests/benchmark.html choose Angled strike and advance twice to inspect clearance. Strengths and the 0.24 m/s separation speed are gameplay approximations.

## 14 — Optical refinement (implemented)

Intact and retained glass use a cached 320 × 202 planar reflection. Detached glass retains environment reflections. Contact shading now appears through glass. Check Reflection, Probe, Grazing, Overlap, Rear, Resolution and Compare in /tests/benchmark.html. Stacked shards still share one transmission image and cannot refract each other.

## 15 — Release preparation

Engineering checks passed. Run npm ci in a fresh checkout and npm run check with Node 22.16 or newer. Preview with npm run preview and check entry, mouse look, F recovery, R reset, M mute and F3/F4. The development server provides /tests/benchmark.html and /tests/audio.html. Replay compares seeded impacts, initial shard velocities and attachment across reset. It does not record player input.

Before publishing, resolve glass_smudges.jpg and the Pixabay records and packaging. Keep the attribution for shatter_4.wav and replace it or secure permission for commercial use. Preserve CREDITS.md and licenses/ in the build. Confirm speaker and headphone balance on target hardware.

The application, Three.js and Rapier now cache separately. Both engines are needed at startup. Vite still warns about the two large vendor chunks, including embedded physics WASM. The 73.6 MB of local media dominates total distribution size.
