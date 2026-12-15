# Glass Laboratory asset records

All third-party media sources in the current build are [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The software licenses are separate. The repository records reviewed media hashes in docs/media-sha256.json.

## Lighting, model and materials

[Poly Haven CC0 terms](https://polyhaven.com/license) apply to the following assets. Both environment files and all 29 individual source files in the four supplied Blender archives matched the publisher’s MD5 entries in its [file API](https://api.polyhaven.com/). The converted JPEGs and GLB are local derivatives.

- [Urban Courtyard](https://polyhaven.com/a/urban_courtyard) 4K EXR provides lighting. [Kloppenheim 06 Pure Sky](https://polyhaven.com/a/kloppenheim_06_puresky) 1K HDR supplies the background and fallback lighting.
- [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall), [Wood Floor Worn](https://polyhaven.com/a/wood_floor_worn) and [Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01) use matching color, OpenGL normal and roughness maps converted in Blender from 4K sources to 1K JPEGs, with 2K color for wood and plaster.
- [Korean Fire Extinguisher 01](https://polyhaven.com/a/korean_fire_extinguisher_01) was exported to fire_extinguisher.glb in Blender 5.3.
- [Metal 029](https://ambientcg.com/view?id=Metal029) by ambientCG is [CC0](https://docs.ambientcg.com/license/). The supplied 2K PNG archive matched the publisher download by SHA-256 (38ba15bcfae40d2133374fd7c3f7e073cd04b37c02d5dfed6e649b164e1f0e8d). metal_color.png and metal_rough.png match its color and roughness entries.
- [Surface Imperfections 003](https://ambientcg.com/view?id=SurfaceImperfections003) by ambientCG, [CC0](https://docs.ambientcg.com/license/). The 1K JPG opacity map is used unchanged as glass_smudges.jpg to modulate roughness. Archive SHA-256 9b3e0a617c6514da0bb3fd41e3be0a46a4261badad1d5b6d66e8a8594777df5d.

## Recordings

Seven original files match supplied CC0 recordings by SHA-256. The other twelve are edits made exclusively from CC0 recordings. The engine varies playback rate, filtering and duration.

### Freesound

[CC0](https://creativecommons.org/publicdomain/zero/1.0/) sources. Individual sound pages checked except for the room impulse, whose pack lists sound 818243 as CC0 in _readme_and_license.txt.

| Runtime | Author and source |
|---|---|
| glass_hit_1.ogg, shatter_5.ogg | C_Rogers [hit](https://freesound.org/s/203368/) and [shatter](https://freesound.org/s/203377/) |
| shatter_1.wav | chewiesmissus [Glass Smash](https://freesound.org/people/chewiesmissus/sounds/244238/) |
| shatter_2.mp3 | RangoAnimations [Window breaking](https://freesound.org/people/RangoAnimations/sounds/613879/) |
| ext_handling.flac | wwstudioswastaken [Dull Thud 01](https://freesound.org/people/wwstudioswastaken/sounds/616295/) |
| ext_impact_light.wav | Breviceps [Wooden Thud](https://freesound.org/people/Breviceps/sounds/449955/) |
| room_ir.wav | thesummerblues1984 [Bathroom impulse response 2](https://freesound.org/s/818243/) from Small Room IR Pack 44023 |

### Replacement mixes

Two [OpenGameArt](https://opengameart.org/) collections supply additional CC0 recordings.

- [Footsteps](https://opengameart.org/content/footsteps-0) by gboxmikefozzy, files 01-footstep_0.ogg, 02-footstep.ogg and 03-footstep.ogg.
- [RPG Sound Pack](https://opengameart.org/content/rpg-sound-pack) by artisticdude, archive SHA-256 f80754a9c04854e30c9da89d0186540ad097309d98b41387b6e83029e2601421.

The following mono WAV edits use trimmed, filtered, pitch-shifted and level-matched layers at 44.1 kHz.

| Runtime | Source layers |
|---|---|
| footstep_1–3 | Individual Footsteps clips with a short Wooden Thud for floor resonance |
| ext_impact_med, ext_impact_heavy | Wooden Thud and Dull Thud with RPG inventory metal-small1 or metal-small2 and metal-ringing |
| whoosh, whoosh_heavy | RPG battle swing2 for light throws, swing and swing3 for heavy throws |
| debris_1, debris_2 | Separate tail cuts from shatter_5 and shatter_2 |
| shatter_3 | glass_hit_1 with portions of shatter_2 and shatter_5 |
| shatter_4 | shatter_5 with portions of shatter_1 and shatter_2 |
| room_tone | Crossfaded noise floor from room_ir, 0.90–5.28 seconds |

## Software

Production builds include the Three.js MIT license and Rapier Apache 2.0 license under licenses/.
