"""
Bedside: the oval. Seen from the front the body is a soft oval (a superellipse), with every edge rounded front and back.
One smoked-glass oval window holds the red LED clock on top and the 7-inch screen below it, and a ring of warm light
round the window is the sunrise. The top lifts as a lid over the phone; the snooze bar and Stop button sit on the top in
front of it, curved to follow the surface. A red gooseneck reading light lies in a groove along the top-back curve and
lifts out from a pivot at the back right. It stands on an oak plinth with a drawer for the buds, the ring charger, a
sleep mask and the emergency key.

Units are millimetres; the GLB is written in metres for three.js.

Outputs (in ./out):
  bedside.glb                 coloured model with props, for the 3D viewer
  bedside_quarter_scale.stl   solid desk model at 25%, fits any printer
  body_shell.stl, lid.stl, base.stl, drawer.stl, snooze_bar.stl, stop_button.stl
                              full-size enclosure parts (320 x 170 x 232 mm overall)
"""
import math
import os
import numpy as np
import trimesh
from manifold3d import CrossSection, Manifold

OUT = os.path.join(os.path.dirname(__file__), "out")
os.makedirs(OUT, exist_ok=True)
SEG = 64  # cylinder smoothness

# ---- The oval ----
A, C = 160.0, 110.0          # half width and half height of the front oval
N_EXP = 2.5                   # superellipse power: 2 is an ellipse, higher is boxier
R = 30.0                      # rounding of the front and back edges
FRONT = -64.0                 # the front face stands upright, so the screens face you
D_TOP, D_BOT = 128.0, 86.0    # depth: at the top just enough for an iPhone Pro Max lying flat, slim at the bottom
TAPER_Z = 170.0               # the back slopes out from the bottom up to this height, then runs straight up
D = D_TOP
FY = FRONT + R                # where the front edge's rounding is centred


def back_plane(z):
    """The back face at height z: it leans out as it rises, so the box is slim at the bottom and the top fits the phone."""
    u = min(1.0, max(0.0, (z - 42.0) / (TAPER_Z - 42.0)))
    return FRONT + D_BOT + (D_TOP - D_BOT) * u

BASE_H = 42.0                 # oak plinth
ZC = BASE_H + 80.0            # centre of the oval (its lower part sits down into the plinth's line)
W, H = 2 * A, ZC + C          # 320 wide, 232 tall overall
WALL = 3.0


def se(t, a, c, n=N_EXP):
    """A point on a superellipse with half-axes a, c, at parameter angle t."""
    ct, st = math.cos(t), math.sin(t)
    return a * math.copysign(abs(ct) ** (2 / n), ct), c * math.copysign(abs(st) ** (2 / n), st)


def sphere_pts(r, cx, cy, cz, nu=40, nv=20):
    pts = []
    for i in range(nu):
        u = 2 * math.pi * i / nu
        for j in range(1, nv):
            v = math.pi * j / nv
            pts.append((cx + r * math.sin(v) * math.cos(u), cy + r * math.sin(v) * math.sin(u), cz + r * math.cos(v)))
    pts += [(cx, cy, cz + r), (cx, cy, cz - r)]
    return pts


def body_hull(inset=0.0, k=180):
    """The oval body: spheres of radius R run round a smaller oval at the front and at the back, and the hull wraps them.
    inset shrinks the spheres (for the hollow inside, or grows them when negative). The bottom is cut flat to sit on the plinth."""
    r = R - inset
    pts = []
    for i in range(k):
        x, z = se(2 * math.pi * i / k, A - R, C - R)
        for y in (FY, back_plane(ZC + z) - R):
            pts += sphere_pts(r, x, y, ZC + z)
    hull = Manifold.hull_points(np.array(pts))
    cut = Manifold.cube((W + 60, D + 60, BASE_H), True).translate((0, 0, BASE_H / 2))
    return hull - cut


def cyl(h, r, x, y, z):
    return Manifold.cylinder(h, r, r, SEG).translate((x, y, z))


def rrect_prism(w, d, h, r, x, y, z):
    """A rounded-rectangle block: w along x, d along y, h tall from z."""
    cs = [cyl(h, r, x + sx * (w / 2 - r), y + sy * (d / 2 - r), z) for sx in (-1, 1) for sy in (-1, 1)]
    return Manifold.batch_hull(cs)


def oval_prism(a, c, depth, x, z, k=120):
    """An oval (same superellipse family) set into the front face: half-axes a, c, depth deep, centred at x, z."""
    cs = CrossSection([[se(2 * math.pi * i / k, a, c) for i in range(k)]])
    return Manifold.extrude(cs, depth).rotate((90, 0, 0)).translate((x, FRONT + depth - 1, z))


def front_box(w, h, depth, x, z):
    """A box cut into the front face, w wide, h tall, centred at x, z."""
    return Manifold.cube((w, depth, h), True).translate((x, FRONT + depth / 2 - 1, z))


# ---- Layout ----
WIN = dict(a=108, c=70, x=0, z=ZC + 1)                       # the smoked-glass oval window
SUN = dict(a_in=111, c_in=73, a_out=116, c_out=78)            # the sunrise ring round it: a 5 mm diffuser in the fabric
SCREEN = dict(w=154, h=86, x=0, z=ZC - 10)                   # 7-inch touch screen, 1024x600, the lower and larger display
CLOCK = dict(w=80, h=30, x=0, z=ZC + 52)                     # red LED clock above it
LID_Z, LID_Y = 212.0, (-31.0, 90.0)                          # the top lifts above this height, between these front and back lines
BAY = dict(w=174, d=88, x=0, y=15)                           # phone bay under the lid (big phones, cases)
ARM = dict(phi=65.0, z_end=-32.0, r=5.0, groove=6.2, head=26.0)  # gooseneck: in a groove along the front-top edge, pivot low on the right side,
                                                              # round the top to its head low on the left; phi = how far round towards the front
SNOOZE = dict(w=150, d=14, x=-18, y=-41)                     # snooze bar on the top, in front of the lid
STOP = dict(r=8.5, x=78, y=-41)                              # Stop button beside it
BASE = dict(w=280, d=98, r=40, y=-15)                        # soft-cornered oak plinth, a little deeper than the body's foot so it can't tip back
DRAWER = dict(w=176, h=32, d=90, z=21)                       # buds case and ring charger on their USB-C cables, sleep mask, emergency key
FP = dict(r=7, x=-105, z=21)                                 # fingerprint sensor, in the oak at the front left
TALK = dict(r=6, x=105, z=21)                                # push to talk, front right
BUDS = dict(s=65, x=-48, y=FRONT + 36.5)                      # Soundcore Sleep A30 case, 65 x 65 x 30
RING = dict(r=17, x=8, y=FRONT + 24)                       # ring charger


def base_front_y(x):
    """Where the plinth's front surface is at x: flat in the middle, round at the corners."""
    flat = BASE["w"] / 2 - BASE["r"]
    if abs(x) <= flat:
        return BASE["y"] - BASE["d"] / 2
    return BASE["y"] - BASE["d"] / 2 + BASE["r"] - math.sqrt(BASE["r"] ** 2 - (abs(x) - flat) ** 2)


def top_z(x, y, k=2000):
    """Height of the outer surface at (x, y), from the same spheres the hull is built from."""
    best = -1e9
    for i in range(k):
        xs, zs = se(2 * math.pi * i / k, A - R, C - R)
        dy = max(0.0, FY - y, y - (back_plane(ZC + zs) - R))
        q = R * R - (x - xs) ** 2 - dy * dy
        if q > 0:
            best = max(best, ZC + zs + math.sqrt(q))
    return best


def _edge(sink_at, k=6000):
    """Centre line of the stowed gooseneck: round the front-top edge of the oval, `sink_at(s)` mm under the surface at
    distance s from the pivot. Runs from the right side, over the top, to the left side, ARM['z_end'] mm from the middle."""
    phi = math.radians(ARM["phi"])
    ts = np.linspace(-0.7, math.pi + 0.7, k)
    c = np.array([se(t, A - R, C - R) for t in ts])
    tg = np.gradient(c, axis=0)
    n = np.stack([tg[:, 1], -tg[:, 0]], 1); n /= np.linalg.norm(n, axis=1)[:, None]
    def at(sink):
        off = (R - sink) * math.cos(phi)
        xz = c + off * n[:, :]
        y = FY - (R - sink) * math.sin(phi)
        return xz, y
    xz4, _ = at(4.0)
    keep = xz4[:, 1] >= ARM["z_end"]
    c, n, xz4 = c[keep], n[keep], xz4[keep]
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(xz4, axis=0), axis=1))])
    pts = []
    for i in range(len(c)):
        sk = sink_at(s[i], s[-1])
        off = (R - sk) * math.cos(phi)
        pts.append((c[i][0] + off * n[i][0], FY - (R - sk) * math.sin(phi), ZC + c[i][1] + off * n[i][1]))
    return np.array(pts), s, n


def _sink(s, total):
    """Half a millimetre proud of the surface; the flat head's window ends up flush."""
    return 4.5


def arm_path(n=41):
    """The stowed tube's centre line, n points evenly spaced from the pivot to the head, plus the head's direction."""
    pts, s, _ = _edge(_sink)
    end = s[-1] - ARM["head"]
    want = np.linspace(0, end, n)
    out = np.stack([np.interp(want, s, pts[:, i]) for i in range(3)], 1)
    tip_dir = out[-1] - out[-2]
    return [tuple(p) for p in out], tip_dir / np.linalg.norm(tip_dir)


def head_normal():
    """The way the stowed head's window faces: straight out of the groove, which on the front edge is mostly forward."""
    pts, s, n = _edge(_sink)
    phi = math.radians(ARM["phi"])
    end = s[-1] - ARM["head"]
    i = int(np.searchsorted(s, end))
    return np.array([math.cos(phi) * n[i][0], -math.sin(phi), math.cos(phi) * n[i][1]])


def pivot_frame():
    """The pivot: where the tube leaves the surface on the right side, with the surface normal there."""
    pts, s, n = _edge(_sink)
    phi = math.radians(ARM["phi"])
    nrm = np.array([math.cos(phi) * n[0][0], -math.sin(phi), math.cos(phi) * n[0][1]])
    surf = np.array(pts[0]) + 4.0 * nrm
    return surf, nrm


def along(m, origin, axis):
    """Turn a part built along +z so it runs along `axis`, and move it to `origin`."""
    z = np.asarray(axis, float); z /= np.linalg.norm(z)
    x = np.cross([0, 1, 0] if abs(z[1]) < .9 else [1, 0, 0], z); x /= np.linalg.norm(x)
    y = np.cross(z, x)
    M = np.column_stack([x, y, z, origin])
    return m.transform(M)


def arm_groove(grow=0.0):
    pts, tip_dir = arm_path()
    r = ARM["groove"] + grow
    segs = [Manifold.batch_hull([Manifold.sphere(r, 24).translate(a), Manifold.sphere(r, 24).translate(b)]) for a, b in zip(pts, pts[1:])]
    tip = np.array(pts[-1])
    pocket = Manifold.batch_hull([Manifold.sphere(7.6 + grow, 32).translate(tuple(tip)),
                                  Manifold.sphere(7.6 + grow, 32).translate(tuple(tip + tip_dir * ARM["head"]))])   # the flat head at the tip
    surf, nrm = pivot_frame()
    pivot = along(Manifold.cylinder(14, 8.6 + grow, 8.6 + grow, 48), surf - nrm * 10, nrm)                         # the swivel boss
    return Manifold.batch_boolean(segs + [pocket, pivot], __import__('manifold3d').OpType.Add)


def pivot_boss():
    surf, nrm = pivot_frame()
    return along(Manifold.cylinder(4.0, 8.2, 8.2, 48), surf - nrm * 3.0, nrm)


def lid_region():
    return Manifold.cube((W + 60, LID_Y[1] - LID_Y[0], 120), False).translate((-(W + 60) / 2, LID_Y[0], LID_Z))


def surface_piece(foot, proud, sink):
    """A part that follows the curved top: the footprint prism, from `sink` mm under the surface to `proud` mm above it."""
    return (body_hull(inset=-proud) ^ foot) - body_hull(inset=sink)


def snooze_foot(grow=0.0):
    return rrect_prism(SNOOZE["w"] + grow, SNOOZE["d"] + grow, 300, 6, SNOOZE["x"], SNOOZE["y"], 0)


def stop_foot(grow=0.0):
    return cyl(300, STOP["r"] + grow, STOP["x"], STOP["y"], 0)


def snooze_bar():
    return surface_piece(snooze_foot(), 3.0, 1.5)


def stop_button():
    return surface_piece(stop_foot(), 3.5, 1.5)


def top_slots(outer):
    """Slots in the top for the snooze bar and Stop button, 5 mm deep."""
    shell = outer - body_hull(inset=5.0)
    return (shell ^ snooze_foot(1.5)) + (shell ^ stop_foot(1.0))


def lid():
    region = lid_region()
    return (body_hull() ^ region) - (body_hull(inset=4.0) ^ region)


def base():
    b = rrect_prism(BASE["w"], BASE["d"], BASE_H, BASE["r"], 0, BASE["y"], 0)
    b -= Manifold.cube((DRAWER["w"] + 2, DRAWER["d"] + 2, DRAWER["h"] + 2), True).translate((0, BASE["y"] - BASE["d"] / 2 + DRAWER["d"] / 2, DRAWER["z"]))
    b -= Manifold.cylinder(30, 5, 5, SEG).rotate((90, 0, 0)).translate((100, BASE["y"] + BASE["d"] / 2 + 5, 14))   # the one USB-C power input
    for k in (FP, TALK):
        b -= Manifold.cylinder(10, k["r"] + 0.5, k["r"] + 0.5, SEG).rotate((90, 0, 0)).translate((k["x"], base_front_y(k["x"]) + 9, k["z"]))
    return b


def drawer_cables():
    """The drawer's two USB-C cables, from its back wall to the buds case and the ring charger."""
    floor = DRAWER["z"] - DRAWER["h"] / 2 + 2
    back = BASE["y"] - BASE["d"] / 2 + DRAWER["d"] - 2
    out = []
    for x, y0 in ((BUDS["x"], BUDS["y"] + 32.5), (RING["x"], RING["y"] + 12)):
        cable = Manifold.cylinder(back - y0 - 10, 1.7, 1.7, 24).rotate((-90, 0, 0)).translate((x, y0 + 10, floor + 4))
        plug = Manifold.cube((8.5, 11, 4.4), True).translate((x, y0 + 5.5, floor + 4))
        out += [cable, plug]
    return Manifold.batch_boolean(out, __import__('manifold3d').OpType.Add)


def drawer(pull=0.0):
    w, h, d = DRAWER["w"], DRAWER["h"], DRAWER["d"]
    tray = Manifold.cube((w, d, h), True) - Manifold.cube((w - 4, d - 4, h), True).translate((0, 0, 2))
    front = Manifold.cube((w + 6, 3, h + 2), True).translate((0, -d / 2 - 1.5, 0))
    groove = Manifold.cube((60, 4, 3), True).translate((0, -d / 2 - 3, h / 2 - 6))
    return (tray + front - groove).translate((0, BASE["y"] - BASE["d"] / 2 + d / 2 - pull, DRAWER["z"]))


def body_shell():
    outer = body_hull()
    shell = outer - body_hull(inset=WALL)
    shell -= oval_prism(WIN["a"], WIN["c"], 2.0, WIN["x"], WIN["z"])                              # recess for the glass
    shell -= front_box(SCREEN["w"], SCREEN["h"], 12, SCREEN["x"], SCREEN["z"])                    # screen opening
    shell -= front_box(CLOCK["w"], CLOCK["h"], 12, CLOCK["x"], CLOCK["z"])                        # clock window
    shell -= lid_region()                                                                         # the lid lifts off here
    shell -= (snooze_foot(1.0) + stop_foot(0.5)) ^ Manifold.cube((W + 60, D + 60, 200), False).translate((-(W + 60) / 2, -(D + 60) / 2, 150))  # holes for the top buttons
    shell -= oval_prism(SUN["a_out"], SUN["c_out"], 6, WIN["x"], WIN["z"]) - oval_prism(SUN["a_in"], SUN["c_in"], 6, WIN["x"], WIN["z"])  # sunrise ring
    groove = arm_groove()
    shell -= groove                                                                               # groove for the reading light
    shell += (arm_groove(2.0) - groove) ^ body_hull()                                             # with a 2 mm floor under it
    return shell


def to_trimesh(m: Manifold) -> trimesh.Trimesh:
    mesh = m.to_mesh()
    v = np.asarray(mesh.vert_properties)[:, :3]
    f = np.asarray(mesh.tri_verts)
    return trimesh.Trimesh(vertices=v, faces=f, process=True)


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
desk = body_hull() + rrect_prism(BASE["w"], BASE["d"], BASE_H, BASE["r"], 0, BASE["y"], 0) + snooze_bar() + stop_button()
desk -= oval_prism(WIN["a"], WIN["c"], 1.5, WIN["x"], WIN["z"])   # shallow mark so the glass reads at small size
desk -= Manifold.cube((DRAWER["w"] + 6, 1.0, DRAWER["h"] + 2), True).translate((0, BASE["y"] - BASE["d"] / 2 + 0.4, DRAWER["z"]))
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
outer -= oval_prism(WIN["a"], WIN["c"], 2.2, WIN["x"], WIN["z"])
outer -= lid_region()
outer -= rrect_prism(BAY["w"], BAY["d"], 40, 12, BAY["x"], BAY["y"], LID_Z - 28)                  # the bay under the lid
outer -= top_slots(body_hull())
outer -= oval_prism(SUN["a_out"], SUN["c_out"], 2.2, WIN["x"], WIN["z"]) - oval_prism(SUN["a_in"], SUN["c_in"], 2.2, WIN["x"], WIN["z"])
outer -= arm_groove()
well_floor = rrect_prism(BAY["w"] - 2, BAY["d"] - 2, 2, 12, BAY["x"], BAY["y"], LID_Z - 28)

parts = {
    "body": (outer, (203, 193, 180, 255)),
    "base": (base(), (169, 134, 102, 255)),
    "drawer": (drawer(), (159, 124, 92, 255)),
    "well": (well_floor, (30, 27, 25, 255)),
    "lid": (lid(), (196, 186, 173, 255)),
    "face": (oval_prism(WIN["a"], WIN["c"], 1.6, WIN["x"], WIN["z"]).translate((0, 0.6, 0)), (12, 11, 11, 255)),
    "screen": (front_box(SCREEN["w"], SCREEN["h"], 0.3, SCREEN["x"], SCREEN["z"]).translate((0, 0.45, 0)), (10, 9, 9, 255)),
    "clock": (front_box(CLOCK["w"], CLOCK["h"], 0.3, CLOCK["x"], CLOCK["z"]).translate((0, 0.45, 0)), (11, 9, 8, 255)),
    "fingerprint": (Manifold.cylinder(4, FP["r"], FP["r"], SEG).rotate((90, 0, 0)).translate((FP["x"], base_front_y(FP["x"]) + 3.2, FP["z"])), (26, 23, 21, 255)),
    "talk": (Manifold.cylinder(4, TALK["r"], TALK["r"], SEG).rotate((90, 0, 0)).translate((TALK["x"], base_front_y(TALK["x"]) + 3.2, TALK["z"])), (26, 23, 21, 255)),
    "snooze": (snooze_bar(), (174, 138, 105, 255)),
    "stop": (stop_button(), (196, 69, 47, 255)),
    "pivot": (pivot_boss(), (46, 39, 36, 255)),
    "sunring": ((oval_prism(SUN["a_out"], SUN["c_out"], 1.6, WIN["x"], WIN["z"]) - oval_prism(SUN["a_in"], SUN["c_in"], 1.6, WIN["x"], WIN["z"])).translate((0, 0.6, 0)), (236, 228, 218, 255)),
    # props: the phone in its bay; the buds case and ring charger in the drawer
    "phone": (rrect_prism(163.4, 78, 8.75, 11, BAY["x"], BAY["y"], LID_Z - 24.5), (24, 24, 26, 255)),          # iPhone 17 Pro Max, the size the bay is made for
    "plate": (cyl(1.5, 29, BAY["x"], BAY["y"], LID_Z - 26) - cyl(1.5, 23, BAY["x"], BAY["y"], LID_Z - 25.4), (214, 208, 200, 255)),   # Qi2 magnetic charging plate
    "platecore": (cyl(0.9, 23, BAY["x"], BAY["y"], LID_Z - 26), (176, 170, 163, 255)),
    "cables": (drawer_cables(), (232, 228, 222, 255)),
    "buds": (rrect_prism(65, 65, 26, 20, BUDS["x"], BUDS["y"], DRAWER["z"] - DRAWER["h"] / 2 + 2), (238, 234, 228, 255)),
    "ring": (cyl(9, 12, RING["x"], RING["y"], DRAWER["z"] - DRAWER["h"] / 2 + 2) - cyl(9, 9.5, RING["x"], RING["y"], DRAWER["z"] - DRAWER["h"] / 2 + 2), (201, 194, 186, 255)),
}
for name, (m, c) in parts.items():
    scene.add_geometry(part(m, name, c), node_name=name, geom_name=name)
scene.export(os.path.join(OUT, "bedside.glb"))
# The stowed gooseneck path, for the viewer (metres, viewer axes: x right, y up, z towards the front)
import json
hn = head_normal()
json.dump({"path": [[round(x / 1000, 4), round(z / 1000, 4), round(-y / 1000, 4)] for x, y, z in arm_path(n=31)[0]],
           "headNormal": [round(hn[0], 3), round(hn[2], 3), round(-hn[1], 3)]}, open(os.path.join(OUT, "arm_path.json"), "w"))
L = sum(math.dist(a, b) for a, b in zip(arm_path(400)[0], arm_path(400)[0][1:]))
print(f"gooseneck: tube {L:.0f} mm + head {ARM['head']:.0f} mm; pivot at", np.round(pivot_frame()[0], 1))
print("bedside.glb written,", sum(len(g.faces) for g in scene.geometry.values()), "faces")
