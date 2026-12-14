# Merry Christmas Interactive Web Scenes

A pure static multi-style Christmas interactive experience built with Three.js, Blender `.glb`, HTML5 Canvas, Web Audio felt-piano carols, and local MediaPipe Hand Gesture Recognition (runs 100% in the browser — webcam video never leaves your device).

## Visitor Pages
- `index.html` — **Main 3D Interactive Scene**: Blender-exported 3D `.glb` Christmas Tree + Three.js Bloom + dynamic snow + popup camera toggle & clickable Hand Gesture Guide cards.
- `ascii.html` — Real-time ASCII Art Christmas Tree with scanline intro animation.
- `papercraft.html` — Three.js interactive pop-up book Papercraft diorama.

## Dedicated Admin Testing & Authoring Page
- `admin.html` — **Private Admin Studio** (intentionally not linked from public visitor pages): includes 21-landmark camera visualizer canvas, live recognition telemetry, `[1-9]`/`[0]` simulation buttons & keyboard shortcuts, parameter tuning sliders, and `[V]` gesture-to-JSON recording/import/export/playback tools (`?still`, `?intro=`, `?angle=`, `?play=strip`, `?play=heart`).

## Visitor Controls (`index.html`)
- **Mouse / Touch**: Drag to orbit around the tree, scroll to zoom in/out
- **Hand Gesture Guide** (click `✋ 隔空手势` — click any guide card directly OR open camera to trigger with real hand gestures):
  - **Open Palm** — Explode & shimmer ornaments
  - **Closed Fist** — Gather back to tree
  - **Victory (V)** — Cycle festive color themes
  - **Pointing Up** — Focus on star topper
  - **CW Index Circle** — Wrap golden spiral light strip top-to-bottom (repeat to retract)
  - **Single-Hand C-Heart** — Toggle floating 3D crystal hearts around the tree
- **Keyboard Shortcuts**: `[R]` Replay Entrance Animation · `[Space]` Toggle Orbit · `[B]` Toggle Bloom · `[L]` Toggle Lights · `[M]` Toggle Music · `[G]` Toggle Gesture Popover · `[H]` Toggle HUD
