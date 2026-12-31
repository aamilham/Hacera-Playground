# Lewat Tengah Malam assets

Buildings, trees, signs, barriers, and the car interior (except the steering wheel) are procedural. The code in `scene.js` builds them at load time.
The text on trucks, the direction signs, the instruments, and the center display are drawn on canvases.

## Sound

There are no sound files. `sound.js` synthesizes the engine, wind, tires, rain, wipers, and traffic. The radio plays the original songs in `songs.js` with the instruments of Golf Rusuh (`games/golf/audio.js`).
Music files that a player selects stay on the device.

## Library

The game uses the Three.js copy of Golf Rusuh (`games/golf/vendor/`), and its shader, geometry, and post-processing modules (`games/golf/render/gl.js`, `geo.js`, `post.js`). See `games/golf/ASSETS.md` for the source and the license.

`vendor/GLTFLoader.min.js` is `examples/jsm/loaders/GLTFLoader.js` of Three.js 0.188.0 (MIT, `games/golf/vendor/LICENSE-three.txt`). I bundled and minified it with esbuild, and pointed its import at the copy above.

## Models

Source: the free library of Mint. License: CC0 1.0, as stated on each model page and on https://mint.gg/free-3d-models (read on 2026-12-31). Mint generates these models with AI. The GLB files have no license field, so this table is the record.
I reduced each model to about 6,500 triangles and 1024 px WebP textures with glTF-Transform (`optimize --compress quantize --simplify-ratio 0.33 --texture-compress webp --texture-size 1024`). The motorcycle is close to the camera, so it keeps 16,000 triangles (`--simplify-ratio 0.8`). The game changes the paint color and lights the rear lamps in the shader.
Do not add models that show a brand logo or copy a recognizable car. The license does not cover trademarks.

| File | Asset | Source URL | Size |
| --- | --- | --- | --- |
| `models/mpv.glb` | Minivan | https://mint.gg/free-3d-models/minivan | 377 KB |
| `models/sedan.glb` | White Car | https://mint.gg/free-3d-models/white-car | 330 KB |
| `models/hatch.glb` | Blue Hatchback Car | https://mint.gg/free-3d-models/blue-hatchback-car | 318 KB |
| `models/angkot.glb` | Indonesian Angkot Minivan | https://mint.gg/free-3d-models/indonesian-angkot-minivan | 378 KB |
| `models/truk.glb` | White Box Truck | https://mint.gg/free-3d-models/white-box-truck | 348 KB |
| `models/bus.glb` | Coach Tour Bus | https://mint.gg/free-3d-models/coach-tour-bus | 245 KB |
| `models/setir.glb` | Car Steering Wheel | https://mint.gg/free-3d-models/car-steering-wheel | 226 KB |
| `models/motor.glb` | Blue Street Motorbike | https://mint.gg/free-3d-models/blue-street-motorbike | 619 KB |

## Textures

Source: Poly Haven. License: CC0 1.0 (https://polyhaven.com/license). I changed the size and converted the files to WebP.
Suffix `_c`: color, `_n`: normal (OpenGL).

| Files | Asset | Source URL | Size |
| --- | --- | --- | --- |
| `textures/aspal_*` | Asphalt 04 | https://polyhaven.com/a/asphalt_04 | 357 KB |
| `textures/beton_*` | Concrete Wall 006 | https://polyhaven.com/a/concrete_wall_006 | 125 KB |
| `textures/kulit_n` | Brown Leather | https://polyhaven.com/a/brown_leather | 32 KB |
