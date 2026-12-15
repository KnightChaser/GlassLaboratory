# Glass Laboratory — Development Guidelines

1. **Experience First**: Prioritize visual realism, convincing glass fracture, natural physics, and high-quality spatial audio over feature count or architectural complexity.
2. **Preserve Working Functionality**: Keep existing first-person controls, Pointer Lock and button-free fallback (Alt to recenter), F recovery with damage retained, F3/F4 diagnostics, physics stability, and room reset working across all changes.
3. **Self-Contained Assets**: All runtime assets must live under `public/assets/` and load via root-relative `/assets/...` URLs. Never reference temporary or absolute local paths.
4. **Honest Provenance**: Record exact sources and licenses in `CREDITS.md`. Keep media sources CC0. Verify the publisher license, record conversions, then update the affected SHA-256 entries in `docs/media-sha256.json`.
5. **Verify Visually**: Run `npm run check` and inspect the production preview in a browser. Run Replay, Collision series and Body budget after physics or fracture changes. Keep the entry screen and README synchronized with controls.
6. **Granular Local Commits**: Commit every new feature, docs update, chore, or bugfix locally with a clear conventional commit message unless explicitly told not to. Never run `git push` unless explicitly requested.
