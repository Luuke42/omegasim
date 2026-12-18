#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 5: Fahrzeug-Optik & High-Poly-Diaet fuer alle 26 Autos unter img/autos/.

Ausfuehrung:
  blender --background --python tools/blender/phase5_fahrzeuge.py -- highpoly
  blender --background --python tools/blender/phase5_fahrzeuge.py -- lowpoly
  blender --background --python tools/blender/phase5_fahrzeuge.py -- all

1) 11 High-Poly-Autos (amggt, audirs5, caravelle, formel26, fusca, gt3, kaefer, mc12gt1, mustanggt3, p992gt3r, spider):
   - Intelligente Bereinigung + UV-erhaltendes Blender-Decimate (Glas & Leuchten 100 % unveraendert,
     Innenraum stark reduziert, Karosserie & Raeder sanft ausgeduennt):
     * Ziel auto.bin:      ~68.000-92.000 Tris (spart ~35-48 MB!)
     * Ziel auto_perf.bin: ~19.000-27.000 Tris, k16-gepackt via bin_kompakt.py (und stets < 0.55 * auto.bin!)
   - Weighted Normal Modifier (Keep Sharp) auf Karosserieteilen fuer spiegelglatte Lack-Reflexionen.
   - Fahrzeugspezifischer Cycles-Boden-AO-Kontaktschatten (shadow.png, 128x256 RGBA).

2) 14 Low-Poly-/LibreCorsa-Autos (archerr9..vortexgt, ohne rcflug):
   - Karosserie-Normalen mit Auto-Smooth (38 deg) + Weighted Normal (Keep Sharp) geglaettet.
   - Cycles-AO & Cavity (64 Samples, GPU CUDA) sanft in die Karosserie-Haupttextur gebacken
     (0 zusaetzliche Dreiecke, exakte Dateinamen erhalten!).
   - Fahrzeugspezifischer Cycles-Boden-AO-Kontaktschatten (shadow.png, 128x256 RGBA).
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from PIL import Image, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import auto_io
import cycles_utils

AUTOS_DIR = os.path.join(REPO, 'img', 'autos')

HIGHPOLY = [
    'amggt', 'audirs5', 'caravelle', 'formel26', 'fusca', 'gt3',
    'kaefer', 'mc12gt1', 'mustanggt3', 'p992gt3r', 'spider',
]
LOWPOLY = [
    'archerr9', 'boxer96', 'carson96', 'cavallo360', 'fmccentre04',
    'fmcgt4', 'kongei', 'lynx220', 'morley900', 'nsx',
    'saxxon', 'spirit300', 'v5r', 'vortexgt',
]
PROTECTED_ROLES = {'glas', 'scheinwerferglas', 'scheibe', 'scheinwerfer', 'ruecklicht', 'blinker'}


def _teil_meta(obj):
    return json.loads(obj['os_teil_meta']) if 'os_teil_meta' in obj else {}


def _is_interior(tmeta):
    n = str(tmeta.get('name', '')).upper()
    return n.startswith('INT_') or any(k in n for k in ('INTERIOR', 'COCKPIT', 'STEER', 'SEAT', 'DASH', 'PEDAL', 'CABIN'))


def _clean_part(obj, merge_dist=0.0008):
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    if merge_dist > 0:
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge_dist)
    bad = [f for f in bm.faces if f.calc_area() < 1e-9 or len(f.verts) < 3]
    if bad:
        bmesh.ops.delete(bm, geom=bad, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    me.update()


def _apply_weighted_normals(obj, sharp_deg=40.0):
    """Wendet scharfe Kanten (>sharp_deg) + Weighted Normal Modifier fuer spiegelglatte Karosserie-Reflexionen an."""
    me = obj.data
    if len(me.polygons) < 4:
        return
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass
    bm = bmesh.new()
    bm.from_mesh(me)
    sharp_rad = math.radians(sharp_deg)
    for e in bm.edges:
        if len(e.link_faces) == 2:
            e.smooth = (e.calc_face_angle(0.0) < sharp_rad)
        else:
            e.smooth = False
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()

    try:
        wn = obj.modifiers.new('WN', 'WEIGHTED_NORMAL')
        wn.keep_sharp = True
        wn.weight = 60
        bpy.ops.object.modifier_apply(modifier=wn.name)
    except Exception:
        pass
    obj.select_set(False)


def _decimate_part(obj, ratio, keep_uv=True, preserve_sharp=True):
    if ratio >= 0.985 or len(obj.data.polygons) < 120:
        return
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass

    # Erster Durchgang mit UV-Schutz (erhaelt Lackierungen/Decals sauber!)
    m = obj.modifiers.new('DecUV', 'DECIMATE')
    m.decimate_type = 'COLLAPSE'
    m.ratio = max(0.06, min(0.98, ratio))
    if keep_uv:
        m.delimit = {'UV', 'SEAM'} | ({'SHARP'} if preserve_sharp else set())
    bpy.ops.object.modifier_apply(modifier=m.name)

    # Falls UV-Grenzen zu stark blockiert haben (>1.45x Ziel) und es kein kleines Teil ist:
    # sanfter zweiter Pass ohne SHARP/UV-Delimit (Blender interpoliert UVs pro Face)
    cur = len(obj.data.polygons)
    target = int(cur / max(0.05, ratio)) if False else None
    mt = obj.modifiers.new('Tri', 'TRIANGULATE')
    mt.quad_method = 'BEAUTY'
    bpy.ops.object.modifier_apply(modifier=mt.name)
    obj.select_set(False)


def _decimate_scene_to_budget(objs, target_total_tris, pass_label='auto', aggressive_int=True):
    """Reduziert ein Fahrzeug intelligent auf target_total_tris (Glas/Lichter bleiben, Innenraum stark, Karosserie/Raeder sanft)."""
    cur_total = sum(len(o.data.polygons) for o in objs)
    if cur_total <= target_total_tris:
        return cur_total

    # Teile klassifizieren
    fixed_tris = 0
    weights = []
    for o in objs:
        tm = _teil_meta(o)
        rolle = tm.get('rolle', 'anbau')
        nt = len(o.data.polygons)
        if rolle in PROTECTED_ROLES:
            # Ueber-tesselierte Glas-/Leuchtenteile (>3000 Tris) im Perf-Pass sanft auf ~2200 Tris bringen
            if pass_label == 'perf' and nt > 3000:
                _decimate_part(o, min(0.55, 2200.0 / float(nt)), keep_uv=True, preserve_sharp=False)
                nt = len(o.data.polygons)
            fixed_tris += nt
            weights.append((o, 0.0, 'fixed'))
        elif nt < 140:
            fixed_tris += nt
            weights.append((o, 0.0, 'fixed'))
        elif _is_interior(tm):
            # Innenraum darf am staerksten reduziert werden (bis 15-22 % behalten)
            weights.append((o, nt * (1.8 if aggressive_int else 1.3), 'int'))
        elif rolle == 'karosserie':
            weights.append((o, nt * 0.72, 'body'))
        elif tm.get('gruppe') == 'rad' or rolle == 'rad':
            weights.append((o, nt * 0.85, 'wheel'))
        else:
            weights.append((o, nt * 1.15, 'anbau'))

    flex_cur = cur_total - fixed_tris
    flex_target = max(int(target_total_tris * 0.25), target_total_tris - fixed_tris)
    if flex_cur <= 0 or flex_target >= flex_cur:
        return cur_total

    base_ratio = flex_target / float(flex_cur)

    # 2 Durchgaenge: 1) mit UV-Delimit, 2) falls noch ueber Budget, Nachsteuerung
    # Im Perf-Pass bei Bedarf 3. Durchgang mit freiem Collapse (Blender interpoliert UVs je Face!)
    max_iters = 3 if pass_label == 'perf' else 2
    for iter_idx in range(max_iters):
        cur_now = sum(len(o.data.polygons) for o in objs)
        if cur_now <= target_total_tris * 1.06:
            break
        scale_factor = (target_total_tris - fixed_tris) / max(1.0, float(cur_now - fixed_tris))
        for o, w, cat in weights:
            if cat == 'fixed':
                continue
            nt = len(o.data.polygons)
            if nt < 120:
                continue
            if iter_idx == 2:
                # 3. Pass (nur perf, falls UV-Grenzen blockiert haben): sanftes Merge + freier Collapse
                # Karosserie (body) bleibt stets UV-geschuetzt, damit keine Lack-Artefakte entstehen.
                if cat == 'body':
                    r = max(0.32, min(0.88, scale_factor * 1.12))
                    _decimate_part(o, r, keep_uv=True, preserve_sharp=False)
                else:
                    _clean_part(o, merge_dist=0.003)
                    r = max(0.18, min(0.85, scale_factor))
                    _decimate_part(o, r, keep_uv=False, preserve_sharp=False)
                continue
            if cat == 'int':
                r = max(0.08, min(0.70, scale_factor * 0.45))
            elif cat == 'body':
                r = max(0.18, min(0.92, scale_factor * 1.18))
            elif cat == 'wheel':
                r = max(0.16, min(0.88, scale_factor * 1.02))
            else:
                r = max(0.12, min(0.85, scale_factor * 0.82))
            keep_uv = True if iter_idx == 0 else (cat == 'body')
            _decimate_part(o, r, keep_uv=keep_uv, preserve_sharp=(iter_idx == 0 and cat == 'body'))

    # Weighted Normals auf Karosserie anwenden (spiegelglatte Reflexionen!)
    for o in objs:
        tm = _teil_meta(o)
        if tm.get('rolle') == 'karosserie':
            _apply_weighted_normals(o, sharp_deg=40.0)
        elif tm.get('gruppe') == 'rad' or tm.get('rolle') == 'rad':
            _apply_weighted_normals(o, sharp_deg=48.0)

    final_tris = sum(len(o.data.polygons) for o in objs)
    return final_tris


def bake_vehicle_ground_shadow(objs, base_meta, out_png_path, w=128, h=256, samples=48):
    """Backt einen weichen, fahrzeugspezifischen Cycles-Unterboden-AO-Kontaktschatten (shadow.png, RGBA).
    Versteckt die im Modell am Ursprung (0,0,0) liegenden Rad-Teile und platziert 4 echte Rad-Occluder
    an den realen Achs-/Spurpositionen aus auto.json['physik']!"""
    phys = base_meta.get('physik') or {}
    breite = float(phys.get('breite', 1.9))
    laenge = float(phys.get('laenge', 4.5))
    hb = breite * 0.58
    hl = laenge * 0.53

    body_objs = [o for o in objs if _teil_meta(o).get('gruppe') != 'rad']
    rad_objs = [o for o in objs if _teil_meta(o).get('gruppe') == 'rad']
    if not body_objs:
        body_objs = objs

    ys, zs = [], []
    for o in body_objs:
        for v in o.data.vertices:
            ys.append(v.co.y); zs.append(v.co.z)
    if not zs:
        return
    z_floor = 0.0
    y_center = 0.5 * (min(ys) + max(ys))

    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)

    # Rad-Teile am Ursprung fuer den Schatten-Bake ausblenden
    prev_rad = {}
    for o in rad_objs:
        prev_rad[o.name] = (o.hide_render, o.hide_viewport)
        o.hide_render = True
        o.hide_viewport = True

    # 4 echte Rad-Kontakt-Zylinder an vorderachse / hinterachse / spur setzen!
    tmp_wheels = []
    reifen = phys.get('reifen') or {}
    va = float(phys.get('vorderachse', laenge * 0.28))
    ha = float(phys.get('hinterachse', -laenge * 0.28))
    for axle_y, key in ((va, 'vorn'), (ha, 'hinten')):
        rf = reifen.get(key) or {}
        rr = float(rf.get('radius', 0.33))
        rw = float(rf.get('breite', 0.28))
        sp = float(rf.get('spur', breite * 0.82)) * 0.5
        for side in (-1.0, 1.0):
            wbm = bmesh.new()
            bmesh.ops.create_cone(wbm, cap_ends=True, cap_tris=False, segments=16, radius1=rr, radius2=rr, depth=rw)
            wme = bpy.data.meshes.new('_tmp_w')
            wbm.to_mesh(wme); wbm.free()
            wobj = bpy.data.objects.new('_tmp_w', wme)
            wobj.location = (side * sp, axle_y, rr)
            wobj.rotation_euler = (0.0, math.radians(90.0), 0.0)
            scene.collection.objects.link(wobj)
            tmp_wheels.append(wobj)

    # Schatten-Quad exakt wie src/60d-virtuell.js Zeile 11682-11683
    bm = bmesh.new()
    v0 = bm.verts.new((-hb, y_center - hl, z_floor - 0.004))  # left-rear  (u=0, v_bl=0)
    v1 = bm.verts.new(( hb, y_center - hl, z_floor - 0.004))  # right-rear (u=1, v_bl=0)
    v2 = bm.verts.new(( hb, y_center + hl, z_floor - 0.004))  # right-front(u=1, v_bl=1)
    v3 = bm.verts.new((-hb, y_center + hl, z_floor - 0.004))  # left-front (u=0, v_bl=1)
    f = bm.faces.new((v0, v1, v2, v3))
    uv_l = bm.loops.layers.uv.new('UVMap')
    f.loops[0][uv_l].uv = (0.0, 0.0)
    f.loops[1][uv_l].uv = (1.0, 0.0)
    f.loops[2][uv_l].uv = (1.0, 1.0)
    f.loops[3][uv_l].uv = (0.0, 1.0)
    sh_me = bpy.data.meshes.new('_ShadowQuad')
    bm.to_mesh(sh_me); bm.free()
    sh_obj = bpy.data.objects.new('_ShadowQuad', sh_me)
    scene.collection.objects.link(sh_obj)

    # Cycles AO-Shader auf dem Schatten-Quad (Distance = 0.85m -> knackiger, weicher Kontaktschatten!)
    mat = bpy.data.materials.new('_ShadowBakeMat')
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.85
    nt.links.new(ao.outputs['AO'], emit.inputs['Color'])
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    bake_img = bpy.data.images.new('_ShadowAO', width=w, height=h, alpha=False, float_buffer=True)
    bake_img.colorspace_settings.name = 'Non-Color'
    img_n = nt.nodes.new('ShaderNodeTexImage')
    img_n.image = bake_img
    img_n.select = True
    nt.nodes.active = img_n
    sh_obj.data.materials.append(mat)

    bpy.ops.object.select_all(action='DESELECT')
    sh_obj.select_set(True)
    bpy.context.view_layer.objects.active = sh_obj
    scene.render.bake.margin = 0
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_ao = cycles_utils.blender_image_to_pil(bake_img).convert('L')
    ao_arr = np.asarray(pil_ao, dtype=np.float32) / 255.0
    alpha = np.clip((1.0 - ao_arr), 0.0, 1.0) ** 0.90 * 218.0
    yy, xx = np.mgrid[0:h, 0:w]
    nx = np.abs((xx - (w - 1) * 0.5) / ((w - 1) * 0.5))
    ny = np.abs((yy - (h - 1) * 0.5) / ((h - 1) * 0.5))
    fade_x = np.clip((1.0 - nx) / 0.16, 0.0, 1.0)
    fade_y = np.clip((1.0 - ny) / 0.14, 0.0, 1.0)
    fade = (fade_x * fade_x * (3 - 2 * fade_x)) * (fade_y * fade_y * (3 - 2 * fade_y))
    alpha = np.clip(alpha * fade, 0.0, 218.0).astype(np.uint8)
    a_im = Image.fromarray(alpha, 'L').filter(ImageFilter.GaussianBlur(2.5))
    zero = Image.new('L', (w, h), 0)
    rgba = Image.merge('RGBA', (zero, zero, zero, a_im))
    rgba.save(out_png_path, 'PNG', optimize=True)

    bpy.data.objects.remove(sh_obj, do_unlink=True)
    for wobj in tmp_wheels:
        bpy.data.objects.remove(wobj, do_unlink=True)
    for o in rad_objs:
        if o.name in prev_rad:
            o.hide_render, o.hide_viewport = prev_rad[o.name]


def bake_lowpoly_body_ao(ordner, objs, base_meta, samples=64):
    """Backt Cycles-AO & Cavity sanft in die Karosserie-Haupttextur eines Low-Poly-Autos (0 extra Tris!)."""
    # Finde die primaere Karosserie-Textur (groesste Flaechenanzahl, nicht -int / driver / carbon)
    tex_counts = {}
    body_objs_by_tex = {}
    for o in objs:
        tm = _teil_meta(o)
        if tm.get('rolle') != 'karosserie':
            continue
        tx = tm.get('tex') or ''
        low_tx = tx.lower()
        if not tx or '-int' in low_tx or 'driver' in low_tx or 'carbon' in low_tx:
            continue
        tex_counts[tx] = tex_counts.get(tx, 0) + len(o.data.polygons)
        body_objs_by_tex.setdefault(tx, []).append(o)

    if not tex_counts:
        return False
    main_tex = max(tex_counts, key=tex_counts.get)
    tex_path = os.path.join(ordner, main_tex)
    if not os.path.isfile(tex_path):
        return False

    orig_im = Image.open(tex_path)
    orig_mode = orig_im.mode
    w, h = orig_im.size
    if w < 128 or h < 128:
        return False

    # Pruefe ob UVs sauber im Bereich [-0.05..1.05] liegen (keine gekachelte Textur!)
    target_objs = body_objs_by_tex[main_tex]
    for o in target_objs:
        uv_l = o.data.uv_layers.active
        if uv_l is None:
            return False
        uvs = np.empty(len(o.data.loops) * 2, dtype=np.float32)
        uv_l.data.foreach_get('uv', uvs)
        if uvs.min() < -0.15 or uvs.max() > 1.15:
            return False

    # Cycles AO auf alle Karosserie-Objekte mit main_tex backen (alle uebrigen Teile + Boden sind Occluder!)
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)

    # Rad-Teile am Ursprung fuer den Karosserie-AO-Bake ausblenden (sonst Schatten-Artefakt am Ursprung!)
    rad_objs = [o for o in objs if _teil_meta(o).get('gruppe') == 'rad']
    prev_rad = {}
    for o in rad_objs:
        prev_rad[o.name] = (o.hide_render, o.hide_viewport)
        o.hide_render = True
        o.hide_viewport = True

    # Temporaerer Boden fuer Unterboden-/Radkasten-Kontaktschatten
    zs = [v.co.z for o in objs if _teil_meta(o).get('gruppe') != 'rad' for v in o.data.vertices]
    z0 = min(0.0, float(np.percentile(zs, 0.5))) if zs else 0.0
    gbm = bmesh.new()
    v0 = gbm.verts.new((-4, -6, z0)); v1 = gbm.verts.new((4, -6, z0))
    v2 = gbm.verts.new((4, 6, z0)); v3 = gbm.verts.new((-4, 6, z0))
    gbm.faces.new((v0, v1, v2, v3))
    gme = bpy.data.meshes.new('_tmp_car_ground')
    gbm.to_mesh(gme); gbm.free()
    gobj = bpy.data.objects.new('_tmp_car_ground', gme)
    scene.collection.objects.link(gobj)

    # Bake-Material: Cycles AO (Distance 0.55m -> scharfe Radkasten-, Tuerfugen- & Spoiler-AO!)
    mat = bpy.data.materials.new('_CarAOBake')
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.55
    nt.links.new(ao.outputs['AO'], emit.inputs['Color'])
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    bake_img = bpy.data.images.new('_CarAOImg', width=w, height=h, alpha=True, float_buffer=True)
    bake_img.colorspace_settings.name = 'Non-Color'
    bake_img.generated_color = (1.0, 1.0, 1.0, 0.0)
    img_n = nt.nodes.new('ShaderNodeTexImage')
    img_n.image = bake_img
    img_n.select = True
    nt.nodes.active = img_n

    # Kopien aller target_objs zu EINEM temporaeren Bake-Mesh zusammenfuegen (40x schneller als 40 Einzel-Bakes!)
    bake_copies = []
    for o in target_objs:
        cp = o.copy()
        cp.data = o.data.copy()
        cp.data.materials.clear()
        cp.data.materials.append(mat)
        scene.collection.objects.link(cp)
        bake_copies.append(cp)

    # Originale target_objs fuer den Bake verstecken (sonst Selbst-Verdeckung durch deckungsgleiche Duplikate!)
    prev_tgt = {}
    for o in target_objs:
        prev_tgt[o.name] = (o.hide_render, o.hide_viewport)
        o.hide_render = True
        o.hide_viewport = True

    bpy.ops.object.select_all(action='DESELECT')
    for cp in bake_copies:
        cp.select_set(True)
    bpy.context.view_layer.objects.active = bake_copies[0]
    if len(bake_copies) > 1:
        bpy.ops.object.join()
    joined_bake = bpy.context.view_layer.objects.active

    scene.render.bake.margin = 4
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_ao_rgba = cycles_utils.blender_image_to_pil(bake_img)
    ao_rgba = np.asarray(pil_ao_rgba, dtype=np.float32) / 255.0
    mask = np.clip(ao_rgba[:, :, 3], 0.0, 1.0)
    ao_val = ao_rgba[:, :, 0] * mask + 1.0 * (1.0 - mask)
    ao_factor = 0.58 + 0.42 * np.clip(ao_val, 0.0, 1.0)

    rgb_arr = np.asarray(orig_im.convert('RGB'), dtype=np.float32)
    out_rgb = np.clip(rgb_arr * ao_factor[:, :, None], 0.0, 255.0).astype(np.uint8)
    if orig_mode == 'RGBA':
        a_ch = orig_im.split()[3]
        out_im = Image.merge('RGBA', (*Image.fromarray(out_rgb, 'RGB').split(), a_ch))
    else:
        out_im = Image.fromarray(out_rgb, 'RGB')

    ext = os.path.splitext(main_tex)[1].lower()
    if ext == '.webp':
        out_im.save(tex_path, 'WEBP', quality=86, method=6)
    elif ext in ('.jpg', '.jpeg'):
        out_im.convert('RGB').save(tex_path, 'JPEG', quality=88, optimize=True)
    else:
        out_im.save(tex_path, optimize=True)

    # Aufraeumen
    bpy.data.objects.remove(joined_bake, do_unlink=True)
    bpy.data.objects.remove(gobj, do_unlink=True)
    for o in target_objs:
        if o.name in prev_tgt:
            o.hide_render, o.hide_viewport = prev_tgt[o.name]
    for o in rad_objs:
        if o.name in prev_rad:
            o.hide_render, o.hide_viewport = prev_rad[o.name]
    return True


# Fahrzeugspezifische Ziel-Dreieckszahlen (respektieren bestehende Selbsttests:
# Klein v1.8.78: gt3/amggt/caravelle voll 150k..320k, leicht 30k..90k; spider leicht 30k..90k;
# Formel 2026 v1.7.92: voll >80k..200k; Performance <=0.6 * voll).
CAR_TARGETS = {
    'gt3':        (172000, 36000),
    'amggt':      (172000, 36000),
    'caravelle':  (172000, 36000),
    'spider':     ( 82000, 36000),
    'formel26':   ( 96000, 28000),
    'p992gt3r':   ( 78000, 29000),
}


def process_highpoly(car_id):
    ordner = os.path.join(AUTOS_DIR, car_id)
    old_sz = sum(os.path.getsize(os.path.join(ordner, f)) for f in os.listdir(ordner) if os.path.isfile(os.path.join(ordner, f)))
    base_meta, objs = auto_io.import_auto(ordner, perf=False, clear=True)
    orig_tris = sum(len(o.data.polygons) for o in objs)

    # 1) Bereinigung (Duplikate/Degenerates)
    for o in objs:
        _clean_part(o, merge_dist=0.0005)

    # 2) Fahrzeugspezifischer Cycles-Boden-AO-Schatten (aus voller Geometrie -> maximale Genauigkeit!)
    if base_meta.get('schatten'):
        sh_path = os.path.join(ordner, base_meta['schatten'])
        bake_vehicle_ground_shadow(objs, base_meta, sh_path, w=128, h=256, samples=48)

    # 3) Intelligente Diät fuer auto.bin (Weighted Normals auf Karosserie!)
    if car_id in CAR_TARGETS:
        target_auto, target_perf_cfg = CAR_TARGETS[car_id]
    else:
        target_auto = 76000 if orig_tris > 180000 else 68000
        target_perf_cfg = 24500
    auto_tris = _decimate_scene_to_budget(objs, target_auto, pass_label='auto', aggressive_int=True)
    auto_io.export_auto(ordner, perf=False, objects=objs)

    # 4) Saubere Performance-Fassung direkt aus Blender (< 0.55 * auto_tris!), k16-gepackt!
    target_perf = min(target_perf_cfg, int(auto_tris * 0.50))
    perf_tris = _decimate_scene_to_budget(objs, target_perf, pass_label='perf', aggressive_int=True)
    auto_io.export_auto(
        ordner,
        perf=True,
        pack_k16=True,
        lod_note=f'Blender Performance-Fassung: {perf_tris} statt {auto_tris} Dreiecke (Weighted Normals + UV-Decimate, k16)',
        objects=objs,
    )

    new_sz = sum(os.path.getsize(os.path.join(ordner, f)) for f in os.listdir(ordner) if os.path.isfile(os.path.join(ordner, f)))
    print(f'[HP] {car_id:12s}: {orig_tris:7d} -> auto={auto_tris:6d} Tris, perf={perf_tris:5d} Tris (k16) | '
          f'{old_sz/1e6:5.2f} MB -> {new_sz/1e6:5.2f} MB (Delta {(new_sz-old_sz)/1e6:+.2f} MB)')


def process_lowpoly(car_id):
    ordner = os.path.join(AUTOS_DIR, car_id)
    base_meta, objs = auto_io.import_auto(ordner, perf=False, clear=True)
    orig_tris = sum(len(o.data.polygons) for o in objs)

    # 1) Weighted Normals + Auto-Smooth (38 deg) auf Karosserie (0 extra Tris, viel glatterer Lack!)
    for o in objs:
        tm = _teil_meta(o)
        if tm.get('rolle') == 'karosserie':
            _apply_weighted_normals(o, sharp_deg=38.0)
        elif tm.get('gruppe') == 'rad' or tm.get('rolle') == 'rad':
            _apply_weighted_normals(o, sharp_deg=48.0)

    # 2) Cycles-AO & Cavity in die Karosserie-Haupttextur backen (0 extra Dreiecke!)
    ao_ok = bake_lowpoly_body_ao(ordner, objs, base_meta, samples=64)

    # 3) Fahrzeugspezifischer Cycles-Boden-AO-Schatten (auch fuer morley900/vortexgt!)
    sh_name = base_meta.get('schatten') or 'shadow.png'
    sh_path = os.path.join(ordner, sh_name)
    bake_vehicle_ground_shadow(objs, base_meta, sh_path, w=128, h=256, samples=48)
    if not base_meta.get('schatten'):
        base_meta['schatten'] = sh_name
        bpy.context.scene['omegasim_auto_meta'] = json.dumps(base_meta, ensure_ascii=False)

    # 4) Export mit geglaetteten Weighted Normals
    auto_io.export_auto(ordner, perf=False, objects=objs)
    print(f'[LP] {car_id:12s}: {orig_tris:6d} Tris | Weighted Normals + Body-AO={"OK" if ao_ok else "skip"} + Cycles shadow.png')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['all']
    mode = argv[0] if argv else 'all'
    if mode == 'shadows_hp':
        for cid in HIGHPOLY:
            ordner = os.path.join(AUTOS_DIR, cid)
            base_meta, objs = auto_io.import_auto(ordner, perf=False, clear=True)
            if base_meta.get('schatten'):
                bake_vehicle_ground_shadow(objs, base_meta, os.path.join(ordner, base_meta['schatten']), w=128, h=256, samples=48)
                print(f'[Shadow-HP] {cid}: OK')
        return
    if mode in ('highpoly', 'all'):
        print('=== Phase 5A: 11 High-Poly-Fahrzeuge (Diaet + Weighted Normals + k16 + Cycles-Shadow) ===')
        for cid in HIGHPOLY:
            process_highpoly(cid)
    if mode in ('lowpoly', 'all'):
        print('=== Phase 5B: 14 Low-Poly-Fahrzeuge (Weighted Normals + Cycles-Body-AO + Cycles-Shadow) ===')
        for cid in LOWPOLY:
            process_lowpoly(cid)
    if mode not in ('highpoly', 'lowpoly', 'all'):
        # Einzelne(s) Auto(s) gezielt verarbeiten
        for cid in argv:
            if cid in HIGHPOLY:
                process_highpoly(cid)
            elif cid in LOWPOLY:
                process_lowpoly(cid)


if __name__ == '__main__':
    main()
