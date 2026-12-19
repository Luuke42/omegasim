#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Models high-detail VR 3D interiors in Blender 5.3.1 for all 36 missing/low-poly
drivable cars in OmegaSim (excluding the 9 native-interior cars and rcflug).

Run via:
    blender --background --python tools/vr_interiors_blender.py

Exports img/autos/<id>/cockpit.bin (<8f vertices + <H uint16 indices) and cockpit.json
in native OmegaSim coordinates (+x left, +y up, +z forward).
"""
import io
import json
import math
import os
import struct
import sys

import bpy
import bmesh
from mathutils import Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS_DIR = os.path.join(REPO, "img", "autos")

NATIVE_OK = {
    "audirs5", "p992gt3r", "mustanggt3", "fusca", "kaefer",
    "caravelle", "spider", "capri_gr5", "rally_yaris",
}
SKIP = {"rcflug"}

RALLY_IDS = {
    "rally_205t16", "rally_alpine", "rally_celica", "rally_cosworth", "rally_delta",
    "rally_e30", "rally_escort1800", "rally_evo6", "rally_fiat131", "rally_fulvia",
    "rally_impreza", "rally_mini", "rally_porsche911", "rally_quattro", "rally_r5turbo",
    "rally_rs200", "rally_s4", "rally_stratos", "fmccentre04", "saxxon",
}
F1_IDS = {"formel26"}
LOWPOLY_OLD_INT = {
    "archerr9", "boxer96", "carson96", "cavallo360", "fmcgt4",
    "kongei", "lynx220", "morley900", "nsx", "saxxon", "spirit300", "vortexgt",
}

# Atlas tile coordinates (col, row) matching tools/vr_cockpit_atlas.py
T_ALCANTARA = (0, 0)
T_CARBON = (1, 0)
T_LEATHER = (2, 0)
T_ALU = (3, 0)
T_CAGE = (0, 1)
T_HARNESS = (1, 1)
T_WHEEL_SUEDE = (2, 1)
T_FLOOR = (3, 1)
T_RALLY_GAUGE = (0, 2)
T_GT3_DASH = (1, 2)
T_F1_WHEEL = (2, 2)
T_SWITCHES = (3, 2)
T_TRIM = (0, 3)
T_SEAT_SHELL = (1, 3)
T_MIRROR = (2, 3)
T_EXTING = (3, 3)


def _percentile(vals, q):
    if not vals:
        return 0.0
    s = sorted(vals)
    idx = min(len(s) - 1, max(0, int(round((len(s) - 1) * q))))
    return s[idx]


def measure_car_hull(car_dir):
    meta = json.load(open(os.path.join(car_dir, "auto.json"), encoding="utf-8"))
    raw = open(os.path.join(car_dir, "auto.bin"), "rb").read()
    body_pts = []
    for t in meta.get("teile", []):
        if t.get("gruppe") == "rad" or t.get("rolle") == "rad":
            continue
        e0, ne = int(t.get("ecke0", 0)), int(t.get("ecken", 0))
        step = max(1, ne // 1200)
        for k in range(0, ne, step):
            x, y, z = struct.unpack_from("<3f", raw, (e0 + k) * 32)
            body_pts.append((x, y, z))
    if not body_pts:
        return None
    xs = [p[0] for p in body_pts]
    ys = [p[1] for p in body_pts]
    zs = [p[2] for p in body_pts]
    bx_min, bx_max = min(xs), max(xs)
    by_min, by_max = min(ys), max(ys)
    bz_min, bz_max = min(zs), max(zs)
    L = bz_max - bz_min
    z_mid = (bz_min + bz_max) * 0.5
    half_w = min(abs(bx_min), abs(bx_max))
    if half_w < 0.5:
        half_w = (bx_max - bx_min) * 0.5

    # Roof height in central cabin zone
    cab_y = [p[1] for p in body_pts if abs(p[0]) < half_w * 0.52 and (z_mid - 0.24 * L) <= p[2] <= (z_mid + 0.16 * L)]
    y_roof = _percentile(cab_y, 0.96) if cab_y else by_max * 0.94
    y_roof = max(0.88, min(by_max, y_roof))

    # Cowl / beltline height just ahead of windshield
    cowl_y = [p[1] for p in body_pts if abs(p[0]) < half_w * 0.48 and (z_mid + 0.20 * L) <= p[2] <= (z_mid + 0.34 * L)]
    raw_cowl = _percentile(cowl_y, 0.88) if cowl_y else y_roof * 0.60
    y_cowl = max(y_roof * 0.48, min(y_roof * 0.68, raw_cowl))

    # Floor height stays cleanly above undertray
    y_floor = max(0.14, min(y_cowl - 0.28, max(by_min + 0.08, 0.18)))

    # Cabin width measured strictly inside body hull at beltline height
    belt_x = [abs(p[0]) for p in body_pts if y_floor + 0.10 <= p[1] <= y_cowl + 0.08 and (z_mid - 0.16 * L) <= p[2] <= (z_mid + 0.14 * L)]
    cw_raw = _percentile(belt_x, 0.85) if belt_x else half_w
    cw = max(0.56, min(half_w * 0.78, cw_raw * 0.82))

    # Z bounds for cabin
    z_front = z_mid + 0.22 * L  # firewall / windshield base
    z_rear = z_mid - 0.22 * L   # rear bulkhead / roll hoop
    return {
        "bx_min": bx_min, "bx_max": bx_max,
        "by_min": by_min, "by_max": by_max,
        "bz_min": bz_min, "bz_max": bz_max,
        "L": L, "half_w": half_w, "cw": cw,
        "y_floor": y_floor, "y_cowl": y_cowl, "y_roof": y_roof,
        "z_front": z_front, "z_rear": z_rear, "z_mid": z_mid,
        "meta": meta,
    }


def _uv_tile(bm, uv_layer, tile, u_scale=1.0, v_scale=1.0, full_fit=False, face_filter=None):
    col, row = tile
    pad = 0.008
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
                lv = 1.0 - (co.y - y0) / max(1e-5, yr)
                # Flip U so facing -Z (looking forward +Z) reads left-to-right correctly (+x is left)
                if f.normal.z < -0.2:
                    lu = 1.0 - lu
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


class PartBuilder:
    def __init__(self, name, gruppe="cockpit", rolle="cockpit", rough=0.80, metal=0.05):
        self.name = name
        self.gruppe = gruppe
        self.rolle = rolle
        self.rough = rough
        self.metal = metal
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
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        verts = res["verts"]
        vset = set(verts)
        edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
        faces_before = set(self.bm.faces)
        if bevel > 0.0 and edges:
            bres = bmesh.ops.bevel(
                self.bm, geom=edges, offset=bevel, offset_type="OFFSET",
                segments=segs, profile=0.55, affect="EDGES", clamp_overlap=True,
            )
            for v in bres.get("verts", []):
                vset.add(v)
        new_faces = [f for f in self.bm.faces if f not in faces_before or all(v in vset for v in f.verts)]
        # Re-update normals for box mapping
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=u_scale, v_scale=v_scale, full_fit=full_fit, face_filter=new_faces)

    def add_tube(self, p0, p1, radius, tile, segs=10, r1=None):
        v0 = Vector(p0)
        v1 = Vector(p1)
        diff = v1 - v0
        length = diff.length
        if length < 1e-4:
            return
        mid = (v0 + v1) * 0.5
        z_axis = Vector((0.0, 0.0, 1.0))
        rot = z_axis.rotation_difference(diff.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation(mid) @ rot
        faces_before = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=True, cap_tris=True, segments=segs,
            radius1=radius, radius2=radius if r1 is None else r1,
            depth=length, matrix=mat,
        )
        new_faces = [f for f in self.bm.faces if f not in faces_before]
        self.bm.normal_update()
        _uv_tile(self.bm, self.uv_layer, tile, u_scale=2.0, v_scale=2.0, face_filter=new_faces)

    def add_torus_rim(self, center, major_r, minor_r, tile, major_segs=28, minor_segs=10, flat_bottom=False, arc_start=0.0, arc_end=math.tau):
        cx, cy, cz = center
        is_closed = abs((arc_end - arc_start) - math.tau) < 1e-3
        rings = major_segs if is_closed else (major_segs + 1)
        ring_verts = []
        for i in range(rings):
            t = arc_start + (arc_end - arc_start) * (float(i) / major_segs)
            ca, sa = math.cos(t), math.sin(t)
            rx = ca * major_r
            ry = sa * major_r
            if flat_bottom and ry < -major_r * 0.72:
                ry = -major_r * 0.72
            rad_dir = Vector((ca, sa, 0.0))
            pts = []
            for j in range(minor_segs):
                p = float(j) / minor_segs * math.tau
                off = rad_dir * (math.cos(p) * minor_r) + Vector((0.0, 0.0, math.sin(p) * minor_r))
                pts.append(self.bm.verts.new(Vector((cx + rx, cy + ry, cz)) + off))
            ring_verts.append((t, pts))

        col, row = tile
        pad = 0.008
        u0, v0 = col * 0.25 + pad, row * 0.25 + pad
        du, dv = 0.25 - 2.0 * pad, 0.25 - 2.0 * pad

        count = major_segs if is_closed else major_segs
        for i in range(count):
            t_a, r_a = ring_verts[i]
            t_b, r_b = ring_verts[(i + 1) % len(ring_verts)]
            # Map yellow 12-o'clock stripe right onto top center (angle = pi/2 -> u = 0.5)
            def _u_ang(ang):
                d = math.atan2(math.sin(ang - math.pi * 0.5), math.cos(ang - math.pi * 0.5))
                return max(0.0, min(1.0, 0.5 + d / 1.4))
            ua = _u_ang(t_a)
            ub = _u_ang(t_b)
            for j in range(minor_segs):
                jn = (j + 1) % minor_segs
                try:
                    f = self.bm.faces.new((r_a[j], r_b[j], r_b[jn], r_a[jn]))
                    va = j / float(minor_segs)
                    vb = jn / float(minor_segs)
                    f.loops[0][self.uv_layer].uv = (u0 + ua * du, v0 + va * dv)
                    f.loops[1][self.uv_layer].uv = (u0 + ub * du, v0 + va * dv)
                    f.loops[2][self.uv_layer].uv = (u0 + ub * du, v0 + vb * dv)
                    f.loops[3][self.uv_layer].uv = (u0 + ua * du, v0 + vb * dv)
                except ValueError:
                    pass

    def finalize_to_arrays(self):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        # Split sharp edges (>42 deg) so rounded tubes stay smooth and panels stay crisp
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(42.0)]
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
            tri_idx = []
            for li in poly.loop_indices:
                loop = me.loops[li]
                vi = loop.vertex_index
                v = me.vertices[vi]
                co = v.co
                n = v.normal
                uv = uv_data[li].uv if uv_data else (0.0, 0.0)
                key = (
                    round(co.x, 5), round(co.y, 5), round(co.z, 5),
                    round(n.x, 4), round(n.y, 4), round(n.z, 4),
                    round(uv[0], 4), round(uv[1], 4),
                )
                oi = v_map.get(key)
                if oi is None:
                    oi = len(verts_out)
                    v_map[key] = oi
                    verts_out.append((co.x, co.y, co.z, n.x, n.y, n.z, uv[0], uv[1]))
                tri_idx.append(oi)
            idx_out.extend(tri_idx)

        bpy.data.meshes.remove(me)
        return verts_out, idx_out


def _build_bucket_seat(pb_seat, pb_harness, sx, y_floor, z_seat, w_seat=0.40, h_back=0.66):
    # Seat rails / aluminum brackets
    pb_seat.add_box((sx - w_seat * 0.38, y_floor + 0.04, z_seat + 0.03), (0.04, 0.07, 0.36), T_ALU)
    pb_seat.add_box((sx + w_seat * 0.38, y_floor + 0.04, z_seat + 0.03), (0.04, 0.07, 0.36), T_ALU)
    # Cushion base + thigh bolsters
    pb_seat.add_box((sx, y_floor + 0.11, z_seat + 0.06), (w_seat * 0.88, 0.08, 0.42), T_LEATHER, bevel=0.025, segs=2)
    pb_seat.add_box((sx - w_seat * 0.44, y_floor + 0.17, z_seat + 0.06), (0.09, 0.13, 0.44), T_LEATHER, bevel=0.025, segs=2)
    pb_seat.add_box((sx + w_seat * 0.44, y_floor + 0.17, z_seat + 0.06), (0.09, 0.13, 0.44), T_LEATHER, bevel=0.025, segs=2)
    # Reclined backrest shell + leather front
    tilt = math.radians(-16.0)
    z_bk = z_seat - 0.18
    y_bk = y_floor + 0.12 + h_back * 0.48
    pb_seat.add_box((sx, y_bk, z_bk - 0.035), (w_seat * 0.90, h_back, 0.05), T_SEAT_SHELL, rot_euler=(tilt, 0.0, 0.0), bevel=0.018, segs=2, full_fit=True)
    pb_seat.add_box((sx, y_bk, z_bk + 0.005), (w_seat * 0.72, h_back * 0.92, 0.05), T_LEATHER, rot_euler=(tilt, 0.0, 0.0), bevel=0.016, segs=1)
    # Side torso & HANS head wings
    for sg in (-1.0, 1.0):
        pb_seat.add_box((sx + sg * w_seat * 0.42, y_bk - 0.06, z_bk + 0.08), (0.085, h_back * 0.56, 0.17), T_LEATHER, rot_euler=(tilt, sg * 0.22, 0.0), bevel=0.02, segs=1)
        pb_seat.add_box((sx + sg * w_seat * 0.36, y_bk + h_back * 0.34, z_bk + 0.09), (0.075, h_back * 0.24, 0.20), T_ALCANTARA, rot_euler=(tilt, sg * 0.18, 0.0), bevel=0.02, segs=1)
    # Red 4-point harness straps
    for sg in (-1.0, 1.0):
        pb_harness.add_box((sx + sg * 0.095, y_bk + 0.03, z_bk + 0.045), (0.062, h_back * 0.68, 0.016), T_HARNESS, rot_euler=(tilt, 0.0, 0.0))
        pb_harness.add_box((sx + sg * 0.11, y_floor + 0.155, z_seat + 0.06), (0.062, 0.016, 0.28), T_HARNESS)


def _build_steering_wheel_part(pivot, style, radius=0.165):
    """Build rotatable steering wheel in world coords around pivot (shifted to pivot in loader)."""
    pb = PartBuilder("INT_VR_SteerWheel", gruppe="lenkrad", rolle="cockpit", rough=0.72, metal=0.18)
    px, py, pz = pivot
    if style == "f1":
        # Compact butterfly F1 wheel with LCD centerpiece & grip pods
        pb.add_box((px, py, pz), (0.19, 0.105, 0.028), T_CARBON, bevel=0.008, segs=2)
        pb.add_box((px, py + 0.012, pz - 0.0155), (0.12, 0.068, 0.006), T_F1_WHEEL, full_fit=True)
        for sg in (-1.0, 1.0):
            pb.add_tube((px + sg * 0.115, py - 0.055, pz), (px + sg * 0.125, py + 0.055, pz), 0.020, T_WHEEL_SUEDE, segs=10)
            pb.add_box((px + sg * 0.095, py + 0.055, pz), (0.048, 0.020, 0.020), T_CARBON, bevel=0.005, segs=1)
            pb.add_box((px + sg * 0.095, py - 0.055, pz), (0.048, 0.020, 0.020), T_CARBON, bevel=0.005, segs=1)
            # Shift & clutch paddles behind wheel
            pb.add_box((px + sg * 0.072, py + 0.015, pz + 0.026), (0.045, 0.022, 0.005), T_ALU)
            pb.add_box((px + sg * 0.058, py - 0.032, pz + 0.026), (0.038, 0.018, 0.005), T_ALU)
    elif style == "gt":
        # Flat-bottom GT3 wheel with carbon hub, rotary dials & suede rim
        pb.add_torus_rim(pivot, radius, 0.019, T_WHEEL_SUEDE, major_segs=32, minor_segs=10, flat_bottom=True)
        pb.add_box((px, py, pz + 0.004), (0.15, 0.095, 0.024), T_CARBON, bevel=0.008, segs=2)
        pb.add_box((px, py + 0.01, pz - 0.010), (0.095, 0.052, 0.006), T_F1_WHEEL, full_fit=True)
        for sg in (-1.0, 1.0):
            pb.add_box((px + sg * 0.105, py, pz + 0.006), (0.075, 0.030, 0.012), T_CARBON, bevel=0.004, segs=1)
            pb.add_box((px + sg * 0.092, py + 0.015, pz + 0.032), (0.036, 0.072, 0.006), T_ALU)
        pb.add_box((px, py - radius * 0.36, pz + 0.006), (0.034, radius * 0.62, 0.012), T_CARBON, bevel=0.004, segs=1)
    else:
        # Deep-dish 3-spoke suede Rally wheel with bright yellow 12-o'clock marker
        pb.add_torus_rim(pivot, radius, 0.0195, T_WHEEL_SUEDE, major_segs=32, minor_segs=10, flat_bottom=False)
        hub_z = pz + 0.055
        pb.add_tube((px, py, pz + 0.008), (px, py, hub_z + 0.018), 0.036, T_TRIM, segs=14)
        for sg in (-1.0, 1.0):
            pb.add_tube((px + sg * 0.028, py, hub_z - 0.004), (px + sg * (radius - 0.016), py - 0.01, pz + 0.002), 0.013, T_ALU, segs=8)
        pb.add_tube((px, py - 0.028, hub_z - 0.004), (px, py - (radius - 0.016), pz + 0.002), 0.014, T_ALU, segs=8)
        # Yellow horn button ring / center pad
        pb.add_tube((px, py, hub_z - 0.016), (px, py, hub_z - 0.004), 0.025, T_TRIM, segs=14)
        # Single rally paddle behind right side
        pb.add_box((px - 0.072, py + 0.015, hub_z - 0.008), (0.024, 0.078, 0.005), T_ALU)
    return pb


def build_interior(car_id, hull, style):
    cw = hull["cw"]
    yf = hull["y_floor"]
    yc = hull["y_cowl"]
    yr = hull["y_roof"]
    zf = hull["z_front"]
    zr = hull["z_rear"]
    L = hull["L"]

    parts = []
    pb_dash = PartBuilder("INT_VR_Dash", rough=0.90 if style == "rally" else 0.36, metal=0.04 if style == "rally" else 0.16)
    pb_console = PartBuilder("INT_VR_Console", rough=0.45, metal=0.14)
    pb_gauge = PartBuilder("INT_VR_Gauges", rolle="cockpit_emissive", rough=0.18, metal=0.05)
    pb_shift = PartBuilder("INT_VR_ShiftLED", rolle="cockpit_shift", rough=0.12, metal=0.0)
    pb_controls = PartBuilder("INT_VR_Controls", rough=0.28, metal=0.78)
    pb_seats = PartBuilder("INT_VR_Seats", rough=0.76, metal=0.05)
    pb_harness = PartBuilder("INT_VR_Harness", rough=0.82, metal=0.10)
    pb_cage = PartBuilder("INT_VR_RollCage", rough=0.34, metal=0.72)
    pb_cabin = PartBuilder("INT_VR_Cabin", rough=0.86, metal=0.04)

    if style == "f1":
        dx = 0.0
        z_seat = zr + 0.30
        z_dash = zf + 0.18
        sw_y = yf + 0.42
        sw_z = z_seat + 0.44
        sw_pivot = (dx, sw_y, sw_z)
        vr_eye = (dx, min(yr - 0.11, max(yc + 0.14, yf + 0.56)), z_seat + 0.04)

        # Carbon monocoque tub floor, angled walls, cockpit rim & nose footwell bulkhead
        pb_cabin.add_box((0.0, yf, (z_seat + z_dash) * 0.5), (cw * 0.90, 0.05, z_dash - z_seat + 0.4), T_CARBON, bevel=0.015, segs=1)
        for sg in (-1.0, 1.0):
            pb_cabin.add_box((sg * cw * 0.44, yf + 0.25, (z_seat + z_dash) * 0.5), (0.065, 0.44, z_dash - z_seat + 0.35), T_CARBON, bevel=0.02, segs=2)
            # Padded headrest surround
            pb_seats.add_box((sg * 0.19, yf + 0.54, z_seat - 0.12), (0.085, 0.22, 0.40), T_ALCANTARA, bevel=0.025, segs=2)
        pb_seats.add_box((0.0, yf + 0.10, z_seat + 0.06), (0.38, 0.07, 0.46), T_ALCANTARA, bevel=0.025, segs=2)
        pb_seats.add_box((0.0, yf + 0.34, z_seat - 0.16), (0.38, 0.46, 0.07), T_ALCANTARA, rot_euler=(math.radians(-30.0), 0.0, 0.0), bevel=0.025, segs=2)
        pb_harness.add_box((-0.09, yf + 0.38, z_seat - 0.11), (0.06, 0.36, 0.016), T_HARNESS, rot_euler=(math.radians(-30.0), 0.0, 0.0))
        pb_harness.add_box((0.09, yf + 0.38, z_seat - 0.11), (0.06, 0.36, 0.016), T_HARNESS, rot_euler=(math.radians(-30.0), 0.0, 0.0))
        # Forward footwell bulkhead & pedals
        pb_dash.add_box((0.0, yf + 0.24, z_dash), (cw * 0.85, 0.44, 0.08), T_CARBON, bevel=0.02, segs=1)
        pb_controls.add_box((-0.08, yf + 0.22, z_dash - 0.08), (0.06, 0.14, 0.02), T_ALU, rot_euler=(0.35, 0.0, 0.0))
        pb_controls.add_box((0.08, yf + 0.22, z_dash - 0.08), (0.06, 0.16, 0.02), T_ALU, rot_euler=(0.35, 0.0, 0.0))
        pb_controls.add_tube((0.0, sw_y, sw_z + 0.02), (0.0, sw_y + 0.03, z_dash), 0.022, T_ALU, segs=10)
        # Authentic curved F1 Halo hoop + central titanium pillar
        halo_y_front = yf + 0.50
        halo_y_rear = yf + 0.68
        halo_z_front = sw_z + 0.36
        halo_z_rear = z_seat - 0.18
        pb_cage.add_tube((0.0, yf + 0.38, halo_z_front + 0.12), (0.0, halo_y_front + 0.10, halo_z_front - 0.04), 0.032, T_CARBON, segs=12)
        for sg in (-1.0, 1.0):
            pts_h = []
            for k in range(8):
                u = k / 7.0
                ang = u * math.pi * 0.5
                hx = sg * 0.32 * math.sin(ang)
                hy = halo_y_front + 0.10 + (halo_y_rear - halo_y_front - 0.10) * u
                hz = halo_z_front - 0.04 + (halo_z_rear - (halo_z_front - 0.04)) * u
                pts_h.append((hx, hy, hz))
            for k in range(len(pts_h) - 1):
                pb_cage.add_tube(pts_h[k], pts_h[k + 1], 0.029, T_CARBON, segs=10)
        # Shift light micro bar on cockpit coaming
        pb_shift.add_box((0.0, sw_y + 0.10, sw_z + 0.14), (0.14, 0.016, 0.016), T_F1_WHEEL, full_fit=True)
        # Wing mirrors
        for sg in (-1.0, 1.0):
            pb_cabin.add_box((sg * (cw * 0.66), yf + 0.50, sw_z + 0.24), (0.14, 0.065, 0.04), T_CARBON, bevel=0.01, segs=1)
            pb_cabin.add_box((sg * (cw * 0.66), yf + 0.50, sw_z + 0.218), (0.12, 0.050, 0.006), T_MIRROR, full_fit=True)

        pb_sw = _build_steering_wheel_part(sw_pivot, "f1", radius=0.145)
        for pb in [pb_dash, pb_console, pb_gauge, pb_shift, pb_controls, pb_seats, pb_harness, pb_cage, pb_cabin, pb_sw]:
            if len(pb.bm.verts) > 0:
                parts.append(pb)
        return parts, list(vr_eye), {"pivot": list(sw_pivot), "tilt_deg": 18.0}, None

    # ---- Closed cockpit: RALLY or GT ----
    dx = cw * 0.44  # LHD (+x is left in OmegaSim)
    dash_top = max(yf + 0.44, yc - 0.02)
    z_dash = zf - 0.12
    z_seat = max(zr + 0.24, z_dash - 0.86)
    sw_z = z_dash - 0.24
    sw_y = min(dash_top - 0.02, yf + 0.56)
    sw_pivot = (dx, sw_y, sw_z)
    y_eye = max(dash_top + 0.15, min(yr - 0.14, yf + (yr - yf) * 0.72))
    z_eye = z_seat + 0.02
    vr_eye = (dx, y_eye, z_eye)

    # 1. Floor pan + door sills + rear firewall + roof liner (strictly inside cw)
    pb_cabin.add_box((0.0, yf, (zr + zf) * 0.5), (cw * 1.94, 0.035, (zf - zr) + 0.24), T_FLOOR, u_scale=2.2, v_scale=2.2)
    # Footwell bulkhead
    pb_cabin.add_box((0.0, (yf + dash_top) * 0.5, zf + 0.04), (cw * 1.94, dash_top - yf + 0.08, 0.04), T_TRIM)
    # Rear bulkhead firewall behind seats
    pb_cabin.add_box((0.0, (yf + yr) * 0.48, zr - 0.04), (cw * 1.88, (yr - yf) * 0.84, 0.045), T_CARBON if style == "gt" else T_TRIM)
    # Sculpted door cards with armrests & red pull straps
    door_h = max(0.32, dash_top - yf - 0.02)
    for sg in (-1.0, 1.0):
        pb_cabin.add_box((sg * (cw - 0.025), yf + door_h * 0.5, (zr + zf) * 0.5), (0.05, door_h, zf - zr + 0.04), T_CARBON if style == "gt" else T_FLOOR, bevel=0.015, segs=1)
        pb_cabin.add_box((sg * (cw - 0.065), yf + door_h * 0.62, z_seat + 0.22), (0.045, 0.055, 0.36), T_TRIM, bevel=0.01, segs=1)
        pb_harness.add_box((sg * (cw - 0.055), yf + door_h * 0.46, z_seat + 0.30), (0.014, 0.14, 0.036), T_HARNESS)
    # Subtle A-pillars & thin sun strip / roof liner keeping wide VR sightlines
    for sg in (-1.0, 1.0):
        pb_cabin.add_tube((sg * (cw - 0.04), dash_top, zf - 0.04), (sg * (cw * 0.78), yr - 0.05, z_seat + 0.14), 0.032, T_TRIM, segs=8)
        pb_cabin.add_tube((sg * (cw - 0.04), dash_top, zr + 0.02), (sg * (cw * 0.78), yr - 0.05, zr + 0.16), 0.034, T_TRIM, segs=8)
        pb_cabin.add_tube((sg * (cw * 0.78), yr - 0.05, z_seat + 0.14), (sg * (cw * 0.78), yr - 0.05, zr + 0.16), 0.026, T_TRIM, segs=8)
    # Upper windshield header & sunstrip + interior rearview mirror
    pb_cabin.add_box((0.0, yr - 0.045, z_seat + 0.14), (cw * 1.54, 0.045, 0.10), T_TRIM, bevel=0.01, segs=1)
    pb_cabin.add_tube((0.0, yr - 0.06, z_seat + 0.15), (0.0, yr - 0.12, z_seat + 0.17), 0.009, T_ALU, segs=6)
    pb_cabin.add_box((0.0, yr - 0.13, z_seat + 0.17), (0.19, 0.055, 0.022), T_TRIM, bevel=0.006, segs=1)
    pb_cabin.add_box((0.0, yr - 0.13, z_seat + 0.157), (0.175, 0.045, 0.005), T_MIRROR, full_fit=True)

    # 2. Dashboard, anti-glare cowl, binnacle & center console
    dash_tile = T_ALCANTARA if style == "rally" else T_CARBON
    pb_dash.add_box((0.0, dash_top - 0.12, z_dash + 0.05), (cw * 1.90, 0.24, 0.34), dash_tile, bevel=0.032, segs=2)
    # Upper anti-glare coaming
    pb_dash.add_box((0.0, dash_top + 0.01, z_dash + 0.08), (cw * 1.84, 0.04, 0.30), T_ALCANTARA, bevel=0.015, segs=2)
    # Driver instrument binnacle hood
    pb_dash.add_box((dx, dash_top + 0.045, z_dash - 0.03), (0.36, 0.11, 0.20), T_ALCANTARA, bevel=0.02, segs=2)
    # Illuminated Instrument Cluster & Shift LED bar
    gauge_tile = T_RALLY_GAUGE if style == "rally" else T_GT3_DASH
    pb_gauge.add_box((dx, dash_top - 0.012, z_dash - 0.115), (0.28, 0.125, 0.014), gauge_tile, rot_euler=(math.radians(10.0), 0.0, 0.0), full_fit=True)
    pb_shift.add_box((dx, dash_top + 0.068, z_dash - 0.095), (0.22, 0.018, 0.018), T_GT3_DASH, full_fit=True)

    # Center transmission tunnel + angled switch panel / tripmeter
    pb_console.add_box((0.0, yf + 0.13, (z_seat + zf) * 0.5), (0.24, 0.22, (zf - z_seat) + 0.08), T_CARBON, bevel=0.022, segs=2)
    pb_console.add_box((0.0, dash_top - 0.16, z_dash - 0.11), (0.26, 0.26, 0.12), T_CARBON, rot_euler=(math.radians(22.0), 0.0, 0.0), bevel=0.016, segs=2)
    pb_gauge.add_box((0.0, dash_top - 0.14, z_dash - 0.172), (0.21, 0.19, 0.012), T_SWITCHES, rot_euler=(math.radians(22.0), 0.0, 0.0), full_fit=True)

    # 3. Steering column, hydraulic handbrake, sequential shifter & aluminum pedal box
    pb_controls.add_tube((dx, sw_y, sw_z + 0.04), (dx, dash_top - 0.06, z_dash + 0.08), 0.028, T_TRIM, segs=10)
    # Stalk switches
    for sg in (-1.0, 1.0):
        pb_controls.add_tube((dx + sg * 0.03, sw_y + 0.01, sw_z + 0.06), (dx + sg * 0.11, sw_y + 0.025, sw_z + 0.06), 0.008, T_TRIM, segs=6)
    # Sequential gear shifter
    pb_controls.add_tube((0.04, yf + 0.22, z_dash - 0.28), (0.04, yf + (0.58 if style == "rally" else 0.46), z_dash - 0.30), 0.011, T_ALU, segs=8)
    pb_controls.add_box((0.04, yf + (0.61 if style == "rally" else 0.49), z_dash - 0.30), (0.038, 0.075, 0.038), T_CARBON, bevel=0.01, segs=2)
    # Vertical hydraulic rally handbrake lever
    if style == "rally":
        pb_controls.add_tube((-0.05, yf + 0.22, z_dash - 0.34), (-0.05, yf + 0.62, z_dash - 0.40), 0.011, T_ALU, segs=8)
        pb_controls.add_tube((-0.05, yf + 0.56, z_dash - 0.39), (-0.05, yf + 0.69, z_dash - 0.41), 0.018, T_EXTING, segs=8)
    # 3 Aluminum pedals (clutch / brake / gas)
    for px_off, ph in [(0.11, 0.11), (0.0, 0.12), (-0.11, 0.14)]:
        pb_controls.add_box((dx + px_off, yf + 0.15, zf - 0.07), (0.052, ph, 0.016), T_ALU, rot_euler=(math.radians(22.0), 0.0, 0.0))

    # 4. Contoured Bucket Seat(s) + Red 4/6-point Harnesses
    seat_h = max(0.54, min(0.74, (yr - yf) * 0.68))
    _build_bucket_seat(pb_seats, pb_harness, dx, yf, z_seat, w_seat=min(0.42, cw * 0.62), h_back=seat_h)
    if style == "rally":
        # Co-driver bucket seat
        _build_bucket_seat(pb_seats, pb_harness, -dx, yf, z_seat - 0.03, w_seat=min(0.40, cw * 0.58), h_back=seat_h * 0.96)
    # Fire extinguisher mounted on passenger floor / rear bulkhead
    pb_harness.add_tube((-dx * 0.85, yf + 0.08, z_dash - 0.16), (-dx * 0.42, yf + 0.08, z_dash - 0.16), 0.058, T_EXTING, segs=12)

    # 5. Full Tubular Steel Roll Cage (Rally white-grey / GT gunmetal)
    rc_r = 0.021
    for sg in (-1.0, 1.0):
        # Main hoop vertical legs + door intrusion bars + front A-pillar bar
        pb_cage.add_tube((sg * (cw - 0.06), yf + 0.04, zr + 0.16), (sg * (cw * 0.76), yr - 0.08, zr + 0.18), rc_r, T_CAGE, segs=8)
        pb_cage.add_tube((sg * (cw * 0.76), yr - 0.08, zr + 0.18), (sg * (cw * 0.76), yr - 0.08, z_seat + 0.14), rc_r, T_CAGE, segs=8)
        pb_cage.add_tube((sg * (cw * 0.76), yr - 0.08, z_seat + 0.14), (sg * (cw - 0.06), dash_top - 0.04, z_dash + 0.08), rc_r, T_CAGE, segs=8)
        # Door X / diagonal bar
        pb_cage.add_tube((sg * (cw - 0.06), yf + 0.10, zr + 0.18), (sg * (cw - 0.06), dash_top - 0.14, z_dash), 0.017, T_CAGE, segs=8)
    # Main hoop crossbar & harness bar & rear diagonal brace
    pb_cage.add_tube((-(cw * 0.76), yr - 0.08, zr + 0.18), (cw * 0.76, yr - 0.08, zr + 0.18), rc_r, T_CAGE, segs=8)
    pb_cage.add_tube((-(cw - 0.06), yf + seat_h * 0.65, zr + 0.17), (cw - 0.06, yf + seat_h * 0.65, zr + 0.17), 0.018, T_CAGE, segs=8)
    pb_cage.add_tube((-(cw * 0.70), yr - 0.10, zr + 0.18), (cw - 0.08, yf + 0.12, zr + 0.16), 0.018, T_CAGE, segs=8)
    pb_cage.add_tube((cw * 0.70, yr - 0.10, zr + 0.18), (-(cw - 0.08), yf + 0.12, zr + 0.16), 0.018, T_CAGE, segs=8)

    # 6. Separate rotatable Steering Wheel
    pb_sw = _build_steering_wheel_part(sw_pivot, style, radius=0.165 if style == "rally" else 0.155)

    # Window cutout box ONLY for single-mesh opaque-window Rally cars (rally_*)
    cutout_win = None
    if car_id.startswith("rally_"):
        cutout_win = {
            "min": [round(-cw * 1.08, 3), round(dash_top + 0.015, 3), round(z_seat - 0.05, 3)],
            "max": [round(cw * 1.08, 3), round(yr - 0.05, 3), round(zf + 0.34, 3)],
        }

    for pb in [pb_dash, pb_console, pb_gauge, pb_shift, pb_controls, pb_seats, pb_harness, pb_cage, pb_cabin, pb_sw]:
        if len(pb.bm.verts) > 0:
            parts.append(pb)

    return parts, [round(v, 4) for v in vr_eye], {"pivot": [round(v, 4) for v in sw_pivot], "tilt_deg": 20.0}, cutout_win


def export_cockpit(car_id, hull, style):
    parts, vr_eye, lenkrad, cutout_win = build_interior(car_id, hull, style)
    ecken = []
    indizes = []
    teile = []
    for pb in parts:
        vs, idxs = pb.finalize_to_arrays()
        if not vs or not idxs:
            continue
        ecke0 = len(ecken)
        index0 = len(indizes)
        assert len(vs) < 65536, f"{car_id}/{pb.name}: >65535 verts ({len(vs)})"
        ecken.extend(vs)
        indizes.extend(idxs)
        teile.append({
            "name": pb.name,
            "gruppe": pb.gruppe,
            "rolle": pb.rolle,
            "ecke0": ecke0,
            "ecken": len(vs),
            "index0": index0,
            "indizes": len(idxs),
            "rough": pb.rough,
            "metal": pb.metal,
        })

    out_dir = os.path.join(AUTOS_DIR, car_id)
    bin_path = os.path.join(out_dir, "cockpit.bin")
    json_path = os.path.join(out_dir, "cockpit.json")
    index_ab = len(ecken) * 32
    with open(bin_path, "wb") as f:
        for e in ecken:
            f.write(struct.pack("<8f", *e))
        f.write(struct.pack("<%dH" % len(indizes), *indizes))

    meta = {
        "version": 1,
        "style": style,
        "atlas": "img/autos/vr_cockpit_atlas.webp",
        "atlas_n": "img/autos/vr_cockpit_atlas_n.webp",
        "vr_eye": vr_eye,
        "hide_old_interior": car_id in LOWPOLY_OLD_INT,
        "lenkrad": lenkrad,
        "ecken": len(ecken),
        "indizes": len(indizes),
        "indexAb": index_ab,
        "schritt": 32,
        "teile": teile,
    }
    if cutout_win is not None:
        meta["cutout_win"] = cutout_win

    with io.open(json_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    # Validation
    actual_sz = os.path.getsize(bin_path)
    expected_sz = index_ab + len(indizes) * 2
    assert actual_sz == expected_sz, f"{car_id}: size mismatch {actual_sz} != {expected_sz}"
    assert len(ecken) >= 1200, f"{car_id}: too few vertices ({len(ecken)})"
    assert len(indizes) >= 3000, f"{car_id}: too few indices ({len(indizes)})"
    assert any(t["gruppe"] == "lenkrad" for t in teile), f"{car_id}: missing steering wheel"
    for e in ecken:
        if not all(math.isfinite(c) for c in e):
            raise AssertionError(f"{car_id}: NaN/Inf in cockpit vertex")
    assert hull["bx_min"] < vr_eye[0] < hull["bx_max"], f"{car_id}: vr_eye X out of bounds {vr_eye}"
    assert hull["bz_min"] < vr_eye[2] < hull["bz_max"], f"{car_id}: vr_eye Z out of bounds {vr_eye}"
    assert vr_eye[1] < hull["y_roof"] + 0.15, f"{car_id}: vr_eye Y above roof {vr_eye} vs {hull['y_roof']}"

    return len(ecken), len(indizes), actual_sz


def main():
    targets = sorted(
        d for d in os.listdir(AUTOS_DIR)
        if os.path.isdir(os.path.join(AUTOS_DIR, d))
        and d not in NATIVE_OK
        and d not in SKIP
        and os.path.isfile(os.path.join(AUTOS_DIR, d, "auto.json"))
    )
    print(f"Blender {bpy.app.version_string}: Modeling VR interiors for {len(targets)} cars...")
    total_bytes = 0
    min_v = 10**9
    max_v = 0
    for cid in targets:
        hull = measure_car_hull(os.path.join(AUTOS_DIR, cid))
        assert hull is not None, f"Failed to measure hull for {cid}"
        style = "f1" if cid in F1_IDS else ("rally" if cid in RALLY_IDS else "gt")
        nv, ni, sz = export_cockpit(cid, hull, style)
        total_bytes += sz
        min_v = min(min_v, nv)
        max_v = max(max_v, nv)
        print(f"  OK {cid:18s} [{style:5s}] verts={nv:5d} tris={ni//3:5d} bin={sz//1024:3d}KB eye={[round(x,2) for x in json.load(open(os.path.join(AUTOS_DIR,cid,'cockpit.json')))['vr_eye']]}")

    print(f"\nDONE: {len(targets)} VR cockpits exported | min_verts={min_v} max_verts={max_v} | total={total_bytes/1048576:.2f} MB")


if __name__ == "__main__":
    main()
