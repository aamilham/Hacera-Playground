# Mahjong Kampung assets

## From Poly Haven

License: CC0 1.0 (https://polyhaven.com/license). I made the files smaller: pictures are WebP, and `things.bin` has all models with fewer triangles (`models` in `scene.js` describes the format). `things.webp` has the pictures of the models and of the sarongs (`CELLS` in `scene.js` gives their places).

| Files in `assets/` | Asset | Source URL |
| --- | --- | --- |
| `things.bin`, `things.webp` | Hanging Industrial Lamp | https://polyhaven.com/a/hanging_industrial_lamp |
| `things.bin`, `things.webp` | Tea Set 01 (one cup and one saucer) | https://polyhaven.com/a/tea_set_01 |
| `things.bin`, `things.webp` | Bananas | https://polyhaven.com/a/bananas |
| `things.bin`, `things.webp` | Carved Wooden Plate | https://polyhaven.com/a/carved_wooden_plate |
| `things.bin`, `things.webp` | Modified Thermos | https://polyhaven.com/a/modified_thermos |
| `things.webp` | Gingham Check (sarong) | https://polyhaven.com/a/gingham_check |
| `things.webp` | Fabric Pattern 07 (sarong) | https://polyhaven.com/a/fabric_pattern_07 |
| `wood.webp`, `wood_n.webp` | Wood Table | https://polyhaven.com/a/wood_table |
| `fabric_n.webp` | Quatrefoil Jacquard Fabric | https://polyhaven.com/a/quatrefoil_jacquard_fabric |
| `bamboo.webp` | Bamboo Veneer | https://polyhaven.com/a/bamboo_veneer |
| `floor.webp` | Bamboo Wall | https://polyhaven.com/a/bamboo_wall |
| `tiles/back.webp` (in `games/mahjong/`) | Bamboo Veneer, the grain on the back of the tiles | https://polyhaven.com/a/bamboo_veneer |
| `roof.webp` | Rusty Corrugated Iron | https://polyhaven.com/a/rusty_corrugated_iron |

## Made for this game

Poly Haven has nothing that fits here.

- `tiles/faces.webp` and `tiles/faces-plain.webp`: the 42 tile faces, with and without a small number in the corner. Own code draws the characters as brush strokes, and also the dots, the bamboo, the rooster, and the flowers. A filter then carves the paint into the bone. The numbers and letters use the macOS font Superclarendon. See `faces.js` for the order.
- Sky, volcano, rice terraces, village, palms, chicken, kentongan, kerupuk tin, mosquito coil, stools, sandals, and the batik (mega mendung) on the cloth: shapes and shaders in `scene.js`. They use the render toolkit of Golf Rusuh (`games/golf/render/`).
- All sounds: `audio.js`.
- `covers/mahjong-kampung.webp`: a screenshot of the game.

Three.js comes from `games/golf/vendor/` (MIT).
