# Refinement options

Status: options 1-11 are implemented. Option 12 was declined.

## Added to the app

| # | Option | Where |
| --- | --- | --- |
| 1 | Cinema Ultra (film overlay for the 3D view) | `labs/cinema-ultra.css`, linked from `index.html` |
| 2 | Voice guidance (opt-in topbar toggle) | `labs/voice-guidance.js` + `data-action="voice-toggle"` |
| 3 | Haptic cues (crash / accept / pass / cancel) | `labs/haptics.js` |
| 4 | Wake lock during an active run | `labs/wake-lock.js` |
| 5 | CC0 GLB vehicle models | `assets/models/`, baked by `tools/glb_to_mesh.py` |
| 6 | Texture maps (real photo asphalt) | `assets/js/textures.js`, `assets/textures/` |
| 7 | Bay radar + ward bed map | Hospital Ops |
| 8 | Handshake histogram + per-hospital breakdown | Impact & evidence |
| 9 | Install prompt + offline banner | Topbar / shell |
| 10 | High-contrast and forced-colors support | `assets/styles.css` |
| 11 | Medical-card QR scan in the bystander wizard | Live demo wizard |

## Declined

| # | Option |
| --- | --- |
| 12 | Pitch deck PDF + demo recording checklist |

## Notes

The JS options are additive and guarded: if a lab file is removed from
`index.html`, the app still runs (the voice button reports that voice guidance
is unavailable, haptics and wake lock simply do not initialize).
