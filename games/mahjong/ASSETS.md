# Mahjong Kampung assets

## From Poly Haven

License: CC0 1.0 (https://polyhaven.com/license). I made the files smaller: pictures are WebP, and models are packed binary files with fewer triangles (`model` in `scene.js` describes the format).

| Files in `assets/` | Asset | Source URL |
| --- | --- | --- |
| `lamp.bin`, `lamp.webp` | Hanging Industrial Lamp | https://polyhaven.com/a/hanging_industrial_lamp |
| `cup.bin`, `cup.webp` | Tea Set 01 (one cup and one saucer) | https://polyhaven.com/a/tea_set_01 |
| `banana.bin`, `banana.webp` | Bananas | https://polyhaven.com/a/bananas |
| `plate.bin`, `plate.webp` | Carved Wooden Plate | https://polyhaven.com/a/carved_wooden_plate |
| `wood.webp`, `wood_n.webp` | Wood Table | https://polyhaven.com/a/wood_table |
| `fabric_n.webp` | Quatrefoil Jacquard Fabric | https://polyhaven.com/a/quatrefoil_jacquard_fabric |
| `bamboo.webp` | Bamboo Veneer | https://polyhaven.com/a/bamboo_veneer |
| `floor.webp` | Bamboo Wall | https://polyhaven.com/a/bamboo_wall |
| `roof.webp` | Rusty Corrugated Iron | https://polyhaven.com/a/rusty_corrugated_iron |
| `sarong1.webp` | Gingham Check | https://polyhaven.com/a/gingham_check |
| `sarong2.webp` | Fabric Pattern 07 | https://polyhaven.com/a/fabric_pattern_07 |

## Made for this game

Poly Haven has nothing that fits here.

- `tiles/faces.webp` and `tiles/faces-plain.webp`: the 42 tile faces, with and without a small number in the corner. The Chinese characters are drawn with the macOS font Kaiti SC, and the numbers with Fredoka (OFL). See `faces.js` for the order.
- Sky, volcano, rice terraces, village, palms, chicken, kentongan, kerupuk tin, and the batik on the cloth: shapes and shaders in `scene.js`. They use the render toolkit of Golf Rusuh (`games/golf/render/`).
- All sounds: `audio.js`.
- `covers/mahjong-kampung.webp`: a screenshot of the game.

Three.js comes from `games/golf/vendor/` (MIT).
