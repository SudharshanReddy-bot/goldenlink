# 3D models

CC0 assets from Kenney's Car Kit (<https://kenney.nl/assets/car-kit>), mirrored
in <https://github.com/shorepine/kenney>:

- `ambulance.glb`
- `sedan.glb`
- `suv.glb`

They are low-poly, stylised game models (not photoreal) and use a texture
atlas for their colours. The current Setu renderer is a hand-written Canvas 2D
pipeline, so it does not load GLB directly - these are kept for a Three.js /
GLTFLoader integration or an offline conversion step.

For realistic models, use a CC0/CC-BY source such as Sketchfab (filtered to
CC0), Poly Haven or Quaternius, and keep the license file with the asset.
