#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 6: Fotorealistische 360-Grad-Equirectangular-Tageslicht-Skybox (DTM-Race-Driver-3-Stil) in Blender Cycles.

Ausfuehrung:
  blender --background --python tools/blender/phase6_skybox.py

Rendert img/tex/skybox_tag.webp (2048x1024 WebP, <= 180 KB) mit einer 360-Grad-Equirectangular-Kamera
in Cycles:
  - Physikalischer Sommer-Renntag-Himmel (sattes Azurblau am Zenit, leuchtender Horizontdunst,
    exakt ausgerichtet auf OmegaSims Sonnenrichtung (0.3510, 0.9026, 0.2507))
  - Echte 3D-geschichtete Kumuluswolken-Baenke mit sonnenbeschienenen weissen Koepfen,
    kuehlen Schattenbaeuchen und sanftem Horizontdunst-Auslauf
  - Dient gleichzeitig als Himmelskuppel UND als konsistente Umgebungs-Reflexion fuer Lack & Asphalt!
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

OUT_WEBP = os.path.join(REPO, 'img', 'tex', 'skybox_tag.webp')
TMP_PNG = os.path.join(HERE, '_tmp_skybox_tag.png')


def main():
    print('=== Phase 6: Cycles 360-Grad Equirectangular Tageslicht-Skybox ===')
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=48, use_denoise=True, prefer_gpu=True)
    print(f'[Phase 6] Rendere 2048x1024 360-Grad-Skybox auf {dev}...')

    scene.render.resolution_x = 2048
    scene.render.resolution_y = 1024
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGB'
    scene.view_settings.view_transform = 'Standard'
    scene.view_settings.exposure = 0.0

    # 360-Grad Equirectangular Panorama-Kamera im Ursprung (Blick +X fuer u=0.5, Z=oben)
    cam_d = bpy.data.cameras.new('SkyCam')
    cam_d.type = 'PANO'
    try:
        cam_d.panorama_type = 'EQUIRECTANGULAR'
    except Exception:
        cam_d.cycles.panorama_type = 'EQUIRECTANGULAR'
    cam_o = bpy.data.objects.new('SkyCam', cam_d)
    cam_o.location = (0.0, 0.0, 0.0)
    cam_o.rotation_euler = (math.radians(90.0), 0.0, math.radians(-90.0))
    scene.collection.objects.link(cam_o)
    scene.camera = cam_o

    # OmegaSim Sonnenrichtung (App: x=0.3510, y=0.9026 up, z=0.2507)
    # -> Elevation = asin(0.9026) = 64.5 deg, Azimut in XZ = atan2(0.2507, 0.3510) = 35.5 deg
    sun_el = math.asin(0.9026)
    sun_az = math.atan2(0.2507, 0.3510)
    sx = math.cos(sun_el) * math.cos(sun_az)
    sy = math.cos(sun_el) * math.sin(sun_az)
    sz = math.sin(sun_el)

    # Prozeduraler Cycles World-Shader: physikalischer Renntag-Himmel + mehrschichtige plastische
    # Kumuluswolken (mit Sonnenkante/Schattenbauch) + Zirrus-Schleier + abgestimmter Horizontdunst!
    world = bpy.data.worlds.new('OmegaSimSky')
    scene.world = world
    if not world.node_tree:
        world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()

    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 1.0
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    tc = nt.nodes.new('ShaderNodeTexCoord')
    # Generated direction vector (unit sphere ray dir)
    sep = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(tc.outputs['Generated'], sep.inputs['Vector'])

    # --- 1) Basis-Himmelsverlauf (abgestimmt auf OmegaSim Mittag: Horizont ~[0.72,0.84,0.95], Zenit ~[0.14,0.36,0.74]) ---
    # h = clamp(z + 0.02, 0, 1)^0.46
    z_clamp = nt.nodes.new('ShaderNodeMapRange')
    z_clamp.inputs['From Min'].default_value = -0.02
    z_clamp.inputs['From Max'].default_value = 0.92
    nt.links.new(sep.outputs['Z'], z_clamp.inputs['Value'])

    h_pow = nt.nodes.new('ShaderNodeMath')
    h_pow.operation = 'POWER'
    h_pow.inputs[1].default_value = 0.48
    nt.links.new(z_clamp.outputs['Result'], h_pow.inputs[0])

    # Linearisierte Farben (Standard View Transform wendet sRGB Gamma 2.2 an!)
    # Horizont sRGB ~(0.74, 0.85, 0.96) -> linear ~(0.51, 0.69, 0.91)
    # Zenit    sRGB ~(0.16, 0.39, 0.76) -> linear ~(0.022, 0.125, 0.54)
    sky_grad = nt.nodes.new('ShaderNodeMix')
    sky_grad.data_type = 'RGBA'
    sky_grad.inputs['A'].default_value = (0.50, 0.68, 0.90, 1.0)
    sky_grad.inputs['B'].default_value = (0.022, 0.125, 0.54, 1.0)
    nt.links.new(h_pow.outputs['Value'], sky_grad.inputs['Factor'])

    # Warmer Sonnen-Halo & Sonnenscheibe in exakter OmegaSim-Sonnenrichtung
    dot_sun = nt.nodes.new('ShaderNodeVectorMath')
    dot_sun.operation = 'DOT_PRODUCT'
    dot_sun.inputs[1].default_value = (sx, sy, sz)
    nt.links.new(tc.outputs['Generated'], dot_sun.inputs[0])

    s_pos = nt.nodes.new('ShaderNodeMath')
    s_pos.operation = 'MAXIMUM'
    s_pos.inputs[1].default_value = 0.0
    nt.links.new(dot_sun.outputs['Value'], s_pos.inputs[0])

    # Weicher Halo (s^8 * 0.22) + strahlender Kern (s^96 * 1.4)
    halo_p = nt.nodes.new('ShaderNodeMath')
    halo_p.operation = 'POWER'; halo_p.inputs[1].default_value = 8.0
    nt.links.new(s_pos.outputs['Value'], halo_p.inputs[0])
    halo_m = nt.nodes.new('ShaderNodeMath')
    halo_m.operation = 'MULTIPLY'; halo_m.inputs[1].default_value = 0.22
    nt.links.new(halo_p.outputs['Value'], halo_m.inputs[0])

    disc_p = nt.nodes.new('ShaderNodeMath')
    disc_p.operation = 'POWER'; disc_p.inputs[1].default_value = 110.0
    nt.links.new(s_pos.outputs['Value'], disc_p.inputs[0])
    disc_m = nt.nodes.new('ShaderNodeMath')
    disc_m.operation = 'MULTIPLY'; disc_m.inputs[1].default_value = 1.35
    nt.links.new(disc_p.outputs['Value'], disc_m.inputs[0])

    sun_tot = nt.nodes.new('ShaderNodeMath')
    sun_tot.operation = 'ADD'
    nt.links.new(halo_m.outputs['Value'], sun_tot.inputs[0])
    nt.links.new(disc_m.outputs['Value'], sun_tot.inputs[1])

    sky_plus_sun = nt.nodes.new('ShaderNodeMix')
    sky_plus_sun.data_type = 'RGBA'
    sky_plus_sun.blend_type = 'ADD'
    sky_plus_sun.inputs['B'].default_value = (1.0, 0.92, 0.72, 1.0)
    nt.links.new(sun_tot.outputs['Value'], sky_plus_sun.inputs['Factor'])
    nt.links.new(sky_grad.outputs['Result'], sky_plus_sun.inputs['A'])

    # --- 2) Plastische 3D-Kumulus-Wolkenkuppel (DTM-Race-Driver-3-Look) ---
    # Kuppel-Koordinate: p = d / (max(d.z, 0.0) + 0.16)
    z_pos = nt.nodes.new('ShaderNodeMath')
    z_pos.operation = 'MAXIMUM'; z_pos.inputs[1].default_value = 0.0
    nt.links.new(sep.outputs['Z'], z_pos.inputs[0])
    z_den = nt.nodes.new('ShaderNodeMath')
    z_den.operation = 'ADD'; z_den.inputs[1].default_value = 0.16
    nt.links.new(z_pos.outputs['Value'], z_den.inputs[0])
    z_inv = nt.nodes.new('ShaderNodeMath')
    z_inv.operation = 'DIVIDE'; z_inv.inputs[0].default_value = 1.0
    nt.links.new(z_den.outputs['Value'], z_inv.inputs[1])

    dome_v = nt.nodes.new('ShaderNodeVectorMath')
    dome_v.operation = 'SCALE'
    nt.links.new(tc.outputs['Generated'], dome_v.inputs[0])
    nt.links.new(z_inv.outputs['Value'], dome_v.inputs['Scale'])

    # Haupt-Kumulus-FBM (mit Detail & leichter Verwirbelung)
    c_main = nt.nodes.new('ShaderNodeTexNoise')
    c_main.inputs['Scale'].default_value = 0.72
    c_main.inputs['Detail'].default_value = 8.0
    c_main.inputs['Roughness'].default_value = 0.56
    c_main.inputs['Distortion'].default_value = 0.35
    nt.links.new(dome_v.outputs['Vector'], c_main.inputs['Vector'])

    # Sonnenversetzte Probe fuer echte 3D-Selbstverschattung (heller Sonnenkopf vs kuehler Wolkenbauch!)
    v_off = nt.nodes.new('ShaderNodeVectorMath')
    v_off.operation = 'ADD'
    v_off.inputs[1].default_value = (sx * 0.14, sy * 0.14, 0.02)
    nt.links.new(dome_v.outputs['Vector'], v_off.inputs[0])

    c_sun = nt.nodes.new('ShaderNodeTexNoise')
    c_sun.inputs['Scale'].default_value = 0.72
    c_sun.inputs['Detail'].default_value = 6.0
    c_sun.inputs['Roughness'].default_value = 0.55
    c_sun.inputs['Distortion'].default_value = 0.35
    nt.links.new(v_off.outputs['Vector'], c_sun.inputs['Vector'])

    # Feine hohe Zirrus-Schleier
    c_cirr = nt.nodes.new('ShaderNodeTexNoise')
    c_cirr.inputs['Scale'].default_value = 2.1
    c_cirr.inputs['Detail'].default_value = 6.0
    c_cirr.inputs['Roughness'].default_value = 0.65
    c_cirr.inputs['Distortion'].default_value = 0.9
    nt.links.new(dome_v.outputs['Vector'], c_cirr.inputs['Vector'])

    # Wolken-Maske (klare Kumulusbaenke ueber dem Horizont, lockerer am Zenit!)
    c_dens = nt.nodes.new('ShaderNodeMapRange')
    c_dens.inputs['From Min'].default_value = 0.48
    c_dens.inputs['From Max'].default_value = 0.73
    nt.links.new(c_main.outputs['Fac'], c_dens.inputs['Value'])

    # Horizont-Fade (sanft ab z=0.015 einblenden -> kein harter Schnitt am Horizont!)
    hor_fade = nt.nodes.new('ShaderNodeMapRange')
    hor_fade.inputs['From Min'].default_value = 0.012
    hor_fade.inputs['From Max'].default_value = 0.13
    nt.links.new(sep.outputs['Z'], hor_fade.inputs['Value'])

    c_alpha = nt.nodes.new('ShaderNodeMath')
    c_alpha.operation = 'MULTIPLY'
    nt.links.new(c_dens.outputs['Result'], c_alpha.inputs[0])
    nt.links.new(hor_fade.outputs['Result'], c_alpha.inputs[1])

    # Wolken-Schattierung aus (c_main - c_sun) + Hoehe -> strahlend weisse Wolkenkoepfe, kuehl-blaue Unterseiten!
    c_diff = nt.nodes.new('ShaderNodeMath')
    c_diff.operation = 'SUBTRACT'
    nt.links.new(c_main.outputs['Fac'], c_diff.inputs[0])
    nt.links.new(c_sun.outputs['Fac'], c_diff.inputs[1])

    c_shade = nt.nodes.new('ShaderNodeMapRange')
    c_shade.inputs['From Min'].default_value = -0.10
    c_shade.inputs['From Max'].default_value = 0.10
    c_shade.inputs['To Min'].default_value = 0.0
    c_shade.inputs['To Max'].default_value = 1.0
    nt.links.new(c_diff.outputs['Value'], c_shade.inputs['Value'])

    # Wolken-Farbe: Schattenbauch kuehl-hellblau (linear 0.30,0.40,0.56), Sonnenkopf warm-weiss (linear 0.98,0.96,0.92)
    cloud_col = nt.nodes.new('ShaderNodeMix')
    cloud_col.data_type = 'RGBA'
    cloud_col.inputs['A'].default_value = (0.30, 0.40, 0.56, 1.0)
    cloud_col.inputs['B'].default_value = (0.98, 0.96, 0.92, 1.0)
    nt.links.new(c_shade.outputs['Result'], cloud_col.inputs['Factor'])

    # Zirrus-Schleier auf dem blauen Himmel vor den Kumuluswolken
    cirr_m = nt.nodes.new('ShaderNodeMapRange')
    cirr_m.inputs['From Min'].default_value = 0.62
    cirr_m.inputs['From Max'].default_value = 0.85
    cirr_m.inputs['To Min'].default_value = 0.0
    cirr_m.inputs['To Max'].default_value = 0.24
    nt.links.new(c_cirr.outputs['Fac'], cirr_m.inputs['Value'])

    cirr_a = nt.nodes.new('ShaderNodeMath')
    cirr_a.operation = 'MULTIPLY'
    nt.links.new(cirr_m.outputs['Result'], cirr_a.inputs[0])
    nt.links.new(hor_fade.outputs['Result'], cirr_a.inputs[1])

    with_cirr = nt.nodes.new('ShaderNodeMix')
    with_cirr.data_type = 'RGBA'
    with_cirr.inputs['B'].default_value = (0.88, 0.92, 0.98, 1.0)
    nt.links.new(cirr_a.outputs['Value'], with_cirr.inputs['Factor'])
    nt.links.new(sky_plus_sun.outputs['Result'], with_cirr.inputs['A'])

    # Kumulus ueber Himmel + Zirrus mischen
    with_clouds = nt.nodes.new('ShaderNodeMix')
    with_clouds.data_type = 'RGBA'
    nt.links.new(c_alpha.outputs['Value'], with_clouds.inputs['Factor'])
    nt.links.new(with_cirr.outputs['Result'], with_clouds.inputs['A'])
    nt.links.new(cloud_col.outputs['Result'], with_clouds.inputs['B'])

    # Sanfter Horizont-Dunst-Saum (z um 0.0 -> leuchtender, atmosphaerischer Horizont)
    z_abs = nt.nodes.new('ShaderNodeMath')
    z_abs.operation = 'ABSOLUTE'
    nt.links.new(sep.outputs['Z'], z_abs.inputs[0])
    haze_f = nt.nodes.new('ShaderNodeMapRange')
    haze_f.inputs['From Min'].default_value = 0.0
    haze_f.inputs['From Max'].default_value = 0.09
    haze_f.inputs['To Min'].default_value = 0.52
    haze_f.inputs['To Max'].default_value = 0.0
    nt.links.new(z_abs.outputs['Value'], haze_f.inputs['Value'])

    with_haze = nt.nodes.new('ShaderNodeMix')
    with_haze.data_type = 'RGBA'
    with_haze.inputs['B'].default_value = (0.58, 0.72, 0.88, 1.0)
    nt.links.new(haze_f.outputs['Result'], with_haze.inputs['Factor'])
    nt.links.new(with_clouds.outputs['Result'], with_haze.inputs['A'])

    # Unter dem Horizont (z < 0): weicher Landschafts-Grundton fuer realistische Lack-Spiegelungen!
    below_f = nt.nodes.new('ShaderNodeMapRange')
    below_f.inputs['From Min'].default_value = -0.10
    below_f.inputs['From Max'].default_value = 0.0
    below_f.inputs['To Min'].default_value = 1.0
    below_f.inputs['To Max'].default_value = 0.0
    nt.links.new(sep.outputs['Z'], below_f.inputs['Value'])

    final_sky = nt.nodes.new('ShaderNodeMix')
    final_sky.data_type = 'RGBA'
    final_sky.inputs['B'].default_value = (0.14, 0.21, 0.11, 1.0)
    nt.links.new(below_f.outputs['Result'], final_sky.inputs['Factor'])
    nt.links.new(with_haze.outputs['Result'], final_sky.inputs['A'])

    nt.links.new(final_sky.outputs['Result'], bg.inputs['Color'])

    scene.render.filepath = TMP_PNG
    bpy.ops.render.render(write_still=True)

    im = Image.open(TMP_PNG).convert('RGB')
    im = ImageEnhance.Contrast(im).enhance(1.04)
    q = 86
    kb = cycles_utils.save_webp(im, OUT_WEBP, quality=q, alpha=False) / 1024.0
    while kb > 175.0 and q > 55:
        q -= 6
        kb = cycles_utils.save_webp(im, OUT_WEBP, quality=q, alpha=False) / 1024.0
    if os.path.isfile(TMP_PNG):
        os.remove(TMP_PNG)
    print(f'[Phase 6] 360-Grad Skybox gespeichert: {OUT_WEBP} ({kb:.1f} KB, q={q}, Budget <= 180 KB!)')
    assert kb <= 180.0, f'Skybox zu gross: {kb:.1f} KB'


if __name__ == '__main__':
    main()
