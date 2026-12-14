# Asset Credits

## Environment Map (HDRI)
- **Kloppenheim 06 (Pure Sky) — 1k HDR**
  - Source: Poly Haven (`https://polyhaven.com/a/kloppenheim_06_puresky`)
  - Direct file: `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/kloppenheim_06_puresky_1k.hdr`
  - License: CC0 1.0 Universal (Public Domain)
  - Usage: Exterior sky dome, image-based lighting (`scene.environment`), and realistic glass reflections/refraction.

## Procedural Textures & Audio
- All surface PBR maps (architectural concrete, oak flooring, brushed metal, fire extinguisher safety label, pressure gauge dial) are generated procedurally at runtime via HTML5 Canvas in `src/scene/Textures.ts`.
- All room acoustics (algorithmic architectural impulse response) and sound effects (glass shatter, modal shard clinks, extinguisher foley) are synthesized at runtime via the Web Audio API in `src/audio/AudioEngine.ts`.
