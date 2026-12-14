# Glass Laboratory — Development Guidelines

1. **Experience First**: Prioritize visual realism, convincing glass fracture, natural physics, and high-quality spatial audio over feature count or architectural complexity.
2. **Preserve Working Functionality**: Keep existing first-person controls, Pointer Lock + drag-look fallback, physics stability, and room reset working across all changes.
3. **Self-Contained Assets**: All runtime assets must live under `public/assets/` and load via relative `/assets/...` URLs. Never reference temporary or absolute local paths.
4. **Honest Provenance**: Record exact sources and licenses in `CREDITS.md`. If a license is uncertain or an asset format requires conversion (e.g. `.blend` to `.glb`), document it explicitly.
5. **Verify Visually**: Always run `npm run build` and inspect the live rendered application in a browser after changes.
6. **Granular Local Commits**: Commit every new feature, docs update, chore, or bugfix locally with a clear conventional commit message unless explicitly told not to. Never run `git push` unless explicitly requested.
