# Bedside: 3D files

The soft rounded loaf: a fabric-wrapped body on an oak base, 340 × 180 × 170 mm overall.

| File | What it is |
| --- | --- |
| `bedside.glb` | The coloured model with the phone, buds case and ring in place. Opens in Blender, Windows 3D Viewer or any glTF viewer. |
| `bedside_quarter_scale.stl` | A solid desk model at 25% (85 × 45 × 43 mm). Prints in one piece; the curve where the body meets the base is the only overhang. |
| `body_shell.stl` | Full-size body shell, 3 mm walls, with the openings for the 7-inch screen, the small clock, the fingerprint and talk buttons, the lid, the light bar, the snooze bar and the Stop button. 340 × 180 × 142 mm, so it needs a bed of 350 mm or more, or cutting in half in the slicer. |
| `lid.stl` | The lid over the phone bay, 289 × 91 × 3 mm. |
| `base.stl` | The base, with the drawer opening and a hole for the USB-C power lead. |
| `drawer.stl` | The drawer for the sleep mask and the emergency key. |
| `snooze_bar.stl` | The snooze bar on top, 150 × 12 mm, standing about 3 mm proud with 2 mm of travel. |
| `stop_button.stl` | The round Stop button beside it, 17 mm across. |
| `make_model.py` | Rebuilds every file. Sizes are in millimetres near the top. Needs Python with `manifold3d` and `trimesh`. |

This is a concept model. The outside shape and the layout are set; the screen mounts, boards and wiring inside are not modelled yet.
