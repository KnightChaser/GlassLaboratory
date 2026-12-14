# Asset Credits

Poly Haven publishes its assets under [CC0](https://polyhaven.com/license). The linked catalog entries and publisher license were checked. Supplied copies were identified by archive and map names, without independent file authentication. Retain the original download records before redistribution. Separate audio, metal and smudge rights remain as noted below.

## Environment Maps (HDRI / EXR)
- **Urban Courtyard 4K (`urban_courtyard_4k.exr`)**
  - Source: User-supplied EXR matching [Urban Courtyard](https://polyhaven.com/a/urban_courtyard)
  - License: See the Poly Haven provenance note below.
  - Usage: Prefiltered lighting and reflections only. The visible courtyard is generated geometry.
- **Kloppenheim 06 (Pure Sky) — 1k HDR (`sky_1k.hdr`)**
  - Source: Poly Haven (`https://polyhaven.com/a/kloppenheim_06_puresky`)
  - License: CC0 1.0 Universal (Public Domain)
  - Usage: Visible sky, courtyard glazing reflections and fallback lighting.

## PBR Textures
- [Painted Plaster Wall](https://polyhaven.com/a/painted_plaster_wall), [Wood Floor Worn](https://polyhaven.com/a/wood_floor_worn) and [Concrete Floor 01](https://polyhaven.com/a/concrete_floor_01) from the supplied 4K Blender ZIPs. Each runtime set uses the matching diffuse, OpenGL normal and roughness maps. Blender converted the originals to JPEG with 2K plaster and wood color, 1K concrete color, and 1K linear data maps. Normals were renormalized after resizing.
- **Metal 029 2K** (`metal_color.png`, `metal_rough.png` from `Metal029_2K-PNG.zip`)
  - Source: User-supplied asset pack (`tempAssetGlassLab`, ambientCG naming)
  - License: Uncertain / not bundled in archive (typically CC0 on ambientCG)
- **Smudges Large 001** (`glass_smudges.jpg` from `SmudgesLarge001.zip`)
  - Source: User-supplied asset pack (`tempAssetGlassLab`)
  - License: Uncertain / not bundled in archive

## Audio & Impulse Responses
- **Small Room IR Pack** (`room_ir.wav` — `818243__thesummerblues1984__bathroom-impulse-response-2.wav` from `44023__thesummerblues1984__small-room-ir-pack.zip`)
  - Source: Freesound (`thesummerblues1984`)
  - License: See `_readme_and_license.txt` in original archive.
- **Glass Shatter & Debris**: `244238__chewiesmissus__glass-smash.wav`, `613879__rangoanimations__window-breaking.mp3`, `dragon-studio-glass-breaking-504033.mp3`, `321139__jsbarrett__breaking-glass.wav`, `203368__c_rogers__glass-shattering-hit_01.ogg`, `203377__c_rogers__glass-shattering_05.ogg`, `alexzavesa-breaking-glass-4-468384.mp3`, `alexzavesa-breaking-glass-8-468389.mp3`
- **Footsteps, Handling, Impacts, Whoosh & Room Tone**: `freesound_community-walking-on-a-wooden-floor-14743.mp3`, `freesound_community-walking-on-a-wooden-floor-32056.mp3`, `freesound_community-walking-on-a-wooden-floor-72830.mp3`, `616295__wwstudioswastaken__dull_thud_01.flac`, `universfield-heavy-object-falling-291096.mp3`, `universfield-object-falling-143024.mp3`, `449955__breviceps__wooden-thud-mono.wav`, `dragon-studio-simple-whoosh-382724.mp3`, `soundreality-whoosh-large-sub-384631.mp3`, `freesound_community-bathroom-room-tone-73553.mp3`
  - Source: User-supplied asset pack (`tempAssetGlassLab`, Freesound / Pixabay community recordings)
  - License: Uncertain / not bundled in archive; verify individual Freesound/Pixabay licenses before commercial redistribution.

## 3D Models
- **[Korean Fire Extinguisher 01](https://polyhaven.com/a/korean_fire_extinguisher_01) (`fire_extinguisher.glb`)**
  - Source: User-supplied asset pack (`tempAssetGlassLab`, exported from `korean_fire_extinguisher_01_4k.blend.zip` via Blender 5.3)
  - License: See the Poly Haven provenance note below.
  - Usage: Interactive fire extinguisher model (`src/scene/FireExtinguisher.ts`), with procedural fallback.
