"""
Bedside: the soft rounded loaf, modelled from convex hulls of spheres so every edge is rounded.
Units are millimetres; the GLB is written in metres for three.js.

Outputs (in ./out):
  bedside.glb                 coloured model with props, for the 3D viewer
  bedside_quarter_scale.stl   solid desk model at 25%, fits any printer
  body_shell.stl, lid.stl, base.stl, drawer.stl, snooze_bar.stl, stop_button.stl
                              full-size enclosure parts (340 x 180 x 170 mm overall)
"""
import os
import numpy as np
import trimesh
from manifold3d import Manifold, Mesh

OUT = os.path.join(os.path.dirname(__file__), "out")
os.makedirs(OUT, exist_ok=True)
SEG = 64  # sphere/cylinder smoothness

W, D, H = 340.0, 180.0, 170.0
BASE_H = 28.0
WALL = 3.0


def sphere(r, x, y, z):
    return Manifold.sphere(r, SEG).translate((x, y, z))


def cyl(h, r, x, y, z):
    return Manifold.cylinder(h, r, r, SEG).translate((x, y, z))


def body_hull(inset=0.0):
    """Front-top roll r=34, big back-top roll r=50, tight bottom r=10. inset shrinks every radius (for the hollow)."""
    pts = []
    for sx in (-1, 1):
        pts.append(sphere(34 - inset, sx * (W / 2 - 34), -(D / 2 - 34), H - 34))   # front top
        pts.append(sphere(50 - inset, sx * (W / 2 - 50), D / 2 - 50, H - 50))      # back top
        pts.append(sphere(10 - inset, sx * (W / 2 - 10), -(D / 2 - 10), BASE_H + 10))  # front bottom
        pts.append(sphere(10 - inset, sx * (W / 2 - 10), D / 2 - 10, BASE_H + 10))     # back bottom
    hull = Manifold.batch_hull(pts)
    # square off the bottom so the body sits flat on the base
    cut = Manifold.cube((W + 20, D + 20, BASE_H), True).translate((0, 0, BASE_H / 2))
    return hull - cut


def rrect_prism(w, d, h, r, x, y, z):
    """A rounded-rectangle block: w along x, d along y, h tall from z."""
    cs = [cyl(h, r, x + sx * (w / 2 - r), y + sy * (d / 2 - r), z) for sx in (-1, 1) for sy in (-1, 1)]
    return Manifold.batch_hull(cs)


def front_box(w, h, depth, x, z):
    """A box cut into the front face, w wide, h tall, centred at x, z."""
    return Manifold.cube((w, depth, h), True).translate((x, -D / 2 + depth / 2 - 1, z))


# ---- Layout (all from the design canvas) ----
SCREEN = dict(w=172, h=96, x=45, z=87)      # 7-inch glass, 1024x600 panel behind
CLOCK = dict(w=76, h=44, x=-95, z=100)    # always-on clock window
FP = dict(r=10, x=-112, z=56)              # fingerprint sensor
TALK = dict(r=8, x=-80, z=56)              # push to talk
LID = dict(w=290, d=92, x=0, y=-8, r=12)   # lid over phone bay, ring slot and buds pocket
BAY = dict(w=166, d=88, x=-58, y=-8)       # phone bay (big phones, cases)
BUDS = dict(s=68, x=65, y=-16)             # Soundcore Sleep A30 case is 65 x 65 x 30
RING = dict(r=17, x=122, y=18)             # Oura charger slot
DRAWER = dict(w=240, h=20, d=150, z=14)
SNOOZE = dict(w=150, d=12, x=-30, y=50)    # classic snooze bar on top, behind the lid
STOP = dict(r=8.5, x=95, y=50)             # round stop button beside it


def body_solid():
    return body_hull()


def body_shell():
    shell = body_hull() - body_hull(inset=WALL)
    shell -= front_box(SCREEN["w"] - 8, SCREEN["h"] - 8, 12, SCREEN["x"], SCREEN["z"])            # screen opening
    shell -= front_box(SCREEN["w"], SCREEN["h"], 2.0, SCREEN["x"], SCREEN["z"])                   # 1 mm glass recess
    shell -= front_box(CLOCK["w"], CLOCK["h"], 12, CLOCK["x"], CLOCK["z"])                        # clock window
    for b in (FP, TALK):
        shell -= Manifold.cylinder(12, b["r"], b["r"], SEG).rotate((90, 0, 0)).translate((b["x"], -D / 2 + 10, b["z"]))
    shell -= rrect_prism(LID["w"], LID["d"], 12, LID["r"], LID["x"], LID["y"], H - 8)              # lid opening
    shell -= Manifold.cube((232, 8, 10), True).translate((0, 65, H - 6))                          # light bar slot
    shell -= rrect_prism(SNOOZE["w"] + 1, SNOOZE["d"] + 1, 16, 5, SNOOZE["x"], SNOOZE["y"], H - 16)  # snooze bar slot
    shell -= cyl(16, STOP["r"] + 0.5, STOP["x"], STOP["y"], H - 16)                                # stop button hole
    return shell


def snooze_bar():
    """A rounded bar that stands about 3 mm proud of the top and travels down 2 mm."""
    w, d, x, y = SNOOZE["w"], SNOOZE["d"], SNOOZE["x"], SNOOZE["y"]
    pts = [sphere(4, x + sx * (w / 2 - 4), y + sy * (d / 2 - 4), z) for sx in (-1, 1) for sy in (-1, 1) for z in (H - 6, H - 1.5)]
    return Manifold.batch_hull(pts)


def stop_button():
    """A round button with a softened top."""
    r, x, y = STOP["r"], STOP["x"], STOP["y"]
    return Manifold.batch_hull([cyl(6.5, r, x, y, H - 6), cyl(1.5, r - 1.5, x, y, H + 0.5)])


def lid():
    return rrect_prism(LID["w"] - 1, LID["d"] - 1, 3.0, LID["r"], LID["x"], LID["y"], H - 3.0)


def base():
    b = rrect_prism(W, D, BASE_H, 10, 0, 0, 0)
    b -= Manifold.cube((DRAWER["w"] + 2, DRAWER["d"] + 2, DRAWER["h"] + 2), True).translate((0, -D / 2 + DRAWER["d"] / 2, DRAWER["z"]))
    b -= Manifold.cylinder(30, 5, 5, SEG).rotate((90, 0, 0)).translate((130, D / 2 + 5, 14))   # USB-C power in
    return b


def drawer(pull=0.0):
    w, h, d = DRAWER["w"], DRAWER["h"], DRAWER["d"]
    tray = Manifold.cube((w, d, h), True) - Manifold.cube((w - 4, d - 4, h), True).translate((0, 0, 2))
    front = Manifold.cube((w + 6, 3, h + 2), True).translate((0, -d / 2 - 1.5, 0))
    groove = Manifold.cube((60, 4, 3), True).translate((0, -d / 2 - 3, 4))
    return (tray + front - groove).translate((0, -D / 2 + d / 2 - pull, DRAWER["z"]))


def to_trimesh(m: Manifold) -> trimesh.Trimesh:
    mesh = m.to_mesh()
    v = np.asarray(mesh.vert_properties)[:, :3]
    f = np.asarray(mesh.tri_verts)
    t = trimesh.Trimesh(vertices=v, faces=f, process=True)
    return t


def save_stl(m: Manifold, name: str, scale=1.0):
    t = to_trimesh(m)
    if scale != 1.0:
        t.apply_scale(scale)
    t.export(os.path.join(OUT, name))
    print(f"{name}: {len(t.faces)} faces, watertight={t.is_watertight}, size={np.round(t.extents, 1)} mm")


# ---- Printable parts ----
save_stl(body_shell(), "body_shell.stl")
save_stl(lid(), "lid.stl")
save_stl(base(), "base.stl")
save_stl(drawer(), "drawer.stl")
save_stl(snooze_bar(), "snooze_bar.stl")
save_stl(stop_button(), "stop_button.stl")
desk = body_solid() + rrect_prism(W, D, BASE_H, 10, 0, 0, 0) + snooze_bar() + stop_button()
desk -= front_box(SCREEN["w"], SCREEN["h"], 1.5, SCREEN["x"], SCREEN["z"])  # shallow marks so the faces read at small size
desk -= front_box(CLOCK["w"], CLOCK["h"], 1.5, CLOCK["x"], CLOCK["z"])
desk -= Manifold.cube((DRAWER["w"] + 6, 1.0, DRAWER["h"] + 2), True).translate((0, -D / 2 + 0.4, DRAWER["z"]))
save_stl(desk, "bedside_quarter_scale.stl", scale=0.25)


# ---- The coloured model for the viewer ----
def part(m: Manifold, name: str, color) -> trimesh.Trimesh:
    t = to_trimesh(m)
    t.apply_scale(0.001)          # mm -> m
    t.apply_transform(trimesh.transformations.rotation_matrix(-np.pi / 2, [1, 0, 0]))  # z-up -> y-up
    mat = trimesh.visual.material.PBRMaterial(name=name, baseColorFactor=[c / 255 for c in color],
                                              metallicFactor=0.0, roughnessFactor=0.85)
    t.visual = trimesh.visual.TextureVisuals(material=mat)
    t.metadata["name"] = name
    return t


scene = trimesh.Scene()
outer = body_hull()
outer -= front_box(SCREEN["w"], SCREEN["h"], 2.0, SCREEN["x"], SCREEN["z"])
outer -= front_box(CLOCK["w"], CLOCK["h"], 1.0, CLOCK["x"], CLOCK["z"])
outer -= rrect_prism(LID["w"], LID["d"], 40, LID["r"], LID["x"], LID["y"], H - 30)   # the well under the lid
for b in (FP, TALK):
    outer -= Manifold.cylinder(6, b["r"] + 1.5, b["r"] + 1.5, SEG).rotate((90, 0, 0)).translate((b["x"], -D / 2 + 2, b["z"]))
outer -= rrect_prism(SNOOZE["w"] + 2, SNOOZE["d"] + 2, 12, 5, SNOOZE["x"], SNOOZE["y"], H - 9)   # snooze bar well
outer -= cyl(12, STOP["r"] + 1.2, STOP["x"], STOP["y"], H - 9)                                   # stop button well
well_floor = rrect_prism(LID["w"] - 2, LID["d"] - 2, 2, LID["r"], LID["x"], LID["y"], H - 30)
dividers = (Manifold.cube((3, LID["d"] - 4, 26), True).translate((BAY["x"] + BAY["w"] / 2 + 4, LID["y"], H - 16)))
ring_slot = cyl(26, RING["r"] + 3, RING["x"], RING["y"], H - 30) - cyl(26, RING["r"], RING["x"], RING["y"], H - 28)

parts = {
    "body": (outer, (58, 53, 50, 255)),
    "base": (base(), (185, 138, 94, 255)),
    "drawer": (drawer(), (172, 126, 84, 255)),
    "well": (well_floor + dividers + ring_slot, (30, 27, 25, 255)),
    "lid": (lid(), (70, 64, 60, 255)),
    "screen": (front_box(SCREEN["w"], SCREEN["h"], 1.6, SCREEN["x"], SCREEN["z"]).translate((0, 0.5, 0)), (10, 9, 9, 255)),
    "clock": (front_box(CLOCK["w"], CLOCK["h"], 0.8, CLOCK["x"], CLOCK["z"]).translate((0, 0.4, 0)), (11, 9, 8, 255)),
    "fingerprint": (Manifold.cylinder(4, FP["r"], FP["r"], SEG).rotate((90, 0, 0)).translate((FP["x"], -D / 2 + 3, FP["z"])), (26, 23, 21, 255)),
    "talk": (Manifold.cylinder(4, TALK["r"], TALK["r"], SEG).rotate((90, 0, 0)).translate((TALK["x"], -D / 2 + 3, TALK["z"])), (26, 23, 21, 255)),
    "snooze": (snooze_bar(), (190, 142, 96, 255)),
    "stop": (stop_button(), (196, 69, 47, 255)),
    "lightbar": (Manifold.batch_hull([sphere(4, -112, 65, H - 6.5), sphere(4, 112, 65, H - 6.5)]), (242, 166, 90, 255)),
    # props, shown when the lid is open
    "phone": (rrect_prism(158, 74, 9, 10, BAY["x"], BAY["y"], H - 28), (24, 24, 26, 255)),
    "buds": (rrect_prism(65, 65, 26, 20, BUDS["x"], BUDS["y"], H - 28), (238, 234, 228, 255)),
    "ring": (Manifold.cylinder(9, 12, 12, SEG).translate((RING["x"], RING["y"], H - 22)) - Manifold.cylinder(9, 9.5, 9.5, SEG).translate((RING["x"], RING["y"], H - 22)), (201, 194, 186, 255)),
}
for name, (m, c) in parts.items():
    scene.add_geometry(part(m, name, c), node_name=name, geom_name=name)
scene.export(os.path.join(OUT, "bedside.glb"))
print("bedside.glb written,", sum(len(g.faces) for g in scene.geometry.values()), "faces")
