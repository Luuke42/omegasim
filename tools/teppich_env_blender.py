#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Models 8 realistic 1:50 scale diorama miniature prop variants in Blender 5.3.1
for the selectable OmegaSim "Rollrennstrecken-Teppich (1:50)" environment.

Exports img/deko/teppich/modell.bin (<8f verts + <H uint16 indices) & modell.json
in native OmegaSim VF_KMODELLE v2 format (all variants height-normalized to y in [0, 1]).

Variants:
  0: 1:50 Modellbau-Laubbaum (deciduous diorama tree with beveled base & foam clusters)
  1: 1:50 Modellbau-Tanne / Fichte (layered scalloped pine diorama tree)
  2: 1:50 Modellbau-Busch / Hecken-Gruppe (flocked shrub cluster + miniature granite rock)
  3: 1:50 Clip-On Rennbande (red/white interlocking miniature plastic crash barrier, along Z)
  4: 1:50 Miniatur-Reifenstapel (staggered 3x2 torus rubber tire stack, red/white top)
  5: 1:50 Streckenposten (marshal booth with tubular cage, sloped roof, yellow/check flag)
  6: 1:50 Miniatur-Boxenzelt (4-leg striped paddock gazebo + folding table & toolbox)
  7: 1:50 Miniatur-Pylonen & 100m-Schild (3 orange safety cones + brake marker board)

Run via:
    blender --background --python tools/teppich_env_blender.py
"""
import io
import json
import math
import os
import random
import struct

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
OUT_DIR = os.path.join(REPO, "img", "deko", "teppich")

# 4x4 atlas tiles matching tools/teppich_textures.py
T_BARK = (0, 0)
T_FLOCK = (1, 0)
T_PINE = (2, 0)
T_SHRUB = (3, 0)
T_BASE = (0, 1)
T_ROCK = (1, 1)
T_BARRIER_FRONT = (2, 1)
T_BARRIER_RED = (3, 1)
T_TIRE = (0, 2)
T_TIRE_RED = (1, 2)
T_TIRE_WHITE = (2, 2)
T_METAL = (3, 2)
T_FLAG = (0, 3)
T_TENT = (1, 3)
T_CONE = (2, 3)
T_BOARD = (3, 3)


def _uv_tile(bm, uv_layer, tile, u_scale=1.0, v_scale=1.0, full_fit=False, face_filter=None):
    col, row = tile
    pad = 0.010
    # Note: image row 0 is top; WebGL/Godot ImageTexture has v=0 at top, matching our atlas layout
    u0 = col * 0.25 + pad
    v0 = row * 0.25 + pad
    du = 0.25 - 2.0 * pad
    dv = 0.25 - 2.0 * pad
    faces = bm.faces if face_filter is None else face_filter
    if not faces:
        return
    if full_fit:
        xs = [v.co.x for f in faces for v in f.verts]
        ys = [v.co.y for f in faces for v in f.verts]
        zs = [v.co.z for f in faces for v in f.verts]
        xr, yr, zr = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
        x0, y0, z0 = min(xs), min(ys), min(zs)
        for f in faces:
            for loop in f.loops:
                co = loop.vert.co
                lu = (co.x - x0) / max(1e-5, xr) if xr >= zr else (co.z - z0) / max(1e-5, zr)
                if f.normal.x > 0.25 and zr > xr:
                    lu = 1.0 - lu
                lv = 1.0 - (co.y - y0) / max(1e-5, yr)
                loop[uv_layer].uv = (u0 + max(0.0, min(1.0, lu)) * du, v0 + max(0.0, min(1.0, lv)) * dv)
    else:
        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for loop in f.loops:
                co = loop.vert.co
                if ay >= ax and ay >= az:
                    su, sv = co.x * u_scale, co.z * v_scale
                elif ax >= az:
                    su, sv = co.z * u_scale, co.y * v_scale
                else:
                    su, sv = co.x * u_scale, co.y * v_scale
                fu = su - math.floor(su)
                fv = sv - math.floor(sv)
                loop[uv_layer].uv = (u0 + fu * du, v0 + fv * dv)


class PropBuilder:
    def __init__(self, name, variante):
        self.name = name
        self.variante = variante
        self.bm = bmesh.new()
        self.uv_layer = self.bm.loops.layers.uv.new("UVMap")

    def add_box(self, center, size, tile, rot_euler=(0.0, 0.0, 0.0), bevel=0.0, segs=1, u_scale=1.6, v_scale=1.6, full_fit=False):
        mat = (
            Matrix.Translation(Vector(center))
            @ Matrix.Rotation(rot_euler[2], 4, "Z")
            @ Matrix.Rotation(rot_euler[1], 4, "Y")
            @ Matrix.Rotation(rot_euler[0], 4, "X")
            @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        )
        faces_before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        if bevel > 0.0:
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            if edges:
                bmesh.ops.bevel(self.bm, geom=edges, offset=bevel, offset_type="OFFSET", segments=segs, affect="EDGES", clamp_overlap=True)
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, full_fit=full_fit, face_filter=new_faces)

    def add_cone(self, p0, p1, r0, r1, tile, segs=10, scallop=0.0, seed=1):
        v0, v1 = Vector(p0), Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-4:
            return
        mid = (v0 + v1) * 0.5
        rot = Vector((0.0, 0.0, 1.0)).rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        faces_before = set(self.bm.faces)
        res = bmesh.ops.create_cone(
            self.bm, cap_ends=True, cap_tris=True, segments=segs,
            radius1=r0, radius2=r1, depth=length, matrix=mat,
        )
        if scallop > 0.0:
            rng = random.Random(seed)
            for v in res["verts"]:
                local = mat.inverted() @ v.co
                rad = math.hypot(local.x, local.y)
                if rad > r1 * 1.15 and local.z < 0.0:
                    k = 1.0 + rng.uniform(-scallop, scallop)
                    local.x *= k
                    local.y *= k
                    local.z += rng.uniform(-length * 0.14, length * 0.08)
                    v.co = mat @ local
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.4, v_scale=2.4, face_filter=new_faces)

    def add_flock_blob(self, center, radii, tile, segs=2, jitter=0.16, seed=1):
        faces_before = set(self.bm.faces)
        res = bmesh.ops.create_icosphere(self.bm, subdivisions=segs, radius=1.0)
        rng = random.Random(seed)
        cx, cy, cz = center
        rx, ry, rz = radii
        for v in res["verts"]:
            k = 1.0 + rng.uniform(-jitter, jitter)
            v.co = Vector((cx + v.co.x * rx * k, cy + v.co.y * ry * k, cz + v.co.z * rz * k))
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.2, v_scale=2.2, face_filter=new_faces)

    def add_torus_tire(self, center, major_r, minor_r, tile, axis="Y", maj_segs=14, min_segs=8):
        cx, cy, cz = center
        rings = []
        for i in range(maj_segs):
            a = float(i) / maj_segs * math.tau
            ca, sa = math.cos(a), math.sin(a)
            pts = []
            for j in range(min_segs):
                b = float(j) / min_segs * math.tau
                cb, sb = math.cos(b), math.sin(b)
                r = major_r + cb * minor_r
                if axis == "Y":
                    p = Vector((cx + ca * r, cy + sb * minor_r, cz + sa * r))
                else:
                    p = Vector((cx + sb * minor_r, cy + ca * r, cz + sa * r))
                pts.append(self.bm.verts.new(p))
            rings.append(pts)
        faces_new = []
        for i in range(maj_segs):
            ra = rings[i]
            rb = rings[(i + 1) % maj_segs]
            for j in range(min_segs):
                jn = (j + 1) % min_segs
                try:
                    faces_new.append(self.bm.faces.new((ra[j], rb[j], rb[jn], ra[jn])))
                except ValueError:
                    pass
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=3.2, v_scale=3.2, face_filter=faces_new)

    def finalize_normalized(self):
        """Normalize height cleanly to y in [0, 1] and center base at (0, 0, 0)."""
        ys = [v.co.y for v in self.bm.verts]
        y_min, y_max = min(ys), max(ys)
        scale = 1.0 / max(1e-5, y_max - y_min)
        for v in self.bm.verts:
            v.co = Vector((v.co.x * scale, (v.co.y - y_min) * scale, v.co.z * scale))

        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(48.0)]
        if sharp:
            bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)

        me = bpy.data.meshes.new("tmp_" + self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        uv_data = me.uv_layers.active.data if me.uv_layers.active else None

        verts_out = []
        idx_out = []
        v_map = {}
        for poly in me.polygons:
            if len(poly.loop_indices) != 3:
                continue
            tri = []
            for li in poly.loop_indices:
                loop = me.loops[li]
                v = me.vertices[loop.vertex_index]
                co, n = v.co, v.normal
                uv = uv_data[li].uv if uv_data else (0.0, 0.0)
                key = (round(co.x, 5), round(co.y, 5), round(co.z, 5), round(n.x, 4), round(n.y, 4), round(n.z, 4), round(uv[0], 4), round(uv[1], 4))
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((co.x, co.y, co.z, n.x, n.y, n.z, uv[0], uv[1]))
                tri.append(oi)
            idx_out.extend(tri)
        bpy.data.meshes.remove(me)
        return verts_out, idx_out


def build_variant_0_deciduous():
    pb = PropBuilder("Teppich_Laubbaum", 0)
    # Beveled dark-green miniature plastic baseplate
    pb.add_cone((0.0, 0.0, 0.0), (0.0, 0.030, 0.0), 0.16, 0.135, T_BASE, segs=12)
    # Slightly curved wire-core bark trunk + 3 forks
    pb.add_cone((0.0, 0.025, 0.0), (0.015, 0.28, 0.01), 0.044, 0.030, T_BARK, segs=8)
    pb.add_cone((0.015, 0.26, 0.01), (0.005, 0.56, -0.01), 0.030, 0.019, T_BARK, segs=7)
    pb.add_cone((0.01, 0.34, 0.0), (0.14, 0.55, 0.06), 0.022, 0.012, T_BARK, segs=6)
    pb.add_cone((0.01, 0.38, 0.0), (-0.13, 0.58, -0.05), 0.020, 0.011, T_BARK, segs=6)
    pb.add_cone((0.01, 0.42, 0.0), (0.03, 0.62, -0.13), 0.018, 0.010, T_BARK, segs=6)
    # Sculpted Noch/Busch flocked foam crown clusters
    clusters = [
        ((0.00, 0.78, 0.00), (0.24, 0.22, 0.23), 11),
        ((0.18, 0.62, 0.08), (0.17, 0.14, 0.16), 12),
        ((-0.17, 0.64, -0.06), (0.18, 0.15, 0.17), 13),
        ((0.04, 0.66, -0.16), (0.16, 0.14, 0.15), 14),
        ((-0.06, 0.59, 0.15), (0.15, 0.13, 0.15), 15),
        ((0.11, 0.74, -0.09), (0.14, 0.14, 0.13), 16),
    ]
    for c, r, sd in clusters:
        pb.add_flock_blob(c, r, T_FLOCK, segs=2, jitter=0.19, seed=sd)
    return pb


def build_variant_1_conifer():
    pb = PropBuilder("Teppich_Tanne", 1)
    pb.add_cone((0.0, 0.0, 0.0), (0.0, 0.026, 0.0), 0.14, 0.115, T_BASE, segs=12)
    pb.add_cone((0.0, 0.02, 0.0), (0.0, 0.90, 0.0), 0.032, 0.010, T_BARK, segs=7)
    # 6 layered scalloped pine needle tiers
    tiers = [
        (0.14, 0.34, 0.26, 0.09, 21),
        (0.28, 0.48, 0.22, 0.075, 22),
        (0.42, 0.62, 0.185, 0.06, 23),
        (0.56, 0.75, 0.145, 0.045, 24),
        (0.70, 0.87, 0.105, 0.030, 25),
        (0.83, 1.00, 0.065, 0.008, 26),
    ]
    for y0, y1, r0, r1, sd in tiers:
        pb.add_cone((0.0, y0, 0.0), (0.0, y1, 0.0), r0, r1, T_PINE, segs=12, scallop=0.22, seed=sd)
    return pb


def build_variant_2_shrub():
    pb = PropBuilder("Teppich_Busch", 2)
    pb.add_cone((0.0, 0.0, 0.0), (0.0, 0.055, 0.0), 0.56, 0.49, T_BASE, segs=12)
    pb.add_flock_blob((-0.18, 0.22, 0.06), (0.28, 0.20, 0.24), T_SHRUB, segs=2, jitter=0.18, seed=31)
    pb.add_flock_blob((0.19, 0.18, -0.09), (0.24, 0.17, 0.22), T_SHRUB, segs=2, jitter=0.20, seed=32)
    pb.add_flock_blob((0.02, 0.26, -0.02), (0.25, 0.22, 0.21), T_FLOCK, segs=2, jitter=0.16, seed=33)
    # Miniature granite boulder beside hedge
    pb.add_flock_blob((0.29, 0.14, 0.20), (0.14, 0.11, 0.12), T_ROCK, segs=1, jitter=0.22, seed=34)
    return pb


def build_variant_3_barrier():
    """Interlocking 1:50 clip-on red/white racing barrier segment aligned along local Z.
    Aspect ratio ~ 4.4 wide (Z) : 1.0 tall (Y) : 0.40 thick (X).
    """
    pb = PropBuilder("Teppich_Rennbande", 3)
    # Main molded plastic barrier wall (front decal + back red)
    pb.add_box((0.0, 0.49, 0.0), (0.20, 0.86, 4.30), T_BARRIER_FRONT, bevel=0.025, segs=1, full_fit=True)
    # Top interlocking lip rail
    pb.add_box((0.0, 0.94, 0.0), (0.28, 0.11, 4.36), T_BARRIER_RED, bevel=0.02, segs=1, u_scale=0.5, v_scale=1.0)
    # Molded base stabilizer feet
    for fz in (-1.65, -0.55, 0.55, 1.65):
        pb.add_box((0.0, 0.06, fz), (0.64, 0.12, 0.24), T_BARRIER_RED, bevel=0.015, segs=1)
    # Side clip pins so consecutive barriers interlock cleanly
    pb.add_box((0.0, 0.48, 2.20), (0.10, 0.46, 0.14), T_METAL)
    return pb


def build_variant_4_tirewall():
    """Staggered 3x2 miniature rubber tire stack aligned along local Z."""
    pb = PropBuilder("Teppich_Reifenstapel", 4)
    # Thin plastic base rail
    pb.add_box((0.0, 0.04, 0.0), (0.82, 0.08, 3.00), T_BASE, bevel=0.01, segs=1)
    # 3 vertical stacks of 4 rubber tires alternating red/white tops
    for k, tz in enumerate((-0.96, 0.0, 0.96)):
        for tier in range(4):
            y = 0.20 + tier * 0.24
            if tier == 3:
                tile = T_TIRE_RED if k % 2 == 0 else T_TIRE_WHITE
            elif tier == 2:
                tile = T_TIRE_WHITE if k % 2 == 0 else T_TIRE_RED
            else:
                tile = T_TIRE
            pb.add_torus_tire((0.0, y, tz), 0.34, 0.13, tile, axis="Y", maj_segs=14, min_segs=8)
    # Rear stiffening bar
    pb.add_box((-0.44, 0.54, 0.0), (0.10, 0.96, 2.86), T_METAL)
    return pb


def build_variant_5_marshal():
    """Miniature marshal post booth with safety cage, sloped roof, flag & extinguisher."""
    pb = PropBuilder("Teppich_Streckenposten", 5)
    # Platform base
    pb.add_box((0.0, 0.05, 0.0), (0.64, 0.10, 0.86), T_BASE, bevel=0.01, segs=1)
    # Waist safety wall
    pb.add_box((0.26, 0.28, 0.0), (0.06, 0.38, 0.80), T_BARRIER_RED, bevel=0.01, segs=1)
    # 4 corner steel posts
    for sx in (-0.26, 0.26):
        for sz in (-0.36, 0.36):
            pb.add_cone((sx, 0.08, sz), (sx, 0.82, sz), 0.022, 0.022, T_METAL, segs=6)
    # Sloped corrugated booth roof
    pb.add_box((0.0, 0.84, 0.0), (0.76, 0.06, 0.96), T_METAL, rot_euler=(0.0, 0.0, 0.08), bevel=0.012, segs=1)
    # Tall flag mast + bright yellow/checkered safety flag
    pb.add_cone((0.24, 0.10, 0.36), (0.24, 1.38, 0.36), 0.016, 0.013, T_METAL, segs=6)
    pb.add_box((0.24, 1.24, 0.18), (0.016, 0.22, 0.36), T_FLAG, full_fit=True)
    # Tiny red fire extinguisher inside post
    pb.add_cone((-0.14, 0.10, -0.22), (-0.14, 0.32, -0.22), 0.045, 0.042, T_BARRIER_RED, segs=8)
    return pb


def build_variant_6_tent():
    """Striped motorsport paddock gazebo tent with folding mechanics table & tool chest."""
    pb = PropBuilder("Teppich_Boxenzelt", 6)
    pb.add_box((0.0, 0.02, 0.0), (1.36, 0.04, 1.36), T_BASE)
    for sx in (-0.60, 0.60):
        for sz in (-0.60, 0.60):
            pb.add_cone((sx, 0.03, sz), (sx, 0.72, sz), 0.026, 0.024, T_METAL, segs=6)
    # Valance skirt + pyramid canopy roof
    for sz in (-0.60, 0.60):
        pb.add_box((0.0, 0.70, sz), (1.26, 0.14, 0.03), T_TENT, full_fit=True)
    for sx in (-0.60, 0.60):
        pb.add_box((sx, 0.70, 0.0), (0.03, 0.14, 1.26), T_TENT, full_fit=True)
    pb.add_cone((0.0, 0.75, 0.0), (0.0, 1.12, 0.0), 0.90, 0.05, T_TENT, segs=4)
    # Folding table & red tool cabinet inside
    pb.add_box((-0.24, 0.28, -0.18), (0.48, 0.04, 0.80), T_METAL)
    for tx in (-0.42, -0.06):
        for tz in (-0.52, 0.16):
            pb.add_cone((tx, 0.04, tz), (tx, 0.27, tz), 0.015, 0.015, T_METAL, segs=5)
    pb.add_box((0.30, 0.20, 0.30), (0.34, 0.32, 0.48), T_BARRIER_RED, bevel=0.015, segs=1)
    return pb


def build_variant_7_cones_board():
    """Cluster of 3 orange miniature safety cones + 100m brake marker board."""
    pb = PropBuilder("Teppich_Pylonen", 7)
    # 100m brake marker board on 2 metal legs
    pb.add_box((0.0, 0.03, -0.18), (0.64, 0.06, 0.26), T_BASE)
    for sx in (-0.22, 0.22):
        pb.add_cone((sx, 0.05, -0.18), (sx, 0.92, -0.18), 0.022, 0.022, T_METAL, segs=6)
    pb.add_box((0.0, 0.72, -0.18), (0.60, 0.42, 0.06), T_BOARD, full_fit=True)
    # 3 bright orange safety cones with square bases
    for cx, cz in ((-0.34, 0.30), (0.04, 0.44), (0.36, 0.26)):
        pb.add_box((cx, 0.025, cz), (0.20, 0.05, 0.20), T_CONE)
        pb.add_cone((cx, 0.05, cz), (cx, 0.42, cz), 0.075, 0.018, T_CONE, segs=10)
    return pb


def main():
    os.makedirs(OUT_DIR, exist_ok=True)
    builders = [
        build_variant_0_deciduous(),
        build_variant_1_conifer(),
        build_variant_2_shrub(),
        build_variant_3_barrier(),
        build_variant_4_tirewall(),
        build_variant_5_marshal(),
        build_variant_6_tent(),
        build_variant_7_cones_board(),
    ]

    ecken = []
    indizes = []
    teile = []
    for pb in builders:
        vs, idxs = pb.finalize_normalized()
        assert vs and idxs, f"{pb.name}: empty mesh"
        assert len(vs) < 65536, f"{pb.name}: >65535 verts ({len(vs)})"
        ys = [v[1] for v in vs]
        assert abs(min(ys)) < 1e-4 and abs(max(ys) - 1.0) < 1e-4, f"{pb.name}: not height-normalized [{min(ys)}, {max(ys)}]"
        for v in vs:
            if not all(math.isfinite(c) for c in v):
                raise AssertionError(f"{pb.name}: NaN/Inf vertex")
        ecke0 = len(ecken)
        index0 = len(indizes)
        ecken.extend(vs)
        indizes.extend(idxs)
        teile.append({
            "name": pb.name,
            "variante": pb.variante,
            "tex": 0,
            "ecke0": ecke0,
            "ecken": len(vs),
            "index0": index0,
            "indizes": len(idxs),
        })
        print(f"  OK var={pb.variante} {pb.name:24s} verts={len(vs):4d} tris={len(idxs)//3:4d}")

    bin_path = os.path.join(OUT_DIR, "modell.bin")
    json_path = os.path.join(OUT_DIR, "modell.json")
    index_ab = len(ecken) * 32
    with open(bin_path, "wb") as f:
        for e in ecken:
            f.write(struct.pack("<8f", *e))
        f.write(struct.pack("<%dH" % len(indizes), *indizes))

    meta = {
        "v": 2,
        "titel": "Rollrennstrecken-Teppich 1:50 Miniatur-Props",
        "texturen": [{"datei": "atlas.webp", "wdh": False}],
        "normal": "atlas_n.webp",
        "varianten": len(builders),
        "teile": teile,
        "ecken": len(ecken),
        "indizes": len(indizes),
        "indexAb": index_ab,
        "autor": "OmegaSim",
        "lizenz": "AGPL-3.0",
    }
    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    sz = os.path.getsize(bin_path)
    assert sz == index_ab + len(indizes) * 2
    print(f"\nDONE: {len(builders)} 1:50 Teppich prop variants exported | verts={len(ecken)} tris={len(indizes)//3} | bin={sz/1024:.1f} KB")


if __name__ == "__main__":
    main()
