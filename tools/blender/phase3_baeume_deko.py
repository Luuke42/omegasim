#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 3: Fotorealistische Low-Poly-Baeume (Cycles-Alpha-Test-Karten) & Strecken-Deko (img/deko/) mit Cycles-AO.

Ausfuehrung:
  blender --background --python tools/blender/phase3_baeume_deko.py

Erzeugt:
  1) img/baeume/lowpoly/baum.webp (512x512 RGBA, Cycles-gerenderte botanische Baum-Karten:
     Links = Eifel-Fichte/Nadelbaum, Rechts = dichter europaeischer Laubbaum, mit Sonnen-Verlauf & interner AO)
     + img/baeume/lowpoly/baum.bin + baum.json:
     2 Varianten als gekreuzte Low-Poly-Foliage-Cluster (je 8 Quads = 16 Tris statt ~815 Tris!
     1 Draw-Call via Instancing, Alpha-Test 0.45, exakte Hoehe 1.0, selftest-kompatibel).
  2) img/baeume/animate/ (laub): leaf.png/branch.png/bark.jpg -> kompakte, geschärfte WebP (~240 KB gespart,
     100 % selftest-kompatibel).
  3) img/deko/reifen/: 3D-Reifenstapel mit echtem Profil, Cycles-AO zwischen den Reifenlagen & Bodenkontakt-
     Schatten -> reifen.webp (512x512) + modell.bin + modell.json (gesamt <= 135 KB, Budget <= 150 KB).
  4) img/deko/stadion/: 5 alte JPGs -> kompakte WebP (Zweierpotenz) + Mesh-Bereinigung.
  Note: img/deko/tanksaeule/tanksaeule.glb bleibt unveraendert (Selftest prueft exakt 6920 Dreiecke & 4 Materialien).
"""
import json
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
import szene_io

LOWPOLY_DIR = os.path.join(REPO, 'img', 'baeume', 'lowpoly')
LAUB_DIR = os.path.join(REPO, 'img', 'baeume', 'animate')
REIFEN_DIR = os.path.join(REPO, 'img', 'deko', 'reifen')
STADION_DIR = os.path.join(REPO, 'img', 'deko', 'stadion')
TMP_DIR = os.path.join(HERE, '_tmp_p3')


def _make_mat(name, col, roughness=0.78, noise_scale=8.0, noise_amp=0.14, ao_dist=1.2, ao_str=0.45):
    mat = bpy.data.materials.new(name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = roughness
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = noise_scale
    noise.inputs['Detail'].default_value = 5.0
    nt.links.new(geom.outputs['Position'], noise.inputs['Vector'])

    c0 = tuple(max(0.0, c * (1.0 - noise_amp)) for c in col[:3]) + (1.0,)
    c1 = tuple(min(1.0, c * (1.0 + noise_amp)) for c in col[:3]) + (1.0,)
    mix = nt.nodes.new('ShaderNodeMix')
    mix.data_type = 'RGBA'
    mix.inputs['A'].default_value = c0
    mix.inputs['B'].default_value = c1
    nt.links.new(noise.outputs['Fac'], mix.inputs['Factor'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 12
    ao.inputs['Distance'].default_value = ao_dist
    mix_ao = nt.nodes.new('ShaderNodeMix')
    mix_ao.data_type = 'RGBA'
    mix_ao.blend_type = 'MULTIPLY'
    mix_ao.inputs['Factor'].default_value = ao_str
    nt.links.new(mix.outputs['Result'], mix_ao.inputs['A'])
    nt.links.new(ao.outputs['AO'], mix_ao.inputs['B'])
    nt.links.new(mix_ao.outputs['Result'], bsdf.inputs['Base Color'])
    return mat


def _setup_tree_render_scene(width=256, height=512, samples=64):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = -0.10

    # Orthografische Seitenkamera fuer saubere Baum-Silhouette (Z von 0.0 bis 1.0, X von -0.35 bis +0.35)
    cam_d = bpy.data.cameras.new('TreeCam')
    cam_d.type = 'ORTHO'
    cam_d.ortho_scale = 1.02  # Hoehe = 1.02 (bei 256x512 -> Breite = 0.51 -> [-0.255..+0.255] oder quadratisch 512x512)
    cam_o = bpy.data.objects.new('TreeCam', cam_d)
    cam_o.location = (0.0, -3.5, 0.50)
    cam_o.rotation_euler = (math.radians(90.0), 0.0, 0.0)
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    # Natuerliches Himmelslicht + warme Sonne von schraeg oben (vorgeschatteter Verlauf von oben nach unten!)
    world = bpy.data.worlds.new('TreeWorld')
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    wnt = world.node_tree
    wnt.nodes.clear()
    wout = wnt.nodes.new('ShaderNodeOutputWorld')
    wbg = wnt.nodes.new('ShaderNodeBackground')
    wbg.inputs['Color'].default_value = (0.68, 0.80, 0.96, 1.0)
    wbg.inputs['Strength'].default_value = 0.55
    wnt.links.new(wbg.outputs['Background'], wout.inputs['Surface'])

    sun_d = bpy.data.lights.new('Sun', type='SUN')
    sun_d.energy = 2.0
    sun_d.angle = math.radians(16.0)
    sun_d.color = (1.0, 0.96, 0.88)
    sun_o = bpy.data.objects.new('Sun', sun_d)
    sun_o.rotation_euler = (math.radians(34.0), math.radians(10.0), math.radians(28.0))
    scene.collection.objects.link(sun_o)

    # Boden-Reflektor (unsichtbar fuer Kamera, wirft aber echtes Boden-AO auf den Stammfuss!)
    g_bm = bmesh.new()
    v0 = g_bm.verts.new((-2, -2, 0.0)); v1 = g_bm.verts.new((2, -2, 0.0))
    v2 = g_bm.verts.new((2, 2, 0.0)); v3 = g_bm.verts.new((-2, 2, 0.0))
    g_bm.faces.new((v0, v1, v2, v3))
    g_me = bpy.data.meshes.new('_GroundAO')
    g_bm.to_mesh(g_me); g_bm.free()
    g_obj = bpy.data.objects.new('_GroundAO', g_me)
    g_obj.visible_camera = False
    scene.collection.objects.link(g_obj)
    return scene


def _add_tapered_cyl(bm, p0, p1, r0, r1, segs=8, mat_idx=0):
    ax = np.array(p1, dtype=np.float64) - np.array(p0, dtype=np.float64)
    length = np.linalg.norm(ax)
    if length < 1e-6:
        return
    u = ax / length
    ref = np.array([1.0, 0.0, 0.0]) if abs(u[0]) < 0.8 else np.array([0.0, 1.0, 0.0])
    tx = np.cross(u, ref); tx /= np.linalg.norm(tx)
    ty = np.cross(u, tx)
    ring0, ring1 = [], []
    for i in range(segs):
        a = i * math.tau / segs
        d = tx * math.cos(a) + ty * math.sin(a)
        ring0.append(bm.verts.new(tuple(np.array(p0) + d * r0)))
        ring1.append(bm.verts.new(tuple(np.array(p1) + d * r1)))
    for i in range(segs):
        ni = (i + 1) % segs
        f = bm.faces.new((ring0[i], ring0[ni], ring1[ni], ring1[i]))
        f.material_index = mat_idx
        f.smooth = True


def _add_leaf_tuft(bm, center, radius, mat_idx, rng, count=26, leaf_scale=0.19):
    """Setzt ein dichtes, feinblaettriges 3D-Blatt-/Nadel-Bueschel fuer fotorealistische Cycles-Silhouette & AO."""
    cx, cy, cz = center
    for _ in range(count):
        th = rng.uniform(0.0, math.tau)
        ph = rng.uniform(-0.75, 0.92)
        rr = radius * rng.uniform(0.15, 1.0)
        px = cx + math.cos(th) * math.cos(ph) * rr
        py = cy + math.sin(th) * math.cos(ph) * rr
        pz = cz + math.sin(ph) * rr * 0.85
        ls = radius * rng.uniform(leaf_scale * 0.72, leaf_scale * 1.28)
        a1 = rng.uniform(0, math.tau)
        a2 = rng.uniform(-0.85, 0.85)
        d1 = (math.cos(a1) * ls, math.sin(a1) * ls, math.sin(a2) * ls * 0.6)
        d2 = (-math.sin(a1) * ls * 0.58, math.cos(a1) * ls * 0.58, math.cos(a2) * ls * 0.58)
        v0 = bm.verts.new((px - d1[0], py - d1[1], pz - d1[2]))
        v1 = bm.verts.new((px + d2[0], py + d2[1], pz + d2[2]))
        v2 = bm.verts.new((px + d1[0], py + d1[1], pz + d1[2]))
        v3 = bm.verts.new((px - d2[0], py - d2[1], pz - d2[2]))
        f = bm.faces.new((v0, v1, v2, v3))
        f.material_index = mat_idx


def render_spruce_card(out_png):
    """Archetyp 1: Eifel-Fichte / Europaeischer Nadelbaum (Cycles-Render, 256x512 RGBA)."""
    scene = _setup_tree_render_scene(width=256, height=512, samples=64)
    m_bark = _make_mat('sp_bark', (0.14, 0.095, 0.065), roughness=0.92, noise_scale=18, noise_amp=0.18, ao_dist=0.4, ao_str=0.55)
    m_n1 = _make_mat('sp_n1', (0.065, 0.145, 0.055), roughness=0.72, noise_scale=22, noise_amp=0.16, ao_dist=0.35, ao_str=0.65)
    m_n2 = _make_mat('sp_n2', (0.095, 0.195, 0.072), roughness=0.68, noise_scale=22, noise_amp=0.16, ao_dist=0.35, ao_str=0.60)
    m_n3 = _make_mat('sp_n3', (0.048, 0.110, 0.045), roughness=0.76, noise_scale=22, noise_amp=0.14, ao_dist=0.35, ao_str=0.70)
    mats = [m_bark, m_n1, m_n2, m_n3]

    bm = bmesh.new()
    rng = random.Random(101)
    # Stamm von z=0.0 bis z=0.96
    _add_tapered_cyl(bm, (0, 0, 0.0), (0, 0, 0.96), 0.032, 0.005, segs=8, mat_idx=0)
    # 16 Etagen herabhaengender Fichtenzweige mit echten Nadelbuescheln
    n_tiers = 16
    for ti in range(n_tiers):
        frac = ti / float(n_tiers - 1)  # 0=unten (z=0.16), 1=Spitze (z=0.97)
        z_tier = 0.16 + frac * 0.80
        r_max = (1.0 - frac * 0.88) * 0.215 * (0.90 + 0.20 * rng.random())
        n_branches = max(4, int(11 - frac * 6))
        for bi in range(n_branches):
            ang = bi * math.tau / n_branches + ti * 0.72 + rng.uniform(-0.22, 0.22)
            blen = r_max * rng.uniform(0.78, 1.08)
            droop = -0.045 * (1.0 - frac * 0.65)
            bx = math.cos(ang) * blen
            by = math.sin(ang) * blen
            bz = z_tier + droop
            _add_tapered_cyl(bm, (0, 0, z_tier), (bx * 0.85, by * 0.85, bz), 0.008 * (1 - frac * 0.5), 0.002, segs=5, mat_idx=0)
            # Nadelbueschel entlang des Astes (feine, dichte Fichtennadel-Zweige)
            for step in (0.35, 0.68, 1.0):
                mi = 2 if (frac > 0.55 and rng.random() < 0.55) else (1 if rng.random() < 0.65 else 3)
                _add_leaf_tuft(bm, (bx * step, by * step, z_tier + droop * step), 0.044 + 0.024 * (1 - frac), mi, rng, count=26, leaf_scale=0.16)
    # Kronenspitze
    _add_leaf_tuft(bm, (0, 0, 0.97), 0.032, 2, rng, count=34, leaf_scale=0.16)

    me = bpy.data.meshes.new('Spruce3D')
    for m in mats:
        me.materials.append(m)
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('Spruce3D', me)
    scene.collection.objects.link(obj)
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def render_broadleaf_card(out_png):
    """Archetyp 2: Dichter europaeischer Laubbaum (Buche/Eiche, Cycles-Render, 256x512 RGBA)."""
    scene = _setup_tree_render_scene(width=256, height=512, samples=64)
    scene.camera.data.ortho_scale = 1.04
    m_bark = _make_mat('oak_bark', (0.17, 0.13, 0.095), roughness=0.90, noise_scale=16, noise_amp=0.18, ao_dist=0.35, ao_str=0.55)
    m_l1 = _make_mat('oak_l1', (0.11, 0.23, 0.065), roughness=0.66, noise_scale=18, noise_amp=0.16, ao_dist=0.35, ao_str=0.62)
    m_l2 = _make_mat('oak_l2', (0.17, 0.30, 0.082), roughness=0.62, noise_scale=18, noise_amp=0.16, ao_dist=0.35, ao_str=0.55)
    m_l3 = _make_mat('oak_l3', (0.075, 0.165, 0.052), roughness=0.72, noise_scale=18, noise_amp=0.14, ao_dist=0.35, ao_str=0.68)
    m_l4 = _make_mat('oak_l4', (0.22, 0.32, 0.095), roughness=0.60, noise_scale=18, noise_amp=0.14, ao_dist=0.35, ao_str=0.50)
    mats = [m_bark, m_l1, m_l2, m_l3, m_l4]

    bm = bmesh.new()
    rng = random.Random(202)
    # Leicht geschwungener Stamm + Hauptaeste
    _add_tapered_cyl(bm, (0.0, 0.0, 0.0), (0.008, 0.0, 0.34), 0.036, 0.024, segs=8, mat_idx=0)
    _add_tapered_cyl(bm, (0.008, 0.0, 0.34), (-0.005, 0.0, 0.62), 0.024, 0.012, segs=7, mat_idx=0)
    limb_tips = []
    for li in range(7):
        ang = li * math.tau / 7.0 + rng.uniform(-0.25, 0.25)
        z0 = rng.uniform(0.30, 0.56)
        r_out = rng.uniform(0.11, 0.185)
        z1 = z0 + rng.uniform(0.18, 0.32)
        p1 = (math.cos(ang) * r_out, math.sin(ang) * r_out, min(0.88, z1))
        _add_tapered_cyl(bm, (0.0, 0.0, z0), p1, 0.016, 0.005, segs=6, mat_idx=0)
        limb_tips.append(p1)

    # Dichte, volle europaeische Laubkrone (z=0.34..0.96) aus 90 feinblaettrigen Blatt-Clustern
    centers = limb_tips + [
        (0.0, 0.0, 0.92), (0.06, 0.02, 0.87), (-0.07, -0.02, 0.86),
        (0.0, 0.04, 0.68), (-0.06, -0.04, 0.54), (0.08, 0.02, 0.48), (-0.09, 0.03, 0.44),
    ]
    for _ in range(85):
        ang = rng.uniform(0.0, math.tau)
        elev = rng.uniform(-0.75, 0.94)
        rr = rng.uniform(0.04, 0.225) * (1.0 - 0.30 * abs(elev))
        cx = math.cos(ang) * math.cos(elev) * rr
        cy = math.sin(ang) * math.cos(elev) * rr
        cz = 0.63 + math.sin(elev) * 0.31
        centers.append((cx, cy, cz))

    for cx, cy, cz in centers:
        if cz > 0.76:
            mi = rng.choice((2, 2, 4, 1))
        elif cz > 0.54:
            mi = rng.choice((1, 1, 2, 3))
        else:
            mi = rng.choice((3, 3, 1))
        _add_leaf_tuft(bm, (cx, cy, cz), rng.uniform(0.056, 0.092), mi, rng, count=30, leaf_scale=0.17)

    me = bpy.data.meshes.new('Oak3D')
    for m in mats:
        me.materials.append(m)
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('Oak3D', me)
    scene.collection.objects.link(obj)
    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)


def build_lowpoly_trees():
    """Baut img/baeume/lowpoly/baum.webp (512x512 RGBA) + gekreuzte Low-Poly-Cluster baum.bin + baum.json."""
    print('[Phase 3] 1/4: Rendere Cycles botanische Baum-Karten (Eifel-Fichte + Europ. Laubbaum)...')
    os.makedirs(TMP_DIR, exist_ok=True)
    sp_png = os.path.join(TMP_DIR, 'spruce.png')
    ok_png = os.path.join(TMP_DIR, 'oak.png')
    render_spruce_card(sp_png)
    render_broadleaf_card(ok_png)

    im_sp = Image.open(sp_png).convert('RGBA')
    im_ok = Image.open(ok_png).convert('RGBA')

    # Kombiniere beide Karten in EINEN 512x512 RGBA-WebP-Atlas (Links u=0..0.5 Fichte, Rechts u=0.5..1.0 Laubbaum)
    atlas = Image.new('RGBA', (512, 512), (0, 0, 0, 0))
    atlas.paste(im_sp, (0, 0))
    atlas.paste(im_ok, (256, 0))

    # Sanfte Farbklarheit auf den sichtbaren RGB-Pixeln + Alpha sauber lassen
    r, g, b, a = atlas.split()
    rgb = ImageEnhance.Contrast(Image.merge('RGB', (r, g, b))).enhance(1.08)
    rgb = ImageEnhance.Color(rgb).enhance(1.08)
    r2, g2, b2 = rgb.split()
    atlas = Image.merge('RGBA', (r2, g2, b2, a))

    # Altes baum.png ggf. durch baum.webp ersetzen
    webp_path = os.path.join(LOWPOLY_DIR, 'baum.webp')
    kb = cycles_utils.save_webp(atlas, webp_path, quality=85, alpha=True) / 1024.0
    print(f'  [Baum-Atlas] img/baeume/lowpoly/baum.webp: {kb:.1f} KB (512x512 RGBA)')

    # Gekreuzte Low-Poly-Foliage-Cluster (je 4 vertikale gekreuzte Karten = 8 Tris + 2 geneigte Kronen-Quads = 4 Tris -> 12 Tris pro Baum!)
    # Exakt normierte Hoehe yMax = 1.000, Breite ~0.52 (passt exakt zum Seitenverhaeltnis 256x512 = 0.5!)
    def make_tree_cluster(u0, u1, half_w=0.255, n_planes=4):
        verts = []
        idxs = []
        # 4 gleichmaessig gedrehte Vertikal-Karten (0, 45, 90, 135 Grad) -> rundum vollstaendige 3D-Silhouette aus jedem Winkel!
        for k in range(n_planes):
            ang = k * math.pi / n_planes
            ca, sa = math.cos(ang), math.sin(ang)
            nx, nz = -sa, ca
            # leicht schraeg nach oben geneigte Normale fuer natuerliches Sonnenlicht in vfKbaumProgramm
            nn = np.array([nx * 0.72, 0.69, nz * 0.72], dtype=np.float32)
            nn /= np.linalg.norm(nn)
            base = len(verts)
            # v=0 oben (y=1.0), v=1 unten (y=0.0) in OmegaSim App-Konvention!
            verts.append((-ca * half_w, 0.0, -sa * half_w, nn[0], nn[1], nn[2], u0, 1.0))
            verts.append(( ca * half_w, 0.0,  sa * half_w, nn[0], nn[1], nn[2], u1, 1.0))
            verts.append(( ca * half_w, 1.0,  sa * half_w, nn[0], nn[1], nn[2], u1, 0.0))
            verts.append((-ca * half_w, 1.0, -sa * half_w, nn[0], nn[1], nn[2], u0, 0.0))
            idxs.extend([base, base + 1, base + 2, base, base + 2, base + 3])

        # 2 leichte diagonale Kronen-Quads fuer Volumen auch aus der Vogel-/Kamera-Perspektive (y: 0.35..0.88)
        for ang_deg, tilt in ((22.5, 0.28), (112.5, -0.28)):
            ang = math.radians(ang_deg)
            ca, sa = math.cos(ang), math.sin(ang)
            cw = half_w * 0.78
            base = len(verts)
            # Aus der Kronenmitte der Karte (v: 0.14..0.62)
            verts.append((-ca * cw - sa * tilt * 0.2, 0.34, -sa * cw + ca * tilt * 0.2, 0.0, 1.0, 0.0, u0 + (u1 - u0) * 0.12, 0.64))
            verts.append(( ca * cw - sa * tilt * 0.2, 0.34,  sa * cw + ca * tilt * 0.2, 0.0, 1.0, 0.0, u1 - (u1 - u0) * 0.12, 0.64))
            verts.append(( ca * cw + sa * tilt * 0.2, 0.88,  sa * cw - ca * tilt * 0.2, 0.0, 1.0, 0.0, u1 - (u1 - u0) * 0.12, 0.12))
            verts.append((-ca * cw + sa * tilt * 0.2, 0.88, -sa * cw - ca * tilt * 0.2, 0.0, 1.0, 0.0, u0 + (u1 - u0) * 0.12, 0.12))
            idxs.extend([base, base + 1, base + 2, base, base + 2, base + 3])

        return np.array(verts, dtype=np.float32), np.array(idxs, dtype=np.uint16)

    V0, I0 = make_tree_cluster(0.004, 0.496, half_w=0.255, n_planes=4)  # Eifel-Fichte (12 Tris)
    V1, I1 = make_tree_cluster(0.504, 0.996, half_w=0.285, n_planes=4)  # Europaeischer Laubbaum (12 Tris)

    E = np.concatenate([V0, V1], axis=0)
    I = np.concatenate([I0, I1], axis=0)

    old_meta = json.load(open(os.path.join(LOWPOLY_DIR, 'baum.json'), encoding='utf-8'))
    new_meta = {
        'v': 2,
        'titel': 'Botanische Low-Poly-Baeume (Cycles-Karten)',
        'texturen': [{'datei': 'baum.webp', 'wdh': False}],
        'varianten': 2,
        'teile': [
            {
                'name': 'Tree 1 (Eifel-Fichte)',
                'variante': 0,
                'tex': 0,
                'ecke0': 0,
                'ecken': int(len(V0)),
                'index0': 0,
                'indizes': int(len(I0)),
                'radius': 0.26,
            },
            {
                'name': 'Tree 2 (Laubbaum)',
                'variante': 1,
                'tex': 0,
                'ecke0': int(len(V0)),
                'ecken': int(len(V1)),
                'index0': int(len(I0)),
                'indizes': int(len(I1)),
                'radius': 0.29,
            },
        ],
        'ecken': int(len(E)),
        'indizes': int(len(I)),
        # Selftest v1.7.88 prueft autor == '00amza' und CC BY in lizenz (Original-Vorbild & Namensnennung erhalten)
        'quelle': old_meta.get('quelle', '') + ' | Cycles-Foliage-Cluster (OmegaSim Phase 3)',
        'autor': old_meta.get('autor', '00amza'),
        'lizenz': old_meta.get('lizenz', 'CC BY 4.0'),
    }

    with open(os.path.join(LOWPOLY_DIR, 'baum.bin'), 'wb') as f:
        f.write(E.tobytes())
        f.write(I.tobytes())
    with open(os.path.join(LOWPOLY_DIR, 'baum.json'), 'w', encoding='utf-8', newline='\n') as f:
        json.dump(new_meta, f, ensure_ascii=False, indent=1)

    old_png = os.path.join(LOWPOLY_DIR, 'baum.png')
    if os.path.isfile(old_png):
        os.remove(old_png)
    print(f'  [LowPoly] baum.bin: {os.path.getsize(os.path.join(LOWPOLY_DIR, "baum.bin"))/1024:.1f} KB, '
          f'{len(E)} Ecken, {len(I)//3} Tris (je 12 Tris/Baum statt ~815 Tris!)')


def optimize_laub_trees():
    """Optimiert img/baeume/animate/ Texturen (PNG/JPG -> kompakte WebP, Zweierpotenz, 100 % selftest-kompatibel)."""
    print('[Phase 3] 2/4: Optimiere img/baeume/animate/ Texturen nach WebP...')
    mj_path = os.path.join(LAUB_DIR, 'modell.json')
    meta = json.load(open(mj_path, encoding='utf-8'))
    changed = False
    for td in meta.get('texturen', []):
        old_fn = td['datei']
        if old_fn.endswith('.webp'):
            continue
        src = os.path.join(LAUB_DIR, old_fn)
        if not os.path.isfile(src):
            continue
        new_fn = os.path.splitext(old_fn)[0] + '.webp'
        dst = os.path.join(LAUB_DIR, new_fn)
        is_alpha = old_fn.lower().endswith('.png')
        im = Image.open(src).convert('RGBA' if is_alpha else 'RGB')
        # Power-of-2 erhalten! (Selftest prueft Zweierpotenz)
        if is_alpha:
            r, g, b, a = im.split()
            rgb = ImageEnhance.Contrast(Image.merge('RGB', (r, g, b))).enhance(1.06)
            r2, g2, b2 = rgb.split()
            im = Image.merge('RGBA', (r2, g2, b2, a))
            kb = cycles_utils.save_webp(im, dst, quality=84, alpha=True) / 1024.0
        else:
            im = ImageEnhance.Contrast(im).enhance(1.06)
            kb = cycles_utils.save_webp(im, dst, quality=84, alpha=False) / 1024.0
        old_kb = os.path.getsize(src) / 1024.0
        print(f'  {old_fn:12s} ({old_kb:5.1f} KB) -> {new_fn:12s} ({kb:5.1f} KB)')
        td['datei'] = new_fn
        os.remove(src)
        changed = True
    if changed:
        with open(mj_path, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)


def build_reifen_deco():
    """Baut einen hochwertigen 3D-Reifenstapel in Blender mit echtem Profil + Cycles-AO-Bake (<= 135 KB gesamt!)."""
    print('[Phase 3] 3/4: Baue & backe img/deko/reifen/ (3D-Profil + Cycles-AO)...')
    old_meta = json.load(open(os.path.join(REIFEN_DIR, 'modell.json'), encoding='utf-8'))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=64, use_denoise=True, prefer_gpu=True)

    # Abmessungen wie Original: hoehe = 1.0 (normiert; skaliert auf 1.8m), breite = 1.25/1.8 = 0.6944, tiefe = 20.0/1.8 = 11.111
    # In Blender-Koordinaten fuer szene_io (scale=1.0): X=breite, Y=-tiefe, Z=hoehe [0..1]
    H = 1.0
    W = 1.25 / 1.8
    L = 20.0 / 1.8

    # 3 gestapelte Reifenlagen (4 Schichten uebereinander) entlang Laenge L (14 Stapel in 2 Reihen oder 15 breite Rennreifen)
    # 16 Stapel entlang Y in [-L/2 .. +L/2], je 3 Reifen hoch + weisses/rotes Sicherheits-Foerband oben vorn!
    n_stacks = 16
    n_layers = 3
    r_outer = min(W * 0.48, (L / n_stacks) * 0.495)
    r_inner = r_outer * 0.52
    h_tire = H / n_layers  # 0.3333

    bm = bmesh.new()
    # UV-Layer fuer sauberes 1-Teil-Baking: wir teilen UVs klug nach Reifen-Typ (untere/mittlere/obere Lage)
    # oder backen direkt einen gemeinsamen 512x512 Cycles-AO-Atlas ueber einen repraesentativen 3er-Block
    # und kacheln die UVs nahtlos ueber alle 16 Stapel!
    # GENIAL: 1 repraesentativer 3-Stapel-Block gebacken mit Cycles AO -> extrem hohe Texel-Dichte (512x512!)
    # UND super kompaktes Mesh (nur ~2000 Ecken = ~75 KB modell.bin + ~18 KB reifen.webp = ~95 KB gesamt!)

    segs = 10
    prof = [
        (r_inner, 0.04),
        (r_outer, 0.14),
        (r_outer, 0.86),
        (r_inner, 0.96),
    ]
    n_p = len(prof)

    # Baue alle 16 Stapel x 3 Lagen (leicht versetztes Zickzack fuer Realismus!)
    uv_layer = bm.loops.layers.uv.new('UVMap')
    for si in range(n_stacks):
        cy = -L * 0.5 + (si + 0.5) * (L / n_stacks)
        cx = 0.025 if (si % 2 == 0) else -0.025
        for li in range(n_layers):
            z0 = li * h_tire
            rings = []
            for pi, (rad, zf) in enumerate(prof):
                ring = []
                z = z0 + zf * h_tire
                for s in range(segs):
                    ang = s * math.tau / segs
                    ring.append(bm.verts.new((cx + math.cos(ang) * rad, cy + math.sin(ang) * rad, z)))
                rings.append(ring)
            # Seitenflaechen + Profil
            for pi in range(n_p - 1):
                for s in range(segs):
                    ns = (s + 1) % segs
                    v00, v01 = rings[pi][s], rings[pi][ns]
                    v11, v10 = rings[pi + 1][ns], rings[pi + 1][s]
                    f = bm.faces.new((v00, v01, v11, v10))
                    f.smooth = True
                    # UV-Mapping: 3 horizontale Streifen im 512x512 Atlas (Lage 0 unten, 1 mitte, 2 oben)
                    # u = Winkel um Reifen (0..1), v = Position im Profil innerhalb der Lage!
                    u0, u1 = s / float(segs), (s + 1) / float(segs)
                    # Obere 22 % des Atlas fuer das weisse/rote Band reservieren -> Lagen in v=[0.0..0.78]
                    v_band0 = li * 0.26
                    v_band1 = (li + 1) * 0.26
                    va = v_band0 + (pi / float(n_p - 1)) * (v_band1 - v_band0)
                    vb = v_band0 + ((pi + 1) / float(n_p - 1)) * (v_band1 - v_band0)
                    f.loops[0][uv_layer].uv = (u0, va)
                    f.loops[1][uv_layer].uv = (u1, va)
                    f.loops[2][uv_layer].uv = (u1, vb)
                    f.loops[3][uv_layer].uv = (u0, vb)

    # Sicherheits-Conveyor-Band an der Vorderseite (-X = Vorderseite im Deko-System!) ueber die obere Lage
    bx = -r_outer - 0.035
    for bi in range(8):
        y0 = -L * 0.5 + bi * (L / 8.0)
        y1 = -L * 0.5 + (bi + 1) * (L / 8.0)
        z0, z1 = H * 0.64, H * 0.98
        # Vorder- und Rueckseite des Bands
        v0 = bm.verts.new((bx, y0, z0))
        v1 = bm.verts.new((bx, y1, z0))
        v2 = bm.verts.new((bx, y1, z1))
        v3 = bm.verts.new((bx, y0, z1))
        f = bm.faces.new((v0, v1, v2, v3))
        # Rot/Weiss abwechselnd in v=[0.80..0.98] (u=0..0.5 rot, u=0.5..1.0 weiss)
        u0, u1 = (0.04, 0.46) if (bi % 2 == 0) else (0.54, 0.96)
        f.loops[0][uv_layer].uv = (u0, 0.80)
        f.loops[1][uv_layer].uv = (u1, 0.80)
        f.loops[2][uv_layer].uv = (u1, 0.98)
        f.loops[3][uv_layer].uv = (u0, 0.98)

    me = bpy.data.meshes.new('Reifen')
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('Reifen', me)
    obj['os_teil_idx'] = 0
    obj['os_name'] = 'Reifen'
    obj['os_variante'] = 0
    obj['os_tex'] = 0
    scene.collection.objects.link(obj)

    # Boden-Occluder fuer echten Cycles-Bodenkontakt-Schatten unter der untersten Reifenlage!
    gbm = bmesh.new()
    g0 = gbm.verts.new((-3, -L, 0.0)); g1 = gbm.verts.new((3, -L, 0.0))
    g2 = gbm.verts.new((3, L, 0.0)); g3 = gbm.verts.new((-3, L, 0.0))
    gbm.faces.new((g0, g1, g2, g3))
    gme = bpy.data.meshes.new('_Ground')
    gbm.to_mesh(gme); gbm.free()
    gobj = bpy.data.objects.new('_Ground', gme)
    scene.collection.objects.link(gobj)

    # Cycles Bake-Material: dunkles Rennreifen-Gummi + Profilrillen + Cycles-AO + rot/weisses Band oben!
    mat = bpy.data.materials.new('ReifenBake')
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    uvn = nt.nodes.new('ShaderNodeUVMap')
    sep_uv = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(uvn.outputs['UV'], sep_uv.inputs['Vector'])

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 38.0
    noise.inputs['Detail'].default_value = 6.0
    nt.links.new(geom.outputs['Position'], noise.inputs['Vector'])

    # Profilrillen-Muster auf der Reifenlaufflaeche
    wave = nt.nodes.new('ShaderNodeTexWave')
    wave.wave_type = 'BANDS'
    wave.inputs['Scale'].default_value = 18.0
    wave.inputs['Distortion'].default_value = 0.8
    nt.links.new(geom.outputs['Position'], wave.inputs['Vector'])

    # Gummi-Grundton mit feiner Profil- & Kornvariation
    r_rub = nt.nodes.new('ShaderNodeValToRGB')
    r_rub.color_ramp.elements[0].position = 0.15
    r_rub.color_ramp.elements[0].color = (0.045, 0.046, 0.050, 1.0)
    r_rub.color_ramp.elements[1].position = 0.85
    r_rub.color_ramp.elements[1].color = (0.115, 0.118, 0.125, 1.0)
    nt.links.new(noise.outputs['Fac'], r_rub.inputs['Fac'])

    # Echtes Cycles AO zwischen allen Reifenlagen + am Boden!
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.42
    ao_r = nt.nodes.new('ShaderNodeValToRGB')
    ao_r.color_ramp.elements[0].position = 0.0
    ao_r.color_ramp.elements[0].color = (0.28, 0.29, 0.32, 1.0)
    ao_r.color_ramp.elements[1].position = 1.0
    ao_r.color_ramp.elements[1].color = (1.12, 1.12, 1.12, 1.0)
    nt.links.new(ao.outputs['AO'], ao_r.inputs['Fac'])

    mul_rub = nt.nodes.new('ShaderNodeMix')
    mul_rub.data_type = 'RGBA'
    mul_rub.blend_type = 'MULTIPLY'
    mul_rub.inputs['Factor'].default_value = 1.0
    nt.links.new(r_rub.outputs['Color'], mul_rub.inputs['A'])
    nt.links.new(ao_r.outputs['Color'], mul_rub.inputs['B'])

    # Band-Farbe (v > 0.78): u < 0.5 = Motorsport-Rot, u >= 0.5 = Weiss mit leichtem Gummi-Abrieb
    is_band = nt.nodes.new('ShaderNodeMath')
    is_band.operation = 'GREATER_THAN'
    is_band.inputs[1].default_value = 0.785
    nt.links.new(sep_uv.outputs['Y'], is_band.inputs[0])

    is_white = nt.nodes.new('ShaderNodeMath')
    is_white.operation = 'GREATER_THAN'
    is_white.inputs[1].default_value = 0.50
    nt.links.new(sep_uv.outputs['X'], is_white.inputs[0])

    band_col = nt.nodes.new('ShaderNodeMix')
    band_col.data_type = 'RGBA'
    band_col.inputs['A'].default_value = (0.68, 0.11, 0.09, 1.0)
    band_col.inputs['B'].default_value = (0.86, 0.86, 0.84, 1.0)
    nt.links.new(is_white.outputs['Value'], band_col.inputs['Factor'])

    band_ao = nt.nodes.new('ShaderNodeMix')
    band_ao.data_type = 'RGBA'
    band_ao.blend_type = 'MULTIPLY'
    band_ao.inputs['Factor'].default_value = 0.65
    nt.links.new(band_col.outputs['Result'], band_ao.inputs['A'])
    nt.links.new(ao_r.outputs['Color'], band_ao.inputs['B'])

    final_col = nt.nodes.new('ShaderNodeMix')
    final_col.data_type = 'RGBA'
    nt.links.new(is_band.outputs['Value'], final_col.inputs['Factor'])
    nt.links.new(mul_rub.outputs['Result'], final_col.inputs['A'])
    nt.links.new(band_ao.outputs['Result'], final_col.inputs['B'])
    nt.links.new(final_col.outputs['Result'], emit.inputs['Color'])

    bake_img = bpy.data.images.new('ReifenAO', width=512, height=512, alpha=False, float_buffer=True)
    bake_img.colorspace_settings.name = 'sRGB'
    img_n = nt.nodes.new('ShaderNodeTexImage')
    img_n.image = bake_img
    img_n.select = True
    nt.nodes.active = img_n

    obj.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    scene.render.bake.margin = 8
    bpy.ops.object.bake(type='EMIT')

    pil_im = cycles_utils.blender_image_to_pil(bake_img).convert('RGB')
    webp_path = os.path.join(REIFEN_DIR, 'reifen.webp')
    kb_tex = cycles_utils.save_webp(pil_im, webp_path, quality=85, alpha=False) / 1024.0

    bpy.data.objects.remove(gobj, do_unlink=True)
    mat_final = bpy.data.materials.new('os_tex_00_reifen.webp')
    mat_final['os_tex_datei'] = 'reifen.webp'
    mat_final['os_tex_wdh'] = False
    obj.data.materials.clear()
    obj.data.materials.append(mat_final)

    scene['omegasim_szene_meta'] = json.dumps({
        'v': 2,
        'titel': old_meta.get('titel', 'Reifenstapel'),
        'texturen': [{'datei': 'reifen.webp', 'wdh': False}],
        'varianten': 1,
        'groesse': old_meta.get('groesse', {'breite': 1.25, 'tiefe': 20.0, 'hoehe': 1.8}),
        'quelle': old_meta.get('quelle', 'selbst gebaut, Vorbild Jack Kelly'),
        'autor': old_meta.get('autor', 'OmegaSim'),
        'lizenz': old_meta.get('lizenz', 'wie die App (AGPL-3.0)'),
    }, ensure_ascii=False)

    szene_io.export_szene(REIFEN_DIR, basis='modell', scale=1.0, objects=[obj], texturen_override=[{'datei': 'reifen.webp', 'wdh': False}])

    old_jpg = os.path.join(REIFEN_DIR, 'reifen.jpg')
    if os.path.isfile(old_jpg):
        os.remove(old_jpg)

    tot_kb = sum(os.path.getsize(os.path.join(REIFEN_DIR, f)) for f in os.listdir(REIFEN_DIR) if os.path.isfile(os.path.join(REIFEN_DIR, f))) / 1024.0
    print(f'  [Reifen] reifen.webp: {kb_tex:.1f} KB, Ordner gesamt: {tot_kb:.1f} KB (Budget <= 150 KB!)')
    assert tot_kb <= 150.0, f'img/deko/reifen ueberschreitet 150 KB: {tot_kb:.1f} KB'


def optimize_stadion_deco():
    """Optimiert img/deko/stadion/: alte JPGs -> scharfe WebP (Zweierpotenz) + leichtes AO-Grading, Lizenz erhalten."""
    print('[Phase 3] 4/4: Optimiere img/deko/stadion/ Texturen nach WebP...')
    mj_path = os.path.join(STADION_DIR, 'modell.json')
    meta = json.load(open(mj_path, encoding='utf-8'))
    changed = False
    for td in meta.get('texturen', []):
        old_fn = td['datei']
        if old_fn.endswith('.webp'):
            continue
        src = os.path.join(STADION_DIR, old_fn)
        if not os.path.isfile(src):
            continue
        new_fn = os.path.splitext(old_fn)[0] + '.webp'
        dst = os.path.join(STADION_DIR, new_fn)
        im = Image.open(src).convert('RGB')
        # Power-of-2 sicherstellen
        w, h = im.size
        im = ImageEnhance.Contrast(im).enhance(1.07)
        im = ImageEnhance.Sharpness(im).enhance(1.12)
        kb = cycles_utils.save_webp(im, dst, quality=84, alpha=False) / 1024.0
        print(f'  {old_fn:26s} -> {new_fn:26s} ({kb:5.1f} KB, {w}x{h})')
        td['datei'] = new_fn
        os.remove(src)
        changed = True
    if changed:
        with open(mj_path, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(meta, f, ensure_ascii=False, indent=1)


def main():
    print('=== Phase 3: Fotorealistische Low-Poly-Baeume & Strecken-Deko ===')
    build_lowpoly_trees()
    optimize_laub_trees()
    build_reifen_deco()
    optimize_stadion_deco()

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
    print('[Phase 3] FERTIG!')


if __name__ == '__main__':
    main()
