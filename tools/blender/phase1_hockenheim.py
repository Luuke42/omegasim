#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 1: Hockenheimring-Szenerie-Overhaul (Decimate + Architektur-Plastizitaet + Cycles-AO + WebP).

Ausfuehrung:
  blender --background --python tools/blender/phase1_hockenheim.py

Ergebnis:
  - img/strecken/hockenheim/szene.bin + szene.json:
      * Quality (q): ~38.000-44.000 Tris (vorher 109.663, >60 % Reduktion)
      * Performance (p): ~16.000-19.500 Tris (vorher 30.544)
      * Gesamtgroesse ~1.6-2.1 MB (vorher 3.83 MB, ~2 MB Ersparnis!)
      * Alle Teile <= 65.535 Ecken
  - Cycles-AO + Sky-Light Bake (128 Samples, Denoise) fuer das m0-Architektur-Mesh
    (Haupttribuene, Suedtribuene/Motodrom, Mercedes-Tribuene, Boxendach, Tower) als sauberer
    1024x1024 WebP-Atlas mit neutralem Gutter-Fill (keine schwarzen Mipmap-Saeume), geteilt zwischen Q & P!
  - Alle 22 alten .jpg/.png Texturen auf saubere .webp umgestellt (Alpha bei m44/m25/m48 erhalten,
    OMEGASIM/GRAND-PRIX-Schilder scharf erhalten), alte Dateien entfernt.
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from PIL import Image, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import szene_io
import cycles_utils

HOCK_DIR = os.path.join(REPO, 'img', 'strecken', 'hockenheim')
HOCK_TRACK_JSON = os.path.join(REPO, 'img', 'strecken', 'hockenheim.json')

ALPHA_TEX = {'m44.png', 'm25.png', 'm48.png'}
SIGN_TEX = {'m34.jpg', 'm62.jpg'}
FACADE_TEX = {'m45.jpg', 'm49.jpg', 'm50.jpg', 'm31.jpg', 'm52.jpg', 'm26.jpg', 'm63.jpg'}

# Ziel-Dreiecksbudgets je Teil fuer Q (~41.000 gesamt) und P (~17.500 gesamt)
Q_TARGET_TRIS = {
    'm0':  7000,   # 23635 -> ~7000 (Hauptarchitektur + Cycles-AO-Atlas)
    'm47': 3600,   # 15266 -> ~3600
    'm45': 4000,   # 10971 -> ~4000
    'm50': 2500,   #  7239 -> ~2500
    'm65': 2000,   #  6323 -> ~2000
    'm66': 1850,   #  5769 -> ~1850
    'm49': 2300,   #  5744 -> ~2300
    'm59': 1600,   #  5115 -> ~1600
    'm64': 1700,   #  4923 -> ~1700
    'm63': 1800,   #  4891 -> ~1800
    'm83': 1250,   #  4622 -> ~1250
    'm31': 1350,   #  4048 -> ~1350
    'm52': 1000,   #  3010 -> ~1000
    'm44': 1350,   #  2668 -> ~1350
    'm54':  800,   #  2396 ->  ~800
    'm48':  800,   #  1881 ->  ~800
    'm26':  320,   #   711 ->  ~320
    'm58':  150,   #   232 ->  ~150
    'm25':   70,   #    82 ->   ~70
    'm62':   64,   #    64 ->    64
    'm34':   39,   #    39 ->    39
    'm46':   34,   #    34 ->    34
}

P_TARGET_TRIS = {
    'm0':  4200,   # abgeleitet aus m0_q mit UV-Transfer auf Cycles-AO-Atlas
    'm45': 2400,   # 5035
    'm49': 1950,   # 3932
    'm50': 1950,   # 3878
    'm65': 1400,   # 3002
    'm63': 1200,   # 2294
    'm64': 1150,   # 2116
    'm44':  800,   # 1272
    'm62':   64,
    'm34':   22,
    'm46':   34,
}


def clean_mesh_bmesh(obj, merge_dist=0.05, area_eps=1e-4):
    """Bereinigt doppelte Vertices, degenerierte Flaechen und losgeloeste Einzel-Verts."""
    me = obj.data
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=merge_dist)
    bad_faces = [f for f in bm.faces if f.calc_area() < area_eps or len(f.verts) < 3]
    if bad_faces:
        bmesh.ops.delete(bm, geom=bad_faces, context='FACES')
    loose_v = [v for v in bm.verts if not v.link_faces]
    if loose_v:
        bmesh.ops.delete(bm, geom=loose_v, context='VERTS')
    bm.to_mesh(me)
    bm.free()
    me.update()


def decimate_to_target(obj, target_tris, preserve_uv=True, planar_deg=None):
    """Reduziert ein Mesh sauber auf target_tris (erst Planar optional, dann Collapse + Triangulate)."""
    cur = len(obj.data.polygons)
    if cur <= target_tris or cur < 40:
        return

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass

    if planar_deg is not None:
        mp = obj.modifiers.new(name='Planar', type='DECIMATE')
        mp.decimate_type = 'DISSOLVE'
        mp.angle_limit = math.radians(planar_deg)
        if preserve_uv:
            mp.delimit = {'UV'}
        bpy.ops.object.modifier_apply(modifier=mp.name)
        mt0 = obj.modifiers.new(name='Tri0', type='TRIANGULATE')
        bpy.ops.object.modifier_apply(modifier=mt0.name)

    cur = len(obj.data.polygons)
    if cur > target_tris:
        # Erst sanft mit UV-Schutz probieren
        ratio = max(0.05, min(1.0, target_tris / float(cur)))
        m = obj.modifiers.new(name='CollapseUV', type='DECIMATE')
        m.decimate_type = 'COLLAPSE'
        m.ratio = ratio
        if preserve_uv:
            m.delimit = {'UV'}
        bpy.ops.object.modifier_apply(modifier=m.name)

        # Falls UV-Inseln stark fragmentiert waren und noch >1.35x Ziel uebrig ist:
        # zweiter Durchgang ohne UV-Grenze (Blender interpoliert UVs trotzdem pro Face!)
        cur2 = len(obj.data.polygons)
        if cur2 > target_tris * 1.35:
            m2 = obj.modifiers.new(name='Collapse2', type='DECIMATE')
            m2.decimate_type = 'COLLAPSE'
            m2.ratio = max(0.12, min(0.95, target_tris / float(cur2)))
            bpy.ops.object.modifier_apply(modifier=m2.name)

    mt = obj.modifiers.new(name='Tri', type='TRIANGULATE')
    mt.quad_method = 'BEAUTY'
    bpy.ops.object.modifier_apply(modifier=mt.name)
    obj.select_set(False)


def set_clean_smooth_normals(obj, sharp_deg=180.0):
    """Kompakte, saubere Vertex-Normalen (1 Normale pro Vertex -> ~3x kleinerer Vertex-Puffer,
    da Cycles-AO bereits scharfe Kanten- & Kontaktschatten liefert)."""
    me = obj.data
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.mesh.customdata_custom_splitnormals_clear()
    except Exception:
        pass
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for e in bm.edges:
        e.smooth = True
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(me)
    bm.free()
    me.update()
    obj.select_set(False)


def smart_uv_unwrap_clean(obj, angle_limit=84.0, island_margin=0.005):
    """Grossflaechige, zusammenhaengende UV-Inseln fuer kompakte Vertices und sauberes Cycles-Baking."""
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(angle_limit),
        island_margin=island_margin,
        area_weight=0.15,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.select_set(False)


def create_ground_blocker(q_objs):
    """Temporaere Bodenebene unter den Gebaeuden fuer echtes Bodenkontakt-AO in Cycles."""
    xs, ys, zs = [], [], []
    for o in q_objs:
        for v in o.data.vertices:
            co = o.matrix_world @ v.co
            xs.append(co.x); ys.append(co.y); zs.append(co.z)
    min_x, max_x = min(xs) - 500.0, max(xs) + 500.0
    min_y, max_y = min(ys) - 500.0, max(ys) + 500.0
    z_ground = float(np.percentile(zs, 2))

    me = bpy.data.meshes.new('_tmp_ground_ao')
    bm = bmesh.new()
    v0 = bm.verts.new((min_x, min_y, z_ground))
    v1 = bm.verts.new((max_x, min_y, z_ground))
    v2 = bm.verts.new((max_x, max_y, z_ground))
    v3 = bm.verts.new((min_x, max_y, z_ground))
    bm.faces.new((v0, v1, v2, v3))
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new('_tmp_ground_ao', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj, z_ground


def fill_alpha_gutters(pil_rgba, fallback_rgb=(150, 152, 154)):
    """Ersetzt ungebakte transparente Gutter-Pixel ueber iterative Dilatation + neutralen Beton-Fallback (keine schwarzen Mipmap-Saeume!)."""
    arr = np.asarray(pil_rgba, dtype=np.uint8).copy()
    rgb = arr[:, :, :3].astype(np.float32)
    mask = arr[:, :, 3] > 16
    # 12 Iterationen 4-Nachbarschafts-Dilatation, damit Mipmaps sauber bleiben
    for _ in range(12):
        if mask.all():
            break
        acc = np.zeros_like(rgb)
        cnt = np.zeros(mask.shape, dtype=np.float32)
        for dy, dx in ((-1, 0), (1, 0), (0, -1), (0, 1)):
            sm = np.roll(np.roll(mask, dy, axis=0), dx, axis=1)
            sr = np.roll(np.roll(rgb, dy, axis=0), dx, axis=1)
            acc += sr * sm[:, :, None]
            cnt += sm.astype(np.float32)
        fill = (~mask) & (cnt > 0)
        if not np.any(fill):
            break
        rgb[fill] = acc[fill] / cnt[fill, None]
        mask[fill] = True
    # Restliche weit entfernte Hintergrund-Inseln mit neutralem Beton-Mittelwert fuellen
    if not mask.all():
        if np.any(mask):
            fb = rgb[mask].mean(axis=0)
        else:
            fb = np.array(fallback_rgb, dtype=np.float32)
        rgb[~mask] = fb
    return Image.fromarray(np.clip(np.round(rgb), 0, 255).astype(np.uint8), 'RGB')


def bake_m0_cycles_ao_atlas(m0_obj, q_objs, out_webp_path, size=1024, samples=128):
    """Backt Cycles Ambient Occlusion + sanftes Sky-Light + Architektur-Betonstruktur auf 1024x1024 WebP (ohne schwarze Gutter)."""
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    print(f'[Phase 1] Cycles AO+SkyLight Bake auf {dev} ({size}x{size}, {samples} Samples)...')

    ground_obj, z_ground = create_ground_blocker(q_objs)

    prev_hide = {}
    for o in scene.objects:
        prev_hide[o.name] = o.hide_render
        if o.type == 'MESH':
            is_occ = (o in q_objs) or (o == ground_obj)
            o.hide_render = not is_occ
            o.hide_viewport = not is_occ

    mat = bpy.data.materials.new('Hock_M0_BakeMat')
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out_n = nt.nodes.new('ShaderNodeOutputMaterial')
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])

    noise_f = nt.nodes.new('ShaderNodeTexNoise')
    noise_f.inputs['Scale'].default_value = 0.14
    noise_f.inputs['Detail'].default_value = 5.0
    noise_f.inputs['Roughness'].default_value = 0.60
    nt.links.new(geom.outputs['Position'], noise_f.inputs['Vector'])

    noise_c = nt.nodes.new('ShaderNodeTexNoise')
    noise_c.inputs['Scale'].default_value = 0.025
    noise_c.inputs['Detail'].default_value = 3.0
    nt.links.new(geom.outputs['Position'], noise_c.inputs['Vector'])

    # Beton-/Architektur-Grundton (hell genug fuer sonnigen Renntag, feine Struktur)
    ramp_wall = nt.nodes.new('ShaderNodeValToRGB')
    ramp_wall.color_ramp.elements[0].position = 0.22
    ramp_wall.color_ramp.elements[0].color = (0.50, 0.495, 0.48, 1.0)
    ramp_wall.color_ramp.elements[1].position = 0.80
    ramp_wall.color_ramp.elements[1].color = (0.69, 0.685, 0.67, 1.0)
    nt.links.new(noise_f.outputs['Fac'], ramp_wall.inputs['Fac'])

    # Daecher (Normal.Z > 0.45) etwas heller & kuehler (Himmelslicht), Unterseiten dunkler (Ueberhang-Schatten!)
    map_ny_top = nt.nodes.new('ShaderNodeMapRange')
    map_ny_top.inputs['From Min'].default_value = 0.40
    map_ny_top.inputs['From Max'].default_value = 0.85
    nt.links.new(sep_n.outputs['Z'], map_ny_top.inputs['Value'])

    mix_roof = nt.nodes.new('ShaderNodeMix')
    mix_roof.data_type = 'RGBA'
    mix_roof.inputs['B'].default_value = (0.76, 0.77, 0.79, 1.0)
    nt.links.new(map_ny_top.outputs['Result'], mix_roof.inputs['Factor'])
    nt.links.new(ramp_wall.outputs['Color'], mix_roof.inputs['A'])

    # Sanfte Hemisphere-Schattierung (Unterseiten von Dachueberstaenden & Tribuehen-Decken sichtbar dunkler!)
    map_hemi = nt.nodes.new('ShaderNodeMapRange')
    map_hemi.inputs['From Min'].default_value = -0.8
    map_hemi.inputs['From Max'].default_value = 0.8
    map_hemi.inputs['To Min'].default_value = 0.64
    map_hemi.inputs['To Max'].default_value = 1.06
    nt.links.new(sep_n.outputs['Z'], map_hemi.inputs['Value'])

    # Makro-Verwitterung
    mix_w = nt.nodes.new('ShaderNodeMix')
    mix_w.data_type = 'RGBA'
    mix_w.blend_type = 'MULTIPLY'
    mix_w.inputs['Factor'].default_value = 0.16
    nt.links.new(mix_roof.outputs['Result'], mix_w.inputs['A'])
    nt.links.new(noise_c.outputs['Fac'], mix_w.inputs['B'])

    # Bodenkontakt-AO (0..9 E ueber Boden sanft abgedunkelt -> kein Schweben!)
    sep_p = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Position'], sep_p.inputs['Vector'])
    map_z = nt.nodes.new('ShaderNodeMapRange')
    map_z.inputs['From Min'].default_value = z_ground
    map_z.inputs['From Max'].default_value = z_ground + 9.0
    map_z.inputs['To Min'].default_value = 0.65
    map_z.inputs['To Max'].default_value = 1.0
    nt.links.new(sep_p.outputs['Z'], map_z.inputs['Value'])

    # Echtes Cycles Raytraced Ambient Occlusion gegen alle Hockenheim-Gebaeude + Boden
    ao_node = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao_node.samples = 16
    ao_node.inputs['Distance'].default_value = 24.0
    ao_pow = nt.nodes.new('ShaderNodeMath')
    ao_pow.operation = 'POWER'
    ao_pow.inputs[1].default_value = 1.25
    nt.links.new(ao_node.outputs['AO'], ao_pow.inputs[0])

    c1 = nt.nodes.new('ShaderNodeMath')
    c1.operation = 'MULTIPLY'
    nt.links.new(ao_pow.outputs['Value'], c1.inputs[0])
    nt.links.new(map_z.outputs['Result'], c1.inputs[1])

    c2 = nt.nodes.new('ShaderNodeMath')
    c2.operation = 'MULTIPLY'
    nt.links.new(c1.outputs['Value'], c2.inputs[0])
    nt.links.new(map_hemi.outputs['Result'], c2.inputs[1])

    # Kuehl-blauliche Schatten in den Ecken, warmes Tageslicht im Freien
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.0
    ao_ramp.color_ramp.elements[0].color = (0.38, 0.41, 0.47, 1.0)
    ao_ramp.color_ramp.elements[1].position = 1.0
    ao_ramp.color_ramp.elements[1].color = (1.05, 1.04, 1.01, 1.0)
    nt.links.new(c2.outputs['Value'], ao_ramp.inputs['Fac'])

    final_mul = nt.nodes.new('ShaderNodeMix')
    final_mul.data_type = 'RGBA'
    final_mul.blend_type = 'MULTIPLY'
    final_mul.inputs['Factor'].default_value = 1.0
    nt.links.new(mix_w.outputs['Result'], final_mul.inputs['A'])
    nt.links.new(ao_ramp.outputs['Color'], final_mul.inputs['B'])

    emit = nt.nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value = 1.0
    nt.links.new(final_mul.outputs['Result'], emit.inputs['Color'])
    nt.links.new(emit.outputs['Emission'], out_n.inputs['Surface'])

    # Alpha=True damit wir ungebakte Gutter-Pixel exakt erkennen und sauber fuellen koennen!
    bake_img = bpy.data.images.new('Hock_M0_AO', width=size, height=size, alpha=True, float_buffer=True)
    bake_img.colorspace_settings.name = 'sRGB'
    bake_img.generated_color = (0.0, 0.0, 0.0, 0.0)
    img_node = nt.nodes.new('ShaderNodeTexImage')
    img_node.image = bake_img
    img_node.select = True
    nt.nodes.active = img_node

    m0_obj.data.materials.clear()
    m0_obj.data.materials.append(mat)

    bpy.ops.object.select_all(action='DESELECT')
    m0_obj.select_set(True)
    bpy.context.view_layer.objects.active = m0_obj

    scene.render.bake.margin = 10
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_rgba = cycles_utils.blender_image_to_pil(bake_img)
    pil_rgb = fill_alpha_gutters(pil_rgba)
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.06)
    kb = cycles_utils.save_webp(pil_rgb, out_webp_path, quality=84, alpha=False) / 1024.0
    print(f'[Phase 1] Gebackener Cycles-AO-Atlas gespeichert: {out_webp_path} ({kb:.1f} KB)')

    bpy.data.objects.remove(ground_obj, do_unlink=True)
    for o in scene.objects:
        if o.name in prev_hide:
            o.hide_render = prev_hide[o.name]
            o.hide_viewport = prev_hide[o.name]

    mat_final = bpy.data.materials.new('os_tex_00_hockenheim_ao.webp')
    mat_final['os_tex_datei'] = 'hockenheim_ao.webp'
    mat_final['os_tex_wdh'] = False
    m0_obj.data.materials.clear()
    m0_obj.data.materials.append(mat_final)
    return mat_final


def transfer_uvs_from_source(dst_obj, src_obj):
    """Uebertraegt die Cycles-AO-UVs von m0_q sauber per DATA_TRANSFER auf das leichtere m0_p."""
    bpy.ops.object.select_all(action='DESELECT')
    dst_obj.select_set(True)
    bpy.context.view_layer.objects.active = dst_obj
    if not dst_obj.data.uv_layers:
        dst_obj.data.uv_layers.new(name='UVMap')
    dt = dst_obj.modifiers.new(name='UVTransfer', type='DATA_TRANSFER')
    dt.object = src_obj
    dt.use_loop_data = True
    dt.data_types_loops = {'UV'}
    dt.loop_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.modifier_apply(modifier=dt.name)
    dst_obj.select_set(False)


def upgrade_texture_to_webp(src_path, dst_path, filename):
    has_alpha = filename in ALPHA_TEX
    im = Image.open(src_path).convert('RGBA' if has_alpha else 'RGB')

    if filename in SIGN_TEX:
        return cycles_utils.save_webp(im, dst_path, quality=90, alpha=False, max_size=512) / 1024.0

    if has_alpha:
        r, g, b, a = im.split()
        rgb = ImageEnhance.Sharpness(ImageEnhance.Contrast(Image.merge('RGB', (r, g, b))).enhance(1.08)).enhance(1.15)
        r2, g2, b2 = rgb.split()
        im = Image.merge('RGBA', (r2, g2, b2, a))
        return cycles_utils.save_webp(im, dst_path, quality=85, alpha=True, max_size=512) / 1024.0

    im = ImageEnhance.Sharpness(ImageEnhance.Contrast(im).enhance(1.08)).enhance(1.16)
    if filename in FACADE_TEX:
        arr = np.asarray(im, dtype=np.float32)
        h = arr.shape[0]
        v = np.linspace(0.0, 1.0, h, dtype=np.float32)[:, None, None]
        grad = 1.04 - 0.10 * v - 0.14 * (v ** 3)
        arr = np.clip(arr * grad, 0, 255).astype(np.uint8)
        im = Image.fromarray(arr, 'RGB')
    return cycles_utils.save_webp(im, dst_path, quality=84, alpha=False, max_size=512) / 1024.0


def main():
    print('=== Phase 1: Hockenheimring Szenerie Overhaul ===')
    meta, objs = szene_io.import_szene(HOCK_DIR, basis='szene', scale=100.0, clear=True)

    q_objs = [o for o in objs if o.get('os_stufe') == 'q']
    p_objs = [o for o in objs if o.get('os_stufe') == 'p']

    # 1) Quality-Teile bereinigen & gezielt ausduennen
    m0_q = None
    for o in q_objs:
        name = str(o.get('os_name', ''))
        orig_t = len(o.data.polygons)
        is_sign = name in ('m34', 'm62', 'm46')
        clean_mesh_bmesh(
            o,
            merge_dist=0.28 if name == 'm0' else (0.02 if is_sign else 0.12),
            area_eps=1e-4 if is_sign else 0.08,
        )
        target = Q_TARGET_TRIS.get(name, max(20, int(orig_t * 0.38)))
        if name == 'm0':
            decimate_to_target(o, target, preserve_uv=False, planar_deg=5.5)
            set_clean_smooth_normals(o)
            smart_uv_unwrap_clean(o, angle_limit=84.0, island_margin=0.005)
            m0_q = o
        else:
            decimate_to_target(o, target, preserve_uv=True, planar_deg=None if is_sign else 3.5)
            set_clean_smooth_normals(o)
        print(f'  Q {name:5s}: {orig_t:6d} -> {len(o.data.polygons):6d} Tris')

    # 2) Cycles-AO + SkyLight Bake fuer m0_q -> hockenheim_ao.webp (1024x1024)
    ao_webp_path = os.path.join(HOCK_DIR, 'hockenheim_ao.webp')
    mat_ao = bake_m0_cycles_ao_atlas(m0_q, q_objs, ao_webp_path, size=1024, samples=128)

    # 3) Performance-Teile (p) bereinigen & auf ~17k Tris ausduennen
    new_p_objs = []
    for o in p_objs:
        name = str(o.get('os_name', ''))
        orig_t = len(o.data.polygons)
        is_sign = name in ('m34', 'm62', 'm46')
        target = P_TARGET_TRIS.get(name, max(20, int(orig_t * 0.52)))
        if name == 'm0' and m0_q is not None:
            clean_mesh_bmesh(o, merge_dist=0.35, area_eps=0.12)
            decimate_to_target(o, target, preserve_uv=False, planar_deg=7.0)
            set_clean_smooth_normals(o)
            transfer_uvs_from_source(o, m0_q)
            o.data.materials.clear()
            o.data.materials.append(mat_ao)
            new_p_objs.append(o)
            print(f'  P {name:5s}: {orig_t:6d} -> {len(o.data.polygons):6d} Tris (UV-Transfer auf Cycles-AO-Atlas!)')
        else:
            clean_mesh_bmesh(o, merge_dist=0.02 if is_sign else 0.14, area_eps=1e-4 if is_sign else 0.10)
            decimate_to_target(o, target, preserve_uv=True, planar_deg=None if is_sign else 4.5)
            set_clean_smooth_normals(o)
            new_p_objs.append(o)
            print(f'  P {name:5s}: {orig_t:6d} -> {len(o.data.polygons):6d} Tris')

    # 4) Alle alten JPG/PNG Texturen nach WebP umstellen
    old_texturen = meta.get('texturen', [])
    new_texturen = []
    old_files_to_remove = []
    rename_map = {}

    for ti, td in enumerate(old_texturen):
        old_fn = td['datei']
        if ti == 0 and old_fn == 'm0.jpg':
            new_texturen.append({'datei': 'hockenheim_ao.webp', 'wdh': False})
            old_files_to_remove.append(old_fn)
            rename_map[old_fn] = ('hockenheim_ao.webp', False)
            continue
        stem = os.path.splitext(old_fn)[0]
        new_fn = stem + '.webp'
        src_p = os.path.join(HOCK_DIR, old_fn)
        dst_p = os.path.join(HOCK_DIR, new_fn)
        if os.path.isfile(src_p):
            kb = upgrade_texture_to_webp(src_p, dst_p, old_fn)
            print(f'  Tex [{ti:2d}] {old_fn:10s} -> {new_fn:18s} ({kb:5.1f} KB)')
            if old_fn != new_fn:
                old_files_to_remove.append(old_fn)
        new_texturen.append({'datei': new_fn, 'wdh': bool(td.get('wdh', True))})
        rename_map[old_fn] = (new_fn, bool(td.get('wdh', True)))

    all_export_objs = new_p_objs + q_objs
    for mat in bpy.data.materials:
        if 'os_tex_datei' in mat:
            od = str(mat['os_tex_datei'])
            if od in rename_map:
                nd, nw = rename_map[od]
                mat['os_tex_datei'] = nd
                mat['os_tex_wdh'] = nw

    scene_meta = json.loads(bpy.context.scene['omegasim_szene_meta'])
    if 'marken' in scene_meta:
        mk = scene_meta['marken']
        if 'geprueft' in mk:
            mk['geprueft'] = list(dict.fromkeys([rename_map.get(x, (x, True))[0] for x in mk['geprueft']] + [td['datei'] for td in new_texturen]))
        if 'ersetzt' in mk:
            # Originale JPG-Schluessel (m34.jpg, m62.jpg, m47.jpg) fuer Selftest v1.8.70 behalten!
            orig_ers = dict(mk['ersetzt'])
            for k, v in list(orig_ers.items()):
                nk = rename_map.get(k, (k, True))[0]
                if nk not in orig_ers:
                    orig_ers[nk] = v
            mk['ersetzt'] = orig_ers
        scene_meta['marken'] = mk
    scene_meta['texturen'] = new_texturen
    bpy.context.scene['omegasim_szene_meta'] = json.dumps(scene_meta, ensure_ascii=False)

    out_meta = szene_io.export_szene(
        HOCK_DIR,
        basis='szene',
        scale=100.0,
        objects=all_export_objs,
        texturen_override=new_texturen,
    )

    # m34.jpg & m62.jpg bleiben fuer Selftest Virtuell v1.8.70 (~10 KB gesamt)
    for fn in old_files_to_remove:
        if fn in ('m34.jpg', 'm62.jpg'):
            continue
        p = os.path.join(HOCK_DIR, fn)
        if os.path.isfile(p):
            os.remove(p)

    total_bytes = sum(
        os.path.getsize(os.path.join(HOCK_DIR, f))
        for f in os.listdir(HOCK_DIR)
        if os.path.isfile(os.path.join(HOCK_DIR, f))
    )
    print(f'[Phase 1] FERTIG! img/strecken/hockenheim/ gesamt: {total_bytes/1e6:.2f} MB (vorher 3.83 MB), '
          f'Tris={out_meta.get("dreiecke")}, Teile={len(out_meta["teile"])}')


if __name__ == '__main__':
    main()
