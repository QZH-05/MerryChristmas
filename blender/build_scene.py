# ===============================================================================================================
# build_scene.py — Parametric 3D Christmas Tree Scene Builder, Renderer & GLB Exporter (Blender 4.0–5.3+)
# Matches the unified proportions & elements of the ASCII and Papercraft scenes (1 ASCII unit = 1.0 m).
# Usage:
#   blender -b --python build_scene.py -- --preview --out renders/iter_01.png
#   blender -b --python build_scene.py -- --out renders/final.png --save-blend scene.blend --export-glb christmas_tree.glb
# ===============================================================================================================

import bpy
import bmesh
import sys
import os
import math
import random
from mathutils import Vector, Matrix, Euler

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
from blender_helpers import (
    V,
    hex_color,
    kelvin,
    clear_scene,
    collection,
    link,
    pbr,
    mesh_from_bmesh,
    bevel,
    orient,
    camera,
    light,
    world_color,
    render_setup,
    glare,
    render_to,
    save_blend,
)

# ===============================================================================================================
# TOP PARAMETERS & COLORS (所有核心参数与颜色集中在顶部，方便直接微调)
# ===============================================================================================================
SEED = 42

# --- Render Resolution & Quality ---
PREVIEW_RES = (800, 500)
PREVIEW_SAMPLES = 40
FINAL_RES = (1280, 800)
FINAL_SAMPLES = 112
RENDER_ENGINE = "CYCLES"  # "CYCLES" or "EEVEE"
EXPOSURE = 0.25
BLOOM_THRESHOLD = 1.45
BLOOM_STRENGTH = 0.56
BLOOM_SIZE = 0.65

# --- Camera (低角度仰拍) ---
CAM_LOC = (1.08, -5.35, 0.42)
CAM_TARGET = (0.04, 0.0, 1.60)
CAM_LENS_MM = 29.0
CAM_FSTOP = 4.5

# --- World Scale & Tree Dimensions (meters, matching 1:1 ASCII/Papercraft world units) ---
TRUNK_HEIGHT = 0.52
TRUNK_RADIUS_BOT = 0.19
TRUNK_RADIUS_TOP = 0.14
TREE_TIERS = [
    # (z_bottom, z_top, outer_radius)
    (0.44, 1.34, 1.32),
    (0.92, 1.82, 1.10),
    (1.38, 2.28, 0.87),
    (1.86, 2.74, 0.64),
    (2.34, 3.18, 0.42),
]
BOUGHS_PER_TIER_RINGS = 11
FROST_SPRAY_RATIO = 0.36

# --- Ornaments & Fairy Lights ---
GARLAND_TURNS = 6.6
BULB_COUNT = 128
BULB_RADIUS = 0.023
BULB_EMISSION_STRENGTH = 7.2
STAR_POS = (0.0, 0.0, 3.36)
STAR_OUTER_R = 0.30
STAR_INNER_R = 0.125
STAR_THICKNESS = 0.085
STAR_EMISSION_STRENGTH = 4.8
BAUBLE_COUNT = 52
BAUBLE_RADIUS_RANGE = (0.042, 0.062)

# --- Foreground Props ---
GIFT_SPECS = [
    # (name, x, y, w, d, h, yaw_rad, wrap_hex, ribbon_hex)
    ("crimson", -1.04, -0.72, 0.46, 0.46, 0.36, -0.34, "#b82038", "#eab944"),
    ("gold",     0.88, -0.78, 0.42, 0.42, 0.32,  0.44, "#d69026", "#c9243f"),
    ("rose",    -0.28, -1.08, 0.34, 0.34, 0.27, -0.18, "#bf4a76", "#efe3cb"),
]
SNOWMAN_POS = (1.62, 0.18, 0.0)
SNOWMAN_YAW = -0.32
MOUND_RADIUS = 3.10
MOUND_HEIGHT = 0.11

# --- Colors (sRGB Hex — converted cleanly via hex_color()) ---
COLOR_SKY = "#0b1a3d"
COLOR_SNOW = "#dbe6f7"
COLOR_PINE_CORE = "#124229"
COLOR_PINE_BOUGH = "#1f7245"
COLOR_TRUNK = "#52331d"
COLOR_WIRE = "#112c1d"
COLOR_STAR = "#ffd866"
COLOR_STAR_EMIT = "#ffc642"
COLOR_BULB_BASE = "#fff2c2"
COLOR_BULB_EMIT = "#ffb438"
COLOR_BAUBLES = {
    "Red":  "#c9223a",
    "Gold": "#deb03a",
    "Blue": "#3a89d6",
    "Rose": "#cc4b7f",
}
COLOR_COAL = "#161a24"
COLOR_CARROT = "#eb6e1f"
COLOR_SCARF = "#c4243c"
COLOR_CHEEK = "#df6e82"
COLOR_DISTANT_PINE = "#14374b"

# --- Blender Lights ---
MOON_KEY_LOC = (-5.2, -4.8, 6.2)
MOON_KEY_ENERGY = 320.0
MOON_KEY_TEMP_K = 8200
FILL_LOC = (4.6, -5.6, 2.8)
FILL_ENERGY = 140.0
FILL_TEMP_K = 9000
RIM_LOC = (0.8, 5.2, 4.4)
RIM_ENERGY = 250.0
RIM_TEMP_K = 8000
PRACTICAL_POINT_ENERGY = 11.5
PRACTICAL_POINT_TEMP_K = 2650
STAR_POINT_ENERGY = 18.0
# ===============================================================================================================


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    opts = {
        "preview": False,
        "out": None,
        "export_glb": None,
        "save_blend": None,
        "no_render": False,
    }
    i = 0
    while i < len(argv):
        a = argv[i]
        if a == "--preview":
            opts["preview"] = True
        elif a == "--no-render":
            opts["no_render"] = True
        elif a == "--out" and i + 1 < len(argv):
            i += 1
            opts["out"] = argv[i]
        elif a == "--export-glb" and i + 1 < len(argv):
            i += 1
            opts["export_glb"] = argv[i]
        elif a == "--save-blend" and i + 1 < len(argv):
            i += 1
            opts["save_blend"] = argv[i]
        i += 1
    return opts


def enable_cuda_gpu_clean():
    """Prefer CUDA over OPTIX to avoid driver-version warnings while still using RTX GPU acceleration."""
    sc = bpy.context.scene
    if sc.render.engine != "CYCLES":
        return
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
    except KeyError:
        return
    for dev in ("CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            prefs.compute_device_type = dev
            prefs.get_devices()
            gpus = [d for d in prefs.devices if d.type == dev]
            if gpus:
                for d in prefs.devices:
                    d.use = (d.type == dev)
                sc.cycles.device = "GPU"
                print("[render] GPU active:", dev, gpus[0].name)
                return
        except Exception:
            continue
    sc.cycles.device = "CPU"
    print("[render] CPU fallback")


def make_materials():
    """All exported materials use strictly ONE Principled BSDF so glTF 2.0 + Three.js look matches."""
    mats = {
        "snow": pbr("Snow", hex_color(COLOR_SNOW), roughness=0.82, inputs={"Subsurface Weight": 0.18}),
        "pine_core": pbr("PineCore", hex_color(COLOR_PINE_CORE), roughness=0.80),
        "pine_bough": pbr("PineBough", hex_color(COLOR_PINE_BOUGH), roughness=0.68, inputs={"Subsurface Weight": 0.12}),
        "trunk": pbr("TreeTrunk", hex_color(COLOR_TRUNK), roughness=0.88),
        "wire": pbr("GarlandWire", hex_color(COLOR_WIRE), roughness=0.55),
        "star": pbr(
            "StarGold",
            hex_color(COLOR_STAR),
            roughness=0.22,
            metallic=0.82,
            inputs={
                "Emission Color": (*hex_color(COLOR_STAR_EMIT), 1.0),
                "Emission Strength": STAR_EMISSION_STRENGTH,
            },
        ),
        "bulb": pbr(
            "FairyBulb",
            hex_color(COLOR_BULB_BASE),
            roughness=0.14,
            inputs={
                "Emission Color": (*hex_color(COLOR_BULB_EMIT), 1.0),
                "Emission Strength": BULB_EMISSION_STRENGTH,
            },
        ),
        "cap": pbr("BaubleCap", hex_color("#e4b856"), roughness=0.24, metallic=0.90),
        "coal": pbr("SnowmanCoal", hex_color(COLOR_COAL), roughness=0.58),
        "carrot": pbr("SnowmanCarrot", hex_color(COLOR_CARROT), roughness=0.52),
        "scarf": pbr("SnowmanScarf", hex_color(COLOR_SCARF), roughness=0.78, inputs={"Sheen Weight": 0.35}),
        "cheek": pbr("SnowmanCheek", hex_color(COLOR_CHEEK), roughness=0.76),
        "distant_pine": pbr("DistantPine", hex_color(COLOR_DISTANT_PINE), roughness=0.84),
    }
    for name, hx in COLOR_BAUBLES.items():
        mats[f"bauble_{name}"] = pbr(
            f"Bauble_{name}",
            hex_color(hx),
            roughness=0.14,
            metallic=0.86,
            inputs={"Coat Weight": 0.85, "Coat Roughness": 0.08},
        )
    return mats


def tier_outer_radius_at_z(z):
    r_best = 0.0
    for z0, z1, r0 in TREE_TIERS:
        if z0 <= z <= z1:
            r_best = max(r_best, r0 * (z1 - z) / (z1 - z0))
    return r_best


def build_snow_mound(mats, coll_export, coll_env):
    # Exported central snow mound (blends seamlessly onto Three.js snowy forest ground)
    bm = bmesh.new()
    rings = 14
    segs = 48
    center_v = bm.verts.new((0.0, 0.0, MOUND_HEIGHT))
    ring_verts = []
    for ri in range(1, rings + 1):
        u = ri / rings
        rad = MOUND_RADIUS * u
        # Smooth dome falloff down to y=0 at outer edge with subtle snowdrift ripple
        z_base = MOUND_HEIGHT * ((1.0 - u * u) ** 1.35)
        row = []
        for si in range(segs):
            a = (si / segs) * math.pi * 2.0
            ripple = 0.012 * math.sin(a * 5.0 + u * 3.0) * math.sin(u * math.pi)
            z = z_base + ripple - (0.018 if ri == rings else 0.0)
            row.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * rad, z)))
        ring_verts.append(row)

    for si in range(segs):
        sn = (si + 1) % segs
        bm.faces.new((center_v, ring_verts[0][si], ring_verts[0][sn]))
    for ri in range(rings - 1):
        for si in range(segs):
            sn = (si + 1) % segs
            bm.faces.new((ring_verts[ri][si], ring_verts[ri + 1][si], ring_verts[ri + 1][sn], ring_verts[ri][sn]))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mound = mesh_from_bmesh(bm, "SnowMound", mats["snow"], coll_export, smooth=True)

    # Outer environment-only winter snow plane + distant silhouette trees (NOT exported in GLB)
    bm_env = bmesh.new()
    bmesh.ops.create_circle(bm_env, cap_ends=True, radius=24.0, segments=48)
    for v in bm_env.verts:
        v.co.z = -0.012
    env_floor = mesh_from_bmesh(bm_env, "EnvSnowFloor", mats["snow"], coll_env, smooth=True)

    bm_forest = bmesh.new()
    rng = random.Random(SEED + 9)
    for i in range(28):
        ang = (i / 28.0) * math.pi * 2.0 + rng.uniform(-0.08, 0.08)
        # Keep camera corridor (-Y around 270 deg / -90 deg) clear
        if abs(math.sin(ang) + 1.0) < 0.25 and abs(math.cos(ang)) < 0.45:
            continue
        dist = rng.uniform(5.8, 12.5)
        tx, ty = math.cos(ang) * dist, math.sin(ang) * dist
        h_scale = rng.uniform(0.75, 1.35)
        for ti in range(4):
            z0 = 0.22 * h_scale + ti * 0.42 * h_scale
            ht = (0.95 - ti * 0.14) * h_scale
            r_b = (0.72 - ti * 0.13) * h_scale
            mat = Matrix.Translation((tx, ty, z0 + ht * 0.5))
            bmesh.ops.create_cone(
                bm_forest,
                cap_ends=True,
                segments=10,
                radius1=r_b,
                radius2=0.04,
                depth=ht,
                matrix=mat,
            )
    bmesh.ops.recalc_face_normals(bm_forest, faces=bm_forest.faces)
    mesh_from_bmesh(bm_forest, "EnvSnowForest", mats["distant_pine"], coll_env, smooth=False)

    # Subtle distant twinkling night sky stars for Blender render ambiance (NOT exported in GLB)
    bm_stars = bmesh.new()
    m_star_sky = pbr(
        "EnvSkyStars",
        hex_color("#fff6d4"),
        roughness=0.2,
        inputs={"Emission Color": (*hex_color("#ffe8a6"), 1.0), "Emission Strength": 3.2},
    )
    for _ in range(42):
        sx = rng.uniform(-11.0, 11.0)
        sy = rng.uniform(7.5, 16.0)
        sz = rng.uniform(2.4, 7.2)
        sr = rng.uniform(0.015, 0.032)
        bmesh.ops.create_icosphere(bm_stars, subdivisions=1, radius=sr, matrix=Matrix.Translation((sx, sy, sz)))
    bmesh.ops.recalc_face_normals(bm_stars, faces=bm_stars.faces)
    mesh_from_bmesh(bm_stars, "EnvSkyStars", m_star_sky, coll_env, smooth=True)
    return mound, env_floor


def add_pine_spray_to_bmesh(bm, origin, yaw, pitch, roll, length, width, thickness):
    """Build a sculpted 5-sprig lush evergreen branchlet cluster at origin oriented radially outward."""
    rot = Euler((pitch, roll, yaw), "XYZ").to_matrix().to_4x4()
    xform = Matrix.Translation(origin) @ rot

    # Central sprig + 4 layered fanning side sub-sprigs (rich feathered bough silhouette)
    prongs = [
        (0.0, 0.0, length * 1.05, width * 0.85, 1.0),
        (0.32, 0.04, length * 0.82, width * 0.72, 0.90),
        (-0.32, 0.04, length * 0.82, width * 0.72, 0.90),
        (0.62, 0.07, length * 0.60, width * 0.62, 0.78),
        (-0.62, 0.07, length * 0.60, width * 0.62, 0.78),
    ]
    for s_yaw, s_zoff, plen, pwid, pscale in prongs:
        s_rot = Euler((0.0, 0.0, s_yaw), "XYZ").to_matrix().to_4x4()
        m = xform @ Matrix.Translation((0.0, 0.0, s_zoff)) @ s_rot
        pts = [
            Vector((0.0, -0.015, 0.0)),
            Vector((plen * 0.45, pwid * 0.45, -thickness * 0.18)),
            Vector((plen * 0.98, 0.0, thickness * 0.34)),
            Vector((plen * 0.45, -pwid * 0.45, -thickness * 0.18)),
            Vector((plen * 0.42, 0.0, thickness * 0.72 * pscale)),
        ]
        vs = [bm.verts.new(m @ p) for p in pts]
        bm.faces.new((vs[0], vs[1], vs[4]))
        bm.faces.new((vs[1], vs[2], vs[4]))
        bm.faces.new((vs[2], vs[3], vs[4]))
        bm.faces.new((vs[3], vs[0], vs[4]))
        bm.faces.new((vs[0], vs[3], vs[2], vs[1]))


def build_tree(mats, coll_export):
    rng = random.Random(SEED)

    # 1. Bark Trunk
    bm_trunk = bmesh.new()
    bmesh.ops.create_cone(
        bm_trunk,
        cap_ends=True,
        segments=18,
        radius1=TRUNK_RADIUS_BOT,
        radius2=TRUNK_RADIUS_TOP,
        depth=TRUNK_HEIGHT,
        matrix=Matrix.Translation((0.0, 0.0, TRUNK_HEIGHT * 0.5 + 0.05)),
    )
    trunk = mesh_from_bmesh(bm_trunk, "TreeTrunk", mats["trunk"], coll_export, smooth=True)

    # 2. Inner fluted conifer core tiers (gives lush volumetric depth behind individual boughs)
    bm_core = bmesh.new()
    segs_core = 36
    rings_core = 5
    for ti, (z0, z1, r_max) in enumerate(TREE_TIERS):
        ring_vs = []
        for ri in range(rings_core):
            u = ri / (rings_core - 1)
            z = z0 + (z1 - z0) * (u * 0.95)
            r_ring = max(0.03, r_max * 0.86 * (1.0 - u * 0.92))
            row = []
            for si in range(segs_core):
                a = (si / segs_core) * math.pi * 2.0
                flute = 1.0 + (0.09 if ri < 2 else 0.05) * math.sin(a * (9 + ti) + ti * 1.1)
                z_drop = -0.045 * (1.0 - u) * max(0.0, math.sin(a * (9 + ti) + ti * 1.1))
                row.append(bm_core.verts.new((math.cos(a) * r_ring * flute, math.sin(a) * r_ring * flute, z + z_drop)))
            ring_vs.append(row)
        apex = bm_core.verts.new((0.0, 0.0, z1))
        bot_center = bm_core.verts.new((0.0, 0.0, z0 + 0.06))
        for si in range(segs_core):
            sn = (si + 1) % segs_core
            bm_core.faces.new((bot_center, ring_vs[0][sn], ring_vs[0][si]))
            bm_core.faces.new((ring_vs[-1][si], ring_vs[-1][sn], apex))
        for ri in range(rings_core - 1):
            for si in range(segs_core):
                sn = (si + 1) % segs_core
                bm_core.faces.new((ring_vs[ri][si], ring_vs[ri][sn], ring_vs[ri + 1][sn], ring_vs[ri + 1][si]))

    bmesh.ops.recalc_face_normals(bm_core, faces=bm_core.faces)
    core = mesh_from_bmesh(bm_core, "TreeCore", mats["pine_core"], coll_export, smooth=True)

    # 3. Sculpted 3D radial branch clusters + subtle snow frost cushions
    bm_boughs = bmesh.new()
    bm_frost = bmesh.new()
    tip_anchors = []

    for ti, (z0, z1, r_max) in enumerate(TREE_TIERS):
        for ri in range(BOUGHS_PER_TIER_RINGS):
            u = ri / max(1, BOUGHS_PER_TIER_RINGS - 1)
            z_ring = z0 + (z1 - z0) * (0.06 + 0.84 * u)
            r_ring = r_max * (1.0 - 0.80 * u) * 0.72
            n_around = max(6, int(round(18 * (r_max / 1.32) * (1.0 - 0.45 * u))))
            ang_offset = (ri * 0.47 + ti * 0.91)
            for si in range(n_around):
                ang = ang_offset + (si / n_around) * math.pi * 2.0 + rng.uniform(-0.10, 0.10)
                origin = Vector((math.cos(ang) * r_ring, math.sin(ang) * r_ring, z_ring + rng.uniform(-0.025, 0.025)))
                length = (0.37 - 0.03 * ti) * (1.0 - 0.34 * u) * rng.uniform(0.90, 1.16)
                width = length * 0.56
                pitch = math.radians(rng.uniform(16.0, 28.0) - 8.0 * u)  # branches droop gently outward
                roll = rng.uniform(-0.22, 0.22)
                add_pine_spray_to_bmesh(bm_boughs, origin, ang, pitch, roll, length, width, 0.075)

                tip = origin + Vector((math.cos(ang) * length * 0.92, math.sin(ang) * length * 0.92, -math.sin(pitch) * length * 0.65))
                if ri <= 3:
                    tip_anchors.append((tip, ang, ti))

                if u < 0.65 and rng.random() < FROST_SPRAY_RATIO:
                    f_pos = origin + Vector((math.cos(ang) * length * 0.56, math.sin(ang) * length * 0.56, 0.038))
                    f_mat = (
                        Matrix.Translation(f_pos)
                        @ Euler((0.0, pitch * 0.7, ang), "XYZ").to_matrix().to_4x4()
                        @ Matrix.Diagonal((length * 0.42, width * 0.34, 0.028, 1.0))
                    )
                    bmesh.ops.create_icosphere(bm_frost, subdivisions=1, radius=0.45, matrix=f_mat)

    bmesh.ops.recalc_face_normals(bm_boughs, faces=bm_boughs.faces)
    boughs = mesh_from_bmesh(bm_boughs, "TreeBoughs", mats["pine_bough"], coll_export, smooth=False)

    bmesh.ops.recalc_face_normals(bm_frost, faces=bm_frost.faces)
    frost = mesh_from_bmesh(bm_frost, "TreeSnowFrost", mats["snow"], coll_export, smooth=True)

    return trunk, core, boughs, frost, tip_anchors


def build_star_topper(mats, coll_export):
    """Sculpted beveled 3D 5-pointed star topper + mounting collar."""
    bm = bmesh.new()
    cx, cy, cz = STAR_POS
    pts_2d = []
    for i in range(10):
        a = (i * math.pi) / 5.0 + math.pi / 2.0
        rad = STAR_OUTER_R if i % 2 == 0 else STAR_INNER_R
        # In Blender Z is up, front faces -Y: star lies in X-Z plane
        pts_2d.append(Vector((cx + math.cos(a) * rad, cy, cz + math.sin(a) * rad)))

    rim_vs = [bm.verts.new(p) for p in pts_2d]
    v_front = bm.verts.new((cx, cy - STAR_THICKNESS, cz))
    v_back = bm.verts.new((cx, cy + STAR_THICKNESS, cz))

    for i in range(10):
        j = (i + 1) % 10
        bm.faces.new((rim_vs[i], rim_vs[j], v_front))
        bm.faces.new((rim_vs[j], rim_vs[i], v_back))

    # Support stem socket into tree apex
    bmesh.ops.create_cone(
        bm,
        cap_ends=True,
        segments=12,
        radius1=0.032,
        radius2=0.022,
        depth=0.28,
        matrix=Matrix.Translation((cx, cy, cz - STAR_INNER_R - 0.12)),
    )
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    star = mesh_from_bmesh(bm, "TreeStar", mats["star"], coll_export, smooth=False)
    bevel(star, width=0.006, segments=2)
    return star


def build_fairy_lights_and_baubles(mats, tip_anchors, coll_export, coll_lights):
    rng = random.Random(SEED + 77)

    # 1. Spiral Garland Wire + Warm Yellow Fairy Light Bulbs
    wire_pts = []
    wire_steps = 160
    z_bot = TREE_TIERS[0][0] + 0.12
    z_top = TREE_TIERS[-1][1] - 0.08
    for i in range(wire_steps + 1):
        u = i / wire_steps
        z = z_bot + (z_top - z_bot) * u
        theta = u * GARLAND_TURNS * math.pi * 2.0
        sag = 0.04 * abs(math.sin(theta * 3.0))
        r_env = max(0.14, tier_outer_radius_at_z(z) * 0.96 + 0.03)
        wire_pts.append(Vector((math.cos(theta) * r_env, math.sin(theta) * r_env, z - sag)))

    bm_wire = bmesh.new()
    tube_r = 0.0065
    tube_segs = 6
    rings_w = []
    for idx, p in enumerate(wire_pts):
        tangent = (wire_pts[min(wire_steps, idx + 1)] - wire_pts[max(0, idx - 1)]).normalized()
        up_ref = Vector((0, 0, 1)) if abs(tangent.z) < 0.95 else Vector((1, 0, 0))
        side_a = tangent.cross(up_ref).normalized()
        side_b = tangent.cross(side_a).normalized()
        row = []
        for s in range(tube_segs):
            a = (s / tube_segs) * math.pi * 2.0
            off = (side_a * math.cos(a) + side_b * math.sin(a)) * tube_r
            row.append(bm_wire.verts.new(p + off))
        rings_w.append(row)
    for i in range(len(rings_w) - 1):
        for s in range(tube_segs):
            sn = (s + 1) % tube_segs
            bm_wire.faces.new((rings_w[i][s], rings_w[i][sn], rings_w[i + 1][sn], rings_w[i + 1][s]))
    bmesh.ops.recalc_face_normals(bm_wire, faces=bm_wire.faces)
    wire = mesh_from_bmesh(bm_wire, "GarlandWire", mats["wire"], coll_export, smooth=True)

    # Bulbs placed with organic scatter along spiraling garland + nested bough clusters
    bm_bulbs = bmesh.new()
    for bi in range(BULB_COUNT):
        u = min(0.99, max(0.01, (bi + 0.5 + rng.uniform(-0.35, 0.35)) / BULB_COUNT))
        idx_f = u * wire_steps
        i0 = min(wire_steps - 1, int(idx_f))
        frac = idx_f - i0
        pos = wire_pts[i0].lerp(wire_pts[i0 + 1], frac)
        radial = Vector((pos.x, pos.y, 0.0)).normalized()
        tangent = Vector((-radial.y, radial.x, 0.0))
        pos += (
            radial * rng.uniform(-0.07, 0.08)
            + tangent * rng.uniform(-0.14, 0.14)
            + Vector((0, 0, rng.uniform(-0.06, 0.06)))
        )
        rad = BULB_RADIUS * rng.uniform(0.85, 1.22)
        bmesh.ops.create_icosphere(bm_bulbs, subdivisions=2, radius=rad, matrix=Matrix.Translation(pos))
    bmesh.ops.recalc_face_normals(bm_bulbs, faces=bm_bulbs.faces)
    bulbs = mesh_from_bmesh(bm_bulbs, "FairyBulbs", mats["bulb"], coll_export, smooth=True)

    # Motivated practical point lights in Blender Cycles (NOT exported to GLB)
    for li in range(7):
        u = 0.08 + 0.80 * (li / 6.0)
        z_l = z_bot + (z_top - z_bot) * u
        a_l = li * 2.39996 + 0.5  # golden angle distribution around tree
        r_l = tier_outer_radius_at_z(z_l) * 0.88 + 0.14
        light("POINT", (math.cos(a_l) * r_l, math.sin(a_l) * r_l, z_l),
              energy=PRACTICAL_POINT_ENERGY, temp_k=PRACTICAL_POINT_TEMP_K, size=0.16, coll=coll_lights)
    # Warm glow point light directly at tree-top star
    light("POINT", (STAR_POS[0], STAR_POS[1] - 0.12, STAR_POS[2]),
          energy=STAR_POINT_ENERGY, temp_k=2850, size=0.14, coll=coll_lights)

    # 2. Glossy Baubles hanging neatly at outer branch tips
    rng.shuffle(tip_anchors)
    color_names = list(COLOR_BAUBLES.keys())
    bauble_bms = {cn: bmesh.new() for cn in color_names}
    bm_caps = bmesh.new()

    placed = []
    for tip, ang, ti in tip_anchors:
        if len(placed) >= BAUBLE_COUNT:
            break
        # Keep front camera angles richly populated + clean spacing between baubles
        pos = tip + Vector((math.cos(ang) * 0.03, math.sin(ang) * 0.03, -0.055))
        if pos.z < 0.42:
            continue
        if any((pos - prev).length < 0.24 for prev in placed):
            continue
        placed.append(pos)
        rad = rng.uniform(*BAUBLE_RADIUS_RANGE)
        cn = color_names[len(placed) % len(color_names)]
        bmesh.ops.create_uvsphere(
            bauble_bms[cn], u_segments=16, v_segments=10, radius=rad, matrix=Matrix.Translation(pos)
        )
        # Small gold cap + hanging ring stem above sphere
        bmesh.ops.create_cone(
            bm_caps,
            cap_ends=True,
            segments=10,
            radius1=rad * 0.28,
            radius2=rad * 0.24,
            depth=rad * 0.35,
            matrix=Matrix.Translation(pos + Vector((0.0, 0.0, rad * 0.98))),
        )

    bauble_objs = []
    for cn in color_names:
        bm = bauble_bms[cn]
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        bauble_objs.append(mesh_from_bmesh(bm, f"Baubles_{cn}", mats[f"bauble_{cn}"], coll_export, smooth=True))
    bmesh.ops.recalc_face_normals(bm_caps, faces=bm_caps.faces)
    caps_obj = mesh_from_bmesh(bm_caps, "BaubleCaps", mats["cap"], coll_export, smooth=True)
    return wire, bulbs, bauble_objs, caps_obj


def build_gift_boxes(mats, coll_export):
    objs = []
    for name, gx, gy, w, d, h, yaw, wrap_hex, ribbon_hex in GIFT_SPECS:
        m_wrap = pbr(f"GiftWrap_{name}", hex_color(wrap_hex), roughness=0.45)
        m_rib = pbr(f"GiftRibbon_{name}", hex_color(ribbon_hex), roughness=0.26, inputs={"Coat Weight": 0.45})

        base_z = MOUND_HEIGHT * 0.38  # rests snugly on snow mound dome
        xform = Matrix.Translation((gx, gy, base_z)) @ Euler((0.0, 0.0, yaw), "XYZ").to_matrix().to_4x4()

        # Box body + overhanging lid
        bm_box = bmesh.new()
        body_h = h * 0.80
        lid_h = h * 0.22
        bmesh.ops.create_cube(
            bm_box,
            size=1.0,
            matrix=xform @ Matrix.Translation((0, 0, body_h * 0.5)) @ Matrix.Diagonal((w, d, body_h, 1.0)),
        )
        bmesh.ops.create_cube(
            bm_box,
            size=1.0,
            matrix=xform @ Matrix.Translation((0, 0, body_h + lid_h * 0.5)) @ Matrix.Diagonal((w * 1.06, d * 1.06, lid_h, 1.0)),
        )
        bmesh.ops.recalc_face_normals(bm_box, faces=bm_box.faces)
        box_obj = mesh_from_bmesh(bm_box, f"Gift_{name}_Box", m_wrap, coll_export, smooth=False)
        bevel(box_obj, width=0.008, segments=2)

        # Crossed ribbon wraps + 4-loop satin bow on top
        bm_rib = bmesh.new()
        rw = min(w, d) * 0.19
        bmesh.ops.create_cube(
            bm_rib,
            size=1.0,
            matrix=xform @ Matrix.Translation((0, 0, h * 0.51)) @ Matrix.Diagonal((rw, d * 1.085, h * 1.02, 1.0)),
        )
        bmesh.ops.create_cube(
            bm_rib,
            size=1.0,
            matrix=xform @ Matrix.Translation((0, 0, h * 0.51)) @ Matrix.Diagonal((w * 1.085, rw, h * 1.02, 1.0)),
        )
        bow_z = h + 0.025
        # Central ribbon knot
        bmesh.ops.create_icosphere(
            bm_rib,
            subdivisions=2,
            radius=rw * 0.45,
            matrix=xform @ Matrix.Translation((0, 0, bow_z)),
        )
        # 4 Sculpted ribbon bow loops fanning cleanly on top + cute angled ribbon tails
        for b_ang in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
            bm_loop = Matrix.Translation((0, 0, bow_z + 0.028)) @ Euler((0.0, -0.45, b_ang), "XYZ").to_matrix().to_4x4()
            bmesh.ops.create_cube(
                bm_rib,
                size=1.0,
                matrix=xform @ bm_loop @ Matrix.Translation((rw * 0.78, 0, 0)) @ Matrix.Diagonal((rw * 1.45, rw * 0.68, rw * 0.62, 1.0)),
            )
        for t_ang in (0.38, -0.52):
            tm = Matrix.Translation((0, 0, bow_z + 0.005)) @ Euler((0.0, 0.14, t_ang - math.pi * 0.5), "XYZ").to_matrix().to_4x4()
            bmesh.ops.create_cube(
                bm_rib,
                size=1.0,
                matrix=xform @ tm @ Matrix.Translation((rw * 0.95, 0, 0)) @ Matrix.Diagonal((rw * 1.4, rw * 0.45, rw * 0.14, 1.0)),
            )
        bmesh.ops.recalc_face_normals(bm_rib, faces=bm_rib.faces)
        rib_obj = mesh_from_bmesh(bm_rib, f"Gift_{name}_Ribbon", m_rib, coll_export, smooth=False)
        bevel(rib_obj, width=0.005, segments=2)
        objs.extend([box_obj, rib_obj])
    return objs


def build_snowman(mats, coll_export):
    sx, sy, _ = SNOWMAN_POS
    base_z = MOUND_HEIGHT * 0.35
    xform = Matrix.Translation((sx, sy, base_z)) @ Euler((0.0, 0.0, SNOWMAN_YAW), "XYZ").to_matrix().to_4x4()

    # 1. Snow spheres (lower + mid + head)
    bm_snow = bmesh.new()
    for cz, rad in ((0.24, 0.28), (0.56, 0.21), (0.83, 0.165)):
        bmesh.ops.create_uvsphere(
            bm_snow, u_segments=22, v_segments=14, radius=rad, matrix=xform @ Matrix.Translation((0.0, 0.0, cz))
        )
    bmesh.ops.recalc_face_normals(bm_snow, faces=bm_snow.faces)
    body = mesh_from_bmesh(bm_snow, "SnowmanBody", mats["snow"], coll_export, smooth=True)

    # 2. Coal buttons, eyes, smile & top hat
    bm_coal = bmesh.new()
    for bz in (0.46, 0.56, 0.65):
        bmesh.ops.create_icosphere(bm_coal, subdivisions=1, radius=0.024, matrix=xform @ Matrix.Translation((0.0, -0.205, bz)))
    for ex in (-0.056, 0.056):
        bmesh.ops.create_icosphere(bm_coal, subdivisions=1, radius=0.020, matrix=xform @ Matrix.Translation((ex, -0.152, 0.87)))
    for k in range(-2, 3):
        bmesh.ops.create_icosphere(
            bm_coal, subdivisions=1, radius=0.011,
            matrix=xform @ Matrix.Translation((k * 0.030, -0.158, 0.775 + abs(k) * 0.008)),
        )
    # Top hat brim + tilted crown
    hat_m = xform @ Matrix.Translation((0.0, 0.0, 0.965)) @ Euler((0.06, 0.08, 0.0), "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm_coal, cap_ends=True, segments=24, radius1=0.22, radius2=0.22, depth=0.024, matrix=hat_m)
    bmesh.ops.create_cone(
        bm_coal, cap_ends=True, segments=24, radius1=0.14, radius2=0.13, depth=0.21,
        matrix=hat_m @ Matrix.Translation((0.0, 0.0, 0.11)),
    )
    bmesh.ops.recalc_face_normals(bm_coal, faces=bm_coal.faces)
    coal = mesh_from_bmesh(bm_coal, "SnowmanCoalParts", mats["coal"], coll_export, smooth=True)

    # 3. Carrot nose (-Y facing forward!)
    bm_carrot = bmesh.new()
    carrot_m = xform @ Matrix.Translation((0.0, -0.22, 0.835)) @ Euler((math.pi * 0.5, 0.0, 0.0), "XYZ").to_matrix().to_4x4()
    bmesh.ops.create_cone(bm_carrot, cap_ends=True, segments=12, radius1=0.024, radius2=0.004, depth=0.15, matrix=carrot_m)
    bmesh.ops.recalc_face_normals(bm_carrot, faces=bm_carrot.faces)
    carrot = mesh_from_bmesh(bm_carrot, "SnowmanCarrot", mats["carrot"], coll_export, smooth=True)

    # 4. Crimson scarf collar, tail & hat ribbon band
    bm_scarf = bmesh.new()
    bmesh.ops.create_cone(
        bm_scarf, cap_ends=True, segments=24, radius1=0.17, radius2=0.16, depth=0.075,
        matrix=xform @ Matrix.Translation((0.0, 0.0, 0.72)),
    )
    bmesh.ops.create_cube(
        bm_scarf, size=1.0,
        matrix=xform @ Matrix.Translation((0.07, -0.17, 0.61)) @ Euler((0.25, -0.18, 0.15), "XYZ").to_matrix().to_4x4() @ Matrix.Diagonal((0.065, 0.022, 0.22, 1.0)),
    )
    bmesh.ops.create_cone(
        bm_scarf, cap_ends=True, segments=24, radius1=0.144, radius2=0.141, depth=0.036,
        matrix=hat_m @ Matrix.Translation((0.0, 0.0, 0.032)),
    )
    bmesh.ops.recalc_face_normals(bm_scarf, faces=bm_scarf.faces)
    scarf = mesh_from_bmesh(bm_scarf, "SnowmanScarf", mats["scarf"], coll_export, smooth=True)

    # 5. Rosy cheeks
    bm_cheek = bmesh.new()
    for cx in (-0.088, 0.088):
        bmesh.ops.create_icosphere(bm_cheek, subdivisions=1, radius=0.024, matrix=xform @ Matrix.Translation((cx, -0.142, 0.815)))
    bmesh.ops.recalc_face_normals(bm_cheek, faces=bm_cheek.faces)
    cheeks = mesh_from_bmesh(bm_cheek, "SnowmanCheeks", mats["cheek"], coll_export, smooth=True)

    return [body, coal, carrot, scarf, cheeks]


def setup_world_and_lights(coll_lights):
    world_color(hex_color(COLOR_SKY), strength=0.68)
    light("AREA", MOON_KEY_LOC, energy=MOON_KEY_ENERGY, temp_k=MOON_KEY_TEMP_K, size=2.6, target=CAM_TARGET, coll=coll_lights)
    light("AREA", FILL_LOC, energy=FILL_ENERGY, temp_k=FILL_TEMP_K, size=3.4, target=CAM_TARGET, coll=coll_lights)
    light("AREA", RIM_LOC, energy=RIM_ENERGY, temp_k=RIM_TEMP_K, size=2.4, target=(0.0, 0.0, 1.8), coll=coll_lights)


def configure_bloom_glare():
    """Replace default Blender 5.3 Streaks glare with smooth circular Bloom glow."""
    if not glare(threshold=BLOOM_THRESHOLD):
        return
    sc = bpy.context.scene
    ng = sc.compositing_node_group if V >= (5, 0, 0) else sc.node_tree
    if not ng:
        return
    for n in ng.nodes:
        if n.type == "GLARE":
            for sock, val in (
                ("Type", "Bloom"),
                ("Quality", "High"),
                ("Threshold", BLOOM_THRESHOLD),
                ("Strength", BLOOM_STRENGTH),
                ("Size", BLOOM_SIZE),
            ):
                if sock in n.inputs:
                    try:
                        n.inputs[sock].default_value = val
                    except Exception:
                        pass


def export_hero_glb(coll_export, filepath):
    bpy.ops.object.select_all(action="DESELECT")
    for obj in coll_export.all_objects:
        if obj.type == "MESH":
            obj.select_set(True)
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format="GLB",
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_materials="EXPORT",
    )
    print("[export] ->", filepath)


def main():
    opts = parse_args()
    random.seed(SEED)
    clear_scene()

    coll_export = collection("ChristmasTreeScene")
    coll_env = collection("Environment")
    coll_lights = collection("Lights")

    mats = make_materials()
    build_snow_mound(mats, coll_export, coll_env)
    _, _, _, _, tip_anchors = build_tree(mats, coll_export)
    build_star_topper(mats, coll_export)
    build_fairy_lights_and_baubles(mats, tip_anchors, coll_export, coll_lights)
    build_gift_boxes(mats, coll_export)
    build_snowman(mats, coll_export)

    setup_world_and_lights(coll_lights)
    camera(CAM_LOC, CAM_TARGET, lens=CAM_LENS_MM, dof_target=(0.0, 0.0, 1.5), fstop=CAM_FSTOP)

    res = PREVIEW_RES if opts["preview"] else FINAL_RES
    samples = PREVIEW_SAMPLES if opts["preview"] else FINAL_SAMPLES
    render_setup(engine=RENDER_ENGINE, samples=samples, resolution=res, exposure=EXPOSURE, try_gpu=False)
    enable_cuda_gpu_clean()
    configure_bloom_glare()

    if opts["save_blend"]:
        save_blend(opts["save_blend"])

    if not opts["no_render"] and opts["out"]:
        out_abs = os.path.abspath(opts["out"])
        os.makedirs(os.path.dirname(out_abs), exist_ok=True)
        render_to(out_abs)

    if opts["export_glb"]:
        glb_abs = os.path.abspath(opts["export_glb"])
        os.makedirs(os.path.dirname(glb_abs), exist_ok=True)
        export_hero_glb(coll_export, glb_abs)


if __name__ == "__main__":
    main()
