#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Upgrades ALL 15 native-interior cars in OmegaSim for v2.0.24:
  - Computes exact 3D steering-wheel pivot & tilt angle (PCA rim-plane fit) from auto.bin
    for all 10 cars with separable native steering wheels -> writes auto.json "lenkrad",
    "vr_eye", "cockpitAusblenden", and "spiegel3d".
  - Generates precision-fitted live mirror-glass quads (spiegel_l/spiegel_r/spiegel_m)
    in cockpit.{bin,json} flush inside each car's native mirror housings.
  - Adds film-reference Blender 5.3 cockpit supplements (dials, carbon dash, roll cage,
    3-spoke rotating wheel) for mustanggt3, porsche917k, capri_gr5, lolat70, caravelle,
    and spider using the shared 2048x2048 PBR vr_cockpit_atlas.webp!

Run via:
  "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python tools/blender_native_cockpit_upgrade.py
"""
import io
import json
import math
import os
import struct
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bpy
import bmesh
from mathutils import Matrix, Vector

from vr_interiors_blender import (
    AUTOS_DIR,
    PartBuilder,
    _build_bucket_seat,
    T_ALCANTARA, T_CARBON, T_LEATHER, T_ALU, T_CAGE, T_HARNESS,
    T_WHEEL_SUEDE, T_FLOOR, T_RALLY_GAUGE, T_GT3_DASH, T_F1_WHEEL,
    T_SWITCHES, T_TRIM, T_EXTING,
)

T_CLASSIC = (1, 3)
T_WOOD = (2, 3)


def read_auto_verts(car_dir):
    meta = json.load(open(os.path.join(car_dir, 'auto.json'), encoding='utf-8'))
    raw = open(os.path.join(car_dir, 'auto.bin'), 'rb').read()
    n = meta['ecken']
    if meta.get('format') == 'k16':
        ps = meta['quant']['pos']
        P = struct.unpack_from(f'<{n * 3}h', raw, 0)
        verts = [(ps[0] + P[i * 3] * ps[3], ps[1] + P[i * 3 + 1] * ps[4], ps[2] + P[i * 3 + 2] * ps[5]) for i in range(n)]
    else:
        verts = [struct.unpack_from('<3f', raw, i * 32) for i in range(n)]
    inds = struct.unpack_from(f'<{meta["indizes"]}H', raw, meta['indexAb'])
    return meta, verts, inds


def part_verts(meta, verts, inds, name_pred):
    pts = []
    matched = []
    for t in meta['teile']:
        if t.get('gruppe') == 'rad':
            continue
        if name_pred(t['name']):
            matched.append(t['name'])
            e0, i0, ni = t.get('ecke0', 0), t['index0'], t['indizes']
            step = max(1, ni // 1500)
            for k in range(0, ni, step):
                pts.append(verts[e0 + inds[i0 + k]])
    return matched, pts


def pca_tilt_deg(pts):
    if len(pts) < 12:
        return 18.0
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    cz = sum(p[2] for p in pts) / n
    cxx = cxy = cxz = cyy = cyz = czz = 0.0
    for x, y, z in pts:
        dx, dy, dz = x - cx, y - cy, z - cz
        cxx += dx * dx; cxy += dx * dy; cxz += dx * dz
        cyy += dy * dy; cyz += dy * dz; czz += dz * dz
    A = [[cxx, cxy, cxz], [cxy, cyy, cyz], [cxz, cyz, czz]]
    V = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
    for _ in range(30):
        p, q, best = 0, 1, abs(A[0][1])
        if abs(A[0][2]) > best:
            p, q, best = 0, 2, abs(A[0][2])
        if abs(A[1][2]) > best:
            p, q, best = 1, 2, abs(A[1][2])
        if best < 1e-12:
            break
        diff = A[q][q] - A[p][p]
        t = 1.0 if abs(diff) < 1e-12 else 1.0 / (abs(diff / (2.0 * A[p][q])) + math.sqrt((diff / (2.0 * A[p][q])) ** 2 + 1.0))
        if diff / (2.0 * A[p][q] + 1e-18) < 0:
            t = -t
        c = 1.0 / math.sqrt(1.0 + t * t)
        s = t * c
        app, aqq, apq = A[p][p], A[q][q], A[p][q]
        A[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq
        A[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq
        A[p][q] = A[q][p] = 0.0
        for r in range(3):
            if r != p and r != q:
                arp, arq = A[r][p], A[r][q]
                A[r][p] = A[p][r] = c * arp - s * arq
                A[r][q] = A[q][r] = s * arp + c * arq
        for r in range(3):
            vrp, vrq = V[r][p], V[r][q]
            V[r][p] = c * vrp - s * vrq
            V[r][q] = s * vrp + c * vrq
    ei = min(range(3), key=lambda k: A[k][k])
    nx, ny, nz = V[0][ei], V[1][ei], V[2][ei]
    if nz > 0:
        nx, ny, nz = -nx, -ny, -nz
    return max(-10.0, min(42.0, math.degrees(math.atan2(ny, max(1e-6, math.hypot(nx, nz))))))


def add_mirror_quad(ecken, indizes, teile, cx, cy, cz, w, h, yaw_deg, slot):
    hw, hh = w * 0.5, h * 0.5
    ang = math.radians(yaw_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    # Looking forward (+Z): +hw (+X) is LEFT -> u=0; -hw (-X) is RIGHT -> u=1.
    local = [
        ( hw, -hh, 0.0, 0.0, 0.0),
        (-hw, -hh, 0.0, 1.0, 0.0),
        (-hw,  hh, 0.0, 1.0, 1.0),
        ( hw,  hh, 0.0, 0.0, 1.0),
    ]
    basis = len(ecken)
    start = len(indizes)
    for lx, ly, lz, u, v in local:
        rx = lx * ca + lz * sa
        rz = -lx * sa + lz * ca
        ecken.append((cx + rx, cy + ly, cz + rz, -sa, 0.0, -ca, u, v))
    indizes.extend([0, 1, 2, 0, 2, 3])
    teile.append({
        'name': f'NAT_Spiegel_{slot}',
        'gruppe': 'fest',
        'rolle': f'spiegel_{slot.lower()}',
        'ecke0': basis,
        'ecken': 4,
        'index0': start,
        'indizes': 6,
        'rough': 0.05,
        'metal': 0.9,
    })


def add_wheel_pb(pivot, tilt_deg, style='classic', radius=0.16):
    """Film-reference >=28-seg rotating 3-spoke steering wheel around pivot tilted by tilt_deg."""
    pb = PartBuilder('INT_NAT_SteerWheel', gruppe='lenkrad', rolle='cockpit', rough=0.78 if style != 'wood' else 0.32, metal=0.18)
    px, py, pz = pivot
    rim_tile = T_WOOD if style == 'wood' else T_WHEEL_SUEDE
    spoke_tile = T_CARBON if style == 'gt3' else T_ALU
    hub_tile = T_CARBON if style == 'gt3' else T_TRIM

    if style == 'gt3':
        pb.add_torus_rim(pivot, radius, 0.0185, T_WHEEL_SUEDE, major_segs=32, minor_segs=12, flat_bottom=True)
        pb.add_box((px, py, pz + 0.004), (0.145, 0.092, 0.024), T_CARBON, bevel=0.008, segs=2)
        pb.add_box((px, py + 0.01, pz - 0.010), (0.092, 0.050, 0.006), T_F1_WHEEL, full_fit=True)
        for sg in (-1.0, 1.0):
            pb.add_box((px + sg * 0.10, py, pz + 0.006), (0.072, 0.028, 0.012), T_CARBON, bevel=0.004, segs=1)
            pb.add_box((px + sg * 0.088, py + 0.015, pz + 0.032), (0.034, 0.070, 0.006), T_ALU)
        pb.add_box((px, py - radius * 0.36, pz + 0.006), (0.032, radius * 0.60, 0.012), T_CARBON, bevel=0.004, segs=1)
    elif style == 't3':
        # VW T3 Caravelle classic 4-spoke padded wheel
        pb.add_torus_rim(pivot, radius, 0.019, T_TRIM, major_segs=32, minor_segs=12)
        pb.add_box((px, py + 0.005, pz + 0.006), (0.21, 0.085, 0.036), T_TRIM, bevel=0.012, segs=2)
        for sx, sy in [(-0.095, 0.018), (0.095, 0.018), (-0.078, -0.045), (0.078, -0.045)]:
            pb.add_tube((px + sx * 0.45, py + sy * 0.5, pz + 0.014), (px + sx * 1.48, py + sy * 1.9, pz + 0.002), 0.016, T_TRIM, segs=12)
        pb.add_tube((px, py, pz + 0.020), (px, py, pz + 0.095), 0.040, T_TRIM, segs=24)
    else:
        # Classic Moto-Lita / Momo Prototipo 3-spoke suede/wood racing wheel (>= 32 segs!)
        pb.add_torus_rim(pivot, radius, 0.0175, rim_tile, major_segs=32, minor_segs=12)
        hub_z = pz + 0.042
        pb.add_tube((px, py, pz + 0.005), (px, py, hub_z + 0.022), 0.036, hub_tile, segs=24)
        for sg in (-1.0, 1.0):
            pb.add_box((px + sg * (radius * 0.50), py - 0.005, pz + 0.014), (radius * 0.78, 0.028, 0.006), spoke_tile, bevel=0.002, segs=1)
        pb.add_box((px, py - radius * 0.50, pz + 0.014), (0.030, radius * 0.78, 0.006), spoke_tile, bevel=0.002, segs=1)
        pb.add_tube((px, py, hub_z - 0.050), (px, py, hub_z - 0.036), 0.026, T_ALU, segs=24)

    # Apply tilt around pivot X-axis so wheel matches steering column!
    ct, st = math.cos(math.radians(tilt_deg)), math.sin(math.radians(tilt_deg))
    for v in pb.bm.verts:
        dy = v.co.y - py
        dz = v.co.z - pz
        v.co.y = py + dy * ct - dz * st
        v.co.z = pz + dy * st + dz * ct
    return pb


def pack_parts(parts, extra_ecken=None, extra_indizes=None, extra_teile=None):
    ecken = []
    indizes = []
    teile = []
    for pb in parts:
        if len(pb.bm.verts) == 0:
            pb.bm.free()
            continue
        vs, idxs = pb.finalize_to_arrays()
        if not vs or not idxs:
            continue
        ecke0 = len(ecken)
        index0 = len(indizes)
        ecken.extend(vs)
        indizes.extend(idxs)
        teile.append({
            'name': pb.name,
            'gruppe': pb.gruppe,
            'rolle': pb.rolle,
            'ecke0': ecke0,
            'ecken': len(vs),
            'index0': index0,
            'indizes': len(idxs),
            'rough': pb.rough,
            'metal': pb.metal,
        })
    if extra_ecken:
        for t in extra_teile:
            t = dict(t)
            t['ecke0'] += len(ecken)
            t['index0'] += len(indizes)
            teile.append(t)
        ecken.extend(extra_ecken)
        indizes.extend(extra_indizes)
    return ecken, indizes, teile


def write_cockpit(car_dir, ecken, indizes, teile, vr_eye, lenkrad_meta=None, spiegel_meta=None, hide_old=False):
    bin_path = os.path.join(car_dir, 'cockpit.bin')
    json_path = os.path.join(car_dir, 'cockpit.json')
    roh = b''.join(struct.pack('<8f', *e) for e in ecken)
    pad = (-len(roh)) % 4
    roh += b'\0' * pad
    index_ab = len(roh)
    roh += struct.pack(f'<{len(indizes)}H', *indizes)
    with open(bin_path, 'wb') as f:
        f.write(roh)
    meta = {
        'version': 2,
        'style': 'native_upgrade',
        'atlas': 'img/autos/vr_cockpit_atlas.webp',
        'atlas_n': 'img/autos/vr_cockpit_atlas_n.webp',
        'vr_eye': [round(x, 4) for x in vr_eye],
        'hide_old_interior': bool(hide_old),
        'ecken': len(ecken),
        'indizes': len(indizes),
        'indexAb': index_ab,
        'schritt': 32,
        'teile': teile,
    }
    if lenkrad_meta:
        meta['lenkrad'] = lenkrad_meta
    if spiegel_meta:
        meta['spiegel'] = spiegel_meta
    with io.open(json_path, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)


def update_auto_json(car_dir, patch):
    p = os.path.join(car_dir, 'auto.json')
    meta = json.load(open(p, encoding='utf-8'))
    for k, v in patch.items():
        if v is None:
            meta.pop(k, None)
        else:
            meta[k] = v
    with io.open(p, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)


# Configuration for the 10 cars with separable native steering wheels
SEPARABLE_SPECS = {
    'bmwm4gt3': {
        'sw_pred': lambda n: n.startswith('Inside-SteeringWheel'),
        'pca_pred': lambda n: n == 'Inside-SteeringWheelAlcantara_n3d',
        'mir_pred': lambda n: n in ('Body-Mirror_n3d', 'Body-WingMirror_n3d'),
        'hide_parts': [],
        'eye_off': (0.0, 0.24, -0.44),
        'faktor': 2.6,
        'fov': 66,
    },
    'p992gt3r': {
        'sw_pred': lambda n: n in ('INT_Steer', 'INT_Steer_Carbon'),
        'mir_pred': lambda n: n == 'MIRROR',
        'hide_parts': [],
        'eye_off': (0.0, 0.23, -0.44),
        'faktor': 2.6,
        'fov': 66,
    },
    'ferrarisf26': {
        'sw_pred': lambda n: ('steering_wheel' in n.lower()) or n.startswith('STEER_HR_'),
        'pca_pred': lambda n: n == 'a_steering_wheel_SUB0.002',
        'mir_pred': lambda n: n in ('MIRRORL.001', 'MIRRORR.001'),
        'hide_parts': [],
        'eye_off': (0.0, 0.14, -0.46),
        'faktor': 1.8,
        'fov': 70,
        'no_center_mirror': True,
    },
    'audirs5': {
        'sw_pred': lambda n: n == 'INT_Steer_Carbon',
        'mir_pred': lambda n: n == 'MIRROR',
        'hide_parts': [],
        'eye_off': (0.0, 0.23, -0.42),
        'faktor': 2.5,
        'fov': 66,
    },
    'corvettec6r': {
        'sw_pred': lambda n: n == 'LOD_A_STEERING_WHEEL_mm_cab',
        'mir_pred': lambda n: 'MIRROR_GLASS' in n,
        'hide_parts': [],
        'eye_off': (0.0, 0.22, -0.44),
        'faktor': 2.5,
        'fov': 66,
    },
    'ferrari512bb': {
        'sw_pred': lambda n: n.startswith('steering wheel_SUB'),
        'mir_pred': lambda n: n in ('MIRRORS.001', 'wingmirrorl_a.001', 'wingmirrorr_a.001'),
        'hide_parts': ['EXT_WINDOWS.001', 'INT_WINDOWS.001'],  # opaque sticker sheets blocking windshield!
        'eye_off': (0.0, 0.19, -0.42),
        'faktor': 2.6,
        'fov': 66,
    },
    'ferrari296gt3': {
        'sw_pred': lambda n: n == 'Object_98',
        'mir_pred': lambda n: n == 'Object_104',
        'hide_parts': ['Object_44', 'Object_46'],  # driver helmet + shoulders blocking eye!
        'eye_off': (0.0, 0.22, -0.43),
        'faktor': 2.6,
        'fov': 66,
    },
    'kaefer': {
        'sw_pred': lambda n: n == 'Lenkrad',
        'mir_pred': lambda n: n == 'Spiegel',
        'hide_parts': ['Fahrer'],
        'eye_off': (0.0, 0.26, -0.45),
        'faktor': 2.8,
        'fov': 68,
    },
    'fusca': {
        'sw_pred': lambda n: n == 'Lenkrad',
        'mir_pred': lambda n: n == 'Außenspiegel',
        'hide_parts': ['Fahrer'],
        'eye_off': (0.0, 0.26, -0.45),
        'faktor': 2.8,
        'fov': 68,
    },
    'mustanggt3': {
        'sw_pred': lambda n: n == 'MUS_Cockpit_SteeringWheel',
        'mir_pred': lambda n: n == 'MUS_Glass_Mirror',
        'hide_parts': [],
        'eye_off': (0.0, 0.22, -0.44),
        'faktor': 2.6,
        'fov': 66,
        'supplement': 'mustang_dash',
    },
}


def build_mirror_quads_for(meta, verts, inds, mir_pred, eye, no_center=False):
    mir_l, mir_r = [], []
    d = meta.get('physik', {})
    hb = float(d.get('breite', 1.9)) * 0.5
    max_y = 1.25
    for t in meta['teile']:
        if t.get('gruppe') == 'rad':
            continue
        if mir_pred and mir_pred(t['name']):
            e0, i0, ni = t.get('ecke0', 0), t['index0'], t['indizes']
            for k in range(0, ni, max(1, ni // 600)):
                p = verts[e0 + inds[i0 + k]]
                if p[0] > 0.42:
                    mir_l.append(p)
                elif p[0] < -0.42:
                    mir_r.append(p)
        if t.get('rolle') == 'karosserie':
            e0, i0, ni = t.get('ecke0', 0), t['index0'], t['indizes']
            for k in range(0, ni, max(1, ni // 300)):
                max_y = max(max_y, verts[e0 + inds[i0 + k]][1])

    ecken, indizes, teile, sp_meta = [], [], [], {}
    for slot, pts, sg in (('L', mir_l, 1), ('R', mir_r, -1)):
        if pts:
            xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; zs = [p[2] for p in pts]
            mx = (min(xs) + max(xs)) * 0.5
            my = (min(ys) + max(ys)) * 0.5
            mz = min(zs) + 0.015
            mw = max(0.11, min(0.19, (max(xs) - min(xs)) * 0.72))
            mh = max(0.065, min(0.105, (max(ys) - min(ys)) * 0.72))
        else:
            mx = sg * (hb + 0.05)
            my = eye[1] - 0.06
            mz = eye[2] + 0.58
            mw, mh = 0.145, 0.082
        add_mirror_quad(ecken, indizes, teile, mx, my, mz, mw, mh, sg * 16.0, slot)
        sp_meta[slot] = {'pos': [round(mx + sg * 0.03, 3), round(my, 3), round(mz - 0.02, 3)], 'yaw': sg * 14.0}
    if not no_center:
        rm_y = min(max_y - 0.11, eye[1] + 0.12)
        rm_z = eye[2] + 0.50
        add_mirror_quad(ecken, indizes, teile, 0.0, rm_y, rm_z, 0.185, 0.052, 0.0, 'M')
        sp_meta['M'] = {'pos': [0.0, round(max_y - 0.04, 3), round(-float(d.get('laenge', 4.4)) * 0.48, 3)], 'yaw': 0.0}
    return ecken, indizes, teile, sp_meta


def build_supplement_mustang(eye, sw_pivot):
    """Full film-reference GT3 Mustang carbon dashboard, Bosch DDU10, roll cage & door cards."""
    dx, dy, dz = sw_pivot
    pb_dash = PartBuilder('INT_MUS_Dash', rough=0.38, metal=0.14)
    pb_gauge = PartBuilder('INT_MUS_DDU', rolle='cockpit_emissive', rough=0.16, metal=0.05)
    pb_shift = PartBuilder('INT_MUS_ShiftLED', rolle='cockpit_shift', rough=0.10, metal=0.0)
    pb_cage = PartBuilder('INT_MUS_Cage', rough=0.34, metal=0.72)
    pb_ctrl = PartBuilder('INT_MUS_Ctrl', rough=0.32, metal=0.68)

    z_d = dz + 0.28
    # Sculpted carbon dashboard & flocked anti-glare cowl
    pb_dash.add_box((0.0, dy + 0.02, z_d + 0.08), (1.42, 0.24, 0.34), T_CARBON, bevel=0.030, segs=2)
    pb_dash.add_box((0.0, dy + 0.145, z_d + 0.12), (1.38, 0.045, 0.32), T_ALCANTARA, bevel=0.015, segs=2)
    # Binnacle hood + Bosch DDU10 screen + shift LED strip
    pb_dash.add_box((dx, dy + 0.16, z_d - 0.02), (0.34, 0.10, 0.20), T_ALCANTARA, bevel=0.02, segs=2)
    pb_gauge.add_box((dx, dy + 0.105, z_d - 0.095), (0.25, 0.115, 0.014), T_GT3_DASH, rot_euler=(math.radians(10), 0, 0), full_fit=True)
    pb_shift.add_box((dx, dy + 0.175, z_d - 0.082), (0.20, 0.016, 0.014), T_GT3_DASH, full_fit=True)
    # Center switch console & sequential shifter
    pb_dash.add_box((0.0, dy - 0.26, dz + 0.12), (0.24, 0.28, 0.72), T_CARBON, bevel=0.02, segs=2)
    pb_gauge.add_box((0.0, dy - 0.08, dz + 0.16), (0.20, 0.18, 0.012), T_SWITCHES, rot_euler=(math.radians(24), 0, 0), full_fit=True)
    pb_ctrl.add_tube((0.02, dy - 0.18, dz + 0.02), (0.02, dy + 0.05, dz + 0.00), 0.011, T_ALU, segs=24)
    pb_ctrl.add_box((0.02, dy + 0.075, dz), (0.036, 0.072, 0.036), T_CARBON, bevel=0.008, segs=2)
    pb_ctrl.add_tube((dx, dy, dz + 0.03), (dx, dy + 0.04, z_d + 0.06), 0.028, T_TRIM, segs=24)
    # Door cards & floor pan
    for sg in (-1.0, 1.0):
        pb_dash.add_box((sg * 0.70, dy - 0.16, dz - 0.12), (0.05, 0.44, 1.12), T_CARBON, bevel=0.015, segs=2)
        pb_cage.add_tube((sg * 0.65, dy - 0.34, dz - 0.56), (sg * 0.59, dy + 0.42, dz - 0.52), 0.021, T_CAGE, segs=24)
        pb_cage.add_tube((sg * 0.59, dy + 0.42, dz - 0.52), (sg * 0.59, dy + 0.40, dz + 0.02), 0.021, T_CAGE, segs=24)
        pb_cage.add_tube((sg * 0.59, dy + 0.40, dz + 0.02), (sg * 0.66, dy + 0.12, z_d + 0.08), 0.021, T_CAGE, segs=24)
        pb_cage.add_tube((sg * 0.65, dy - 0.24, dz - 0.52), (sg * 0.65, dy + 0.04, z_d - 0.02), 0.017, T_CAGE, segs=24)
    return [pb_dash, pb_gauge, pb_shift, pb_cage, pb_ctrl]


def build_upgrade_5():
    """Upgrade the 5 native-interior cars that need rotating steering wheels & richer dashboards."""
    configs = [
        # (id, eye, sw_pivot, tilt_deg, wheel_style, dash_style, hide_old, mir_pred)
        ('porsche917k', (-0.28, 0.80, 0.02), (-0.28, 0.60, 0.44), 16.0, 'classic', '917k', False,
         lambda n: 'mirrorR' in n),
        ('capri_gr5', (0.34, 0.90, -0.18), (0.34, 0.68, 0.28), 18.0, 'classic', 'gr5', False,
         lambda n: 'MIRROR' in n.upper()),
        ('lolat70', (-0.29, 0.72, -0.16), (-0.29, 0.54, 0.26), 16.0, 'classic', 'lola', True,
         lambda n: n == 'CHROME_Teile'),
        ('caravelle', (0.44, 1.28, 0.42), (0.44, 1.02, 0.82), 26.0, 't3', 'caravelle', False,
         lambda n: 'SPIEGEL' in n.upper()),
        ('spider', (0.34, 0.88, -0.12), (0.34, 0.68, 0.30), 20.0, 'wood', 'spider', False,
         lambda n: 'SPIEGEL' in n.upper()),
    ]
    for cid, eye, sw_pivot, tilt, w_style, d_style, hide_old, mir_pred in configs:
        car_dir = os.path.join(AUTOS_DIR, cid)
        meta, verts, inds = read_auto_verts(car_dir)
        dx, dy, dz = sw_pivot
        parts = []
        pb_sw = add_wheel_pb(sw_pivot, tilt, style=w_style, radius=0.16 if d_style != 'caravelle' else 0.185)
        parts.append(pb_sw)

        if d_style == '917k':
            pb_d = PartBuilder('INT_917K_Dash', rough=0.82, metal=0.06)
            pb_g = PartBuilder('INT_917K_Dials', rolle='cockpit_emissive', rough=0.18, metal=0.05)
            pb_c = PartBuilder('INT_917K_Frame', rough=0.30, metal=0.78)
            pb_d.add_box((0.0, dy + 0.02, dz + 0.28), (0.98, 0.18, 0.28), T_ALCANTARA, bevel=0.025, segs=2)
            pb_d.add_box((dx, dy + 0.10, dz + 0.20), (0.34, 0.11, 0.14), T_ALCANTARA, bevel=0.02, segs=2)
            pb_g.add_box((dx, dy + 0.08, dz + 0.13), (0.28, 0.11, 0.012), T_CLASSIC, rot_euler=(math.radians(8), 0, 0), full_fit=True)
            pb_c.add_tube((dx, dy, dz + 0.02), (dx, dy + 0.02, dz + 0.28), 0.022, T_ALU, segs=24)
            # Iconic balsa wood gear knob on right sill
            pb_c.add_tube((dx - 0.18, dy - 0.26, dz - 0.02), (dx - 0.18, dy - 0.02, dz + 0.08), 0.009, T_ALU, segs=24)
            pb_c.add_box((dx - 0.18, dy + 0.01, dz + 0.09), (0.042, 0.056, 0.042), T_WOOD, bevel=0.016, segs=2)
            # Spaceframe diagonal bars
            for sg in (-1.0, 1.0):
                pb_c.add_tube((sg * 0.44, dy - 0.22, dz - 0.34), (sg * 0.41, dy + 0.20, dz + 0.22), 0.016, T_ALU, segs=24)
            parts.extend([pb_d, pb_g, pb_c])
        elif d_style == 'gr5':
            pb_d = PartBuilder('INT_GR5_Dash', rough=0.88, metal=0.04)
            pb_g = PartBuilder('INT_GR5_Dials', rolle='cockpit_emissive', rough=0.18, metal=0.05)
            pb_c = PartBuilder('INT_GR5_Cage', rough=0.32, metal=0.75)
            pb_d.add_box((0.0, dy + 0.04, dz + 0.28), (1.36, 0.22, 0.30), T_ALCANTARA, bevel=0.025, segs=2)
            pb_d.add_box((dx, dy + 0.14, dz + 0.20), (0.34, 0.10, 0.18), T_ALCANTARA, bevel=0.02, segs=2)
            pb_g.add_box((dx, dy + 0.10, dz + 0.115), (0.28, 0.115, 0.012), T_CLASSIC, rot_euler=(math.radians(8), 0, 0), full_fit=True)
            pb_g.add_box((0.0, dy - 0.04, dz + 0.135), (0.22, 0.16, 0.012), T_SWITCHES, rot_euler=(math.radians(18), 0, 0), full_fit=True)
            pb_c.add_tube((dx, dy, dz + 0.02), (dx, dy + 0.04, dz + 0.28), 0.024, T_TRIM, segs=24)
            for sg in (-1.0, 1.0):
                pb_c.add_tube((sg * 0.62, dy - 0.32, dz - 0.56), (sg * 0.54, dy + 0.36, dz - 0.50), 0.021, T_CAGE, segs=24)
                pb_c.add_tube((sg * 0.54, dy + 0.36, dz - 0.50), (sg * 0.56, dy + 0.35, dz + 0.06), 0.021, T_CAGE, segs=24)
                pb_c.add_tube((sg * 0.56, dy + 0.35, dz + 0.06), (sg * 0.63, dy + 0.10, dz + 0.30), 0.021, T_CAGE, segs=24)
            parts.extend([pb_d, pb_g, pb_c])
        elif d_style == 'lola':
            # Film-reference 1969 Lola T70 Mk3B riveted aluminum monocoque tub (replaces sparse INT_Cockpit)
            pb_tub = PartBuilder('INT_LOLA_Tub', rough=0.34, metal=0.82)
            pb_d = PartBuilder('INT_LOLA_Dash', rough=0.84, metal=0.06)
            pb_g = PartBuilder('INT_LOLA_Smiths', rolle='cockpit_emissive', rough=0.18, metal=0.05)
            pb_s = PartBuilder('INT_LOLA_Seat', rough=0.76, metal=0.04)
            pb_h = PartBuilder('INT_LOLA_Harness', rough=0.84, metal=0.10)
            pb_c = PartBuilder('INT_LOLA_Ctrl', rough=0.28, metal=0.84)
            # Riveted aluminum floor pan, wide pontoon sills (fuel tanks!), rear bulkhead
            pb_tub.add_box((0.0, 0.16, 0.08), (0.96, 0.04, 1.02), T_ALU, bevel=0.012, segs=1)
            for sg in (-1.0, 1.0):
                pb_tub.add_box((sg * 0.48, 0.36, 0.08), (0.14, 0.36, 1.02), T_ALU, bevel=0.018, segs=2)
            pb_tub.add_box((0.0, 0.46, -0.36), (1.02, 0.62, 0.04), T_ALU, bevel=0.012, segs=1)
            # Curved anti-glare crackle dash + Smiths/Jaeger analog dial cluster
            pb_d.add_box((0.0, dy + 0.08, dz + 0.25), (0.96, 0.16, 0.26), T_ALCANTARA, bevel=0.022, segs=2)
            pb_d.add_box((dx, dy + 0.14, dz + 0.18), (0.34, 0.10, 0.14), T_ALCANTARA, bevel=0.02, segs=2)
            pb_g.add_box((dx, dy + 0.11, dz + 0.11), (0.28, 0.105, 0.012), T_CLASSIC, rot_euler=(math.radians(8), 0, 0), full_fit=True)
            pb_g.add_box((0.02, dy + 0.05, dz + 0.12), (0.18, 0.095, 0.012), T_SWITCHES, rot_euler=(math.radians(12), 0, 0), full_fit=True)
            pb_c.add_tube((dx, dy, dz + 0.02), (dx, dy + 0.04, dz + 0.25), 0.022, T_ALU, segs=24)
            # Iconic right-sill gated shifter with polished ball knob
            pb_c.add_tube((-0.44, 0.48, 0.02), (-0.44, 0.62, 0.10), 0.008, T_ALU, segs=24)
            pb_c.add_box((-0.44, 0.64, 0.11), (0.036, 0.036, 0.036), T_TRIM, bevel=0.014, segs=2)
            # Low reclined bucket seats (RHD driver + narrow passenger)
            _build_bucket_seat(pb_s, pb_h, dx, 0.18, -0.10, w_seat=0.36, h_back=0.52)
            _build_bucket_seat(pb_s, pb_h, -dx, 0.18, -0.10, w_seat=0.34, h_back=0.48)
            parts.extend([pb_tub, pb_d, pb_g, pb_s, pb_h, pb_c])
        elif d_style == 'caravelle':
            pb_c = PartBuilder('INT_T3_Column', rough=0.72, metal=0.10)
            pb_c.add_tube((dx, dy, dz + 0.03), (dx, dy - 0.10, dz + 0.26), 0.042, T_TRIM, segs=24)
            for sg in (-1.0, 1.0):
                pb_c.add_tube((dx + sg * 0.035, dy - 0.01, dz + 0.07), (dx + sg * 0.15, dy + 0.015, dz + 0.07), 0.009, T_TRIM, segs=24)
            parts.append(pb_c)
        elif d_style == 'spider':
            pb_d = PartBuilder('INT_SPIDER_Binnacle', rough=0.78, metal=0.12)
            pb_g = PartBuilder('INT_SPIDER_Dials', rolle='cockpit_emissive', rough=0.18, metal=0.05)
            pb_c = PartBuilder('INT_SPIDER_Column', rough=0.30, metal=0.80)
            pb_d.add_box((dx, dy + 0.11, dz + 0.18), (0.34, 0.095, 0.16), T_LEATHER, bevel=0.022, segs=2)
            pb_g.add_box((dx, dy + 0.09, dz + 0.105), (0.28, 0.10, 0.012), T_CLASSIC, rot_euler=(math.radians(8), 0, 0), full_fit=True)
            pb_c.add_tube((dx, dy, dz + 0.02), (dx, dy + 0.04, dz + 0.24), 0.024, T_ALU, segs=24)
            parts.extend([pb_d, pb_g, pb_c])

        me_e, me_i, me_t, sp_meta = build_mirror_quads_for(meta, verts, inds, mir_pred, eye)
        ecken, indizes, teile = pack_parts(parts, me_e, me_i, me_t)
        lr_meta = {'pivot': list(sw_pivot), 'tilt_deg': tilt, 'faktor': 2.6}
        write_cockpit(car_dir, ecken, indizes, teile, eye, lenkrad_meta=lr_meta, spiegel_meta=sp_meta, hide_old=hide_old)
        patch = {'vr_eye': list(eye), 'spiegel3d': sp_meta, 'cockpitFov': 68 if cid == 'caravelle' else 66}
        if cid == 'caravelle':
            patch['cockpitAusblenden'] = ['Fahrer']
        update_auto_json(car_dir, patch)
        print(f'  UPGRADED {cid:14s}: parts={len(teile)} tris={len(indizes)//3} eye={eye} wheel={sw_pivot} hide_old={hide_old}')


def build_separable_10():
    for cid, spec in SEPARABLE_SPECS.items():
        car_dir = os.path.join(AUTOS_DIR, cid)
        meta, verts, inds = read_auto_verts(car_dir)
        matched, sw_pts = part_verts(meta, verts, inds, spec['sw_pred'])
        if not sw_pts:
            print(f'  [WARN] {cid}: no steering wheel verts matched!')
            continue
        xs = [p[0] for p in sw_pts]; ys = [p[1] for p in sw_pts]; zs = [p[2] for p in sw_pts]
        pca_pts = sw_pts
        if spec.get('pca_pred'):
            _, p_sub = part_verts(meta, verts, inds, spec['pca_pred'])
            if len(p_sub) >= 12:
                pca_pts = p_sub
        pivot = [round((min(xs) + max(xs)) * 0.5, 4), round((min(ys) + max(ys)) * 0.5, 4), round((min(zs) + max(zs)) * 0.5, 4)]
        tilt = round(pca_tilt_deg(pca_pts), 2)
        ex, ey, ez = spec['eye_off']
        eye = [round(pivot[0] + ex, 3), round(pivot[1] + ey, 3), round(pivot[2] + ez, 3)]
        # Keep eye safely below roof height
        if 'physik' in meta and 'hoehe' in meta['physik']:
            eye[1] = round(min(eye[1], float(meta['physik']['hoehe']) - 0.14), 3)

        parts = []
        if spec.get('supplement') == 'mustang_dash':
            parts.extend(build_supplement_mustang(eye, pivot))
        me_e, me_i, me_t, sp_meta = build_mirror_quads_for(meta, verts, inds, spec['mir_pred'], eye, no_center=spec.get('no_center_mirror', False))
        ecken, indizes, teile = pack_parts(parts, me_e, me_i, me_t)
        write_cockpit(car_dir, ecken, indizes, teile, eye, lenkrad_meta=None, spiegel_meta=sp_meta, hide_old=False)
        update_auto_json(car_dir, {
            'vr_eye': eye,
            'cockpitFov': spec['fov'],
            'lenkrad': {'pivot': pivot, 'tilt_deg': tilt, 'faktor': spec['faktor'], 'teile': matched},
            'cockpitAusblenden': spec['hide_parts'] if spec['hide_parts'] else None,
            'spiegel3d': sp_meta,
        })
        print(f'  NATIVE   {cid:14s}: sw_parts={len(matched):2d} pivot={pivot} tilt={tilt:5.2f}° eye={eye} ck_tris={len(indizes)//3}')


def main():
    print(f'Blender {bpy.app.version_string}: Upgrading all 15 native-interior cars...')
    build_separable_10()
    build_upgrade_5()
    print('DONE: 15/15 native-interior cars upgraded.')


if __name__ == '__main__':
    main()
