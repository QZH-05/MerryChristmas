# Merry Christmas Interactive Web Scenes

A pure static multi-style Christmas interactive experience built with Three.js, Blender `.glb`, HTML5 Canvas, Web Audio felt-piano carols, and local MediaPipe Hand Gesture Recognition (runs 100% in the browser — webcam video never leaves your device).

## Pages
- `index.html` — **Main 3D Interactive Scene**: Blender-exported 3D `.glb` Christmas Tree + Three.js Bloom + dynamic snow + real-time camera hand gesture interaction.
- `ascii.html` — Real-time ASCII Art Christmas Tree with scanline intro animation.
- `papercraft.html` — Three.js interactive pop-up book Papercraft diorama.

## Visitor Controls (`index.html`)
- **Mouse / Touch**: Drag to orbit around the tree, scroll to zoom in/out
- **Camera Hand Gestures** (click `✋ 隔空手势` -> `📷 开启摄像头`):
  - **Open Palm** — Explode & shimmer ornaments
  - **Closed Fist** — Gather back to tree
  - **Victory (V)** — Cycle festive color themes
  - **Pointing Up** — Focus on star topper
  - **CW Index Circle** — Wrap golden spiral light strip top-to-bottom (repeat to retract)
  - **Single-Hand C-Heart** — Toggle floating 3D crystal hearts around the tree
- **Keyboard Shortcuts**: `[R]` Replay Entrance Animation · `[Space]` Toggle Orbit · `[B]` Toggle Bloom · `[L]` Toggle Lights · `[M]` Toggle Music · `[G]` Toggle Gesture Guide · `[H]` Toggle HUD
