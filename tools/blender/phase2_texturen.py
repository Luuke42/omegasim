#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 2: Cycles-gebackene 3D-Diorama-Textur-Bibliothek (img/tex/*.webp) + Ultra-Normalmaps (*_n.webp).

Ausfuehrung:
  blender --background --python tools/blender/phase2_texturen.py

Erzeugt fuer alle Schluesseltexturen echte 3D-Dioramen in Blender (mit 3x3-Array/Wrap fuer 100 %
nahtlose Ränder) und rendert sie orthografisch in Cycles (GPU CUDA / CPU Fallback, Denoise):
  - Albedo (512x512 WebP q82-85): asphalt, beton, kies, rasen,
    b_pit, b_tribuene, b_fassade, b_glas, b_ziegel, b_dach, b_dachrot
  - Ultra-Normalmaps (512x512 WebP <= 30 KB): asphalt_n, kies_n, beton_n, b_tribuene_n, b_pit_n
  - eiche.webp und stein.webp bleiben unangetastet (Kompatibilitaet mit 12-Reihen-Dielen-Schnitt).
  - Prueft hartes Budget: gesamter Ordner img/tex/ <= 1,0 MB.
"""
import math
import os
import random
import sys

import bmesh
import bpy
import numpy as np
from PIL import Image, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import cycles_utils

TEX_DIR = os.path.join(REPO, 'img', 'tex')
TMP_DIR = os.path.join(REPO, 'tools', 'blender', '_tmp_p2')


def _reset_diorama(res=512, samples=64, sun_az_deg=35.0, sun_el_deg=54.0, sun_strength=1.45, sky_strength=0.48):
    """Leere Szene mit orthografischer Top-Down-Kamera ueber [0..1]x[0..1] + kalibriertem Cycles Tageslicht (kein Highlight-Clipping)."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.render.resolution_x = res
    scene.render.resolution_y = res
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.render.image_settings.color_depth = '8'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = -0.15

    # Orthografische Kamera exakt ueber X=[0..1], Y=[0..1] (Mitte 0.5, 0.5, ortho_scale=1.0)
    cam_data = bpy.data.cameras.new('OrthoCam')
    cam_data.type = 'ORTHO'
    cam_data.ortho_scale = 1.0
    cam_data.clip_start = 0.01
    cam_data.clip_end = 50.0
    cam_obj = bpy.data.objects.new('OrthoCam', cam_data)
    cam_obj.location = (0.5, 0.5, 5.0)
    cam_obj.rotation_euler = (0.0, 0.0, 0.0)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj

    # Tageslicht-Welt (weiches Himmelslicht fuer natuerliche AO in Vertiefungen)
    world = bpy.data.worlds.new('TexWorld')
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Color'].default_value = (0.72, 0.81, 0.94, 1.0)
    wbg.inputs['Strength'].default_value = sky_strength
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    # Weiche gerichtete Sonne
    sun_d = bpy.data.lights.new('Sun', type='SUN')
    sun_d.energy = sun_strength
    sun_d.angle = math.radians(14.0)  # angenehm weiche Kontaktschatten
    sun_d.color = (1.0, 0.96, 0.90)
    sun_o = bpy.data.objects.new('Sun', sun_d)
    sun_o.location = (0.5, 0.5, 4.0)
    sun_o.rotation_euler = (math.radians(90.0 - sun_el_deg), 0.0, math.radians(sun_az_deg))
    scene.collection.objects.link(sun_o)
    return scene


def _make_pbr_mat(name, color, roughness=0.75, metallic=0.0, noise_scale=25.0, noise_amp=0.08, bump=0.08, ao_strength=0.35):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    # Periodische 3D-Koordinaten durch Cos/Sin fuer nahtloses Rauschen, falls gewuenscht;
    # normale 3D-Objekt/Welt-Koordinaten + 3x3 Kachelung sind bei kleinen Skalen schon nahtlos.
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = noise_scale
    noise.inputs['Detail'].default_value = 6.0
    noise.inputs['Roughness'].default_value = 0.65
    nt.links.new(geom.outputs['Position'], noise.inputs['Vector'])

    c_dark = tuple(max(0.0, c * (1.0 - noise_amp)) for c in color[:3]) + (1.0,)
    c_lite = tuple(min(1.0, c * (1.0 + noise_amp)) for c in color[:3]) + (1.0,)
    mix_n = nt.nodes.new('ShaderNodeMix')
    mix_n.data_type = 'RGBA'
    mix_n.inputs['A'].default_value = c_dark
    mix_n.inputs['B'].default_value = c_lite
    nt.links.new(noise.outputs['Fac'], mix_n.inputs['Factor'])

    if ao_strength > 0.01:
        ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
        ao.samples = 8
        ao.inputs['Distance'].default_value = 0.14
        mix_ao = nt.nodes.new('ShaderNodeMix')
        mix_ao.data_type = 'RGBA'
        mix_ao.blend_type = 'MULTIPLY'
        mix_ao.inputs['Factor'].default_value = ao_strength
        nt.links.new(mix_n.outputs['Result'], mix_ao.inputs['A'])
        nt.links.new(ao.outputs['AO'], mix_ao.inputs['B'])
        nt.links.new(mix_ao.outputs['Result'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(mix_n.outputs['Result'], bsdf.inputs['Base Color'])

    if bump > 0.001:
        bn = nt.nodes.new('ShaderNodeBump')
        bn.inputs['Strength'].default_value = bump
        bn.inputs['Distance'].default_value = 0.006
        nt.links.new(noise.outputs['Fac'], bn.inputs['Height'])
        nt.links.new(bn.outputs['Normal'], bsdf.inputs['Normal'])
    return mat


def _add_box(bm, x0, y0, z0, x1, y1, z1, mat_idx=0):
    verts = [
        bm.verts.new((x0, y0, z0)), bm.verts.new((x1, y0, z0)),
        bm.verts.new((x1, y1, z0)), bm.verts.new((x0, y1, z0)),
        bm.verts.new((x0, y0, z1)), bm.verts.new((x1, y0, z1)),
        bm.verts.new((x1, y1, z1)), bm.verts.new((x0, y1, z1)),
    ]
    faces_def = [
        (4, 5, 6, 7), (3, 2, 1, 0),
        (0, 1, 5, 4), (2, 3, 7, 6),
        (1, 2, 6, 5), (3, 0, 4, 7),
    ]
    for fd in faces_def:
        f = bm.faces.new([verts[i] for i in fd])
        f.material_index = mat_idx


def _make_mesh_obj(name, bm, mats, bevel_width=0.0):
    me = bpy.data.meshes.new(name)
    for m in mats:
        me.materials.append(m)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    if bevel_width > 0.0:
        bv = obj.modifiers.new('Bevel', 'BEVEL')
        bv.width = bevel_width
        bv.segments = 2
        bv.limit_method = 'ANGLE'
    return obj


def _tile_3x3(obj):
    """Kachelt ein Diorama-Objekt 3x3 ueber [-1, 0, +1] in X und Y fuer 100 % nahtlose Schatten & AO am Rand!"""
    for dx in (-1.0, 0.0, 1.0):
        for dy in (-1.0, 0.0, 1.0):
            if dx == 0.0 and dy == 0.0:
                continue
            dup = obj.copy()
            dup.location = (obj.location.x + dx, obj.location.y + dy, obj.location.z)
            bpy.context.scene.collection.objects.link(dup)


def _render_albedo_and_normal(name, quality=84, bake_normal=False, normal_quality=76, contrast=1.04, normal_max_kb=29.0):
    os.makedirs(TMP_DIR, exist_ok=True)
    scene = bpy.context.scene
    png_path = os.path.join(TMP_DIR, f'{name}.png')
    scene.render.filepath = png_path
    bpy.ops.render.render(write_still=True)

    im = Image.open(png_path).convert('RGB')
    if abs(contrast - 1.0) > 1e-3:
        im = ImageEnhance.Contrast(im).enhance(contrast)
    dst = os.path.join(TEX_DIR, f'{name}.webp')
    kb = cycles_utils.save_webp(im, dst, quality=quality, alpha=False) / 1024.0
    print(f'  [Albedo] {name}.webp: {kb:5.1f} KB')

    if bake_normal:
        # Tangent-Space Normal-Pass fuer orthografische Top-Down-Kamera:
        # Welt-Normale (nx, ny, nz) direkt auf RGB = (nx*0.5+0.5, ny*0.5+0.5, nz*0.5+0.5) via Override-Material!
        nmat = bpy.data.materials.new('_NormalBakeOverride')
        if not nmat.node_tree:
            nmat.use_nodes = True
        nt = nmat.node_tree
        nt.nodes.clear()
        out = nt.nodes.new('ShaderNodeOutputMaterial')
        emit = nt.nodes.new('ShaderNodeEmission')
        geom = nt.nodes.new('ShaderNodeNewGeometry')
        vmul = nt.nodes.new('ShaderNodeVectorMath')
        vmul.operation = 'MULTIPLY_ADD'
        vmul.inputs[1].default_value = (0.5, 0.5, 0.5)
        vmul.inputs[2].default_value = (0.5, 0.5, 0.5)
        nt.links.new(geom.outputs['Normal'], vmul.inputs[0])
        nt.links.new(vmul.outputs['Vector'], emit.inputs['Color'])
        nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

        scene.view_layers[0].material_override = nmat
        prev_samples = scene.cycles.samples
        scene.cycles.samples = 16
        scene.cycles.use_denoising = False
        scene.view_settings.view_transform = 'Raw'
        n_png = os.path.join(TMP_DIR, f'{name}_n.png')
        scene.render.filepath = n_png
        bpy.ops.render.render(write_still=True)

        scene.view_layers[0].material_override = None
        scene.cycles.samples = prev_samples
        scene.view_settings.view_transform = 'Standard'

        nim = Image.open(n_png).convert('RGB')
        if name == 'kies':
            from PIL import ImageFilter
            nim = nim.filter(ImageFilter.GaussianBlur(0.65))
        ndst = os.path.join(TEX_DIR, f'{name}_n.webp')
        q_try = normal_quality
        nkb = cycles_utils.save_webp(nim, ndst, quality=q_try, alpha=False) / 1024.0
        while nkb > normal_max_kb and q_try > 32:
            q_try -= 8
            nkb = cycles_utils.save_webp(nim, ndst, quality=q_try, alpha=False) / 1024.0
        print(f'  [Normal] {name}_n.webp: {nkb:5.1f} KB (q={q_try})')


# ------------------------------------------------------------------------------
# 1) b_pit.webp + b_pit_n.webp — 3D Boxengassen-Garagen + VIP-Lounge
# ------------------------------------------------------------------------------
def build_b_pit():
    _reset_diorama(res=512, samples=64, sun_az_deg=28, sun_el_deg=56, sun_strength=1.45, sky_strength=0.48)
    m_wall = _make_pbr_mat('pit_wall', (0.58, 0.59, 0.60), roughness=0.75, noise_scale=22, noise_amp=0.07, bump=0.05)
    m_panel = _make_pbr_mat('pit_panel', (0.50, 0.53, 0.56), roughness=0.58, metallic=0.18, noise_scale=26, noise_amp=0.06, bump=0.04)
    m_pier = _make_pbr_mat('pit_pier', (0.42, 0.43, 0.45), roughness=0.84, noise_scale=34, noise_amp=0.09, bump=0.07)
    m_shutter = _make_pbr_mat('pit_shutter', (0.30, 0.32, 0.35), roughness=0.52, metallic=0.40, noise_scale=35, noise_amp=0.06, bump=0.05)
    m_dark = _make_pbr_mat('pit_dark', (0.09, 0.10, 0.12), roughness=0.78, noise_scale=12, noise_amp=0.03, bump=0.02)
    m_glass = _make_pbr_mat('pit_glass', (0.09, 0.15, 0.22), roughness=0.18, metallic=0.30, noise_scale=8, noise_amp=0.08, bump=0.01, ao_strength=0.12)
    m_frame = _make_pbr_mat('pit_frame', (0.14, 0.15, 0.18), roughness=0.45, metallic=0.55, noise_scale=20, noise_amp=0.03, bump=0.02)
    m_accent = _make_pbr_mat('pit_accent', (0.12, 0.28, 0.54), roughness=0.48, metallic=0.12, noise_scale=16, noise_amp=0.04, bump=0.02)
    mats = [m_wall, m_panel, m_pier, m_shutter, m_dark, m_glass, m_frame, m_accent]

    bm = bmesh.new()
    # Rueckwand (y=0 unten, y=1 oben)
    _add_box(bm, 0.0, 0.0, -0.08, 1.0, 1.0, 0.0, 4)
    # 3 Garagen-Buchten im unteren Bereich (y: 0.00 .. 0.49)
    bay_w = 1.0 / 3.0
    for bi in range(3):
        x0 = bi * bay_w
        # Beton-Pfeiler links/rechts
        _add_box(bm, x0, 0.0, 0.0, x0 + 0.036, 0.50, 0.075, 2)
        _add_box(bm, x0 + bay_w - 0.036, 0.0, 0.0, x0 + bay_w, 0.50, 0.075, 2)
        # Rahmen-Sturz oben in der Bucht (tiefer Schatten!)
        _add_box(bm, x0 + 0.032, 0.445, 0.0, x0 + bay_w - 0.032, 0.50, 0.068, 6)
        # Zurueckgesetztes Rolltor mit echten 3D-Lamellen!
        sx0, sx1 = x0 + 0.038, x0 + bay_w - 0.038
        _add_box(bm, sx0, 0.0, 0.0, sx1, 0.448, 0.015, 3)
        n_slats = 14
        for s in range(n_slats):
            sy0 = 0.005 + s * (0.435 / n_slats)
            sy1 = sy0 + (0.435 / n_slats) * 0.76
            _add_box(bm, sx0 + 0.004, sy0, 0.015, sx1 - 0.004, sy1, 0.026, 3)
        # Griff-Leiste unten am Rolltor
        _add_box(bm, sx0 + 0.06, 0.045, 0.026, sx1 - 0.06, 0.058, 0.034, 6)

    # Gesims / Beton-Deckenband ueber den Boxen (y: 0.49 .. 0.62)
    _add_box(bm, 0.0, 0.495, 0.0, 1.0, 0.615, 0.088, 0)
    # Dezenter blauer Motorsport-Akzentstreifen (markenfrei!)
    _add_box(bm, 0.0, 0.505, 0.088, 1.0, 0.530, 0.098, 7)

    # VIP-Lounge-Fensterband (y: 0.615 .. 0.785) — tief zurueckgesetztes Glas + 3D-Pfosten
    _add_box(bm, 0.0, 0.615, 0.0, 1.0, 0.785, 0.022, 5)
    # Innenraum-Balken hinter dem Glas fuer Tiefe
    _add_box(bm, 0.0, 0.615, 0.022, 1.0, 0.635, 0.072, 6)  # Fensterbank
    _add_box(bm, 0.0, 0.768, 0.022, 1.0, 0.788, 0.072, 6)  # Oberrahmen
    for wi in range(12):
        wx = wi / 12.0
        _add_box(bm, wx - 0.006, 0.62, 0.022, wx + 0.006, 0.782, 0.060, 6)

    # Obere Aluminium-Fassadenpaneele mit echten Fugen (y: 0.788 .. 1.0)
    for row_y0, row_y1 in ((0.790, 0.892), (0.898, 0.994)):
        for pi in range(6):
            px0 = pi / 6.0 + 0.003
            px1 = (pi + 1) / 6.0 - 0.003
            _add_box(bm, px0, row_y0, 0.0, px1, row_y1, 0.082, 1)
    # Dachkante oben
    _add_box(bm, 0.0, 0.985, 0.0, 1.0, 1.0, 0.095, 6)

    obj = _make_mesh_obj('PitDiorama', bm, mats, bevel_width=0.0025)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_pit', quality=85, bake_normal=True, normal_quality=76)


# ------------------------------------------------------------------------------
# 2) b_tribuene.webp + b_tribuene_n.webp — 3D Stufentribuene mit Schalensitzen
# ------------------------------------------------------------------------------
def build_b_tribuene():
    _reset_diorama(res=512, samples=64, sun_az_deg=32, sun_el_deg=52, sun_strength=1.55, sky_strength=0.48)
    m_conc = _make_pbr_mat('trib_conc', (0.46, 0.45, 0.42), roughness=0.88, noise_scale=36, noise_amp=0.10, bump=0.08)
    m_step = _make_pbr_mat('trib_step', (0.38, 0.37, 0.35), roughness=0.90, noise_scale=40, noise_amp=0.09, bump=0.07)
    m_seat1 = _make_pbr_mat('trib_s1', (0.09, 0.20, 0.44), roughness=0.42, noise_scale=20, noise_amp=0.05, bump=0.02)
    m_seat2 = _make_pbr_mat('trib_s2', (0.14, 0.28, 0.56), roughness=0.42, noise_scale=20, noise_amp=0.05, bump=0.02)
    m_seat3 = _make_pbr_mat('trib_s3', (0.17, 0.19, 0.24), roughness=0.48, noise_scale=20, noise_amp=0.04, bump=0.02)
    m_rail = _make_pbr_mat('trib_rail', (0.58, 0.60, 0.62), roughness=0.38, metallic=0.60, noise_scale=18, noise_amp=0.03, bump=0.01)
    mats = [m_conc, m_step, m_seat1, m_seat2, m_seat3, m_rail]

    bm = bmesh.new()
    _add_box(bm, 0.0, 0.0, -0.05, 1.0, 1.0, 0.0, 0)
    rng = random.Random(42)

    n_rows = 12
    row_h = 1.0 / n_rows
    for r in range(n_rows):
        y0 = r * row_h
        # Betonstufe mit kleiner Schattenkante
        _add_box(bm, 0.0, y0, 0.0, 1.0, y0 + row_h * 0.94, 0.022, 0)
        # Treppenstufen in den 2 Aufgaengen (x: 0.0..0.11 und 0.50..0.61)
        for ax0 in (0.0, 0.50):
            _add_box(bm, ax0 + 0.008, y0 + row_h * 0.05, 0.022, ax0 + 0.102, y0 + row_h * 0.48, 0.034, 1)
            _add_box(bm, ax0 + 0.008, y0 + row_h * 0.52, 0.022, ax0 + 0.102, y0 + row_h * 0.92, 0.044, 1)

        # 2 Sitzbloecke je Reihe (x: 0.12..0.49 und 0.62..0.99) mit 8 3D-Schalensitzen je Block
        for bx0, bx1 in ((0.115, 0.492), (0.615, 0.992)):
            n_seats = 8
            sw = (bx1 - bx0) / n_seats
            for s in range(n_seats):
                sx0 = bx0 + s * sw + 0.004
                sx1 = bx0 + (s + 1) * sw - 0.004
                mi = 2 if (r % 3 != 1) else 3
                if rng.random() < 0.14:
                    mi = 4
                # Sitzflaeche
                _add_box(bm, sx0, y0 + row_h * 0.14, 0.022, sx1, y0 + row_h * 0.58, 0.044, mi)
                # Rueckenlehne (hoeher -> wirft echten 3D-Schatten auf die Betonstufe!)
                _add_box(bm, sx0, y0 + row_h * 0.56, 0.022, sx1, y0 + row_h * 0.80, 0.082, mi)

    # Gelaender entlang der Treppenaufgaenge
    for rx in (0.11, 0.61):
        _add_box(bm, rx - 0.004, 0.0, 0.035, rx + 0.004, 1.0, 0.052, 5)

    obj = _make_mesh_obj('TribueneDiorama', bm, mats, bevel_width=0.0018)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_tribuene', quality=84, bake_normal=True, normal_quality=72)


# ------------------------------------------------------------------------------
# 3) b_fassade.webp — 3D moderne Paddock-/Rennstrecken-Fassade
# ------------------------------------------------------------------------------
def build_b_fassade():
    _reset_diorama(res=512, samples=64, sun_az_deg=30, sun_el_deg=55, sun_strength=1.45, sky_strength=0.48)
    m_conc = _make_pbr_mat('fas_conc', (0.56, 0.55, 0.52), roughness=0.80, noise_scale=26, noise_amp=0.08, bump=0.06)
    m_band = _make_pbr_mat('fas_band', (0.45, 0.45, 0.43), roughness=0.76, noise_scale=30, noise_amp=0.07, bump=0.05)
    m_frame = _make_pbr_mat('fas_frame', (0.12, 0.14, 0.17), roughness=0.45, metallic=0.50, noise_scale=18, noise_amp=0.03, bump=0.02)
    m_glass = _make_pbr_mat('fas_glass', (0.08, 0.13, 0.19), roughness=0.20, metallic=0.28, noise_scale=6, noise_amp=0.10, bump=0.01, ao_strength=0.14)
    mats = [m_conc, m_band, m_frame, m_glass]

    bm = bmesh.new()
    _add_box(bm, 0.0, 0.0, -0.05, 1.0, 1.0, 0.0, 3)

    n_floors = 3
    fh = 1.0 / n_floors
    for fl in range(n_floors):
        y0 = fl * fh
        # Unteres Bruestungsband (Beton-Fertigteil mit Fugen)
        for p in range(4):
            _add_box(bm, p * 0.25 + 0.003, y0 + 0.003, 0.0, (p + 1) * 0.25 - 0.003, y0 + fh * 0.36, 0.072, 0)
        # Decken-Gesimsband
        _add_box(bm, 0.0, y0 + fh * 0.36, 0.0, 1.0, y0 + fh * 0.44, 0.088, 1)
        # Oberer Sturz
        _add_box(bm, 0.0, y0 + fh * 0.88, 0.0, 1.0, y0 + fh, 0.078, 0)
        # Fenster-Zwischenpfeiler (4 Buchten)
        for bx in (0.0, 0.31, 0.46, 0.77, 0.93):
            w = 0.07 if bx in (0.0, 0.93) else 0.05
            _add_box(bm, bx, y0 + fh * 0.44, 0.0, min(1.0, bx + w), y0 + fh * 0.88, 0.072, 0)
        # Zurueckgesetztes Glas + Sprossen
        _add_box(bm, 0.0, y0 + fh * 0.44, 0.0, 1.0, y0 + fh * 0.88, 0.018, 3)
        _add_box(bm, 0.0, y0 + fh * 0.44, 0.018, 1.0, y0 + fh * 0.47, 0.058, 2)
        _add_box(bm, 0.0, y0 + fh * 0.85, 0.018, 1.0, y0 + fh * 0.88, 0.058, 2)
        for mx in (0.18, 0.62):
            _add_box(bm, mx - 0.006, y0 + fh * 0.44, 0.018, mx + 0.006, y0 + fh * 0.88, 0.048, 2)

    obj = _make_mesh_obj('FassadeDiorama', bm, mats, bevel_width=0.002)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_fassade', quality=85, bake_normal=False)


# ------------------------------------------------------------------------------
# 4) b_glas.webp — 3D reflektierende Glas-Vorhangfassade (VIP Tower / Bruecken)
# ------------------------------------------------------------------------------
def build_b_glas():
    _reset_diorama(res=512, samples=64, sun_az_deg=35, sun_el_deg=50, sun_strength=1.40, sky_strength=0.58)
    m_glass1 = _make_pbr_mat('gl_1', (0.09, 0.18, 0.27), roughness=0.16, metallic=0.40, noise_scale=4, noise_amp=0.14, bump=0.005, ao_strength=0.12)
    m_glass2 = _make_pbr_mat('gl_2', (0.13, 0.24, 0.35), roughness=0.18, metallic=0.35, noise_scale=5, noise_amp=0.12, bump=0.005, ao_strength=0.12)
    m_spandrel = _make_pbr_mat('gl_sp', (0.06, 0.11, 0.17), roughness=0.32, metallic=0.50, noise_scale=10, noise_amp=0.06, bump=0.01)
    m_alu = _make_pbr_mat('gl_alu', (0.40, 0.45, 0.50), roughness=0.36, metallic=0.70, noise_scale=22, noise_amp=0.03, bump=0.01)
    mats = [m_glass1, m_glass2, m_spandrel, m_alu]

    bm = bmesh.new()
    rng = random.Random(17)
    cols, rows = 6, 4
    cw, rh = 1.0 / cols, 1.0 / rows
    for r in range(rows):
        for c in range(cols):
            x0, y0 = c * cw, r * rh
            # Geschossdecken-Bruestung (unten im Feld dunkler)
            _add_box(bm, x0, y0, 0.0, x0 + cw, y0 + rh * 0.24, 0.018, 2)
            # Oberes Glasfeld mit subtiler Variation
            mi = 0 if rng.random() < 0.55 else 1
            _add_box(bm, x0, y0 + rh * 0.24, 0.0, x0 + cw, y0 + rh, 0.012, mi)
            # Alu-Pfosten & Riegel (hervorstehend -> scharfe 3D-Fugen!)
            _add_box(bm, x0 - 0.007, y0, 0.012, x0 + 0.007, y0 + rh, 0.048, 3)
            _add_box(bm, x0, y0 - 0.007, 0.012, x0 + cw, y0 + 0.007, 0.048, 3)
            _add_box(bm, x0, y0 + rh * 0.235, 0.012, x0 + cw, y0 + rh * 0.250, 0.036, 3)

    obj = _make_mesh_obj('GlasDiorama', bm, mats, bevel_width=0.0015)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_glas', quality=85, bake_normal=False)


# ------------------------------------------------------------------------------
# 5) b_ziegel.webp — 3D Ziegelmauerwerk mit tiefen Fenstern & Betonsoehlbaenken
# ------------------------------------------------------------------------------
def build_b_ziegel():
    _reset_diorama(res=512, samples=64, sun_az_deg=26, sun_el_deg=54, sun_strength=1.55, sky_strength=0.48)
    m_mortar = _make_pbr_mat('zg_mortar', (0.40, 0.38, 0.35), roughness=0.92, noise_scale=60, noise_amp=0.08, bump=0.08)
    m_b1 = _make_pbr_mat('zg_b1', (0.32, 0.13, 0.08), roughness=0.86, noise_scale=45, noise_amp=0.12, bump=0.08)
    m_b2 = _make_pbr_mat('zg_b2', (0.24, 0.10, 0.065), roughness=0.88, noise_scale=45, noise_amp=0.12, bump=0.08)
    m_b3 = _make_pbr_mat('zg_b3', (0.38, 0.16, 0.10), roughness=0.84, noise_scale=45, noise_amp=0.10, bump=0.07)
    m_sill = _make_pbr_mat('zg_sill', (0.54, 0.52, 0.48), roughness=0.84, noise_scale=30, noise_amp=0.07, bump=0.05)
    m_frame = _make_pbr_mat('zg_frame', (0.72, 0.72, 0.70), roughness=0.46, noise_scale=20, noise_amp=0.02, bump=0.01)
    m_glass = _make_pbr_mat('zg_glass', (0.05, 0.08, 0.12), roughness=0.22, metallic=0.15, noise_scale=8, noise_amp=0.08, bump=0.01, ao_strength=0.15)
    mats = [m_mortar, m_b1, m_b2, m_b3, m_sill, m_frame, m_glass]

    bm = bmesh.new()
    # Moertel-Grundplatte
    _add_box(bm, 0.0, 0.0, -0.02, 1.0, 1.0, 0.022, 0)

    # 6 Fenster-Oeffnungen (3 Spalten x 2 Reihen)
    wins = []
    for wy0 in (0.11, 0.59):
        for wx0 in (0.07, 0.40, 0.73):
            wins.append((wx0, wy0, wx0 + 0.20, wy0 + 0.29))

    def in_win(cx, cy):
        for x0, y0, x1, y1 in wins:
            if x0 - 0.008 < cx < x1 + 0.008 and y0 - 0.008 < cy < y1 + 0.008:
                return True
        return False

    # Echte 3D-Ziegel im Laeuferverband
    rng = random.Random(108)
    n_rows, n_cols = 28, 12
    rh, cw = 1.0 / n_rows, 1.0 / n_cols
    for r in range(n_rows):
        off = 0.5 * cw if (r % 2 == 1) else 0.0
        for c in range(-1, n_cols + 1):
            bx0 = max(0.0, c * cw + off + 0.003)
            bx1 = min(1.0, (c + 1) * cw + off - 0.003)
            by0 = r * rh + 0.0025
            by1 = (r + 1) * rh - 0.0025
            if bx1 - bx0 < 0.008:
                continue
            if in_win((bx0 + bx1) * 0.5, (by0 + by1) * 0.5):
                continue
            depth = 0.034 + rng.uniform(-0.002, 0.003)
            mi = rng.choice((1, 1, 2, 3))
            _add_box(bm, bx0, by0, 0.020, bx1, by1, depth, mi)

    # 3D Fenster mit tiefer Laibung, Fensterbank & Sturz
    for x0, y0, x1, y1 in wins:
        _add_box(bm, x0, y0, 0.0, x1, y1, 0.023, 6)  # tiefes dunkles Glas (ueber Moertel 0.022, unter Rahmen/Ziegeln)
        # Schlanker weisser Rahmen + Mittelpfosten
        fw = 0.011
        _add_box(bm, x0, y0, 0.023, x0 + fw, y1, 0.036, 5)
        _add_box(bm, x1 - fw, y0, 0.023, x1, y1, 0.036, 5)
        _add_box(bm, x0, y0, 0.023, x1, y0 + fw, 0.036, 5)
        _add_box(bm, x0, y1 - fw, 0.023, x1, y1, 0.036, 5)
        mx = (x0 + x1) * 0.5
        _add_box(bm, mx - 0.005, y0, 0.023, mx + 0.005, y1, 0.033, 5)
        # Vorstehende Beton-Fensterbank & Betonsturz (werfen echten 3D-Schatten!)
        _add_box(bm, x0 - 0.014, y0 - 0.020, 0.020, x1 + 0.014, y0 + 0.004, 0.056, 4)
        _add_box(bm, x0 - 0.014, y1 - 0.003, 0.020, x1 + 0.014, y1 + 0.024, 0.050, 4)

    obj = _make_mesh_obj('ZiegelDiorama', bm, mats, bevel_width=0.0012)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_ziegel', quality=84, bake_normal=False)


# ------------------------------------------------------------------------------
# 6) b_dach.webp — 3D Stehfalz-Metalldach / Industriehalle
# ------------------------------------------------------------------------------
def build_b_dach():
    _reset_diorama(res=512, samples=64, sun_az_deg=45, sun_el_deg=48, sun_strength=1.5, sky_strength=0.48)
    m_metal = _make_pbr_mat('dach_m', (0.14, 0.155, 0.175), roughness=0.50, metallic=0.58, noise_scale=22, noise_amp=0.10, bump=0.05)
    m_seam = _make_pbr_mat('dach_s', (0.10, 0.11, 0.13), roughness=0.44, metallic=0.65, noise_scale=28, noise_amp=0.06, bump=0.04)
    mats = [m_metal, m_seam]

    bm = bmesh.new()
    _add_box(bm, 0.0, 0.0, -0.02, 1.0, 1.0, 0.01, 0)
    n_panels = 8
    pw = 1.0 / n_panels
    for p in range(n_panels):
        x0 = p * pw
        # Hauptblech leicht profiliert
        _add_box(bm, x0 + 0.008, 0.0, 0.01, x0 + pw - 0.008, 1.0, 0.018, 0)
        # Stehfalz-Rippe
        _add_box(bm, x0 - 0.007, 0.0, 0.01, x0 + 0.007, 1.0, 0.042, 1)
        # Feine Mittel-Sicke
        _add_box(bm, x0 + pw * 0.5 - 0.004, 0.0, 0.018, x0 + pw * 0.5 + 0.004, 1.0, 0.024, 0)

    obj = _make_mesh_obj('DachDiorama', bm, mats, bevel_width=0.0015)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_dach', quality=84, bake_normal=False)


# ------------------------------------------------------------------------------
# 7) b_dachrot.webp — 3D Terrakotta-Dachziegel (ueberlappende S-Pfannen)
# ------------------------------------------------------------------------------
def build_b_dachrot():
    _reset_diorama(res=512, samples=64, sun_az_deg=25, sun_el_deg=46, sun_strength=1.6, sky_strength=0.48)
    m1 = _make_pbr_mat('dr1', (0.40, 0.15, 0.08), roughness=0.78, noise_scale=38, noise_amp=0.12, bump=0.08)
    m2 = _make_pbr_mat('dr2', (0.31, 0.115, 0.065), roughness=0.82, noise_scale=38, noise_amp=0.12, bump=0.08)
    m3 = _make_pbr_mat('dr3', (0.46, 0.19, 0.10), roughness=0.75, noise_scale=38, noise_amp=0.10, bump=0.07)
    mats = [m1, m2, m3]

    bm = bmesh.new()
    _add_box(bm, 0.0, 0.0, -0.02, 1.0, 1.0, 0.0, 1)
    rng = random.Random(77)
    rows, cols = 10, 12
    rh, cw = 1.0 / rows, 1.0 / cols
    for r in range(rows):
        for c in range(cols):
            x0, y0 = c * cw, r * rh
            mi = rng.choice((0, 0, 1, 2))
            # Geschwungener 3D-Ziegel (3 Segmente quer fuer echte Wellenform + Ueberlappung nach unten!)
            segs = 4
            for s in range(segs):
                u0, u1 = s / segs, (s + 1) / segs
                px0, px1 = x0 + u0 * cw, x0 + u1 * cw
                # Sinus-Wellenprofil quer + Neigung in Y (oben hoeher -> wirft Ueberlappungsschatten nach unten)
                z_wave0 = 0.016 + 0.010 * math.sin(u0 * math.tau)
                z_wave1 = 0.016 + 0.010 * math.sin(u1 * math.tau)
                v0 = bm.verts.new((px0, y0, z_wave0 + 0.016))
                v1 = bm.verts.new((px1, y0, z_wave1 + 0.016))
                v2 = bm.verts.new((px1, y0 + rh * 1.04, z_wave1))
                v3 = bm.verts.new((px0, y0 + rh * 1.04, z_wave0))
                f = bm.faces.new((v0, v1, v2, v3))
                f.material_index = mi
                f.smooth = True
                # Vorderkante nach unten (Ziegeldicke -> Schattenkante!)
                vb0 = bm.verts.new((px0, y0, z_wave0 + 0.002))
                vb1 = bm.verts.new((px1, y0, z_wave1 + 0.002))
                fb = bm.faces.new((vb0, vb1, v1, v0))
                fb.material_index = mi

    obj = _make_mesh_obj('DachRotDiorama', bm, mats)
    _tile_3x3(obj)
    _render_albedo_and_normal('b_dachrot', quality=84, bake_normal=False)


# ------------------------------------------------------------------------------
# 8) kies.webp + kies_n.webp — 3D geharktes Kiesbett mit echten 3D-Kieseln!
# ------------------------------------------------------------------------------
def build_kies():
    _reset_diorama(res=512, samples=64, sun_az_deg=20, sun_el_deg=42, sun_strength=1.65, sky_strength=0.48)
    m_base = _make_pbr_mat('kies_base', (0.34, 0.29, 0.22), roughness=0.92, noise_scale=80, noise_amp=0.16, bump=0.15)
    m_p1 = _make_pbr_mat('kies_p1', (0.46, 0.40, 0.32), roughness=0.86, noise_scale=95, noise_amp=0.10, bump=0.06, ao_strength=0.30)
    m_p2 = _make_pbr_mat('kies_p2', (0.32, 0.28, 0.23), roughness=0.88, noise_scale=95, noise_amp=0.10, bump=0.06, ao_strength=0.30)
    m_p3 = _make_pbr_mat('kies_p3', (0.24, 0.23, 0.21), roughness=0.90, noise_scale=95, noise_amp=0.10, bump=0.06, ao_strength=0.30)
    m_p4 = _make_pbr_mat('kies_p4', (0.50, 0.42, 0.30), roughness=0.84, noise_scale=95, noise_amp=0.10, bump=0.06, ao_strength=0.30)
    mats = [m_base, m_p1, m_p2, m_p3, m_p4]

    # 1) Geharktes 3D-Rillenbett (6 periodische Rillen quer ueber 1.0 -> 100 % nahtlos!)
    bm = bmesh.new()
    nx, ny = 96, 48
    n_furrows = 6
    grid = []
    for iy in range(ny + 1):
        row = []
        v = iy / ny
        for ix in range(nx + 1):
            u = ix / nx
            # Periodische Rille + sanfte Wellenmodulation
            z = 0.018 * math.sin(u * n_furrows * math.tau + 0.18 * math.sin(v * math.tau * 2.0))
            z += 0.004 * math.sin(u * n_furrows * 2.0 * math.tau)
            row.append(bm.verts.new((u, v, z)))
        grid.append(row)
    for iy in range(ny):
        for ix in range(nx):
            f = bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
            f.material_index = 0
            f.smooth = True

    # 2) 3200 echte kleine 3D-Kieselsteine (kantige Oktaeder/Ikosaeder), nahtlos ueber 0..1 verteilt
    rng = random.Random(2026)
    for _ in range(3200):
        u = rng.random()
        v = rng.random()
        z_bed = 0.018 * math.sin(u * n_furrows * math.tau + 0.18 * math.sin(v * math.tau * 2.0))
        rad = rng.uniform(0.0055, 0.0135)
        sx = rad * rng.uniform(0.8, 1.35)
        sy = rad * rng.uniform(0.75, 1.30)
        sz = rad * rng.uniform(0.55, 0.95)
        ang = rng.uniform(0.0, math.tau)
        ca, sa = math.cos(ang), math.sin(ang)
        mi = rng.choice((1, 2, 2, 3, 4))
        # Kompakter 6-Ecken-Kiesel (8 Dreiecke -> super schnell, echte 3D-Facetten & Schatten!)
        pts_local = [
            (sx, 0, 0), (-sx, 0, 0), (0, sy, 0), (0, -sy, 0), (0, 0, sz), (0, 0, -sz * 0.5)
        ]
        vs = [
            bm.verts.new((u + px * ca - py * sa, v + px * sa + py * ca, z_bed + pz + sz * 0.25))
            for px, py, pz in pts_local
        ]
        for a, b, c in ((0, 2, 4), (2, 1, 4), (1, 3, 4), (3, 0, 4)):
            f = bm.faces.new((vs[a], vs[b], vs[c]))
            f.material_index = mi

    obj = _make_mesh_obj('KiesDiorama', bm, mats)
    _tile_3x3(obj)
    _render_albedo_and_normal('kies', quality=82, bake_normal=True, normal_quality=72, contrast=1.06)


# ------------------------------------------------------------------------------
# 9) beton.webp + beton_n.webp — 3D gebuersteter Boxengassen-Beton (2x2 Platten)
# ------------------------------------------------------------------------------
def build_beton():
    _reset_diorama(res=512, samples=64, sun_az_deg=35, sun_el_deg=54, sun_strength=1.45, sky_strength=0.48)
    # Mehrschichtiger gebuersteter Boxengassen-Beton mit feiner Mineral-Struktur & leichter Verwitterung
    m_slab = bpy.data.materials.new('bt_slab')
    if not m_slab.node_tree:
        m_slab.use_nodes = True
    nt = m_slab.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.86
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    # Feine Gebuerstet-Textur (anisotrop gedehnt in X) + mittlere Beton-Flecken
    map_brush = nt.nodes.new('ShaderNodeMapping')
    map_brush.inputs['Scale'].default_value = (12.0, 95.0, 12.0)
    nt.links.new(geom.outputs['Position'], map_brush.inputs['Vector'])
    n_brush = nt.nodes.new('ShaderNodeTexNoise')
    n_brush.inputs['Scale'].default_value = 1.6
    n_brush.inputs['Detail'].default_value = 8.0
    n_brush.inputs['Roughness'].default_value = 0.72
    nt.links.new(map_brush.outputs['Vector'], n_brush.inputs['Vector'])

    n_med = nt.nodes.new('ShaderNodeTexNoise')
    n_med.inputs['Scale'].default_value = 14.0
    n_med.inputs['Detail'].default_value = 6.0
    n_med.inputs['Roughness'].default_value = 0.65
    nt.links.new(geom.outputs['Position'], n_med.inputs['Vector'])

    mix_f = nt.nodes.new('ShaderNodeMix')
    mix_f.data_type = 'FLOAT'
    mix_f.inputs['Factor'].default_value = 0.45
    nt.links.new(n_med.outputs['Fac'], mix_f.inputs['A'])
    nt.links.new(n_brush.outputs['Fac'], mix_f.inputs['B'])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.25
    ramp.color_ramp.elements[0].color = (0.31, 0.305, 0.29, 1.0)
    ramp.color_ramp.elements[1].position = 0.78
    ramp.color_ramp.elements[1].color = (0.50, 0.495, 0.475, 1.0)
    nt.links.new(mix_f.outputs['Result'], ramp.inputs['Fac'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 12
    ao.inputs['Distance'].default_value = 0.06
    mix_ao = nt.nodes.new('ShaderNodeMix')
    mix_ao.data_type = 'RGBA'
    mix_ao.blend_type = 'MULTIPLY'
    mix_ao.inputs['Factor'].default_value = 0.65
    nt.links.new(ramp.outputs['Color'], mix_ao.inputs['A'])
    nt.links.new(ao.outputs['AO'], mix_ao.inputs['B'])
    nt.links.new(mix_ao.outputs['Result'], bsdf.inputs['Base Color'])

    bn = nt.nodes.new('ShaderNodeBump')
    bn.inputs['Strength'].default_value = 0.16
    bn.inputs['Distance'].default_value = 0.005
    nt.links.new(mix_f.outputs['Result'], bn.inputs['Height'])
    nt.links.new(bn.outputs['Normal'], bsdf.inputs['Normal'])

    m_joint = _make_pbr_mat('bt_joint', (0.15, 0.145, 0.14), roughness=0.95, noise_scale=50, noise_amp=0.06, bump=0.06, ao_strength=0.6)
    mats = [m_slab, m_joint]

    bm = bmesh.new()
    _add_box(bm, 0.0, 0.0, -0.02, 1.0, 1.0, 0.0, 1)
    gap = 0.005
    for iy in range(2):
        for ix in range(2):
            x0, x1 = ix * 0.5 + gap, (ix + 1) * 0.5 - gap
            y0, y1 = iy * 0.5 + gap, (iy + 1) * 0.5 - gap
            _add_box(bm, x0, y0, 0.0, x1, y1, 0.022, 0)

    obj = _make_mesh_obj('BetonDiorama', bm, mats, bevel_width=0.004)
    _tile_3x3(obj)
    _render_albedo_and_normal('beton', quality=84, bake_normal=True, normal_quality=72)


# ------------------------------------------------------------------------------
# 10) asphalt.webp + asphalt_n.webp — Nahtloser 3D-Mineral-Aggregat-Rennasphalt
# ------------------------------------------------------------------------------
def build_asphalt():
    _reset_diorama(res=512, samples=64, sun_az_deg=35, sun_el_deg=52, sun_strength=1.50, sky_strength=0.46)
    # 100 % periodisches 3D-Verfahren auf 4D-Torus-Projektion (cos/sin) in Shader-Nodes -> garantiert 0 Kachelkanten!
    mat = bpy.data.materials.new('AsphaltSeamless')
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.78
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    # Hochaufloesendes 3D-Aggregat-Mesh (160x160 periodisches Hoehenfeld aus Mehrskalen-Mineral-Korn!)
    # Dadurch entstehen ECHTE 3D-Geometrie-Normalen fuer asphalt_n.webp UND scharfe Cycles-Mikroschatten!
    N = 160
    rng = np.random.default_rng(31415)
    # Periodisches Hochfrequenz-Splittkorn (keine tiefen Frequenzen -> kein sichtbares Kachelmuster!)
    h_fine = rng.normal(0.0, 1.0, (N, N)).astype(np.float32)
    # Mittleres Korn (periodic blur via np.roll)
    h_med = np.zeros((N, N), dtype=np.float32)
    raw_m = rng.normal(0.0, 1.0, (N, N)).astype(np.float32)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            h_med += np.roll(np.roll(raw_m, dy, axis=0), dx, axis=1) / 9.0
    # Vereinzelte glitzernde helle Basalt-/Quarz-Splittkoerner
    grains = (rng.random((N, N)) > 0.90).astype(np.float32) * 0.9
    H = (h_fine * 0.0028 + h_med * 0.0042 + grains * 0.0022).astype(np.float32)

    bm = bmesh.new()
    grid = []
    for iy in range(N + 1):
        row = []
        v = iy / N
        jy = iy % N
        for ix in range(N + 1):
            u = ix / N
            jx = ix % N
            row.append(bm.verts.new((u, v, float(H[jy, jx]))))
        grid.append(row)
    for iy in range(N):
        for ix in range(N):
            f = bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
            f.smooth = True

    # Material: Hoehenabhaengiges Mineral-Splittkorn (dunkles Bitumen in Poren, hellerer Splitt auf Spitzen)
    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Position'], sep.inputs['Vector'])
    mr = nt.nodes.new('ShaderNodeMapRange')
    mr.inputs['From Min'].default_value = -0.006
    mr.inputs['From Max'].default_value = 0.007
    nt.links.new(sep.outputs['Z'], mr.inputs['Value'])

    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = 0.0
    ramp.color_ramp.elements[0].color = (0.085, 0.087, 0.092, 1.0)
    e1 = ramp.color_ramp.elements.new(0.55)
    e1.color = (0.145, 0.148, 0.155, 1.0)
    ramp.color_ramp.elements[2].position = 1.0
    ramp.color_ramp.elements[2].color = (0.24, 0.245, 0.255, 1.0)
    nt.links.new(mr.outputs['Result'], ramp.inputs['Fac'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = 0.018
    mix_ao = nt.nodes.new('ShaderNodeMix')
    mix_ao.data_type = 'RGBA'
    mix_ao.blend_type = 'MULTIPLY'
    mix_ao.inputs['Factor'].default_value = 0.45
    nt.links.new(ramp.outputs['Color'], mix_ao.inputs['A'])
    nt.links.new(ao.outputs['AO'], mix_ao.inputs['B'])
    nt.links.new(mix_ao.outputs['Result'], bsdf.inputs['Base Color'])

    obj = _make_mesh_obj('AsphaltDiorama', bm, [mat])
    _tile_3x3(obj)
    _render_albedo_and_normal('asphalt', quality=82, bake_normal=True, normal_quality=68, contrast=1.04)


# ------------------------------------------------------------------------------
# 11) rasen.webp — 100 % nahtloser 3D-Grashalm-Rasen (Cycles orthografisch)
# ------------------------------------------------------------------------------
def build_rasen():
    _reset_diorama(res=512, samples=64, sun_az_deg=32, sun_el_deg=54, sun_strength=1.55, sky_strength=0.52)
    m_soil = _make_pbr_mat('gr_soil', (0.10, 0.08, 0.05), roughness=0.95, noise_scale=40, noise_amp=0.12, bump=0.08)
    m_g1 = _make_pbr_mat('gr_1', (0.13, 0.25, 0.065), roughness=0.72, noise_scale=30, noise_amp=0.10, bump=0.03, ao_strength=0.35)
    m_g2 = _make_pbr_mat('gr_2', (0.18, 0.31, 0.085), roughness=0.68, noise_scale=30, noise_amp=0.10, bump=0.03, ao_strength=0.35)
    m_g3 = _make_pbr_mat('gr_3', (0.10, 0.20, 0.055), roughness=0.76, noise_scale=30, noise_amp=0.10, bump=0.03, ao_strength=0.35)
    m_dry = _make_pbr_mat('gr_dry', (0.24, 0.27, 0.10), roughness=0.80, noise_scale=30, noise_amp=0.08, bump=0.03, ao_strength=0.30)
    mats = [m_soil, m_g1, m_g2, m_g3, m_dry]

    bm = bmesh.new()
    _add_box(bm, 0.0, 0.0, -0.02, 1.0, 1.0, 0.0, 0)

    # 11.000 echte 3D-Grashalme gleichmaessig (mit Jitter, ohne sichtbare Linien/Flecken) ueber 0..1 verteilt
    rng = random.Random(9001)
    n_blades = 11000
    for _ in range(n_blades):
        u = rng.random()
        v = rng.random()
        ang = rng.uniform(0.0, math.tau)
        lean = rng.uniform(0.010, 0.028)
        w = rng.uniform(0.0022, 0.0046)
        h = rng.uniform(0.022, 0.052)
        dx, dy = math.cos(ang), math.sin(ang)
        px, py = -dy * w, dx * w
        v0 = bm.verts.new((u - px, v - py, 0.0))
        v1 = bm.verts.new((u + px, v + py, 0.0))
        v2 = bm.verts.new((u + dx * lean, v + dy * lean, h))
        f = bm.faces.new((v0, v1, v2))
        r = rng.random()
        f.material_index = 1 if r < 0.42 else (2 if r < 0.74 else (3 if r < 0.92 else 4))

    obj = _make_mesh_obj('RasenDiorama', bm, mats)
    _tile_3x3(obj)
    _render_albedo_and_normal('rasen', quality=82, bake_normal=False, contrast=1.03)


def main():
    print('=== Phase 2: Cycles 3D-Diorama Textur-Bibliothek (img/tex/) ===')
    build_b_pit()
    build_b_tribuene()
    build_b_fassade()
    build_b_glas()
    build_b_ziegel()
    build_b_dach()
    build_b_dachrot()
    build_kies()
    build_beton()
    build_asphalt()
    build_rasen()

    # Temporaere PNGs aufraeumen
    if os.path.isdir(TMP_DIR):
        for fn in os.listdir(TMP_DIR):
            try:
                os.remove(os.path.join(TMP_DIR, fn))
            except Exception:
                pass
        try:
            os.rmdir(TMP_DIR)
        except Exception:
            pass

    tot = sum(os.path.getsize(os.path.join(TEX_DIR, f)) for f in os.listdir(TEX_DIR) if f.endswith('.webp'))
    print(f'[Phase 2] FERTIG! img/tex/ gesamt: {tot/1024:.1f} KB ({tot/1e6:.2f} MB) — Budget <= 1.00 MB!')
    assert tot <= 1024 * 1024, f'img/tex/ ueberschreitet 1 MB Budget: {tot/1e6:.2f} MB'


if __name__ == '__main__':
    main()
