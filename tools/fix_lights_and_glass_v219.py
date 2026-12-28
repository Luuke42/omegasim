#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.19: Fix all exterior light roles, glass roles, halo coordinates, Fusca headlights,
and rally mudflap ground clipping across OmegaSim car assets.

Idempotent: safe to run repeatedly. Updates both auto.json/auto.bin AND auto_perf.json/auto_perf.bin
(preserving k16 format on auto_perf.bin via tools/bin_kompakt.py) and verifies binary/JSON/texture
integrity across all cars in img/autos/.

Usage:
    & 'C:\\Program Files\\Blender Foundation\\Blender 5.3\\5.3\\python\\bin\\python.exe' tools/fix_lights_and_glass_v219.py
"""
import copy
import json
import os
import shutil
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, 'img', 'autos')
sys.path.insert(0, HERE)
import bin_kompakt as bk


def load_json(path):
    with open(path, 'r', encoding='utf-8') as f:
        return json.load(f)


def save_json(path, data):
    text = json.dumps(data, ensure_ascii=False, indent=1)
    if os.path.isfile(path):
        with open(path, 'r', encoding='utf-8') as f:
            if f.read() == text:
                return False
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(text)
    return True


def car_variants(car):
    """Return list of (json_path, bin_path, is_perf) for auto and auto_perf (if present)."""
    d = os.path.join(AUTOS, car)
    pj = os.path.join(d, 'auto.json')
    pb = os.path.join(d, 'auto.bin')
    out = [(pj, pb, False)]
    meta = load_json(pj)
    perf = meta.get('perf')
    if perf:
        ppj = os.path.join(d, perf + '.json')
        ppb = os.path.join(d, perf + '.bin')
        if os.path.isfile(ppj) and os.path.isfile(ppb):
            out.append((ppj, ppb, True))
    return out


def set_roles(car, role_map, fallback_licht_to=None):
    """Apply {part_name: new_rolle} across both auto.json and auto_perf.json."""
    changed_files = []
    for pj, _pb, _is_perf in car_variants(car):
        meta = load_json(pj)
        changed = False
        for t in meta.get('teile', []):
            name = t.get('name')
            if name in role_map:
                if t.get('rolle') != role_map[name]:
                    t['rolle'] = role_map[name]
                    changed = True
            elif fallback_licht_to and t.get('rolle') == 'licht':
                t['rolle'] = fallback_licht_to
                changed = True
        if changed and save_json(pj, meta):
            changed_files.append(pj)
    return changed_files


def set_lichter(car, updates, also_perf=False):
    """Update meta['lichter'] keys in auto.json (and auto_perf.json if also_perf or already present)."""
    changed_files = []
    for pj, _pb, is_perf in car_variants(car):
        meta = load_json(pj)
        if is_perf and not also_perf and 'lichter' not in meta:
            continue
        if 'lichter' not in meta:
            # Copy full lichter base from auto.json when adding to auto_perf.json
            base_meta = load_json(os.path.join(AUTOS, car, 'auto.json'))
            meta['lichter'] = copy.deepcopy(base_meta.get('lichter', {'front': [], 'rueck': [], 'brems': []}))
        lic = meta['lichter']
        for k, v in updates.items():
            lic[k] = copy.deepcopy(v)
        if save_json(pj, meta):
            changed_files.append(pj)
    return changed_files


def clamp_front_radii(car, max_r=0.13):
    """Clamp all lichter.front radii to <= max_r."""
    changed_files = []
    for pj, _pb, is_perf in car_variants(car):
        meta = load_json(pj)
        if is_perf and 'lichter' not in meta:
            continue
        lic = meta.get('lichter')
        if not lic or not lic.get('front'):
            continue
        new_front = []
        for entry in lic['front']:
            e = list(entry)
            if len(e) >= 4 and e[3] > max_r:
                e[3] = max_r
            new_front.append(e)
        lic['front'] = new_front
        if save_json(pj, meta):
            changed_files.append(pj)
    return changed_files


def split_part_by_z(car, part_name, z_cut, name_gt, role_gt, name_le, role_le):
    """Split a part's triangles in-place in auto.bin / auto_perf.bin by triangle centroid Z > z_cut.

    Preserves exact vertex buffer bytes (including k16 quantization) and total index count!
    Idempotent: if already split (name_le exists and either name_gt != part_name or part_name has no Z<=z_cut tris),
    just ensures the expected roles.
    """
    changed_files = []
    for pj, pb, _is_perf in car_variants(car):
        meta, E, I = bk.lesen(pj, pb)
        names = [t['name'] for t in meta['teile']]
        # Already split check
        if name_gt in names and name_le in names:
            changed = False
            for t in meta['teile']:
                if t['name'] == name_gt and t['rolle'] != role_gt:
                    t['rolle'] = role_gt
                    changed = True
                elif t['name'] == name_le and t['rolle'] != role_le:
                    t['rolle'] = role_le
                    changed = True
            if changed and save_json(pj, meta):
                changed_files.append(pj)
            continue

        idx_in_list = [i for i, t in enumerate(meta['teile']) if t['name'] == part_name]
        assert len(idx_in_list) == 1, f"{car}: expected 1 part named {part_name}, got {len(idx_in_list)}"
        ti = idx_in_list[0]
        t = meta['teile'][ti]
        e0 = t['ecke0']
        i0 = t['index0']
        ni = t['indizes']
        assert ni % 3 == 0, f"{car}/{part_name}: indizes {ni} not divisible by 3"

        tris_idx = I[i0:i0 + ni].reshape(-1, 3)
        tris_z = E[e0 + tris_idx.astype(np.int64), 2].mean(axis=1)
        mask_gt = tris_z > z_cut
        mask_le = ~mask_gt
        assert mask_gt.any() and mask_le.any(), (
            f"{car}/{part_name}: expected both Z>{z_cut} ({mask_gt.sum()}) and Z<={z_cut} ({mask_le.sum()})"
        )

        idx_gt = tris_idx[mask_gt].reshape(-1).astype(np.uint16)
        idx_le = tris_idx[mask_le].reshape(-1).astype(np.uint16)
        assert len(idx_gt) + len(idx_le) == ni

        I_new = I.copy()
        I_new[i0:i0 + len(idx_gt)] = idx_gt
        I_new[i0 + len(idx_gt):i0 + ni] = idx_le

        t_gt = copy.deepcopy(t)
        t_gt['name'] = name_gt
        t_gt['rolle'] = role_gt
        t_gt['index0'] = i0
        t_gt['indizes'] = int(len(idx_gt))

        t_le = copy.deepcopy(t)
        t_le['name'] = name_le
        t_le['rolle'] = role_le
        t_le['index0'] = int(i0 + len(idx_gt))
        t_le['indizes'] = int(len(idx_le))

        meta['teile'][ti:ti + 1] = [t_gt, t_le]

        # Preserve vertex buffer bytes verbatim (works identically for float32 and k16!)
        with open(pb, 'rb') as f:
            raw = f.read()
        vert_bytes = raw[:meta['indexAb']]
        new_bin = vert_bytes + I_new.tobytes()
        assert len(new_bin) == len(raw), f"{car}: split changed bin size ({len(raw)} -> {len(new_bin)})"
        with open(pb, 'wb') as f:
            f.write(new_bin)
        save_json(pj, meta)
        changed_files.extend([pj, pb])
    return changed_files


def fix_fusca():
    """Copy kaefer_reflektor.png -> fusca_reflektor.png and project circular front UVs onto Scheinwerferglas."""
    changed_files = []
    src_tex = os.path.join(AUTOS, 'kaefer', 'kaefer_reflektor.png')
    dst_tex = os.path.join(AUTOS, 'fusca', 'fusca_reflektor.png')
    assert os.path.isfile(src_tex), f"Missing source texture: {src_tex}"
    need_copy = True
    if os.path.isfile(dst_tex):
        with open(src_tex, 'rb') as f1, open(dst_tex, 'rb') as f2:
            need_copy = (f1.read() != f2.read())
    if need_copy:
        shutil.copy2(src_tex, dst_tex)
        changed_files.append(dst_tex)

    for pj, pb, _is_perf in car_variants('fusca'):
        meta, E, I = bk.lesen(pj, pb)
        matches = [t for t in meta['teile'] if t['name'] == 'Scheinwerferglas']
        assert len(matches) == 1, f"fusca ({pj}): expected 1 Scheinwerferglas, found {len(matches)}"
        t = matches[0]
        v0, vn = t['ecke0'], t['ecken']

        # Ensure vertex range is exclusive to Scheinwerferglas
        for other in meta['teile']:
            if other is t:
                continue
            o0, o1 = other['ecke0'], other['ecke0'] + other['ecken']
            assert o1 <= v0 or o0 >= v0 + vn, f"fusca: overlapping vertex range with {other['name']}"

        cur_uv = E[v0:v0 + vn, 6:8]
        uv_span = float(max(cur_uv[:, 0].max() - cur_uv[:, 0].min(), cur_uv[:, 1].max() - cur_uv[:, 1].min()))
        already_done = (t.get('rolle') == 'scheinwerfer' and t.get('tex') == 'fusca_reflektor.png' and uv_span > 0.5)
        if already_done:
            continue

        pts = E[v0:v0 + vn, :3]
        new_uv = np.empty((vn, 2), dtype=np.float32)
        for side_mask in (pts[:, 0] >= 0.0, pts[:, 0] < 0.0):
            assert side_mask.any(), "fusca Scheinwerferglas missing one side"
            sp = pts[side_mask]
            cx = 0.5 * (float(sp[:, 0].min()) + float(sp[:, 0].max()))
            cy = 0.5 * (float(sp[:, 1].min()) + float(sp[:, 1].max()))
            rx = 0.5 * (float(sp[:, 0].max()) - float(sp[:, 0].min()))
            ry = 0.5 * (float(sp[:, 1].max()) - float(sp[:, 1].min()))
            r = max(rx, ry, 1e-4) * 1.03
            u = np.clip(0.5 + (sp[:, 0] - cx) / (2.0 * r), 0.01, 0.99)
            v = np.clip(0.5 + (sp[:, 1] - cy) / (2.0 * r), 0.01, 0.99)
            new_uv[side_mask, 0] = u
            new_uv[side_mask, 1] = v

        E[v0:v0 + vn, 6:8] = new_uv
        t['rolle'] = 'scheinwerfer'
        t['tex'] = 'fusca_reflektor.png'

        if meta.get('format') == 'k16':
            meta_out, bin_out = bk.packen(meta, E, I)
        else:
            meta_out, bin_out = bk.float_bytes(meta, E, I)
        with open(pb, 'wb') as f:
            f.write(bin_out)
        save_json(pj, meta_out)
        changed_files.extend([pj, pb])
    return changed_files


def lift_mudflap_verts(car, y_threshold, y_target):
    """Lift non-wheel vertices with y < y_threshold up to y_target in auto.bin (and auto_perf.bin if present)."""
    changed_files = []
    for pj, pb, _is_perf in car_variants(car):
        meta, E, I = bk.lesen(pj, pb)
        lifted = 0
        for t in meta['teile']:
            if t.get('gruppe') == 'rad':
                continue
            v0, vn = t['ecke0'], t['ecken']
            ys = E[v0:v0 + vn, 1]
            mask = ys < y_threshold
            if mask.any():
                lifted += int(mask.sum())
                ys[mask] = y_target
                E[v0:v0 + vn, 1] = ys
        if lifted == 0:
            continue
        if meta.get('format') == 'k16':
            meta_out, bin_out = bk.packen(meta, E, I)
        else:
            meta_out, bin_out = bk.float_bytes(meta, E, I)
        with open(pb, 'wb') as f:
            f.write(bin_out)
        if meta.get('format') == 'k16':
            save_json(pj, meta_out)
            changed_files.append(pj)
        changed_files.append(pb)
    return changed_files


def apply_all_fixes():
    touched = {}

    def record(car, files):
        if files:
            touched.setdefault(car, []).extend(files)

    # =========================================================================
    # 1. ALL 9 rolle: "licht" CARS
    # =========================================================================

    # 1a. amggt3evo
    record('amggt3evo', set_roles('amggt3evo', {
        'Object_76': 'scheinwerfer',
        'Object_78': 'scheinwerfer',
        'Object_80': 'ruecklicht',
    }))
    record('amggt3evo', set_lichter('amggt3evo', {
        'front': [
            [0.72, 0.58, 2.04, 0.10],
            [-0.72, 0.58, 2.04, 0.10],
        ],
    }))

    # 1b. bmwm4gt3
    record('bmwm4gt3', set_roles('bmwm4gt3', {
        'Glass-HeadLights_n3d': 'scheinwerfer',
        'Glass-FogLight_n3d': 'scheinwerfer',
        'Glass-TailLight_n3d': 'ruecklicht',
        'Glass-TailLightCenter_n3d': 'ruecklicht',
        'Glass-ReverseLight_n3d': 'anbau',
    }))
    record('bmwm4gt3', set_lichter('bmwm4gt3', {
        'front': [
            [0.68, 0.60, 2.28, 0.10],
            [-0.68, 0.60, 2.28, 0.10],
        ],
    }))

    # 1c. corvettec6r
    record('corvettec6r', split_part_by_z(
        'corvettec6r', 'LOD_A_CHASSIS_mm_lights', 0.0,
        'LOD_A_CHASSIS_mm_lights_front', 'anbau',       # dark headlight housing trim (RGB ~25)
        'LOD_A_CHASSIS_mm_lights_rear', 'ruecklicht',   # red rear fender side markers (RGB ~76,7,6)
    ))
    record('corvettec6r', set_roles('corvettec6r', {
        'LOD_A_BODY_mm_lights': 'scheinwerfer',
        'LOD_A_FRONTBUMPER_mm_lights': 'scheinwerfer',
        'LOD_A_BRAKES_LEFT_mm_lights': 'ruecklicht',
        'LOD_A_BRAKES_mm_lights': 'ruecklicht',
        'LOD_A_BRAKES_RIGHT_mm_lights': 'ruecklicht',
        'LOD_A_REARBUMPER_mm_lights': 'ruecklicht',
        'LOD_A_TAILLIGHT_LENS_LEFT_mm_lights': 'ruecklicht',
        'LOD_A_TAILLIGHT_LENS_RIGHT_mm_lights': 'ruecklicht',
        'LOD_A_DOOR_LEFT_mm_lights': 'anbau',
        'LOD_A_DOOR_RIGHT_mm_lights': 'anbau',
    }))
    record('corvettec6r', set_lichter('corvettec6r', {
        'front': [
            [0.65, 0.60, 1.90, 0.10],
            [-0.65, 0.60, 1.90, 0.10],
            [0.72, 0.30, 2.06, 0.08],
            [-0.72, 0.30, 2.06, 0.08],
        ],
    }))

    # 1d. corvettec8r
    record('corvettec8r', set_roles('corvettec8r', {
        'Object_184': 'scheinwerfer',
        'Object_186': 'scheinwerfer',
        'Object_192': 'ruecklicht',
        'Object_196': 'ruecklicht',
        'Object_198': 'ruecklicht',
    }))
    record('corvettec8r', set_lichter('corvettec8r', {
        'front': [
            [0.72, 0.59, 1.77, 0.10],
            [-0.72, 0.59, 1.77, 0.10],
            [0.68, 0.29, 1.97, 0.08],
            [-0.68, 0.29, 1.97, 0.08],
        ],
    }))

    # 1e. ferrari296gt3
    # Object_144 has 24 interior cabin roof tris at Z=0.507..0.510 and 4878 headlight tris at Z=1.615..2.189
    record('ferrari296gt3', split_part_by_z(
        'ferrari296gt3', 'Object_144', 1.55,
        'Object_144', 'scheinwerfer',
        'Object_144_innen', 'anbau',
    ))
    record('ferrari296gt3', set_roles('ferrari296gt3', {
        'Object_144': 'scheinwerfer',
        'Object_144_innen': 'anbau',
        'Object_146': 'scheinwerfer',
    }))
    record('ferrari296gt3', set_lichter('ferrari296gt3', {
        'front': [
            [0.68, 0.52, 1.91, 0.10],
            [-0.68, 0.52, 1.91, 0.10],
            [0.48, 0.33, 2.15, 0.09],
            [-0.48, 0.33, 2.15, 0.09],
        ],
    }))

    # 1f. ferrari499p
    record('ferrari499p', split_part_by_z(
        'ferrari499p', 'day_rear_Body_emisive_0', 0.0,
        'day_rear_Body_emisive_0_front', 'scheinwerfer',
        'day_rear_Body_emisive_0_rear', 'ruecklicht',
    ))
    record('ferrari499p', set_roles('ferrari499p', {
        'Object-02_SM_Light_Front_0': 'scheinwerfer',
        'Object-03_SM_Light_Front_pulse_0': 'scheinwerfer',
        'Object-04_SM_Light_Front_0': 'scheinwerfer',
        'Object-05_SM_Light_Front_pulse_0': 'scheinwerfer',
        'glow01_GLOW_0': 'ruecklicht',
        'glow_GLOW.001_0': 'ruecklicht',
    }))
    record('ferrari499p', set_lichter('ferrari499p', {
        'front': [
            [0.66, 0.36, 2.40, 0.10],
            [-0.66, 0.36, 2.40, 0.10],
            [0.74, 0.33, 2.33, 0.09],
            [-0.74, 0.33, 2.33, 0.09],
        ],
        'rueck': [
            [0.68, 0.675, -2.495, 0.09],
            [-0.68, 0.675, -2.495, 0.09],
            [0.28, 0.675, -2.495, 0.08],
            [-0.28, 0.675, -2.495, 0.08],
        ],
        'brems': [
            [0.68, 0.675, -2.495, 0.11],
            [-0.68, 0.675, -2.495, 0.11],
            [0.28, 0.675, -2.495, 0.10],
            [-0.28, 0.675, -2.495, 0.10],
        ],
    }))

    # 1g. ferrari512bb
    record('ferrari512bb', set_roles('ferrari512bb', {
        'HEAD.001': 'scheinwerfer',
        'foglightrbulbs_a.001': 'scheinwerfer',
        'Object045.001': 'scheinwerfer',
        'TAIL.001': 'ruecklicht',
        'glassltl_a.001': 'ruecklicht',
        'Object209.001': 'ruecklicht',
        'taillightlbulbs_a.001': 'ruecklicht',
        'taillightl_a.001': 'anbau',
        'taillightr_a.001': 'anbau',
        'bodysidemarkers_a.001': 'anbau',
        'glassbodysidemarkers_a.001': 'anbau',
    }))
    record('ferrari512bb', set_lichter('ferrari512bb', {
        'front': [
            [0.54, 0.34, 2.33, 0.11],
            [-0.54, 0.34, 2.33, 0.11],
            [0.08, 0.385, 2.35, 0.08],
            [-0.08, 0.385, 2.35, 0.08],
        ],
        'rueck': [
            [0.752, 0.577, -2.28, 0.09],
            [-0.752, 0.577, -2.28, 0.09],
            [0.597, 0.573, -2.28, 0.09],
            [-0.597, 0.573, -2.28, 0.09],
        ],
        'brems': [
            [0.752, 0.577, -2.28, 0.11],
            [-0.752, 0.577, -2.28, 0.11],
            [0.597, 0.573, -2.28, 0.11],
            [-0.597, 0.573, -2.28, 0.11],
        ],
    }))

    # 1h. ferrarisf26
    record('ferrarisf26', set_roles('ferrarisf26', {
        'Circle.003': 'ruecklicht',
        'g_Rain_Lights2.001': 'ruecklicht',
        'rearwing_top_SUB3.001': 'ruecklicht',
    }, fallback_licht_to='anbau'))
    record('ferrarisf26', set_lichter('ferrarisf26', {
        'front': [],
        'rueck': [
            [0.0, 0.426, -2.71, 0.08],
            [0.595, 0.90, -2.675, 0.05],
            [-0.595, 0.90, -2.675, 0.05],
        ],
        'brems': [
            [0.0, 0.426, -2.71, 0.10],
            [0.595, 0.90, -2.675, 0.06],
            [-0.595, 0.90, -2.675, 0.06],
        ],
    }))

    # 1i. porsche917k
    record('porsche917k', set_roles('porsche917k', {
        'light_fl_v1': 'scheinwerfer',
        'light_fl_v2': 'scheinwerfer',
        'light_fr_v1': 'scheinwerfer',
        'light_fr_v2': 'scheinwerfer',
        'r_glass': 'ruecklicht',
        'Object1017': 'ruecklicht',
        'o_glass': 'anbau',
        'Object1018': 'anbau',
    }))
    record('porsche917k', set_lichter('porsche917k', {
        'front': [
            [0.76, 0.48, 1.72, 0.10],
            [-0.76, 0.48, 1.72, 0.10],
            [0.65, 0.37, 1.91, 0.09],
            [-0.65, 0.37, 1.91, 0.09],
        ],
        'rueck': [
            [0.53, 0.634, -2.015, 0.09],
            [-0.53, 0.634, -2.015, 0.09],
        ],
        'brems': [
            [0.53, 0.634, -2.015, 0.11],
            [-0.53, 0.634, -2.015, 0.11],
        ],
    }))

    # =========================================================================
    # 2. FUSCA MISSING HEADLIGHTS
    # =========================================================================
    record('fusca', fix_fusca())

    # =========================================================================
    # 3. MC12GT1, SPIDER, BAJA, FORMEL26, MUSTANGGT3, P992GT3R, AUDIRS5, RALLY
    # =========================================================================

    # 3a. mc12gt1
    record('mc12gt1', set_roles('mc12gt1', {
        'reverse_light_lod0_hinten': 'anbau',
        'detail_glass_amber_vorn': 'anbau',
    }))
    record('mc12gt1', set_lichter('mc12gt1', {
        'rueck': [
            [0.681, 0.53, -2.689, 0.14],
            [-0.681, 0.53, -2.689, 0.14],
        ],
        'brems': [
            [0.681, 0.53, -2.689, 0.16],
            [-0.681, 0.53, -2.689, 0.16],
        ],
    }))

    # 3b. spider
    record('spider', set_roles('spider', {
        'Rücklichtglas': 'glas',
        'Heck': 'anbau',
        'Chassis': 'anbau',
        'Frontspoiler': 'anbau',
        'Anbauteile': 'anbau',
    }))

    # 3c. baja (6 front lights in BOTH auto.json and auto_perf.json)
    record('baja', set_lichter('baja', {
        'front': [
            [0.688, 0.59, 1.895, 0.14],
            [-0.688, 0.59, 1.895, 0.14],
            [0.401, 0.619, 2.210, 0.095],
            [-0.401, 0.619, 2.210, 0.095],
            [0.135, 0.608, 2.222, 0.095],
            [-0.135, 0.608, 2.222, 0.095],
        ],
    }, also_perf=True))

    # 3d. formel26 (F1 car: NO headlights)
    record('formel26', set_lichter('formel26', {
        'front': [],
    }))

    # 3e. mustanggt3
    record('mustanggt3', set_lichter('mustanggt3', {
        'front': [
            [0.65, 0.582, 2.31, 0.10],
            [-0.65, 0.582, 2.31, 0.10],
        ],
        'rueck': [
            [0.613, 0.748, -2.18, 0.10],
            [-0.613, 0.748, -2.18, 0.10],
        ],
        'brems': [
            [0.613, 0.748, -2.18, 0.11],
            [-0.613, 0.748, -2.18, 0.11],
        ],
    }))

    # 3f. p992gt3r (car centerline is +0.0055 -> +0.720 / -0.709 symmetric)
    record('p992gt3r', set_lichter('p992gt3r', {
        'front': [
            [0.720, 0.638, 1.845, 0.10],
            [-0.709, 0.638, 1.845, 0.10],
        ],
        'rueck': [
            [0.504, 0.669, -2.06, 0.10],
            [-0.493, 0.669, -2.06, 0.10],
        ],
        'brems': [
            [0.504, 0.669, -2.06, 0.11],
            [-0.493, 0.669, -2.06, 0.11],
        ],
    }))

    # 3g. audirs5
    record('audirs5', set_lichter('audirs5', {
        'front': [
            [0.622, 0.524, 2.06, 0.10],
            [-0.622, 0.524, 2.06, 0.10],
        ],
        'rueck': [
            [0.525, 0.688, -2.295, 0.10],
            [-0.526, 0.688, -2.295, 0.10],
        ],
        'brems': [
            [0.525, 0.688, -2.295, 0.11],
            [-0.526, 0.688, -2.295, 0.11],
        ],
    }))

    # 3h. rally_stratos (6 front lights + lift rear mudflap verts y < 0.015 -> 0.015)
    record('rally_stratos', set_lichter('rally_stratos', {
        'front': [
            [0.555, 0.559, 1.791, 0.08],
            [-0.555, 0.559, 1.791, 0.08],
            [0.3, 0.513, 1.863, 0.10],
            [-0.3, 0.513, 1.863, 0.10],
            [0.118, 0.513, 1.868, 0.10],
            [-0.118, 0.513, 1.868, 0.10],
        ],
    }))
    record('rally_stratos', lift_mudflap_verts('rally_stratos', 0.015, 0.015))

    # 3i. rally_rs200 (lift blue mudflap verts y < 0.012 -> 0.015)
    record('rally_rs200', lift_mudflap_verts('rally_rs200', 0.012, 0.015))

    # =========================================================================
    # 4. SPEED DREAMS CARS
    # =========================================================================

    # 4a. boxer96
    record('boxer96', set_roles('boxer96', {
        'WIFRONT_s_5': 'glas',
        'WI001_s_1': 'scheinwerferglas',
        'FLCASEP1_s_7': 'scheinwerfer',
        'FLCASEP2_s_7': 'scheinwerfer',
        'BRAKELIGHTS_s_3': 'ruecklicht',
    }))
    record('boxer96', clamp_front_radii('boxer96', 0.13))

    # 4b. carson96
    record('carson96', set_roles('carson96', {
        'WIO2EXHAUSTEND_s_11': 'karosserie',
        'BRAKELIGHTS_s_3': 'ruecklicht',
        'FLCASEP1_s_5': 'scheinwerfer',
        'FLCASEP2_s_7': 'scheinwerfer',
        'WI001_s_1': 'scheinwerferglas',
    }))
    record('carson96', clamp_front_radii('carson96', 0.13))

    # 4c. fmccentre04
    record('fmccentre04', set_roles('fmccentre04', {
        'WILOGOFRONT_s_0': 'karosserie',
        'WIGRILLEHATCH_s_2': 'karosserie',
        'FLGT1_s_1': 'scheinwerfer',
        'FLGT1A_s_1': 'scheinwerfer',
        'FLGT2_s_7': 'scheinwerfer',
    }))
    record('fmccentre04', set_lichter('fmccentre04', {
        'front': [
            [-0.57, 0.635, 1.74, 0.13],
            [0.57, 0.635, 1.74, 0.13],
        ],
        'brems': [
            [0.55, 1.14, -1.75, 0.13],
            [-0.55, 1.14, -1.75, 0.13],
        ],
    }))

    # 4d. saxxon
    record('saxxon', set_roles('saxxon', {
        'HEADLGT_s_6': 'ruecklicht',
    }))
    record('saxxon', set_lichter('saxxon', {
        'brems': [
            [0.70, 0.62, -1.96, 0.13],
            [-0.70, 0.62, -1.96, 0.13],
        ],
    }))
    record('saxxon', clamp_front_radii('saxxon', 0.13))

    # 4e. lynx220
    record('lynx220', set_roles('lynx220', {
        'REARLIGHTSS_s_3': 'ruecklicht',
        'WIGLASS1S0_s_0': 'glas',
        'WIGLASS2S1_s_1': 'glas',
        'WIGLASS3S1_s_1': 'glas',
    }))
    record('lynx220', set_lichter('lynx220', {
        'front': [
            [0.65, 0.37, 2.27, 0.12],
            [-0.65, 0.37, 2.27, 0.12],
        ],
        'rueck': [
            [0.61, 0.45, -2.28, 0.12],
            [-0.61, 0.45, -2.28, 0.12],
        ],
        'brems': [
            [0.61, 0.45, -2.28, 0.13],
            [-0.61, 0.45, -2.28, 0.13],
        ],
    }))

    # 4f. fmcgt4
    record('fmcgt4', set_roles('fmcgt4', {
        'SUNSHADE154_s_4': 'scheinwerfer',
        'SUNSHADE136_s_1': 'ruecklicht',
        'SUNSHADE026_s_2': 'ruecklicht',
        'WIGLASS_s_10': 'glas',
    }))
    record('fmcgt4', set_lichter('fmcgt4', {
        'front': [
            [0.6, 0.49, 1.96, 0.13],
            [-0.6, 0.49, 1.96, 0.13],
            [0.6, 0.23, 2.18, 0.13],
            [-0.6, 0.23, 2.18, 0.13],
        ],
    }))

    # 4g. archerr9
    record('archerr9', set_roles('archerr9', {
        'BODY1_s_0': 'scheinwerfer',
        'BODY59_s_1': 'ruecklicht',
        'BODY60_s_1': 'ruecklicht',
    }))
    record('archerr9', set_lichter('archerr9', {
        'rueck': [
            [0.44, 0.62, -2.27, 0.13],
            [-0.44, 0.62, -2.27, 0.13],
        ],
        'brems': [
            [0.44, 0.62, -2.27, 0.13],
            [-0.44, 0.62, -2.27, 0.13],
            [0.54, 0.605, -2.27, 0.13],
            [-0.54, 0.605, -2.27, 0.13],
            [0.62, 0.6, -2.27, 0.13],
            [-0.62, 0.6, -2.27, 0.13],
        ],
    }))

    # 4h. nsx
    record('nsx', set_roles('nsx', {
        'BODYMFLGT_s_4': 'scheinwerfer',
    }))
    record('nsx', set_lichter('nsx', {
        'front': [
            [0.55, 0.16, 2.23, 0.13],
            [-0.55, 0.16, 2.23, 0.13],
        ],
        'rueck': [
            [0.74, 0.75, -2.33, 0.13],
            [-0.74, 0.75, -2.33, 0.13],
        ],
        'brems': [
            [0.39, 0.67, -2.33, 0.13],
            [-0.39, 0.67, -2.33, 0.13],
            [0.62, 0.67, -2.33, 0.13],
            [-0.62, 0.67, -2.33, 0.13],
        ],
    }))

    # 4i. morley900
    record('morley900', set_roles('morley900', {
        'OBJECT26_s_0': 'ruecklicht',
        'OBJECT271_s_0': 'ruecklicht',
        'OBJECT281_s_0': 'ruecklicht',
        'OBJECT291_s_0': 'ruecklicht',
        'POLY1_s_11': 'scheinwerfer',
        'WIH_s_1': 'scheinwerferglas',
    }))

    # 4j. vortexgt
    record('vortexgt', set_roles('vortexgt', {
        'DULLHDL1_s_6': 'scheinwerfer',
        'DULLHDL2_s_2': 'scheinwerfer',
        'DULLHDL3_s_3': 'scheinwerfer',
        'BODY52_s_1': 'ruecklicht',
        'BODY53_s_1': 'ruecklicht',
    }))

    # 4k. kongei
    record('kongei', set_roles('kongei', {
        'BLIGHTS_s_5': 'ruecklicht',
        'FLIGHTS_s_5': 'scheinwerfer',
    }))
    record('kongei', set_lichter('kongei', {
        'rueck': [
            [-0.66, 0.67, -1.93, 0.15],
            [0.66, 0.67, -1.93, 0.15],
            [-0.74, 0.67, -1.92, 0.15],
            [0.74, 0.67, -1.92, 0.15],
        ],
    }))

    # 4l. cavallo360
    record('cavallo360', clamp_front_radii('cavallo360', 0.13))

    return touched


def verify_all_cars():
    """Strict integrity verification across EVERY car in img/autos/."""
    errors = []
    cars = sorted(d for d in os.listdir(AUTOS) if os.path.isfile(os.path.join(AUTOS, d, 'auto.json')))
    checked_bins = 0
    for car in cars:
        d = os.path.join(AUTOS, car)
        for pj, pb, is_perf in car_variants(car):
            label = f"{car}/{'auto_perf' if is_perf else 'auto'}"
            try:
                meta = load_json(pj)
            except Exception as exc:
                errors.append(f"{label}: invalid JSON ({exc})")
                continue
            if not os.path.isfile(pb):
                errors.append(f"{label}: missing bin file {pb}")
                continue
            blen = os.path.getsize(pb)
            need = meta['indexAb'] + meta['indizes'] * 2
            if blen < need:
                errors.append(f"{label}: bin truncated ({blen} < {need})")
                continue
            if meta.get('format') == 'k16':
                if meta['indexAb'] != meta['ecken'] * 14:
                    errors.append(f"{label}: k16 indexAb mismatch ({meta['indexAb']} != {meta['ecken'] * 14})")
            else:
                if meta['indexAb'] < meta['ecken'] * 32:
                    errors.append(f"{label}: float32 indexAb too small ({meta['indexAb']} < {meta['ecken'] * 32})")
            try:
                _m, E, I = bk.lesen(pj, pb)
            except Exception as exc:
                errors.append(f"{label}: bin_kompakt.lesen failed ({exc})")
                continue
            if not np.all(np.isfinite(E)):
                errors.append(f"{label}: non-finite vertex values")
            for t in meta.get('teile', []):
                if t.get('rolle') == 'licht':
                    errors.append(f"{label}: remaining rolle='licht' on {t['name']}")
                tex = t.get('tex')
                if tex and not os.path.isfile(os.path.join(d, tex)):
                    errors.append(f"{label}: missing texture {tex} for {t['name']}")
                i0, ni = t['index0'], t['indizes']
                e0, en = t['ecke0'], t['ecken']
                if i0 < 0 or i0 + ni > meta['indizes']:
                    errors.append(f"{label}: index range OOB on {t['name']} ({i0}+{ni} > {meta['indizes']})")
                if e0 < 0 or e0 + en > meta['ecken']:
                    errors.append(f"{label}: vertex range OOB on {t['name']} ({e0}+{en} > {meta['ecken']})")
                if ni > 0:
                    sub_i = I[i0:i0 + ni]
                    if int(sub_i.max()) >= en:
                        errors.append(f"{label}: index value OOB on {t['name']} (max {sub_i.max()} >= {en})")
            checked_bins += 1

    # Spot assertions on critical fixes
    def check_min_y(car, min_allowed):
        meta, E, _I = bk.lesen(os.path.join(AUTOS, car, 'auto.json'), os.path.join(AUTOS, car, 'auto.bin'))
        for t in meta['teile']:
            if t.get('gruppe') == 'rad':
                continue
            ymin = float(E[t['ecke0']:t['ecke0'] + t['ecken'], 1].min())
            if ymin < min_allowed - 1e-4:
                errors.append(f"{car}/{t['name']}: vertex y={ymin:.4f} < {min_allowed}")

    check_min_y('rally_stratos', 0.015)
    check_min_y('rally_rs200', 0.015)

    for car in ('formel26', 'ferrarisf26'):
        m = load_json(os.path.join(AUTOS, car, 'auto.json'))
        if m.get('lichter', {}).get('front') != []:
            errors.append(f"{car}: F1 car must have empty lichter.front, got {m.get('lichter', {}).get('front')}")

    for car, exp_n in (('baja', 6), ('rally_stratos', 6)):
        m = load_json(os.path.join(AUTOS, car, 'auto.json'))
        n = len(m.get('lichter', {}).get('front', []))
        if n != exp_n:
            errors.append(f"{car}: expected {exp_n} front lights, got {n}")
    bp = load_json(os.path.join(AUTOS, 'baja', 'auto_perf.json'))
    if len(bp.get('lichter', {}).get('front', [])) != 6:
        errors.append("baja/auto_perf.json: expected 6 front lights")

    fm = load_json(os.path.join(AUTOS, 'fusca', 'auto.json'))
    ft = [t for t in fm['teile'] if t['name'] == 'Scheinwerferglas'][0]
    if ft['rolle'] != 'scheinwerfer' or ft['tex'] != 'fusca_reflektor.png':
        errors.append(f"fusca/auto.json: Scheinwerferglas mismatch: {ft['rolle']} / {ft['tex']}")

    print(f"Verified {len(cars)} cars ({checked_bins} json+bin pairs), errors={len(errors)}")
    for e in errors:
        print("  ERROR:", e)
    return len(errors) == 0


def main():
    touched = apply_all_fixes()
    print(f"Updated {len(touched)} cars:")
    for car in sorted(touched):
        rels = sorted(set(os.path.relpath(f, REPO).replace('\\', '/') for f in touched[car]))
        print(f"  {car:16s}: {', '.join(rels)}")
    ok = verify_all_cars()
    return 0 if ok else 1


if __name__ == '__main__':
    sys.exit(main())
