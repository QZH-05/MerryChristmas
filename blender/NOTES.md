# Reference Analysis & Blender Reconstruction Notes

## 1. Route Choice (`image-to-blender`)
- **Chosen Route**: **Route A — Procedural `bpy` reconstruction**
- **Why**: Hero 3D Christmas tree scene made of structured repeated conifer boughs, fairy light bulbs, glossy baubles, sculpted tree-top star, wrapped gift boxes with bows, snowman, and snow mound. Parametric `bmesh` Python scripts keep geometry clean, lightweight for glTF/Three.js (`blender-to-web`), and easy to iterate.

## 2. Reference Measurement (`image_check.py -- analyze`)
- **`reference_ascii.png`** (`1024x640`, aspect `1.6`):
  - `mean_luminance`: `0.058`, `p5_p50_p95`: `[0.0, 0.007, 0.291]`
  - Dark starry indigo-black backdrop (`#010101` / `#080a0c`), green canopy accents (`#2b3428`, `#536551`, `#99c48e`), golden warm lights & star, crimson/gold/rose gift boxes, white snowman on right.
- **`reference_papercraft.png`** (`1024x951`, aspect `1.077`):
  - `mean_luminance`: `0.23`, `p5_p50_p95`: `[0.023, 0.056, 0.747]`
  - Palette: deep midnight `#020a23` (`0.523`), crisp snow `#aabcd3` (`0.175`), moonlight blue `#6184c4` (`0.086`), spruce `#123e44` (`0.081`), shadow indigo `#010944` (`0.072`), gift/trunk warm accent `#634a4d` (`0.063`).

## 3. Unified World Scale & Elements (`1 ASCII unit = 1.0 m`)
Matching proportions across the ASCII and Papercraft Christmas trees:
- **Hero Tree (`Tree`)**: 5 layered branch tiers (`z = 0.44..3.18 m`, outer radii `[1.32, 1.10, 0.87, 0.64, 0.42] m`), bark trunk (`z = 0..0.52 m`, `r = 0.185 m`), ~240 layered 3D pine branch boughs + subtle frosted snow tips.
- **Tree-Top Star (`TreeStar`)**: 5-pointed beveled metallic/emissive golden star centered at `(0, 0, 3.38 m)`, `outerR = 0.30 m`, `innerR = 0.125 m`.
- **Warm Fairy Lights (`FairyBulbs`, `GarlandWire`)**: Helical wire cord + ~96 glowing warm `2700K` emissive bulbs (`Principled BSDF` emission so glTF/Three.js bloom preserves glow) + 5 practical point lights in Blender Cycles.
- **Colorful Baubles (`Baubles_*`)**: ~44 glossy metallic baubles (`r = 0.042..0.062 m`) in Ruby Red, Warm Gold, Ice Blue, and Rose Pink with gold caps.
- **Under-Tree Gifts (`Gifts`)**: Three wrapped gift boxes with overhanging lids, ribbon bands, and sculpted bows:
  - Crimson + gold ribbon: `(-1.04, -0.72, 0)`, `0.46 x 0.46 x 0.36 m`, yaw `-0.34 rad`
  - Gold + crimson ribbon: `(0.88, -0.78, 0)`, `0.42 x 0.42 x 0.32 m`, yaw `+0.44 rad`
  - Rose + cream ribbon: `(-0.28, -1.08, 0)`, `0.34 x 0.34 x 0.27 m`, yaw `-0.18 rad`
- **Snowman (`Snowman`)**: At `(1.62, +0.18, 0)`, total height `~1.15 m` (torso, head, coal eyes/buttons/smile, carrot nose, red scarf, black top hat with red ribbon).
- **Snow Mound Ground (`SnowMound`)**: Domed winter snow base `r = 2.85 m` (`height ~0.12 m` center).
- **Camera (`低角度仰拍`)**: Low hero angle looking upward cleanly (`height ~0.58 m`, `distance ~5.6 m`, `32mm` lens, framing full tree + star + foreground gifts/snowman).

## 4. Iteration Log
- **Iteration 1 (`renders/iter_01.png`, `renders/compare_01.png`)**:
  - `mean_luminance_delta: -0.077`, `bottom_left: -0.165`, `saturation_delta: -0.12`.
  - Gaps spotted: (1) Blender 5.3 `CompositorNodeGlare` defaulted to `Streaks`, creating crossbars over bulbs instead of circular bloom; (2) sky & moonlight (`#04091a` / `6600K`) rendered too grey-black compared to winter indigo night; (3) sparse bough clusters & tight vertical framing cropped bottom/top margins.
- **Iteration 2 (`renders/iter_02.png`, `renders/compare_02.png`)**:
  - Switched `CompositorNodeGlare` `Type` socket to `'Bloom'` (`Quality='High'`), raised bough rings to 10 with 5-sprig foliage fans, added jitter to bulb placement, raised world sky to `#0b1a3d` with `8400K` moonlight.
  - Result: `mean_luminance_delta` improved from `-0.077` to **`-0.036`** (within `±0.05` target), `center` delta `-0.011`, `top_left` `-0.015`, soft golden bloom halos around bulbs/star.
  - Remaining gaps: gift bow loops slightly low-profile from low angle, slight outer bough fill, no background night sky stars, and tree height slightly smaller (`~88%`) than reference frame height.
- **Iteration 3 (Final Polish)**:
  - Nudged low camera closer/lower (`(1.08, -5.35, 0.42)`, `29mm` lens) matching reference tree frame height cleanly; fuller 11-ring bough coverage + rounder gift box bows with ribbon tails + starry sky in Blender env + stronger moonlit foreground snow (`bottom_left` gap closure).
