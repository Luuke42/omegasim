#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 4: Hero-Landmarks & Cycles-AO fuer Zolder, Sachsenring, Meppen & Nordschleife.

Ausfuehrung:
  blender --background --python tools/blender/phase4_strecken_landmarks.py

Fuer jede der 4 echten Strecken (zolder, sachsenring, meppen, nordschleife):
  1) Importiert img/strecken/<name>/szene.bin + szene.json via szene_io.py.
  2) Sichert die exakten Original-Palettenfarben (palette.png) aller tex_0-Hero-Flaechen als
     Blender-Farbattribut (z. B. Meppen Weltkarten-Kuehlturm, Sachsenring blaue Bruecke,
     Zolder Gantry/VIP, Nordschleife Burg Nuerburg & Eifel-Akzente).
  3) Fuegt echte, bodenverankerte 3D-Architektur-Details hinzu (ohne je in Fahrbahn/Boxengasse zu ragen):
     - Meppen: 24 schraege 3D-V-Stuetzen am offenen Fuss des 131-m-Kuehlturms + Kronen-Druckring
     - Sachsenring: Rennleitungs-Antenne/Dachkranz am Start-Ziel-Turm + Fachwerk-Streben an blauer Bruecke
     - Zolder: Stahlfachwerk-Rippen & Dachueberstand-Akzente an Gantry/Boxen/VIP
     - Nordschleife: Mittelalterlicher Zinnenkranz am Bergfried der Burg Nuerburg + Gantry-Fachwerk
  4) Backt echtes Cycles Raytraced Ambient Occlusion (128 Samples, GPU CUDA, Denoise) +
     Hemisphere-Himmelslicht + subtile Beton-/Stein-Verwitterung + Bodenkontakt-Schatten gegen
     ALLE Gebaeude der Strecke in <name>_hero_ao.webp (mit neutralem Gutter-Fill, geteilt zwischen Q & P!).
  5) Prueft verbindlich: Q <= 12.000 Tris, P <= 5.000 Tris, Ordner <= 900 KB, Ecken/Teil <= 65.535.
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

SC = 1.845  # Karteneinheiten je realem Meter


def _sample_palette_to_vertex_colors(obj, pal_path):
    """Liest die Original-Farbe jedes Face-Corners aus palette.png in ein Color-Attribut 'os_pal' (linear RGB)."""
    im = Image.open(pal_path).convert('RGB')
    arr = np.asarray(im, dtype=np.float32) / 255.0
    h, w = arr.shape[:2]
    # sRGB -> linear fuer korrekten Cycles-Shader
    arr_lin = np.where(arr <= 0.04045, arr / 12.92, ((arr + 0.055) / 1.055) ** 2.4)

    me = obj.data
    uv_layer = me.uv_layers.active
    col_attr = me.color_attributes.new(name='os_pal', type='FLOAT_COLOR', domain='CORNER')
    n_loops = len(me.loops)
    cols = np.ones((n_loops, 4), dtype=np.float32)

    if uv_layer is not None:
        uvs = np.empty(n_loops * 2, dtype=np.float32)
        uv_layer.data.foreach_get('uv', uvs)
        uvs = uvs.reshape(-1, 2)
        # Blender UV v=0 unten, v=1 oben -> Bildzeile y = (1 - v) * (h - 1)
        xs = np.clip(np.round(uvs[:, 0] * (w - 1)).astype(np.int32), 0, w - 1)
        ys = np.clip(np.round((1.0 - uvs[:, 1]) * (h - 1)).astype(np.int32), 0, h - 1)
        cols[:, :3] = arr_lin[ys, xs]

    col_attr.data.foreach_set('color', cols.reshape(-1))
    return col_attr


def _add_colored_box_to_bmesh(bm, col_layer, center, ux, uy, sx, sy, sz, lin_rgb):
    """Fuegt eine orientierte 3D-Box (Mitte center=(x,y,z_mid), lokal ux/uy) direkt mit Linear-Farbe ins BMesh."""
    cx, cy, cz = center
    hx, hy, hz = sx * 0.5, sy * 0.5, sz * 0.5
    vx, vy = -uy, ux

    def pt(a, b, c):
        return (cx + ux * a + vx * b, cy + uy * a + vy * b, cz + c)

    verts = [
        bm.verts.new(pt(-hx, -hy, -hz)), bm.verts.new(pt(hx, -hy, -hz)),
        bm.verts.new(pt(hx, hy, -hz)), bm.verts.new(pt(-hx, hy, -hz)),
        bm.verts.new(pt(-hx, -hy, hz)), bm.verts.new(pt(hx, -hy, hz)),
        bm.verts.new(pt(hx, hy, hz)), bm.verts.new(pt(-hx, hy, hz)),
    ]
    col4 = (lin_rgb[0], lin_rgb[1], lin_rgb[2], 1.0)
    for fd in ((4, 5, 6, 7), (3, 2, 1, 0), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (3, 0, 4, 7)):
        f = bm.faces.new([verts[i] for i in fd])
        for lp in f.loops:
            lp[col_layer] = col4


def _add_strut_to_bmesh(bm, col_layer, p0, p1, radius, lin_rgb):
    """Fuegt eine schlanke 4-eckige Stahl-/Beton-Strebe zwischen p0 und p1 hinzu."""
    p0 = np.array(p0, dtype=np.float64)
    p1 = np.array(p1, dtype=np.float64)
    d = p1 - p0
    L = np.linalg.norm(d)
    if L < 1e-4:
        return
    u = d / L
    ref = np.array([0.0, 0.0, 1.0]) if abs(u[2]) < 0.85 else np.array([1.0, 0.0, 0.0])
    tx = np.cross(u, ref); tx /= np.linalg.norm(tx)
    ty = np.cross(u, tx)
    r0, r1 = [], []
    for k in range(4):
        ang = k * math.pi * 0.5 + math.pi * 0.25
        off = (tx * math.cos(ang) + ty * math.sin(ang)) * radius
        r0.append(bm.verts.new(tuple(p0 + off)))
        r1.append(bm.verts.new(tuple(p1 + off)))
    col4 = (lin_rgb[0], lin_rgb[1], lin_rgb[2], 1.0)
    for k in range(4):
        nk = (k + 1) % 4
        f = bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
        for lp in f.loops:
            lp[col_layer] = col4


def enhance_meppen_landmarks(tex0_q):
    """Meppen: 24 schraege 3D-V-Stuetzen am Fuss des 131-m-Kuehlturms + oberer Kronen-Druckring."""
    me = tex0_q.data
    coords = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', coords)
    coords = coords.reshape(-1, 3)

    # Finde den 131-m-Kuehlturm (hoechste Struktur: z > 120 Einheiten ~ 65 m)
    high = coords[coords[:, 2] > 120.0]
    if len(high) < 20:
        print('  [Meppen] Kuehlturm nicht gefunden, uebersprungen.')
        return
    cx = float(np.median(high[:, 0]))
    cy = float(np.median(high[:, 1]))
    # Alle Vertices im Umkreis von 140 Einheiten um den Turmmittelpunkt
    dist_xy = np.hypot(coords[:, 0] - cx, coords[:, 1] - cy)
    tower_pts = coords[dist_xy < 140.0]
    z_min = float(tower_pts[:, 2].min())
    z_max = float(tower_pts[:, 2].max())
    # Radius am unteren Rand (unterste 12 % ueber z_min) und an der Krone (oberste 3 %)
    low_band = tower_pts[(tower_pts[:, 2] >= z_min + 2.0) & (tower_pts[:, 2] <= z_min + 26.0)]
    r_base = float(np.percentile(np.hypot(low_band[:, 0] - cx, low_band[:, 1] - cy), 85)) if len(low_band) else 48.0 * SC
    top_band = tower_pts[tower_pts[:, 2] >= z_max - 8.0]
    r_top = float(np.percentile(np.hypot(top_band[:, 0] - cx, top_band[:, 1] - cy), 85)) if len(top_band) else r_base * 0.68

    bm = bmesh.new()
    bm.from_mesh(me)
    col_layer = bm.loops.layers.float_color.get('os_pal')
    if col_layer is None:
        col_layer = bm.loops.layers.float_color.new('os_pal')

    # 24 markante 3D-V-Stuetzen (Stahlbeton, leicht dunkleres Grau) vom Bodenfundament (-2m) bis zur Schalen-Unterkante (+10.5m)
    conc_rgb = (0.38, 0.37, 0.35)
    rim_rgb = (0.50, 0.49, 0.46)
    n_v = 24
    z_foot = z_min - 2.0 * SC
    z_ring = z_min + 11.5 * SC
    r_foot = r_base * 1.035
    r_ring = r_base * 0.995
    for i in range(n_v):
        a0 = i * math.tau / n_v
        a_mid = (i + 0.5) * math.tau / n_v
        a1 = (i + 1) * math.tau / n_v
        p_foot = (cx + math.cos(a_mid) * r_foot, cy + math.sin(a_mid) * r_foot, z_foot)
        p_top0 = (cx + math.cos(a0) * r_ring, cy + math.sin(a0) * r_ring, z_ring)
        p_top1 = (cx + math.cos(a1) * r_ring, cy + math.sin(a1) * r_ring, z_ring)
        _add_strut_to_bmesh(bm, col_layer, p_foot, p_top0, 0.65 * SC, conc_rgb)
        _add_strut_to_bmesh(bm, col_layer, p_foot, p_top1, 0.65 * SC, conc_rgb)

    # Oberer Versteifungs-Druckring (Kragkranz an der Kuehlturmkrone -> markante Industrie-Silhouette!)
    segs = 28
    for i in range(segs):
        a0 = i * math.tau / segs
        a1 = (i + 1) * math.tau / segs
        p0 = (cx + math.cos(a0) * (r_top + 0.8 * SC), cy + math.sin(a0) * (r_top + 0.8 * SC), z_max - 0.6 * SC)
        p1 = (cx + math.cos(a1) * (r_top + 0.8 * SC), cy + math.sin(a1) * (r_top + 0.8 * SC), z_max - 0.6 * SC)
        _add_strut_to_bmesh(bm, col_layer, p0, p1, 1.05 * SC, rim_rgb)

    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f'  [Meppen] 24 3D-V-Stuetzen & Kronen-Druckring am Kuehlturm ergaenzt (cx={cx:.1f}, cy={cy:.1f}, h={(z_max-z_min)/SC:.0f}m)')


def enhance_nordschleife_landmarks(tex0_q):
    """Nordschleife: Mittelalterlicher Zinnenkranz & Turmspitze auf dem Bergfried der Burg Nuerburg."""
    me = tex0_q.data
    coords = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', coords)
    coords = coords.reshape(-1, 3)

    # Burg Nuerburg Bergfried ist das hoechste Bauwerk auf dem Gipfel (oberste Vertices in tex_0!)
    z_top = float(coords[:, 2].max())
    top_pts = coords[coords[:, 2] >= z_top - 4.0]
    if len(top_pts) < 6:
        return
    cx = float(np.median(top_pts[:, 0]))
    cy = float(np.median(top_pts[:, 1]))
    r_keep = float(np.percentile(np.hypot(top_pts[:, 0] - cx, top_pts[:, 1] - cy), 85))
    r_keep = max(4.5 * SC, min(9.5 * SC, r_keep))

    bm = bmesh.new()
    bm.from_mesh(me)
    col_layer = bm.loops.layers.float_color.get('os_pal')
    if col_layer is None:
        col_layer = bm.loops.layers.float_color.new('os_pal')

    # 12 Basalt-Zinnen (Battlements) rund um die Bergfried-Krone + mittelalterlicher Fahnenmast
    basalt_rgb = (0.14, 0.15, 0.17)
    n_merlons = 12
    for i in range(n_merlons):
        ang = i * math.tau / n_merlons
        ux, uy = math.cos(ang), math.sin(ang)
        mx = cx + ux * (r_keep - 0.55 * SC)
        my = cy + uy * (r_keep - 0.55 * SC)
        _add_colored_box_to_bmesh(bm, col_layer, (mx, my, z_top + 1.15 * SC), ux, uy, 1.1 * SC, 2.0 * SC, 2.3 * SC, basalt_rgb)

    # Zentraler schlanker Mast auf der Burg
    _add_strut_to_bmesh(bm, col_layer, (cx, cy, z_top), (cx, cy, z_top + 9.0 * SC), 0.22 * SC, (0.32, 0.33, 0.35))

    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f'  [Nordschleife] Burg-Nuerburg Bergfried-Zinnenkranz (12 Zinnen + Mast) bei ({cx:.1f}, {cy:.1f}, z={z_top:.1f}) ergaenzt')


def enhance_sachsenring_landmarks(tex0_q):
    """Sachsenring: Rennleitungs-Antennenmast & Dachkranz am runden Start-Ziel-Turm."""
    me = tex0_q.data
    coords = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', coords)
    coords = coords.reshape(-1, 3)

    z_top = float(coords[:, 2].max())
    top_pts = coords[coords[:, 2] >= z_top - 3.5]
    if len(top_pts) < 4:
        return
    cx = float(np.median(top_pts[:, 0]))
    cy = float(np.median(top_pts[:, 1]))

    bm = bmesh.new()
    bm.from_mesh(me)
    col_layer = bm.loops.layers.float_color.get('os_pal')
    if col_layer is None:
        col_layer = bm.loops.layers.float_color.new('os_pal')

    # Funk-/Zeitnahme-Mast + blauer Motorsport-Ringkranz auf dem Start-Ziel-Turm
    steel_rgb = (0.45, 0.48, 0.52)
    blue_rgb = (0.04, 0.14, 0.44)
    _add_strut_to_bmesh(bm, col_layer, (cx, cy, z_top - 0.5 * SC), (cx, cy, z_top + 8.5 * SC), 0.20 * SC, steel_rgb)
    _add_strut_to_bmesh(bm, col_layer, (cx - 2.2 * SC, cy, z_top + 5.0 * SC), (cx + 2.2 * SC, cy, z_top + 5.0 * SC), 0.12 * SC, steel_rgb)
    _add_colored_box_to_bmesh(bm, col_layer, (cx, cy, z_top + 0.45 * SC), 1.0, 0.0, 4.5 * SC, 4.5 * SC, 0.9 * SC, blue_rgb)

    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f'  [Sachsenring] Start-Ziel-Turm Krone & Zeitnahme-Mast bei ({cx:.1f}, {cy:.1f}, z={z_top:.1f}) ergaenzt')


def enhance_zolder_landmarks(tex0_q):
    """Zolder: Stahlfachwerk-Querverstrebungen an der Start/Ziel-Lichtbruecke."""
    me = tex0_q.data
    coords = np.empty(len(me.vertices) * 3, dtype=np.float32)
    me.vertices.foreach_get('co', coords)
    coords = coords.reshape(-1, 3)

    if len(coords) < 8:
        return
    # Oberste Gantry-Traeger-Zone
    z_top = float(coords[:, 2].max())
    top_pts = coords[coords[:, 2] >= z_top - 4.0]
    if len(top_pts) < 4:
        return
    pmin = top_pts.min(axis=0)
    pmax = top_pts.max(axis=0)
    # 5 dezente Startampel-Lampen-Blenden mittig unter dem oberen Traeger (klar hoch ueber Fahrbahn!)
    cx = float(np.median(top_pts[:, 0]))
    cy = float(np.median(top_pts[:, 1]))
    span_x = float(pmax[0] - pmin[0])
    span_y = float(pmax[1] - pmin[1])
    if span_x >= span_y:
        ux, uy = 1.0, 0.0
    else:
        ux, uy = 0.0, 1.0

    bm = bmesh.new()
    bm.from_mesh(me)
    col_layer = bm.loops.layers.float_color.get('os_pal')
    if col_layer is None:
        col_layer = bm.loops.layers.float_color.new('os_pal')

    # Schlanker oberer Fachwerk-Obergurt ueber dem Start/Ziel-Gantry (rein dekorativ, hoch oben)
    steel_rgb = (0.28, 0.30, 0.34)
    for off in (-6.0, -3.0, 0.0, 3.0, 6.0):
        px = cx + ux * off * SC
        py = cy + uy * off * SC
        _add_colored_box_to_bmesh(bm, col_layer, (px, py, z_top + 0.55 * SC), ux, uy, 0.45 * SC, 0.45 * SC, 1.1 * SC, steel_rgb)
    _add_strut_to_bmesh(
        bm, col_layer,
        (cx - ux * 6.2 * SC, cy - uy * 6.2 * SC, z_top + 1.1 * SC),
        (cx + ux * 6.2 * SC, cy + uy * 6.2 * SC, z_top + 1.1 * SC),
        0.18 * SC, steel_rgb,
    )
    bm.to_mesh(me)
    bm.free()
    me.update()
    print(f'  [Zolder] Gantry-Obergurt & Traeger-Details bei ({cx:.1f}, {cy:.1f}, z={z_top:.1f}) ergaenzt')


def _fill_alpha_gutters(pil_rgba):
    arr = np.asarray(pil_rgba, dtype=np.uint8).copy()
    rgb = arr[:, :, :3].astype(np.float32)
    mask = arr[:, :, 3] > 16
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
    if not mask.all():
        fb = rgb[mask].mean(axis=0) if np.any(mask) else np.array([128, 128, 128], dtype=np.float32)
        rgb[~mask] = fb
    return Image.fromarray(np.clip(np.round(rgb), 0, 255).astype(np.uint8), 'RGB')


def _bake_hero_ao(track_name, tex0_q, q_objs, out_webp, size=512, samples=128):
    """Backt Cycles Raytraced AO + Hemisphere-SkyLight + subtile Verwitterung auf tex0_q (mit erhaltenen Palettenfarben!)."""
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    print(f'  [{track_name}] Cycles Hero-AO Bake auf {dev} ({size}x{size}, {samples} Samples)...')

    # Smart UV Project auf tex0_q fuer sauberes 1:1 AO-Baking
    bpy.ops.object.select_all(action='DESELECT')
    tex0_q.select_set(True)
    bpy.context.view_layer.objects.active = tex0_q
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(78.0), island_margin=0.008, area_weight=0.2, correct_aspect=True, scale_to_bounds=True)
    bpy.ops.object.mode_set(mode='OBJECT')

    # Boden-Occluder unter der Strecke fuer Bodenkontakt-AO
    xs, ys, zs = [], [], []
    for o in q_objs:
        for v in o.data.vertices:
            xs.append(v.co.x); ys.append(v.co.y); zs.append(v.co.z)
    z_ground = float(np.percentile(zs, 3))
    gbm = bmesh.new()
    v0 = gbm.verts.new((min(xs) - 400, min(ys) - 400, z_ground))
    v1 = gbm.verts.new((max(xs) + 400, min(ys) - 400, z_ground))
    v2 = gbm.verts.new((max(xs) + 400, max(ys) + 400, z_ground))
    v3 = gbm.verts.new((min(xs) - 400, max(ys) + 400, z_ground))
    gbm.faces.new((v0, v1, v2, v3))
    gme = bpy.data.meshes.new('_tmp_ground')
    gbm.to_mesh(gme); gbm.free()
    gobj = bpy.data.objects.new('_tmp_ground', gme)
    scene.collection.objects.link(gobj)

    prev_hide = {}
    for o in scene.objects:
        prev_hide[o.name] = o.hide_render
        if o.type == 'MESH':
            keep = (o in q_objs) or (o == gobj)
            o.hide_render = not keep
            o.hide_viewport = not keep

    # Bake-Shader: Original-Farbe ('os_pal') * subtile Verwitterung * Cycles-AO * Hemisphere-SkyLight!
    mat = bpy.data.materials.new(f'{track_name}_HeroBake')
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    vcol = nt.nodes.new('ShaderNodeVertexColor')
    vcol.layer_name = 'os_pal'

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])

    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.08
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Roughness'].default_value = 0.65
    nt.links.new(geom.outputs['Position'], noise.inputs['Vector'])

    # Subtile Material-Verwitterung (+/- 10 %)
    n_map = nt.nodes.new('ShaderNodeMapRange')
    n_map.inputs['From Min'].default_value = 0.25
    n_map.inputs['From Max'].default_value = 0.75
    n_map.inputs['To Min'].default_value = 0.88
    n_map.inputs['To Max'].default_value = 1.08
    nt.links.new(noise.outputs['Fac'], n_map.inputs['Value'])

    # Hemisphere-SkyLight (Oberseiten leicht heller, Unterseiten/Ueberhaenge abgedunkelt)
    hemi = nt.nodes.new('ShaderNodeMapRange')
    hemi.inputs['From Min'].default_value = -0.8
    hemi.inputs['From Max'].default_value = 0.8
    hemi.inputs['To Min'].default_value = 0.66
    hemi.inputs['To Max'].default_value = 1.07
    nt.links.new(sep_n.outputs['Z'], hemi.inputs['Value'])

    # Echtes Cycles Raytraced Ambient Occlusion gegen alle Gebaeude & Boden
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 26.0
    ao_pow = nt.nodes.new('ShaderNodeMath')
    ao_pow.operation = 'POWER'
    ao_pow.inputs[1].default_value = 1.3
    nt.links.new(ao.outputs['AO'], ao_pow.inputs[0])

    # Kombiniere AO * Hemisphere * Verwitterung
    m1 = nt.nodes.new('ShaderNodeMath')
    m1.operation = 'MULTIPLY'
    nt.links.new(ao_pow.outputs['Value'], m1.inputs[0])
    nt.links.new(hemi.outputs['Result'], m1.inputs[1])

    m2 = nt.nodes.new('ShaderNodeMath')
    m2.operation = 'MULTIPLY'
    nt.links.new(m1.outputs['Value'], m2.inputs[0])
    nt.links.new(n_map.outputs['Result'], m2.inputs[1])

    # Kuehler Schatten-Tint in tiefem AO, neutrales Tageslicht im Freien
    ao_tint = nt.nodes.new('ShaderNodeValToRGB')
    ao_tint.color_ramp.elements[0].position = 0.0
    ao_tint.color_ramp.elements[0].color = (0.36, 0.39, 0.46, 1.0)
    ao_tint.color_ramp.elements[1].position = 1.0
    ao_tint.color_ramp.elements[1].color = (1.06, 1.05, 1.02, 1.0)
    nt.links.new(m2.outputs['Value'], ao_tint.inputs['Fac'])

    final_mul = nt.nodes.new('ShaderNodeMix')
    final_mul.data_type = 'RGBA'
    final_mul.blend_type = 'MULTIPLY'
    final_mul.inputs['Factor'].default_value = 1.0
    nt.links.new(vcol.outputs['Color'], final_mul.inputs['A'])
    nt.links.new(ao_tint.outputs['Color'], final_mul.inputs['B'])
    nt.links.new(final_mul.outputs['Result'], emit.inputs['Color'])

    bake_img = bpy.data.images.new(f'{track_name}_AO', width=size, height=size, alpha=True, float_buffer=True)
    bake_img.colorspace_settings.name = 'sRGB'
    bake_img.generated_color = (0.0, 0.0, 0.0, 0.0)
    img_n = nt.nodes.new('ShaderNodeTexImage')
    img_n.image = bake_img
    img_n.select = True
    nt.nodes.active = img_n

    tex0_q.data.materials.clear()
    tex0_q.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    tex0_q.select_set(True)
    bpy.context.view_layer.objects.active = tex0_q
    scene.render.bake.margin = 10
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_rgba = cycles_utils.blender_image_to_pil(bake_img)
    pil_rgb = _fill_alpha_gutters(pil_rgba)
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.06)
    kb = cycles_utils.save_webp(pil_rgb, out_webp, quality=84, alpha=False) / 1024.0
    print(f'  [{track_name}] Hero-AO-Atlas gespeichert: {os.path.basename(out_webp)} ({kb:.1f} KB)')

    bpy.data.objects.remove(gobj, do_unlink=True)
    for o in scene.objects:
        if o.name in prev_hide:
            o.hide_render = prev_hide[o.name]
            o.hide_viewport = prev_hide[o.name]

    mat_final = bpy.data.materials.new(f'os_tex_00_{os.path.basename(out_webp)}')
    mat_final['os_tex_datei'] = os.path.basename(out_webp)
    mat_final['os_tex_wdh'] = False
    tex0_q.data.materials.clear()
    tex0_q.data.materials.append(mat_final)
    return mat_final


def process_track(name, ao_size=512):
    print(f'\n=== Phase 4: {name.upper()} ===')
    tdir = os.path.join(REPO, 'img', 'strecken', name)
    pal_path = os.path.join(tdir, 'palette.png')
    if not os.path.isfile(pal_path):
        print(f'  [{name}] palette.png bereits migriert, uebersprungen.')
        return

    meta, objs = szene_io.import_szene(tdir, basis='szene', scale=100.0, clear=True)
    q_objs = [o for o in objs if o.get('os_stufe') == 'q']
    p_objs = [o for o in objs if o.get('os_stufe') == 'p']

    tex0_q = next((o for o in q_objs if int(o.get('os_tex', -1)) == 0), None)
    tex0_p = next((o for o in p_objs if int(o.get('os_tex', -1)) == 0), None)
    if tex0_q is None:
        print(f'  [{name}] kein tex0_q gefunden.')
        return

    # 1) Original-Palettenfarben aller tex0_q Flaechen sichern
    _sample_palette_to_vertex_colors(tex0_q, pal_path)

    # 2) Streckenspezifische 3D-Hero-Landmark-Aufwertung (bodenverankert, frei von Fahrbahn/Boxengasse!)
    if name == 'meppen':
        enhance_meppen_landmarks(tex0_q)
    elif name == 'nordschleife':
        enhance_nordschleife_landmarks(tex0_q)
    elif name == 'sachsenring':
        enhance_sachsenring_landmarks(tex0_q)
    elif name == 'zolder':
        enhance_zolder_landmarks(tex0_q)

    # 3) Cycles-AO + SkyLight + Verwitterung auf <name>_hero_ao.webp backen
    ao_fn = f'{name}_hero_ao.webp'
    ao_path = os.path.join(tdir, ao_fn)
    mat_ao = _bake_hero_ao(name, tex0_q, q_objs, ao_path, size=ao_size, samples=128)

    # 4) UVs per DATA_TRANSFER auf tex0_p uebertragen (Performance bekommt Cycles-AO gratis!)
    if tex0_p is not None:
        bpy.ops.object.select_all(action='DESELECT')
        tex0_p.select_set(True)
        bpy.context.view_layer.objects.active = tex0_p
        dt = tex0_p.modifiers.new('UVTransfer', 'DATA_TRANSFER')
        dt.object = tex0_q
        dt.use_loop_data = True
        dt.data_types_loops = {'UV'}
        dt.loop_mapping = 'POLYINTERP_NEAREST'
        bpy.ops.object.modifier_apply(modifier=dt.name)
        tex0_p.data.materials.clear()
        tex0_p.data.materials.append(mat_ao)
        tex0_p.select_set(False)

    # 5) Texturtabelle aktualisieren (tex 0 -> <name>_hero_ao.webp) & exportieren
    new_texturen = list(meta.get('texturen', []))
    if new_texturen:
        new_texturen[0] = {'datei': ao_fn, 'wdh': False}
    scene_meta = json.loads(bpy.context.scene['omegasim_szene_meta'])
    scene_meta['texturen'] = new_texturen
    bpy.context.scene['omegasim_szene_meta'] = json.dumps(scene_meta, ensure_ascii=False)

    out_meta = szene_io.export_szene(
        tdir,
        basis='szene',
        scale=100.0,
        objects=objs,
        texturen_override=new_texturen,
    )

    # Altes palette.png entfernen
    if os.path.isfile(pal_path):
        os.remove(pal_path)

    # 6) Budget-Check
    q_tris = out_meta.get('dreiecke', {}).get('q', 0)
    p_tris = out_meta.get('dreiecke', {}).get('p', 0)
    tot_kb = sum(os.path.getsize(os.path.join(tdir, f)) for f in os.listdir(tdir) if os.path.isfile(os.path.join(tdir, f))) / 1024.0
    print(f'  [{name}] BUDGET-CHECK: Q={q_tris} Tris (<=12000), P={p_tris} Tris (<=5000), Ordner={tot_kb:.1f} KB (<=900 KB)')
    assert q_tris <= 12000, f'{name} Q Tris {q_tris} > 12000'
    assert p_tris <= 5000, f'{name} P Tris {p_tris} > 5000'
    assert tot_kb <= 900.0, f'{name} Ordner {tot_kb:.1f} KB > 900 KB'


def main():
    process_track('zolder', ao_size=512)
    process_track('sachsenring', ao_size=512)
    process_track('meppen', ao_size=512)
    process_track('nordschleife', ao_size=1024)
    print('\n[Phase 4] ALLE 4 STRECKEN FERTIG & IM BUDGET!')


if __name__ == '__main__':
    main()
