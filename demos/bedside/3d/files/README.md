# Bedside: 3D files

The oval: a fabric-wrapped body on an oak plinth, 320 × 170 × 232 mm overall. One smoked-glass oval window holds the red LED clock above the 7-inch screen; the top lifts off as the lid over the phone.

| File | What it is |
| --- | --- |
| `bedside.glb` | The coloured model with the phone, buds case and ring in place. Opens in Blender, Windows 3D Viewer or any glTF viewer. |
| `bedside_quarter_scale.stl` | A solid desk model at 25% (80 × 43 × 59 mm). Prints in one piece; the curve where the oval meets the plinth is the only overhang. |
| `body_shell.stl` | Full-size body shell, 3 mm walls, with the recess for the glass oval, the openings for the 7-inch screen and the LED clock, the lid opening, the sunrise ring, the groove for the reading light and the holes for the snooze bar and Stop button. 320 × 170 × 190 mm, so it needs a bed of 330 mm or more, or cutting in half in the slicer. |
| `lid.stl` | The lid: the top of the oval, a 4 mm curved shell, 215 × 108 mm. |
| `base.stl` | The oak plinth, 280 × 170 × 42 mm, with the drawer opening, the fingerprint and talk button holes and a hole for the USB-C power lead. |
| `drawer.stl` | The drawer for the buds case, the ring charger, the sleep mask and the emergency key. |
| (not printed) | The reading light is a bought gooseneck (10 mm thick, 434 mm long, plus a 22 mm shade) with a red LED at a shielded tip. It lies in the groove round the front-top edge, from its pivot low on the right side, over the top, to its head low on the left. Pulled out, it reaches about 35 to 40 cm from the box. The groove has a 2 mm floor, so the shell stays closed. The sunrise ring is a 5 mm opal diffuser round the glass with warm LEDs behind it. |
| `snooze_bar.stl` | The snooze bar on top, 150 × 14 mm, curved to follow the top and standing 3 mm proud. |
| `stop_button.stl` | The round Stop button beside it, 17 mm across. |
| `make_model.py` | Rebuilds every file. Sizes are in millimetres near the top. Needs Python with `manifold3d` and `trimesh`. |

This is a concept model. The outside shape and the layout are set; the screen mounts, boards and wiring inside are not modelled yet.
