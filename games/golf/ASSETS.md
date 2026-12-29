# Golf Rusuh assets

All models, characters, and scenery are procedural. The code in `render/` and `worlds/*/visual.js` builds them at load time.
All music and sound effects are synthesized in `audio.js`.

## Library

| Name | Source | License | Size |
| --- | --- | --- | --- |
| Three.js 0.188.0 (`vendor/three.core.min.js`, `vendor/three.module.min.js`) | https://www.npmjs.com/package/three/v/0.188.0 | MIT (`vendor/LICENSE-three.txt`) | 784 KB (200 KB gzipped) |

The npm package has no minified files. I minified `build/three.core.js` and `build/three.module.js` with esbuild. The code is not changed.

## Textures

Source: Poly Haven. License: CC0 1.0 (https://polyhaven.com/license). I changed the size and converted the files to WebP.
Suffix `_c`: color, `_n`: normal (OpenGL), `_r`: roughness.

| Files | Asset | Source URL | Size |
| --- | --- | --- | --- |
| `worlds/kuil/lantai_*` | Sandstone Blocks 08 | https://polyhaven.com/a/sandstone_blocks_08 | 39 KB |
| `worlds/kuil/ukir_*` | Large Sandstone Blocks 01 | https://polyhaven.com/a/large_sandstone_blocks_01 | 414 KB |
| `worlds/kuil/batu_*` | Rock Face 03 | https://polyhaven.com/a/rock_face_03 | 229 KB |
| `worlds/gunung/ubin_*` | Volcanic Rock Tiles | https://polyhaven.com/a/volcanic_rock_tiles | 169 KB |
| `worlds/gunung/tebing_*` | Dark Rock | https://polyhaven.com/a/dark_rock | 125 KB |
| `worlds/pasar/ubin_*` | Hexagonal Concrete Paving | https://polyhaven.com/a/hexagonal_concrete_paving | 154 KB |
| `worlds/pasar/kayu_*` | Old Planks 02 | https://polyhaven.com/a/old_planks_02 | 28 KB |
| `worlds/laut/lantai_*` | Medieval Blocks 03 | https://polyhaven.com/a/medieval_blocks_03 | 332 KB |
| `worlds/laut/karang_*` | Coral Fort Wall 02 | https://polyhaven.com/a/coral_fort_wall_02 | 224 KB |
| `worlds/laut/kayu_*` | Weathered Brown Planks | https://polyhaven.com/a/weathered_brown_planks | 32 KB |
| `worlds/kutub/salju_*` | Snow 02 | https://polyhaven.com/a/snow_02 | 56 KB |
| `worlds/kutub/tebing_*` | Cliff Side | https://polyhaven.com/a/cliff_side | 120 KB |
| `worlds/kutub/papan_*` | Weathered Brown Planks | https://polyhaven.com/a/weathered_brown_planks | 49 KB |
| `worlds/sawit/tanah_*` | Red Mud Stones | https://polyhaven.com/a/red_mud_stones | 347 KB |
| `worlds/sawit/kayu_*` | Weathered Brown Planks | https://polyhaven.com/a/weathered_brown_planks | 49 KB |
| `worlds/sawit/kulit_*` | Palm Bark | https://polyhaven.com/a/palm_bark | 76 KB |
| `worlds/pabrik/alur_*` | Metal Plate | https://polyhaven.com/a/metal_plate | 25 KB |
| `worlds/makam/batu_*` | Sandstone Cracks | https://polyhaven.com/a/sandstone_cracks | 318 KB |
| `worlds/makam/pasir_*` | Aerial Beach 01 | https://polyhaven.com/a/aerial_beach_01 | 55 KB |

## Pictures made from the game

`hero.webp`, `thumbs/*.webp`, and `worlds/*/art.webp` are screenshots of the game itself.
