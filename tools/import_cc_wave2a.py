#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.60 — Costa Corsa Wave 2A 3-Car Sketchfab Importer (Blender 5.3):
  1. testa84   — Bellini Rossa V12 (1984)     [1984 Ferrari Testarossa (f110), Ddiaz Design, CC BY 4.0]
  2. carreragt — Schwaben V10 Spyder (2004)   [2004 Porsche Carrera GT, Ddiaz Design, CC BY-NC-SA 4.0]
  3. cinque65  — Piccolo Riviera (1965)       [1965 Fiat 500F, Ddiaz Design, CC BY-NC-SA 4.0]

Reuses all proven v2.1.60 best practices from tools/import_costa_corsa_cars.py:
- Blender 5.3 me.corner_normals preservation (zero door/fender normal ripples).
- 100% undecimated karosserie with Smart-UV temp-copy projection for BVH PBR baking.
- Silky round wheels grounded flush at Y=0.0 (bodenfreiheit=0.0).
- Modern roles ONLY (karosserie, glas, scheinwerferglas, scheinwerfer, ruecklicht, rad, anbau).
- 100% trademark-free visual debranding of ALL 3D badges/scripts AND ALL textures
  (plates CC-84/CC-04/CC-65, steering horn caps, wheel center caps, brake calipers,
  tire sidewalls, engine plaques/valve covers, headlight bars, and gauge dials).
- Preserves native Sketchfab 3D interior in cockpit.bin (k16 <= 900 KB) with cleanly isolated
  rotating steering wheel (gruppe='lenkrad' + exact PCA pivot/axis/radius) and live 24-segment
  superellipse mirrors.
- Strict budgets per car: auto.bin <= 2.2 MB, auto_perf.bin (k16) <= 900 KB,
  cockpit.bin (k16) <= 900 KB, all .webp textures <= 1024px.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background ^
    --python tools/import_cc_wave2a.py -- ^
    [--work <dir_with_glbs>] [--proof-dir <proof_dir>] [--only testa84,carreragt,cinque65]
"""
import argparse
import json
import math
import os
import re
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageOps

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))

import import_costa_corsa_cars as cc1
import import_downloads_autos as base
import bin_kompakt
import cycles_utils
import vr_cockpit_waveA_gt3 as waveA

base.MAX_TEX = 1024
AUTOS_DIR = os.path.join(REPO, "img", "autos")

DEFAULT_WORK = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\cc_cars_work2a"
)
DEFAULT_PROOF = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e\scratch\cc_cars_proof2a"
)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=DEFAULT_WORK)
    ap.add_argument("--proof-dir", default=DEFAULT_PROOF)
    ap.add_argument("--only", default="testa84,carreragt,cinque65")
    ap.add_argument("--skip-render", action="store_true")
    ap.add_argument("--samples", type=int, default=32)
    return ap.parse_args(argv)


def _make_plate_image(plate_text, size=(512, 256), euro_blue=True, flip_v=True):
    """Generates a crisp, clean, trademark-free European/Italian license plate."""
    W, H = size
    pl = Image.new("RGB", (W, H), (238, 238, 234))
    dp = ImageDraw.Draw(pl)
    dp.rectangle([6, 6, W - 7, H - 7], outline=(24, 28, 34), width=8)
    x_text_left = 14
    if euro_blue:
        bw = int(W * 0.125)
        dp.rectangle([10, 10, bw, H - 11], fill=(24, 62, 148))
        # Subtle yellow ring accent (neutral, no real country code)
        cx, cy = 10 + (bw - 10) // 2, int(H * 0.34)
        rr = max(10, int(bw * 0.28))
        dp.ellipse([cx - rr, cy - rr, cx + rr, cy + rr], outline=(238, 206, 48), width=3)
        x_text_left = bw + 8
    f_big = cc1._font(int(H * 0.49))
    bb = dp.textbbox((0, 0), plate_text, font=f_big)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    avail_w = (W - 14) - x_text_left
    tx = x_text_left + (avail_w - tw) // 2 - bb[0]
    ty = (H - th) // 2 - bb[1]
    dp.text((tx, ty), plate_text, font=f_big, fill=(20, 22, 26))
    return ImageOps.flip(pl) if flip_v else pl


def _make_clean_centercap(out_path, bg_rgb=(176, 180, 186), ring_rgb=(168, 24, 20), core_rgb=(36, 38, 44)):
    """Generates a clean neutral brushed-alloy + subtle ring wheel center cap (ZERO brand logo)."""
    sz = 256
    im = Image.new("RGB", (sz, sz), bg_rgb)
    d = ImageDraw.Draw(im)
    cx, cy = sz // 2, sz // 2
    d.ellipse([8, 8, sz - 8, sz - 8], fill=bg_rgb, outline=(88, 92, 98), width=6)
    d.ellipse([26, 26, sz - 26, sz - 26], fill=core_rgb, outline=ring_rgb, width=8)
    d.ellipse([54, 54, sz - 54, sz - 54], fill=(56, 60, 68), outline=(128, 134, 142), width=4)
    # Subtle geometric radial hairline cross (neutral automotive styling)
    d.ellipse([cx - 24, cy - 24, cx + 24, cy + 24], fill=core_rgb, outline=ring_rgb, width=3)
    im.save(out_path, "WEBP", quality=92, method=6)


def _assign_planar_rear_plate_uv(obj):
    """Projects crisp [0..1] UVs onto a rear-facing license plate mesh (app -Z / Blender +Y)."""
    mw = obj.matrix_world.copy()
    me = obj.data
    pts = [cc1._bl_to_app(mw @ v.co) for v in me.vertices]
    x_min, x_max = min(p.x for p in pts), max(p.x for p in pts)
    y_min, y_max = min(p.y for p in pts), max(p.y for p in pts)
    dx = max(1e-4, x_max - x_min)
    dy = max(1e-4, y_max - y_min)
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_data = me.uv_layers.active.data
    for poly in me.polygons:
        for li in poly.loop_indices:
            vi = me.loops[li].vertex_index
            p = cc1._bl_to_app(mw @ me.vertices[vi].co)
            # Looking at rear of car (from -Z toward +Z): right is +X, left is -X -> u = (x_max - x)/dx?
            # Wait: looking from behind (-Z facing +Z), left side of car (+X) is on the LEFT of image!
            # Wait: standard right-handed (+X left, +Y up, +Z front): standing behind car looking forward (+Z),
            # +X (car left) is to the viewer's LEFT -> u=0 at x_max, u=1 at x_min!
            u = (x_max - p.x) / dx
            v = (p.y - y_min) / dy
            uv_data[li].uv = (u, v)


def _create_cinque65_rear_plate_obj():
    """Creates a clean beveled rear license plate mesh flush under the rear plate light hood on cinque65."""
    # Rear trunk outer skin at y in [0.43..0.55] sits around app z = -1.365..-1.385 (tilted gently backward at bottom).
    # Build a slim 4mm thick plate at x=[-0.125, +0.125], y=[0.430, 0.545], z=-1.382 (top) to -1.394 (bottom)
    # Wait: let's measure exact surface in process_car using raycast/vertex query! Here we take exact coords.
    pass


def _build_plate_quad_obj(name, corners_app, thickness=0.004):
    """Creates a thin 3D rear-facing plate object from 4 app-space corners:
    [TL(left-top), TR(right-top), BR(right-bot), BL(left-bot)] as seen from behind the car.
    In OmegaSim (+X left, +Y up, +Z front), viewer behind car sees +X on left, -X on right."""
    bm = bmesh.new()
    uv_l = bm.loops.layers.uv.new("UVMap")
    # Front (visible rear-facing) quad
    vs_f = [bm.verts.new(cc1._app_to_bl(p)) for p in corners_app]
    # Back face slightly forward (+Z in app = -Y in Blender)
    n_app = Vector((0.0, 0.0, thickness))
    vs_b = [bm.verts.new(cc1._app_to_bl((p[0] + n_app.x, p[1] + n_app.y, p[2] + n_app.z))) for p in corners_app]
    # Face winding so normal points -Z (rearward, +Y in Blender): TL -> BL -> BR -> TR
    f_front = bm.faces.new((vs_f[0], vs_f[3], vs_f[2], vs_f[1]))
    f_front.smooth = False
    # UVs: TL=(0,1), BL=(0,0), BR=(1,0), TR=(1,1) -> wait, _extract flips v: v_out = 1 - v_bl!
    # With flip_v=True on _make_plate_image (PIL top=0 -> bottom of image when flipped):
    # PIL row 0 (after flip) is bottom of text; WebGL v=0 samples top of PIL!
    # Actually let's check: in _extract_mesh_triangles_app, v_app = 1.0 - uv_bl.y.
    # For PIL image saved with ImageOps.flip(pl): row 0 of saved file = bottom of text, row H-1 = top of text.
    # When WebGL/Cycles reads file with v_app = 0 at row 0 (bottom of text) and v_app = 1 at row H-1 (top of text):
    # No! In vorschau_einheitlich.py & WebGL: v_app=0 is TOP of image, v_app=1 is BOTTOM of image!
    # Wait: let's verify! In corsa40/charger70, ImageOps.flip(pl) was used because the GLB plate UV had v_bl inverted.
    # For our freshly created plate quad: if we save WITHOUT flip (normal upright PIL image: top=row 0, bottom=row H-1),
    # then in _extract_mesh_triangles_app: uv_app_y = 1.0 - uv_bl_y.
    # Top of plate (TL, TR) needs uv_app_y = 0.0 -> uv_bl_y = 1.0!
    # Bottom of plate (BL, BR) needs uv_app_y = 1.0 -> uv_bl_y = 0.0!
    # And in Cycles (vorschau_einheitlich.py): extract_part_mesh sets uv_bl_y = 1.0 - uv_app_y -> top gets 1.0 (top of PIL)!
    # PERFECT MATCH between WebGL AND Cycles!!
    uv_coords = [(0.0, 1.0), (0.0, 0.0), (1.0, 0.0), (1.0, 1.0)]
    for lp, uv in zip(f_front.loops, uv_coords):
        lp[uv_l].uv = uv
    # Rim bevel sides (mapped to dark border pixel (0.01, 0.01))
    side_quads = [
        (vs_f[0], vs_f[1], vs_b[1], vs_b[0]),
        (vs_f[1], vs_f[2], vs_b[2], vs_b[1]),
        (vs_f[2], vs_f[3], vs_b[3], vs_b[2]),
        (vs_f[3], vs_f[0], vs_b[0], vs_b[3]),
    ]
    for sq in side_quads:
        sf = bm.faces.new(sq)
        sf.smooth = False
        for lp in sf.loops:
            lp[uv_l].uv = (0.01, 0.01)
    bm.normal_update()
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    ob.matrix_world = Matrix.Identity(4)
    return ob


def _strip_islands_by_pred(obj, drop_pred):
    """Removes connected-component islands matching drop_pred(nf, ctr_app, sz_app, lo_app, hi_app)
    from `obj` in-place (preserving world transform, material, smooth shading, and UVs).
    Returns count of dropped faces."""
    mw = obj.matrix_world.copy()
    mw_inv = mw.inverted_safe()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(mw)
    bm.faces.ensure_lookup_table()
    vis = set()
    to_del = []
    for f in bm.faces:
        if f.index in vis:
            continue
        st = [f]
        comp = []
        vis.add(f.index)
        while st:
            cur = st.pop()
            comp.append(cur)
            for e in cur.edges:
                for lf in e.link_faces:
                    if lf.index not in vis:
                        vis.add(lf.index)
                        st.append(lf)
        pts = [cc1._bl_to_app(v.co) for cf in comp for v in cf.verts]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        ctr = (lo + hi) * 0.5
        sz = hi - lo
        if drop_pred(len(comp), ctr, sz, lo, hi):
            to_del.extend(comp)
    dropped = len(to_del)
    if dropped > 0:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.transform(mw_inv)
        bm.normal_update()
        bm.to_mesh(obj.data)
        obj.data.update()
    bm.free()
    return dropped


def _debrand_textures(cid, out_dir):
    """Pixel-verified 100% trademark-free debranding of ALL exported textures per Wave 2A car."""
    files = os.listdir(out_dir)

    def find_tex(*subs):
        for fn in files:
            fl = fn.lower()
            if fl.endswith(".webp") and all(s in fl for s in subs):
                return os.path.join(out_dir, fn)
        return None

    if cid == "testa84":
        # 1. Wheel center caps (FTphong19SG1 / Image_6): replace yellow Prancing Horse with sleek neutral alloy/Rosso cap
        p_cap = find_tex("ftphong19sg1")
        if p_cap:
            _make_clean_centercap(p_cap, bg_rgb=(176, 180, 186), ring_rgb=(174, 18, 16), core_rgb=(32, 34, 40))
            print(f"  [DEBRAND] {cid}: replaced wheel center cap {os.path.basename(p_cap)}", flush=True)

        # 2. Wheel & tire sidewall (fFerrari_512TR_1991_Wheel1A_... / Image_3):
        #    erase top-left yellow Prancing Horse box AND faint MICHELIN tire sidewall text!
        for fn in list(files):
            if "wheel1a" in fn.lower() and fn.endswith(".webp"):
                p_wh = os.path.join(out_dir, fn)
                im = Image.open(p_wh).convert("RGB")
                W, H = im.size
                d = ImageDraw.Draw(im)
                # Wipe top-left yellow Prancing Horse square [0..0.32, 0..0.36]
                d.rectangle([0, 0, int(W * 0.325), int(H * 0.365)], fill=(30, 32, 36))
                arr = np.asarray(im, dtype=np.float32)
                yy, xx = np.mgrid[0:H, 0:W]
                rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
                swatches = (xx > W * 0.90) & (yy < H * 0.36)
                sidewall = (rr > 0.225) & (rr < 0.445) & (~swatches)
                arr[sidewall] = [28.0, 30.0, 34.0]
                Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=90, method=6)
                print(f"  [DEBRAND] {cid}: cleaned tire sidewall & horse box on {fn}", flush=True)

        # 3. Engine bay (FTphong9SG1 / Image_11): paint over white "Ferrari" and "testarossa" on red V12 valve covers
        p_eng = find_tex("ftphong9sg1")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            # Valve cover crinkle red: (184, 14, 16)
            d.rectangle([int(W * 0.865), int(H * 0.565), int(W * 0.898), int(H * 0.680)], fill=(184, 14, 16))
            d.rectangle([int(W * 0.930), int(H * 0.742), int(W * 0.956), int(H * 0.888)], fill=(184, 14, 16))
            im.save(p_eng, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: cleaned valve cover script on {os.path.basename(p_eng)}", flush=True)

        # 4. Interior (FTphong12SG1 / Image_8):
        #    - steering wheel yellow Prancing Horse horn button [center=(0.108,0.782), r=0.068] -> clean black+Rosso metallic button
        #    - upper-right tan leather Prancing Horse [0.640..0.730, 0.065..0.195] -> clean charcoal
        #    - tiny orange Prancing Horses inside speedo & tach dials + Veglia Borletti text -> clean dial charcoal
        p_int = find_tex("ftphong12sg1")
        assert p_int, f"{cid}: interior texture ftphong12sg1 not found in {files}"
        im = Image.open(p_int).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        # Horn button
        cx, cy = int(W * 0.108), int(H * 0.782)
        r_out = int(W * 0.068)
        r_mid = int(W * 0.056)
        r_in = int(W * 0.044)
        d.ellipse([cx - r_out, cy - r_out, cx + r_out, cy + r_out], fill=(20, 22, 26))
        d.ellipse([cx - r_mid, cy - r_mid, cx + r_mid, cy + r_mid], fill=(174, 16, 14), outline=(140, 144, 152), width=3)
        d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=(28, 30, 35), outline=(62, 66, 74), width=2)
        # Upper-right tan horse
        d.rectangle([int(W * 0.638), int(H * 0.065), int(W * 0.732), int(H * 0.196)], fill=(22, 23, 25))
        # Tiny orange horses inside speedo & tach dials
        d.rectangle([int(W * 0.432), int(H * 0.662), int(W * 0.456), int(H * 0.692)], fill=(22, 23, 25))
        d.rectangle([int(W * 0.798), int(H * 0.662), int(W * 0.824), int(H * 0.692)], fill=(22, 23, 25))
        # Veglia Borletti tiny brand text on odometer & tach
        d.rectangle([int(W * 0.258), int(H * 0.464), int(W * 0.308), int(H * 0.496)], fill=(22, 23, 25))
        d.rectangle([int(W * 0.792), int(H * 0.752), int(W * 0.832), int(H * 0.774)], fill=(22, 23, 25))
        im.save(p_int, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: cleaned steering horn cap, horses & gauge brand text on {os.path.basename(p_int)}", flush=True)

        # 5. Rear license plate texture (CC-84, upright because we planar-projected directly!)
        p_pl = os.path.join(out_dir, "tx_testa84_plate.webp")
        _make_plate_image("CC-84", size=(512, 256), euro_blue=True, flip_v=False).save(p_pl, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: generated clean rear plate tx_testa84_plate.webp -> CC-84", flush=True)

    elif cid == "carreragt":
        # 1. License plate (Default_Material / Image_2): replace "PORSCHE" -> clean Euro plate "CC-04"
        p_plt = find_tex("default_mat")
        assert p_plt, f"{cid}: license plate texture Default_Material not found in {files}"
        # Notice Image_2 in inspect sheet had PORSCHE flipped vertically (bottom-up)! So flip_v=True matches native UVs!
        _make_plate_image("CC-04", size=(512, 256), euro_blue=True, flip_v=True).save(p_plt, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: replaced license plate {os.path.basename(p_plt)} -> CC-04", flush=True)

        # 2. Headlight housing bar (C1_Light / Image_7): erase "PORSCHE" lettering on chrome light bar!
        p_lt = find_tex("c1_light")
        assert p_lt, f"{cid}: C1_Light texture not found"
        im = Image.open(p_lt).convert("RGB")
        arr = np.asarray(im, dtype=np.uint8).copy()
        H, W = arr.shape[:2]
        # Copy clean chrome bar strip from left side x=[0.16..0.34] across the PORSCHE lettering x=[0.36..0.76], y=[0.155..0.215]
        y0, y1 = int(H * 0.155), int(H * 0.215)
        ref_col = arr[y0:y1, int(W * 0.20):int(W * 0.28), :].mean(axis=1, keepdims=True).astype(np.uint8)
        arr[y0:y1, int(W * 0.36):int(W * 0.76), :] = ref_col
        Image.fromarray(arr, "RGB").save(p_lt, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: wiped PORSCHE bar inside headlight on {os.path.basename(p_lt)}", flush=True)

        # 3. Brake calipers (CallipersCalliperA / Image_30): erase giant black PORSCHE lettering -> iconic PCCB yellow!
        p_cal = find_tex("calliper")
        if p_cal:
            Image.new("RGB", (64, 64), (224, 174, 34)).save(p_cal, "WEBP", quality=92, method=6)
            print(f"  [DEBRAND] {cid}: cleaned PCCB yellow calipers {os.path.basename(p_cal)}", flush=True)

        # 4. Wheel & tire sidewall (Wheel1A_3DWheel1A / Image_28):
        #    - replace top-left circular Porsche crest [0..0.27, 0..0.27] with clean silver center-lock cap
        #    - clean MICHELIN sidewall lettering while preserving red/blue center-lock bands & rotor center!
        p_wh = find_tex("wheel1a")
        assert p_wh, f"{cid}: wheel texture not found"
        im = Image.open(p_wh).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        cx, cy = int(W * 0.132), int(H * 0.132)
        r_cap = int(W * 0.128)
        d.ellipse([cx - r_cap, cy - r_cap, cx + r_cap, cy + r_cap], fill=(178, 182, 188), outline=(92, 96, 102), width=4)
        r_in = int(W * 0.088)
        d.ellipse([cx - r_in, cy - r_in, cx + r_in, cy + r_in], fill=(154, 158, 166), outline=(74, 78, 84), width=3)
        r_c = int(W * 0.036)
        d.ellipse([cx - r_c, cy - r_c, cx + r_c, cy + r_c], fill=(54, 58, 64))
        # Clean tire sidewall annulus ONLY (preserve top-left cap, red/blue center-lock bands, top-right swatches!)
        arr = np.asarray(im, dtype=np.float32)
        yy, xx = np.mgrid[0:H, 0:W]
        rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
        cap_mask = np.hypot(xx - cx, yy - cy) <= r_cap + 4
        # Red/blue centerlock nut bands have high saturation (max-min > 32)
        sat = arr.max(axis=2) - arr.min(axis=2)
        colored = sat > 24.0
        swatches = (xx > W * 0.90) & (yy < H * 0.16)
        sidewall = (rr > 0.228) & (rr < 0.435) & (~cap_mask) & (~colored) & (~swatches)
        arr[sidewall] = [28.0, 30.0, 34.0]
        Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=90, method=6)
        print(f"  [DEBRAND] {cid}: cleaned Porsche center cap & tire sidewall on {os.path.basename(p_wh)}", flush=True)

        # 5. Engine bay (C1_Engine / Image_11): erase "PORSCHE recommends Mobil 1" white sticker
        p_eng = find_tex("c1_engine.")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            d.rectangle([int(W * 0.59), int(H * 0.09), int(W * 0.99), int(H * 0.62)], fill=(44, 46, 52), outline=(128, 132, 138), width=3)
            for ry in (0.18, 0.28, 0.38, 0.48):
                d.line([(int(W * 0.64), int(H * ry)), (int(W * 0.94), int(H * ry))], fill=(116, 120, 126), width=2)
            im.save(p_eng, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: cleaned engine Mobil1/Porsche sticker on {os.path.basename(p_eng)}", flush=True)

        # 6. Interior (C1_Interior / Image_24):
        #    - erase "PORSCHE" text [0.58..0.88, 0.268..0.316] and "ONLINE PRO" [0.225..0.428, 0.624..0.664]
        #    - tint the exact leather swatch cell (x=[16..32], y=[426..446] -> u=[0.031..0.062], v=[0.832..0.871])
        #      to warm authentic Carrera GT Ascot Terracotta / Tan Leather (166, 88, 48)!
        #      Keep brushed magnesium silver console (x=[0..16], y=[408..430]), black plastic trim (y=[344..372]),
        #      beechwood shift knob (y=[488..512]), and crisp yellow/white instrument gauges 100% untouched!
        p_int = find_tex("c1_interior")
        assert p_int, f"{cid}: C1_Interior texture not found"
        im = Image.open(p_int).convert("RGB")
        W, H = im.size
        d = ImageDraw.Draw(im)
        # Wipe "PORSCHE" radio logo & "ONLINE PRO"
        d.rectangle([int(W * 0.582), int(H * 0.268), int(W * 0.885), int(H * 0.316)], fill=(48, 50, 54))
        d.rectangle([int(W * 0.228), int(H * 0.624), int(W * 0.428), int(H * 0.664)], fill=(46, 48, 52))
        # Warm Ascot Terracotta / Tan Leather on exact leather swatch cell (18,885 faces: seats, dash, wheel, A-pillars!)
        d.rectangle([int(W * 0.032), int(H * 0.832), int(W * 0.062), int(H * 0.872)], fill=(166, 88, 48))
        # Complementary warm espresso on lower door-card trim (v=0.648..0.672)
        d.rectangle([int(W * 0.032), int(H * 0.648), int(W * 0.062), int(H * 0.672)], fill=(78, 46, 30))
        # Tone down untinted near-white [222,222,222] brushed magnesium console & dash bezel -> authentic Porsche Magnesium Silver!
        d.rectangle([0, int(H * 0.795), int(W * 0.032), int(H * 0.836)], fill=(162, 168, 176))
        d.rectangle([int(W * 0.064), int(H * 0.618), int(W * 0.228), int(H * 0.788)], fill=(162, 168, 176))
        im.save(p_int, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: cleaned PORSCHE text & applied warm Terracotta leather on {os.path.basename(p_int)}", flush=True)

    elif cid == "cinque65":
        # 1. Tire sidewall (fiatMI_Classic_Tyre1 / Image_10): wipe 100% of sidewall lettering cleanly into vintage rubber
        p_ty = find_tex("classic_tyre")
        if p_ty:
            im = Image.open(p_ty).convert("RGB")
            arr = np.asarray(im, dtype=np.float32)
            H, W = arr.shape[:2]
            yy, xx = np.mgrid[0:H, 0:W]
            rr = np.hypot((xx - W * 0.50) / W, (yy - H * 0.50) / H)
            sidewall = (rr > 0.185) & (rr < 0.480)
            rng = np.random.default_rng(65)
            noise = rng.normal(0.0, 1.8, size=(H, W, 3)).astype(np.float32)
            arr[sidewall] = np.clip(np.array([26.0, 28.0, 31.0]) + noise[sidewall], 16.0, 42.0)
            Image.fromarray(arr.astype(np.uint8), "RGB").save(p_ty, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: wiped 100% tire sidewall lettering on {os.path.basename(p_ty)}", flush=True)

        # 2. Speedometer dial (fiatMI_Dashboard1 / Image_8): erase tiny "BORLETTI S.p.A. / VEGLIA" above "km/h"
        p_dash = find_tex("dashboard1")
        if p_dash:
            im = Image.open(p_dash).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            d.rectangle([int(W * 0.415), int(H * 0.292), int(W * 0.585), int(H * 0.344)], fill=(236, 236, 234))
            im.save(p_dash, "WEBP", quality=92, method=6)
            print(f"  [DEBRAND] {cid}: cleaned gauge maker text on {os.path.basename(p_dash)}", flush=True)

        # 3. Engine texture (fiatMI_Engine1 / Image_3, if referenced): wipe FIAT air-filter stickers
        p_eng = find_tex("mi_engine1")
        if p_eng:
            im = Image.open(p_eng).convert("RGB")
            W, H = im.size
            d = ImageDraw.Draw(im)
            d.rectangle([int(W * 0.04), int(H * 0.78), int(W * 0.96), int(H * 0.96)], fill=(26, 28, 30))
            im.save(p_eng, "WEBP", quality=90, method=6)
            print(f"  [DEBRAND] {cid}: cleaned engine FIAT stickers on {os.path.basename(p_eng)}", flush=True)

        # 4. Rear license plate texture (CC-65, upright for our custom rear plate mesh!)
        p_pl = os.path.join(out_dir, "tx_cinque65_plate.webp")
        _make_plate_image("CC-65", size=(512, 256), euro_blue=True, flip_v=False).save(p_pl, "WEBP", quality=92, method=6)
        print(f"  [DEBRAND] {cid}: generated clean rear plate tx_cinque65_plate.webp -> CC-65", flush=True)


def _make_configs(work_dir):
    return {
        "testa84": {
            "id": "testa84",
            "name": "Bellini Rossa V12 (1984)",
            "orig_title": "1984 Ferrari Testarossa (f110)",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/1984-ferrari-testarossa-f110-16b3c7c010b742acb3f18d0e1be64ac7",
            "quelle": "Sketchfab: 1984 Ferrari Testarossa (f110) by Ddiaz Design (16b3c7c010b742acb3f18d0e1be64ac7)",
            "lizenz": "CC BY 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution 4.0 International (CC BY 4.0)",
            "src": os.path.join(work_dir, "testa84.glb"),
            "target_len": 4.485,
            "paint_rgb": (174, 14, 12),
            "mu": 1.15,
            "haube": {"vor": 0.78, "hoch": 0.94},
            "vr_eye": [0.357, 0.915, -0.090],
            "cockpit_fov": 68,
            "cockpit_neig": 3.5,
            "sw_faktor": 2.9,
            # Iconic 1984 Monospecchio high single driver-side mirror + interior rearview mirror!
            "mirrors": {
                "L": (0.876, 0.951, 0.358, 0.058, 0.038, 18.0, 2.6, 0.0, [0.955, 0.951, 0.310]),
                "M": (0.004, 0.987, 0.178, 0.082, 0.023, -5.0, 2.4, 0.0, [0.0, 1.04, -2.22]),
            },
            "lichter": {
                "front": [[0.56, 0.42, 2.15, 0.13], [-0.56, 0.42, 2.15, 0.13]],
                "rueck": [[0.71, 0.58, -2.12, 0.12], [-0.71, 0.58, -2.12, 0.12]],
                "brems": [[0.62, 0.58, -2.12, 0.14], [-0.62, 0.58, -2.12, 0.14]],
            },
            "physik": {
                "masse": 1506.0, "gefedert": 1390.0, "schwerpunktHoehe": 0.34,
                "a": 1.48, "b": 1.07, "massenVerteilung": 0.68,
                "lenkGrad": 38.0, "bremsVorn": 0.56,
                "cw": 0.36, "cx": 0.36, "stirnflaeche": 1.92,
                "abtrieb": 0.16, "auftriebVorn": 0.08, "auftriebHinten": 0.14,
                "fluegelVorn": 0.04, "fluegelHinten": 0.10,
                "leistungKw": 287.0, "antrieb": "rwd",
                "leerlauf": 950.0, "begrenzer": 7000.0,
                "feder": {
                    "vorn": {"k": 132000, "druck": 9800, "zug": 15000, "weg": 0.085, "stab": 48000},
                    "hinten": {"k": 154000, "druck": 11200, "zug": 17000, "weg": 0.085, "stab": 42000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Breitschultrige italienische 80er-Keilform-Legende mit markanten seitlichen Luftlamellen, hochgesetztem Einzelsitz-Spiegel und freisaugendem 180°-Zwölfzylinder.",
                    "en": "Wide-shouldered 1980s Italian wedge icon with signature side strakes, high-mounted Monospecchio driver mirror and a screaming 180-degree flat-12.",
                    "es": "Leyenda italiana en cuña de los años 80 con branquias laterales, espejo elevado único y un atmosférico doce cilindros a 180 grados.",
                },
                "motor": {
                    "de": "4,9 l 180°-V12 Sauger (390 PS / 287 kW)",
                    "en": "4.9 L 180-deg Flat-12 (390 hp / 287 kW)",
                    "es": "4,9 L 12 Cilindros 180° (390 CV / 287 kW)",
                },
                "daten": {"hubraum": 4.9, "ps": 390},
            },
        },
        "carreragt": {
            "id": "carreragt",
            "name": "Schwaben V10 Spyder (2004)",
            "orig_title": "2004 Porsche Carrera GT",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/2004-porsche-carrera-gt-a43be10ac0174dc0a35984c2d41d4058",
            "quelle": "Sketchfab: 2004 Porsche Carrera GT by Ddiaz Design (a43be10ac0174dc0a35984c2d41d4058)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "carreragt.glb"),
            "target_len": 4.613,
            "paint_rgb": (178, 184, 192),
            "mu": 1.22,
            "haube": {"vor": 0.80, "hoch": 0.96},
            "vr_eye": [0.310, 0.922, -0.075],
            "cockpit_fov": 68,
            "cockpit_neig": 3.2,
            "sw_faktor": 2.9,
            "mirrors": {
                "L": (0.916, 0.932, 0.434, 0.062, 0.038, 18.0, 2.6, 0.0, [0.995, 0.932, 0.390]),
                "R": (-0.916, 0.932, 0.434, 0.062, 0.038, -18.0, 2.6, 0.0, [-0.995, 0.932, 0.390]),
                "M": (0.000, 1.057, 0.399, 0.076, 0.021, -5.0, 2.4, 0.0, [0.0, 1.12, -2.28]),
            },
            "lichter": {
                "front": [[0.66, 0.61, 1.92, 0.14], [-0.66, 0.61, 1.92, 0.14]],
                "rueck": [[0.68, 0.65, -2.18, 0.12], [-0.68, 0.65, -2.18, 0.12]],
                "brems": [[0.60, 0.65, -2.18, 0.14], [-0.60, 0.65, -2.18, 0.14]],
            },
            "physik": {
                "masse": 1380.0, "gefedert": 1270.0, "schwerpunktHoehe": 0.31,
                "a": 1.52, "b": 1.21, "massenVerteilung": 0.70,
                "lenkGrad": 39.0, "bremsVorn": 0.56,
                "cw": 0.39, "cx": 0.39, "stirnflaeche": 1.90,
                "abtrieb": 0.32, "auftriebVorn": 0.15, "auftriebHinten": 0.28,
                "fluegelVorn": 0.08, "fluegelHinten": 0.22,
                "leistungKw": 450.0, "antrieb": "rwd",
                "leerlauf": 950.0, "begrenzer": 8400.0,
                "feder": {
                    "vorn": {"k": 175000, "druck": 12600, "zug": 19200, "weg": 0.075, "stab": 64000},
                    "hinten": {"k": 195000, "druck": 13800, "zug": 20800, "weg": 0.075, "stab": 54000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Offener Carbon-Monocoque-Supersportwagen mit hochdrehendem Rennsport-V10-Sauger, Keramik-Bremsanlage, Buchenholz-Schaltknauf und warmem Terrakotta-Leder.",
                    "en": "Open-top carbon-monocoque analogue supercar powered by an 8,400-rpm motorsport V10, ceramic brakes, beechwood gear knob and warm terracotta leather.",
                    "es": "Superdeportivo descapotable con monocasco de carbono, V10 atmosférico de competición a 8.400 rpm, frenos cerámicos y cuero terracota.",
                },
                "motor": {
                    "de": "5,7 l V10 Sauger (612 PS / 450 kW)",
                    "en": "5.7 L Naturally Aspirated V10 (612 hp / 450 kW)",
                    "es": "5,7 L V10 Atmosférico (612 CV / 450 kW)",
                },
                "daten": {"hubraum": 5.7, "ps": 612},
            },
        },
        "cinque65": {
            "id": "cinque65",
            "name": "Piccolo Riviera (1965)",
            "orig_title": "1965 Fiat 500F",
            "author": "Ddiaz Design",
            "author_url": "https://sketchfab.com/ddiaz-design",
            "viewer_url": "https://sketchfab.com/3d-models/1965-fiat-500f-91c9a625d0c24026b266fbe68352e6fa",
            "quelle": "Sketchfab: 1965 Fiat 500F by Ddiaz Design (91c9a625d0c24026b266fbe68352e6fa)",
            "lizenz": "CC BY-NC-SA 4.0 (siehe LIZENZ.txt)",
            "license_full": "CC Attribution-NonCommercial-ShareAlike 4.0 International (CC BY-NC-SA 4.0)",
            "src": os.path.join(work_dir, "cinque65.glb"),
            "target_len": 2.970,
            "paint_rgb": (170, 206, 224),
            "mu": 1.06,
            "haube": {"vor": 0.45, "hoch": 1.02},
            "vr_eye": [0.276, 1.048, -0.045],
            "cockpit_fov": 68,
            "cockpit_neig": 3.8,
            "sw_faktor": 3.1,
            # Classic single driver-side chrome mirror + interior center mirror
            "mirrors": {
                "L": (0.596, 0.936, 0.474, 0.040, 0.066, 16.0, 2.8, 0.0, [0.665, 0.936, 0.450]),
                "M": (0.003, 1.156, 0.422, 0.066, 0.022, -5.0, 2.4, 0.0, [0.0, 1.18, -1.46]),
            },
            "lichter": {
                "front": [[0.40, 0.57, 1.38, 0.11], [-0.40, 0.57, 1.38, 0.11]],
                "rueck": [[0.47, 0.48, -1.34, 0.09], [-0.47, 0.48, -1.34, 0.09]],
                "brems": [[0.47, 0.48, -1.34, 0.11], [-0.47, 0.48, -1.34, 0.11]],
            },
            "physik": {
                "masse": 560.0, "gefedert": 495.0, "schwerpunktHoehe": 0.46,
                "a": 1.04, "b": 0.80, "massenVerteilung": 0.58,
                "lenkGrad": 44.0, "bremsVorn": 0.58,
                "cw": 0.42, "cx": 0.42, "stirnflaeche": 1.48,
                "abtrieb": 0.02, "auftriebVorn": 0.01, "auftriebHinten": 0.02,
                "fluegelVorn": 0.0, "fluegelHinten": 0.0,
                "leistungKw": 52.0, "antrieb": "rwd",
                "leerlauf": 900.0, "begrenzer": 6600.0,
                "feder": {
                    "vorn": {"k": 36000, "druck": 3400, "zug": 4800, "weg": 0.12, "stab": 11000},
                    "hinten": {"k": 42000, "druck": 3900, "zug": 5400, "weg": 0.12, "stab": 9000},
                },
            },
            "steckbrief": {
                "charakter": {
                    "de": "Federleichter italienischer Riviera-Klassiker mit Faltdach, Heckmotor und spritzig getuntem Zweizylinder — wendig wie ein Kart in jeder Küstenserpentine.",
                    "en": "Featherweight Italian Riviera classic with canvas rollback roof, rear-mounted spirited twin and go-kart agility through every coastal hairpin.",
                    "es": "Clásico ligero de la Riviera italiana con techo de lona, motor trasero bicilíndrico vitaminado y agilidad de kart en cada curva costera.",
                },
                "motor": {
                    "de": "0,65 l R2 Sport-Heckmotor (71 PS / 52 kW)",
                    "en": "0.65 L Tuned Rear Twin (71 hp / 52 kW)",
                    "es": "0,65 L Bicilíndrico Trasero Sport (71 CV / 52 kW)",
                },
                "daten": {"hubraum": 0.65, "ps": 71},
            },
        },
    }


def _steering_wheel_pred(cid):
    if cid == "testa84":
        def pred(nf, c, sz, lo, hi):
            return abs(c.x - 0.357) < 0.14 and 0.55 < c.y < 0.83 and 0.30 < c.z < 0.428 and max(sz) < 0.42
        return pred
    if cid == "carreragt":
        def pred(nf, c, sz, lo, hi):
            # Rim + hub + airbag + stitching + spoke accents (exclude stationary column stalks at z >= 0.464 unless large rim island)
            if abs(c.x - 0.310) >= 0.14 or not (0.56 < c.y < 0.875) or max(sz) >= 0.42:
                return False
            if 0.380 < c.z < 0.460:
                return True
            if nf >= 500 and 0.380 < c.z < 0.485:
                return True
            return False
        return pred
    if cid == "cinque65":
        # Entire SK_Body_Bones_101 object is the steering wheel!
        return lambda nf, c, sz, lo, hi: True
    return lambda nf, c, sz, lo, hi: False


def _is_interior_source(cid, o):
    nl = o.name.lower()
    ml = cc1._mat_name(o).lower()
    if cid == "testa84":
        return "m_interior_max" in nl
    if cid == "carreragt":
        return any(k in nl for k in (
            "interior0b_interior_geo",
            "interior2a_carbon1_geo",
            "interior0b_seatbelt_geo",
            "interior0b_grille",
            "interior1a_grille",
        ))
    if cid == "cinque65":
        if "sk_body_bones" in nl and "cabin1" in ml:
            return True
        if ml in (
            "fiatmi_cabin1",
            "fiatmi_cabin_carpet_a1",
            "fiatmi_cabin_leather_a1",
            "fiatmi_cabin_leather_b1",
            "fiatmi_dashboard1",
            "leather",
        ):
            return True
        # Painted metal interior dash/ceiling + inner door skins!
        if ml == "fiatmi_1272010001_002":
            if "sm_body_101_sm_body_101_mi_exhaust_009" in nl:
                return True
            if "sk_door_fl_101_sk_door_fl_101_mi_1272010003" in nl:
                return True
            if "sk_door_fr_101_sk_door_fr_101_mi_1272010001_005" in nl:
                return True
        return False
    return False


def _drop_or_initial_role(cid, o):
    nm = o.name
    nl = nm.lower()
    mn = cc1._mat_name(o)
    ml = mn.lower()

    if nl.startswith("icosphere") or not mn:
        return None
    if any(k in nl or k in ml for k in ("rim_blur", "ground_ao", "shadow_plane", "internal_ground")):
        return None

    if cid == "testa84":
        # Strip ALL 3D Ferrari shields / Pininfarina / Testarossa / Ferrari script badges & caliper badges!
        if mn == "FTphong1SG1" or "m_badge_max" in nl:
            return None
        if "calliperbadge" in ml:
            return None
        if mn == "car_paint":
            return "karosserie"
        if mn == "glass_mat":
            if "glass_mat_0.001" in nl:
                return "anbau"  # tiny rear plate lamp covers
            return "glas"
        if mn == "FTphong15SG1":
            return "split_front_clear_rear_tail"
        if mn == "FTphong16SG1":
            return "split_amber_front_rear"
        if mn == "FTphong17SG1":
            return "ruecklicht"
        if mn == "FTphong6SG1":
            return "split_light_body"
        return "anbau"

    if cid == "carreragt":
        # Strip ALL 3D Porsche hood crest, rear Carrera GT script, steering-wheel horn crest & warning stickers!
        if mn in ("C1_Brand", "C1_Warning"):
            return None
        # Drop hidden front-trunk luggage compartment & enclosed frunk decals (100% hidden under closed front hood, contains Porsche crest!)
        if "engine1b_" in nl:
            return None
        # Open-top Spyder: remove removable Targa roof panels + roof headliner fabric + rolled-up door glass!
        if nl.startswith("body6a_") or "body2b_grille1_geo" in nl:
            return None
        # Drop duplicate inner cabin glass layer
        if "windowinside_geo" in nl and mn == "C1_Vidrios_Tr":
            return None
        if mn == "C1_Paint.001" or mn == "C1_Paint":
            return "karosserie"
        if mn == "C1_Vidrios_Tr":
            if "body3a_base" in nl:
                return "anbau"  # tiny rear plate lamp lenses
            return "split_cgt_window"
        if mn == "C1_Vidiro_Rojo":
            return "ruecklicht"
        if mn == "C1_Light":
            return "split_light_body"
        return "anbau"

    if cid == "cinque65":
        # Drop completely enclosed hidden engine, front trunk sheetmetal, spare tire & inner latches!
        if "sm_engine_101" in nl:
            return None
        if mn == "fiatMI_Engine1":
            return None
        if "sk_body_bones" in nl and mn == "fiatMI_Exhaust1":
            return None  # 1-poly bone helper
        # Drop duplicate inner cabin glass layer (Exhaust_008 duplicates Exhaust_007)
        if "mi_exhaust_008_fiat:mi_glass1" in nl:
            return None
        # Drop interior painted panels from karosserie role (they are handled as interior sources!)
        if mn == "fiatMI_1272010001_002":
            if _is_interior_source(cid, o):
                return "anbau"
            return "karosserie"
        if mn == "fiatMI_Glass1":
            return "glas"
        if mn == "fiatMI_Glass_Light1":
            return "scheinwerferglas"
        if mn == "fiatMI_Light1":
            return "split_light_body"
        if mn == "fiatorange_glass":
            return "split_amber_front_rear"
        if mn == "fiatred_glass":
            return "ruecklicht"
        return "anbau"

    return "anbau"


def _split_special_glass_and_lights(cid, body_objs):
    """Splits combined glass/light meshes cleanly in normalized Blender space (nose -Y, tail +Y)."""
    out = []
    for o in body_objs:
        role = o.get("_cc_role", "anbau")
        if role == "split_light_body":
            parts = cc1._split_mesh_by_fn(o, lambda c: "scheinwerfer" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_front_clear_rear_tail":
            parts = cc1._split_mesh_by_fn(o, lambda c: "scheinwerferglas" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_amber_front_rear":
            parts = cc1._split_mesh_by_fn(o, lambda c: "anbau" if c.y < 0.0 else "ruecklicht")
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        elif role == "split_cgt_window":
            # Carrera GT Body7a_Window: front headlight covers & side marker lenses at bl_y < -1.15 (app z > 1.15),
            # rear circular backup/taillight lenses at bl_y > 1.65 (app z < -1.65), windshield & rear bulkhead glass in between!
            def cgt_w(c):
                if c.y < -1.15:
                    return "scheinwerferglas"
                if c.y > 1.65:
                    return "ruecklicht"
                return "glas"
            parts = cc1._split_mesh_by_fn(o, cgt_w)
            for k, po in parts.items():
                po["_cc_role"] = k
                out.append(po)
        else:
            out.append(o)
    bpy.context.view_layer.update()
    return out


def _clean_single_layer_glass_testa84(obj):
    """Testarossa glass_mat has paired outer & inner window layers (~3mm apart); drop duplicate inner layer
    for crystal-clear single-layer windshield & side windows!"""
    # In our precision inspect, paired islands have larger nf on outer & smaller nf on inner (308 vs 158, 114 vs 94, 58 vs 54, 48 vs 38, 12 vs 11).
    # Actually keeping only outer islands (or dropping the inner one of each pair that shares center within 1cm and has fewer faces):
    mw = obj.matrix_world.copy()
    mw_inv = mw.inverted_safe()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.transform(mw)
    bm.faces.ensure_lookup_table()
    vis = set()
    comps = []
    for f in bm.faces:
        if f.index in vis:
            continue
        st = [f]
        comp = []
        vis.add(f.index)
        while st:
            cur = st.pop()
            comp.append(cur)
            for e in cur.edges:
                for lf in e.link_faces:
                    if lf.index not in vis:
                        vis.add(lf.index)
                        st.append(lf)
        pts = [cc1._bl_to_app(v.co) for cf in comp for v in cf.verts]
        lo = Vector((min(p.x for p in pts), min(p.y for p in pts), min(p.z for p in pts)))
        hi = Vector((max(p.x for p in pts), max(p.y for p in pts), max(p.z for p in pts)))
        comps.append((len(comp), (lo + hi) * 0.5, hi - lo, comp))
    comps.sort(key=lambda x: -x[0])
    kept = []
    to_del = []
    for nf, ctr, sz, comp in comps:
        dup = False
        for knf, kctr, ksz in kept:
            if (ctr - kctr).length < 0.025 and (sz - ksz).length < 0.03:
                dup = True
                break
        if dup:
            to_del.extend(comp)
        else:
            kept.append((nf, ctr, sz))
    if to_del:
        bmesh.ops.delete(bm, geom=to_del, context="FACES")
        bm.transform(mw_inv)
        bm.normal_update()
        bm.to_mesh(obj.data)
        obj.data.update()
        print(f"  [GLASS] testa84: dropped {len(to_del)} duplicate inner glass faces ({len(kept)} single-layer panes kept)", flush=True)
    bm.free()


def process_car(cfg, proof_dir, skip_render=False, samples=32):
    cid = cfg["id"]
    out_dir = os.path.join(AUTOS_DIR, cid)
    os.makedirs(out_dir, exist_ok=True)
    for fn in os.listdir(out_dir):
        if fn.endswith((".webp", ".bin", ".json", ".png", ".txt")):
            try:
                os.remove(os.path.join(out_dir, fn))
            except OSError:
                pass

    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n==================== IMPORTING {cid} ({cfg['name']}) ====================", flush=True)

    bpy.ops.import_scene.gltf(filepath=cfg["src"])
    bpy.context.view_layer.update()

    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    all_meshes = cc1._split_multi_material_objects(all_meshes)
    bpy.context.view_layer.update()

    for o in all_meshes:
        mw = o.matrix_world.copy()
        o.parent = None
        o.matrix_world = mw
    bpy.context.view_layer.update()

    keep = []
    for o in all_meshes:
        role = _drop_or_initial_role(cid, o)
        if role is None:
            o.hide_render = True
            o.hide_viewport = True
            continue
        _, _, _, sz = cc1._obj_bbox_bl(o)
        if sz.x < 1e-6 and sz.y < 1e-6 and sz.z < 1e-6:
            o.hide_render = True
            o.hide_viewport = True
            continue
        o["_cc_role"] = role
        keep.append(o)

    # Normalize to exact real-world length (Blender Z-up: nose -Y, left +X, up +Z)
    lo0, hi0 = base.mesh_world_bounds(keep)
    scale_f = cfg["target_len"] / max(1e-5, hi0.y - lo0.y)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))
    norm_m = Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)
    for o in keep:
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    # Strip 3D chrome badges embedded inside multi-island trim objects on cinque65!
    if cid == "cinque65":
        for o in keep:
            nl = o.name.lower()
            mn = cc1._mat_name(o)
            if mn == "fiatMI_Exhaust1" and "sm_bumper_f_101" in nl:
                # Strip center 3D FIAT letters & nose emblem crest (keep chrome bumper & flanking mustache bars?
                # Wait: strip the central badge block |x|<0.058, y in [0.48..0.58], z > 1.415 so ZERO FIAT lettering remains!)
                n_drop = _strip_islands_by_pred(
                    o,
                    lambda nf, c, sz, lo, hi: (
                        abs(c.x) < 0.056 and 0.48 < c.y < 0.58 and c.z > 1.415 and sz.x < 0.12
                    ),
                )
                print(f"  [DEBRAND] cinque65: stripped {n_drop} front FIAT badge faces from {o.name}", flush=True)
            elif mn == "fiatMI_Exhaust1" and "sk_trunk_101" in nl:
                # Strip rear-left 3D "FIAT 500" script badge (app x > 0.16, y in [0.42..0.60], z < -1.30)
                n_drop = _strip_islands_by_pred(
                    o,
                    lambda nf, c, sz, lo, hi: (
                        c.x > 0.16 and 0.42 < c.y < 0.62 and c.z < -1.30
                    ),
                )
                print(f"  [DEBRAND] cinque65: stripped {n_drop} rear FIAT 500 script faces from {o.name}", flush=True)
    elif cid == "testa84":
        def _drop_faces_by_pred(obj, face_pred):
            mw = obj.matrix_world.copy()
            mw_inv = mw.inverted_safe()
            bm = bmesh.new()
            bm.from_mesh(obj.data)
            bm.transform(mw)
            to_del = [f for f in bm.faces if face_pred(cc1._bl_to_app(f.calc_center_median()))]
            cnt = len(to_del)
            if cnt:
                bmesh.ops.delete(bm, geom=to_del, context="FACES")
                bm.transform(mw_inv)
                bm.normal_update()
                bm.to_mesh(obj.data)
                obj.data.update()
            bm.free()
            return cnt

        for o in keep:
            if o.get("_cc_role") == "glas":
                _clean_single_layer_glass_testa84(o)
            if "licenseplate" in o.name.lower():
                _assign_planar_rear_plate_uv(o)
                o["_cc_is_plate"] = 1
            if cc1._mat_name(o) == "FTphong9SG1":
                # Keep flat-12 engine strictly inside visible rear center engine bay (|x|<0.64, -1.96<z<-0.75)
                # so inner hidden framing NEVER pokes through outer red fenders or rear tail fascia!
                n_e = _drop_faces_by_pred(o, lambda c: abs(c.x) > 0.64 or c.z < -1.96 or c.z > -0.75)
                print(f"  [CLEAN] testa84: trimmed {n_e} out-of-bay faces from FT:M_Engine_Max", flush=True)
            if cc1._mat_name(o) == "plastic_B" and not o.get("_cc_is_plate"):
                # Remove the tiny black hood-nose badge backing pad exposed after Ferrari shield removal
                n_p = _drop_faces_by_pred(o, lambda c: abs(c.x) < 0.045 and 0.54 < c.y < 0.62 and 1.99 < c.z < 2.11)
                if n_p:
                    print(f"  [CLEAN] testa84: removed {n_p} hood-nose badge backing faces from plastic_B", flush=True)
    if cid == "cinque65":
        # Strip hidden inner underside/clip islands from SK_Trunk_101 & SM_Fender_B_101 while keeping ALL outer curved body skins (incl. SK_Hood_101!) 100% UNDECIMATED!
        for o in keep:
            nl = o.name.lower()
            if o.get("_cc_role") == "karosserie":
                if "sk_trunk_101" in nl:
                    # Drop hidden underside liner & inner hinge brackets
                    n_d = _strip_islands_by_pred(o, lambda nf, c, sz, lo, hi: nf < 5000)
                    print(f"  [OPT] cinque65: stripped {n_d} hidden inner trunk-lid faces", flush=True)
                    # Gently reduce ultra-dense 13.7k stamped louver slits on tiny 80cm rear engine lid
                    cc1._decimate_in_place(o, 0.32)
                elif "sm_fender_b_101" in nl:
                    # Drop tiny hidden inner brackets/bolts (< 120 faces) inside closed trunk/jambs
                    n_d = _strip_islands_by_pred(o, lambda nf, c, sz, lo, hi: nf < 120)
                    print(f"  [OPT] cinque65: stripped {n_d} hidden inner fender clips", flush=True)
                    # Split out ONLY the 3557-poly tiny louvered cowl vent strip below rear window (keeping smooth roof & fenders 100% UNDECIMATED!)
                    v_part, r_part, _ = cc1._split_islands_predicate(
                        o, lambda nf, c, sz, lo, hi: 2500 < nf < 4500 and c.z < -0.95 and c.y > 0.78
                    )
                    if v_part is not None and r_part is not None:
                        cc1._decimate_in_place(v_part, 0.32)
                        old_name = o.name
                        merged = cc1._join_objects([r_part, v_part], old_name + "_opt")
                        merged["_cc_role"] = "karosserie"
                        o.hide_render = True
                        o.hide_viewport = True
                        keep[keep.index(o)] = merged
                        print(f"  [OPT] cinque65: kept roof & rear fenders 100% undecimated, optimized rear louver strip", flush=True)

    # Partition rotating wheels vs body (keeping brake calipers/discs stationary on body!)
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_raw = []

    for o in keep:
        mn = cc1._mat_name(o)
        ml = mn.lower()
        nl = o.name.lower()
        is_wheel = False
        if cid == "testa84" and (
            "wheel1a_3d" in ml or mn in ("FTphong18SG1", "FTphong19SG1")
        ):
            is_wheel = True
        elif cid == "carreragt" and "wheel1a_3dwheel1a" in ml:
            is_wheel = True
        elif cid == "cinque65" and mn in ("fiatMI_Rim1", "fiatMI_Classic_Tyre1"):
            is_wheel = True

        if is_wheel:
            _, _, c, _ = cc1._obj_bbox_bl(o)
            q = ("fl" if c.x > 0 else "fr") if c.y < 0 else ("rl" if c.x > 0 else "rr")
            o["_cc_role"] = "rad"
            wheel_groups[q].append(o)
        else:
            body_raw.append(o)

    assert wheel_groups["fl"] and wheel_groups["rl"], f"Missing FL/RL wheels on {cid}"

    # Join fragmented wheel sub-objects per quadrant cleanly (crucial for 733 Carrera GT wheel sub-objects!)
    for q in ("fl", "fr", "rl", "rr"):
        if not wheel_groups[q]:
            continue
        by_m = {}
        for o in wheel_groups[q]:
            by_m.setdefault(cc1._mat_name(o), []).append(o)
        joined = []
        for mi, (mn, lst) in enumerate(sorted(by_m.items())):
            ml_w = mn.lower()
            if "tyre" in ml_w:
                wname = f"Wheel_{cid}_{q}_Tire"
            elif "rim1" in ml_w or mn == "FTphong18SG1":
                wname = f"Wheel_{cid}_{q}_Rim"
            elif mn == "FTphong19SG1":
                wname = f"Wheel_{cid}_{q}_Cap"
            else:
                wname = f"Wheel_{cid}_{q}_{mi}"
            jo = cc1._join_objects(lst, wname)
            jo["_cc_role"] = "rad"
            joined.append(jo)
        wheel_groups[q] = joined

    # Split combined glass / headlight / taillight meshes cleanly
    body_objs = _split_special_glass_and_lights(cid, body_raw)
    render_objs = list(body_objs) + sum(wheel_groups.values(), [])

    def wheel_spec(objs_w):
        wlo, whi = base.mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.12, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    fr_c, _, _ = wheel_spec(wheel_groups["fr"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    rr_c, _, _ = wheel_spec(wheel_groups["rr"])
    assert fl_c.y < -0.5 and fl_c.x > 0.35, f"Orientation check failed for {cid}: FL={fl_c}"
    assert rl_c.y > 0.5 and rl_c.x > 0.35, f"Orientation check failed for {cid}: RL={rl_c}"

    # Level gentle rake so front & rear tire bottoms sit flush on Z=0.0
    fl_bot = fl_c.z - fl_d * 0.5
    rl_bot = rl_c.z - rl_d * 0.5
    if abs(fl_bot - rl_bot) > 0.004:
        wb = rl_c.y - fl_c.y
        pitch = math.asin(max(-0.08, min(0.08, (fl_bot - rl_bot) / max(1.0, wb))))
        piv = Vector((0.0, rl_c.y, rl_bot))
        R_lvl = Matrix.Translation(piv) @ Matrix.Rotation(pitch, 4, "X") @ Matrix.Translation(-piv)
        for o in render_objs:
            o.matrix_world = R_lvl @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])
        print(f"  Leveled rake {math.degrees(pitch):+.2f} deg -> fl_bot={fl_c.z-fl_d*0.5:.4f}, rl_bot={rl_c.z-rl_d*0.5:.4f}", flush=True)

    # Seat tire bottoms flush at Z=0.0
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.0005:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in render_objs:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        fr_c, _, _ = wheel_spec(wheel_groups["fr"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        rr_c, _, _ = wheel_spec(wheel_groups["rr"])

    # On cinque65, add a crisp 3D beveled rear license plate right below the chrome plate light hood!
    if cid == "cinque65":
        # Measure exact rear trunk surface z at x=0, y=0.55 and y=0.44
        trunk_obj = next((o for o in body_objs if "sk_trunk_101" in o.name.lower() and o.get("_cc_role") == "karosserie"), None)
        z_top, z_bot = -1.366, -1.394
        if trunk_obj is not None:
            mw_t = trunk_obj.matrix_world
            pts_t = [cc1._bl_to_app(mw_t @ v.co) for v in trunk_obj.data.vertices]
            top_pts = [p.z for p in pts_t if abs(p.x) < 0.11 and 0.53 < p.y < 0.56 and p.z < -1.30]
            bot_pts = [p.z for p in pts_t if abs(p.x) < 0.11 and 0.43 < p.y < 0.46 and p.z < -1.30]
            if top_pts:
                z_top = min(top_pts) - 0.006
            if bot_pts:
                z_bot = min(bot_pts) - 0.006
        plate_ob = _build_plate_quad_obj(
            "Ext_cinque65_PlateCC65",
            [
                (+0.125, 0.552, z_top),
                (-0.125, 0.552, z_top),
                (-0.125, 0.436, z_bot),
                (+0.125, 0.436, z_bot),
            ],
            thickness=0.005,
        )
        plate_ob["_cc_role"] = "anbau"
        plate_ob["_cc_is_plate"] = 1
        body_objs.append(plate_ob)
        print(f"  [PLATE] cinque65: placed flush rear CC-65 plate z_top={z_top:.4f} z_bot={z_bot:.4f}", flush=True)

    # Texture exporter with clean paint / glass / light / vertex-color-override materials
    tex_cache = {}
    paint_tex_name = f"tx_{cid}_paint.webp"

    def get_tex(mat, role, obj_name="", is_plate=False):
        mn = mat.name if mat else ""
        if is_plate:
            return f"tx_{cid}_plate.webp"
        if role == "karosserie" or (cid == "cinque65" and mn == "fiatMI_1272010001_002"):
            if paint_tex_name not in tex_cache:
                Image.new("RGB", (512, 512), cfg["paint_rgb"]).save(
                    os.path.join(out_dir, paint_tex_name), "WEBP", quality=92, method=6
                )
                tex_cache[paint_tex_name] = paint_tex_name
            return paint_tex_name
        if role == "scheinwerferglas":
            return cc1._ensure_solid_tex(out_dir, "tx_scheinwerferglas.webp", (234, 240, 248, 64))
        if role == "glas":
            return cc1._ensure_solid_tex(out_dir, "tx_glas_clear.webp", (200, 218, 232, 72))
        if mn in ("FTphong17SG1", "C1_Vidiro_Rojo", "fiatred_glass"):
            return cc1._ensure_solid_tex(out_dir, "tx_red_glass.webp", (204, 18, 22, 240))
        if mn in ("FTphong16SG1", "fiatorange_glass"):
            return cc1._ensure_solid_tex(out_dir, "tx_orange_glass.webp", (228, 112, 14, 240))
        # Carrera GT vertex-color-driven untextured materials (otherwise baseColor defaults to 0.8 light grey!)
        if cid == "carreragt":
            if mn == "C1_Base":
                return cc1._ensure_solid_tex(out_dir, "tx_cgt_base.webp", (18, 20, 24))
            if mn == "C1_Color_Plastico_Negro":
                if "exhaust" in obj_name.lower():
                    return cc1._ensure_solid_tex(out_dir, "tx_cgt_exhaust.webp", (166, 172, 180))
                return cc1._ensure_solid_tex(out_dir, "tx_cgt_trim_black.webp", (26, 28, 32))
            if mn == "C1_Bealt":
                return cc1._ensure_solid_tex(out_dir, "tx_cgt_seatbelt.webp", (34, 36, 40))
        if cid == "testa84":
            if mn == "FTphong18SG1":
                return cc1._ensure_solid_tex(out_dir, "tx_testa84_rim_alloy.webp", (196, 200, 206))
            if mn == "mirror":
                if "aluminumblackrough" in obj_name.lower():
                    return cc1._ensure_solid_tex(out_dir, "tx_testa84_exhaust.webp", (162, 166, 174))
                return cc1._ensure_solid_tex(out_dir, "tx_testa84_mirror.webp", (175, 182, 190))
            if mn in ("car_p_trim", "plastic_B"):
                return cc1._ensure_solid_tex(out_dir, "tx_testa84_trim_black.webp", (24, 26, 30))
            if mn == "chassis":
                return cc1._ensure_solid_tex(out_dir, "tx_testa84_chassis.webp", (16, 18, 20))
        if cid == "cinque65":
            if mn == "fiatMI_Mirror_002":
                return cc1._ensure_solid_tex(out_dir, "tx_cinque65_mirror.webp", (184, 190, 196))
        return base.export_material_texture(mat, out_dir, tex_cache)

    # ---- EXTRACT NATIVE SKETCHFAB 3D INTERIOR & STEERING WHEEL BEFORE EXTERIOR DECIMATION ----
    sw_pred = _steering_wheel_pred(cid)
    native_int_objs = []
    native_sw_objs = []
    rim_pts_all = []
    ext_interior_srcs = []
    non_int_body = []

    for o in body_objs:
        if _is_interior_source(cid, o):
            ext_interior_srcs.append(o)
            if cid == "cinque65" and "sk_body_bones" not in o.name.lower():
                # Clone directly as native interior (steering wheel is exclusively SK_Body_Bones_101)
                dup_me = o.data.copy()
                dup_o = bpy.data.objects.new(f"{o.name[:34]}_rest", dup_me)
                bpy.context.collection.objects.link(dup_o)
                dup_o.matrix_world = o.matrix_world.copy()
                native_int_objs.append(dup_o)
            else:
                sw_part, rest_part, rim_pts = cc1._split_islands_predicate(o, sw_pred)
                if sw_part is not None:
                    native_sw_objs.append(sw_part)
                if rest_part is not None:
                    native_int_objs.append(rest_part)
                if rim_pts and len(rim_pts) > len(rim_pts_all):
                    rim_pts_all = rim_pts
        else:
            non_int_body.append(o)

    assert native_sw_objs and rim_pts_all, f"{cid}: Failed to isolate native 3D steering wheel!"
    if cid == "carreragt":
        # Carrera GT rim is split across 3 main islands (lower/back/top); compute PCA across full wheel vertices for exact pivot/tilt/radius!
        all_sw_pts = [
            cc1._bl_to_app(o.matrix_world @ v.co)
            for o in native_sw_objs
            for v in o.data.vertices
        ]
        sw_pivot, sw_axis, sw_tilt, sw_radius = cc1._pca_wheel_axis_and_radius(all_sw_pts)
    else:
        sw_pivot, sw_axis, sw_tilt, sw_radius = cc1._pca_wheel_axis_and_radius(rim_pts_all)
    print(
        f"  Isolated native SW ({len(native_sw_objs)} objs, {sum(len(x.data.polygons) for x in native_sw_objs)} polys): "
        f"pivot={sw_pivot} axis={sw_axis} tilt={sw_tilt}deg R={sw_radius}m",
        flush=True,
    )

    # Smart cockpit budget management for ultra-dense native interiors (carreragt 64.9k & cinque65 76k):
    # Keep steering wheel & gauges & front dash 100% undecimated; trim/optimize only heavy unseen cabin shells if needed to stay <= 900 KB!
    if cid == "carreragt":
        new_int = []
        for o in native_int_objs:
            mn = cc1._mat_name(o)
            if mn == "C1_Interior" and len(o.data.polygons) > 30000:
                parts = cc1._split_mesh_by_fn(
                    o, lambda c: "FrontDash" if (c.y < -0.05 and c.z > 0.38) else "CabinRearLower"
                )
                for k, po in parts.items():
                    if k == "CabinRearLower":
                        cc1._decimate_in_place(po, 0.28)
                    new_int.append(po)
            elif mn == "C1_Carbon" and len(o.data.polygons) > 2500:
                cc1._decimate_in_place(o, 0.40)
                new_int.append(o)
            else:
                new_int.append(o)
        native_int_objs = new_int
    elif cid == "cinque65":
        # Keep steering wheel (6.4k), speedometer (48p), painted dash (SM_Body_009) 100% crisp;
        # gently decimate 30k rear/floor cabin mesh & 11.7k seats so cockpit.bin stays well <= 900 KB!
        for o in native_int_objs:
            mn = cc1._mat_name(o)
            n = len(o.data.polygons)
            if mn == "fiatMI_Cabin1" and n > 10000:
                cc1._decimate_in_place(o, 0.42)
            elif mn == "leather" and n > 5000:
                cc1._decimate_in_place(o, 0.35)
            elif mn == "fiatMI_Cabin1" and n > 3000:
                cc1._decimate_in_place(o, 0.55)
            elif mn in ("fiatMI_Cabin_Leather_A1", "fiatMI_Cabin_Leather_B1") and n > 2500:
                cc1._decimate_in_place(o, 0.55)

    # Unify painted exterior karosserie panels & Smart-UV-project via temp copy (preserving 100% factory corner_normals!)
    karo_list = [o for o in non_int_body if o.get("_cc_role") == "karosserie"]
    other_ext = [o for o in non_int_body if o.get("_cc_role") != "karosserie"]
    karo_main = cc1._join_objects(karo_list, f"Body_{cid}_Paint")
    karo_main["_cc_role"] = "karosserie"
    cc1._smart_uv_project_object(karo_main)

    # Group fragmented same-material exterior anbau objects (calipers, light covers, etc.)
    if cid == "testa84":
        cal_objs = [o for o in other_ext if "calliper" in cc1._mat_name(o).lower()]
        rest_ext = [o for o in other_ext if "calliper" not in cc1._mat_name(o).lower()]
        if cal_objs:
            jcal = cc1._join_objects(cal_objs, "Ext_testa84_Caliper")
            jcal["_cc_role"] = "anbau"
            rest_ext.append(jcal)
        # Join multiple front headlight glass pieces cleanly
        swg = [o for o in rest_ext if o.get("_cc_role") == "scheinwerferglas"]
        rest_ext = [o for o in rest_ext if o.get("_cc_role") != "scheinwerferglas"]
        if swg:
            jswg = cc1._join_objects(swg, "Ext_testa84_HeadlightGlass")
            jswg["_cc_role"] = "scheinwerferglas"
            rest_ext.append(jswg)
        other_ext = rest_ext
    elif cid == "carreragt":
        cal_objs = [o for o in other_ext if "calliper" in cc1._mat_name(o).lower()]
        rest_ext = [o for o in other_ext if "calliper" not in cc1._mat_name(o).lower()]
        if cal_objs:
            jcal = cc1._join_objects(cal_objs, "Ext_carreragt_Caliper")
            jcal["_cc_role"] = "anbau"
            rest_ext.append(jcal)
        # Split rear dual chrome exhaust tips out of Body5a_Coloured_Geo so they get metallic silver instead of black plastic!
        new_rest = []
        for o in rest_ext:
            if cc1._mat_name(o) == "C1_Color_Plastico_Negro" and "body5a_coloured" in o.name.lower():
                parts = cc1._split_mesh_by_fn(
                    o,
                    lambda c: "ExhaustTips" if (c.y > 2.12 and 0.37 < c.z < 0.53 and 0.28 < abs(c.x) < 0.43) else "TrimBlack",
                )
                for k, po in parts.items():
                    po.name = f"Ext_carreragt_{k}"
                    po["_cc_role"] = "anbau"
                    new_rest.append(po)
            else:
                new_rest.append(o)
        # Group remaining same-(role, mat) trim objects cleanly
        grouped = []
        by_k = {}
        for o in new_rest:
            if "exhausttips" in o.name.lower():
                grouped.append(o)
                continue
            by_k.setdefault((o.get("_cc_role", "anbau"), cc1._mat_name(o)), []).append(o)
        for (r, mn), lst in sorted(by_k.items()):
            safe = re.sub(r"[^A-Za-z0-9_]+", "_", mn)[:30]
            jo = cc1._join_objects(lst, f"Ext_{r}_{safe}")
            jo["_cc_role"] = r
            grouped.append(jo)
        other_ext = grouped
    elif cid == "cinque65":
        grouped = []
        by_k = {}
        for o in other_ext:
            if o.get("_cc_is_plate") or cc1._mat_name(o) == "fiatMI_Mirror_002":
                grouped.append(o)
                continue
            by_k.setdefault((o.get("_cc_role", "anbau"), cc1._mat_name(o)), []).append(o)
        for (r, mn), lst in sorted(by_k.items()):
            safe = re.sub(r"[^A-Za-z0-9_]+", "_", mn)[:30]
            jo = cc1._join_objects(lst, f"Ext_{r}_{safe}")
            jo["_cc_role"] = r
            grouped.append(jo)
        other_ext = grouped

    # Create compact exterior-visible interior parts (named INT_ExtInterior_* so hidden cleanly in cockpit!)
    ext_int_objs = []
    if ext_interior_srcs:
        by_m = {}
        for o in ext_interior_srcs:
            by_m.setdefault(cc1._mat_name(o), []).append(o)
        for idx, (mn, lst) in enumerate(sorted(by_m.items())):
            jo = cc1._join_objects(lst, f"INT_ExtInterior_{cid}_{idx}")
            jo["_cc_role"] = "anbau"
            ext_int_objs.append(jo)

    # ---- EXTERIOR DECIMATION (100% UNDECIMATED karo_main for glass-smooth studio reflections, <= 2.2 MB auto.bin!) ----
    if cid == "testa84":
        # karo_main stays 100% UNDECIMATED (23.6k polys)!
        # Keep plastic_B & car_p_trim HIGH fidelity (0.72) so curved inner bumper/arch edges NEVER poke through car_paint!
        # Share single silky-round 5-spoke star unit wheel (engine scales front/rear width from physik.reifen!)
        for o in other_ext:
            mn = cc1._mat_name(o).lower()
            n = len(o.data.polygons)
            if "ftphong9sg1" in mn:
                cc1._decimate_in_place(o, 0.18)  # visible flat-12 engine inside bay (already trimmed!)
            elif "plastic_b" in mn and not o.get("_cc_is_plate"):
                cc1._decimate_in_place(o, 0.60)  # clean inner trim -> ZERO dark triangles poking through bumper/fender!
            elif "car_p_trim" in mn:
                cc1._decimate_in_place(o, 0.56)  # crisp side strakes & front spoiler!
            elif "chassis" in mn:
                cc1._decimate_in_place(o, 0.12)  # hidden underbody floorpan
            elif "calliper" in mn:
                cc1._decimate_in_place(o, 0.20)
            elif "ftphong6sg1" in mn:
                cc1._decimate_in_place(o, 0.34)
            elif n > 2000:
                cc1._decimate_in_place(o, 0.40)
        for o in ext_int_objs:
            cc1._decimate_in_place(o, 0.12 if len(o.data.polygons) > 3000 else 0.35)
        for o in wheel_groups["fl"]:
            if len(o.data.polygons) > 1500:
                cc1._decimate_in_place(o, 0.85)  # silky-round shared 5-spoke Testarossa wheel!
    elif cid == "carreragt":
        # karo_main stays 100% UNDECIMATED (31.2k polys)! Shared silky-round unit wheel (scaled per axle by engine)!
        for o in other_ext:
            mn = cc1._mat_name(o).lower()
            nl = o.name.lower()
            n = len(o.data.polygons)
            if "c1_engine" in mn:
                cc1._decimate_in_place(o, 0.08)  # 35.6k -> ~2.8k visible V10 under rear stainless mesh
            elif "c1_light" in mn:
                cc1._decimate_in_place(o, 0.18)
            elif "c1_color_plastico" in mn and "exhausttips" not in nl:
                cc1._decimate_in_place(o, 0.16)
            elif "c1_carbon" in mn:
                cc1._decimate_in_place(o, 0.24)
            elif "c1_grilla_f" in mn:
                cc1._decimate_in_place(o, 0.35)
            elif "c1_base" in mn:
                cc1._decimate_in_place(o, 0.25)
            elif "calliper" in mn:
                cc1._decimate_in_place(o, 0.12)
            elif n > 1400:
                cc1._decimate_in_place(o, 0.35)
        for o in ext_int_objs:
            # Open-top Spyder: keep exterior-visible terracotta seats & dash clean (~4.5k total)!
            n = len(o.data.polygons)
            cc1._decimate_in_place(o, 0.065 if n > 20000 else (0.18 if n > 3000 else 0.45))
        for o in wheel_groups["fl"]:
            cc1._decimate_in_place(o, 0.65)  # single shared silky-round 5-spoke magnesium wheel & tire!
    elif cid == "cinque65":
        # Smooth doors, fenders, roof & hood stay 100% UNDECIMATED! Trim chrome/brake/cloth + shared 100% undecimated tire!
        for o in other_ext:
            mn = cc1._mat_name(o).lower()
            n = len(o.data.polygons)
            if o.get("_cc_is_plate"):
                continue
            if "mi_exhaust1" in mn:
                cc1._decimate_in_place(o, 0.13)  # 44k -> ~5.5k chrome bumpers, moldings & handles
            elif "roof_cloth" in mn:
                cc1._decimate_in_place(o, 0.22)  # 6k -> ~1.3k canvas sunroof
            elif "change_brake" in mn:
                cc1._decimate_in_place(o, 0.10)  # hidden drum brakes behind steelies
            elif "mi_light1" in mn:
                cc1._decimate_in_place(o, 0.22)
            elif "mi_glass_light1" in mn:
                cc1._decimate_in_place(o, 0.28)
            elif n > 2000:
                cc1._decimate_in_place(o, 0.30)
        for o in ext_int_objs:
            n = len(o.data.polygons)
            cc1._decimate_in_place(o, 0.05 if n > 10000 else (0.12 if n > 3000 else 0.22))
        # Single shared wheel (FL) on cinque65: keep tire 100% UNDECIMATED, rim crisp (0.55)
        for o in wheel_groups["fl"]:
            if "tire" in o.name.lower():
                pass  # 100% UNDECIMATED silky-round vintage tire!
            else:
                cc1._decimate_in_place(o, 0.55)

    bpy.context.view_layer.update()

    final_body_objs = [karo_main] + other_ext + ext_int_objs
    all_render_objs = final_body_objs + wheel_groups["fl"] + wheel_groups["fr"] + wheel_groups["rl"] + wheel_groups["rr"]
    lo, hi = base.mesh_world_bounds(all_render_objs)
    _, khi = base.mesh_world_bounds([karo_main])

    # Export auto.bin & auto_perf.bin (with Blender 5.3 me.corner_normals preserved!)
    full_parts = []
    perf_parts = []
    body_tris_tot = sum(len(o.data.polygons) for o in final_body_objs)
    shared_wheel = True  # All 3 cars share identical FL/RL wheel styling (engine scales exact front/rear radius & breite!)
    wheel_tris_l = sum(
        len(o.data.polygons)
        for o in (wheel_groups["fl"] if shared_wheel else (wheel_groups["fl"] + wheel_groups["rl"]))
    )
    target_perf_body = max(12000, 23000 - min(wheel_tris_l, 9000))
    perf_ratio = min(0.68, max(0.20, float(target_perf_body) / max(1.0, body_tris_tot)))

    def _flatten_testa84_hood_dimple(E):
        E_out = E.copy()
        X, Y, Z, NY = E_out[:, 0], E_out[:, 1], E_out[:, 2], E_out[:, 4]
        ring = (
            (np.abs(X) > 0.035) & (np.abs(X) < 0.18)
            & (Z > 1.96) & (Z < 2.13)
            & (Y > 0.53) & (NY > 0.80)
        )
        if int(np.sum(ring)) < 12:
            return E_out
        xr = X[ring].astype(np.float64)
        zr = Z[ring].astype(np.float64)
        yr = Y[ring].astype(np.float64)
        A = np.column_stack([np.ones_like(xr), xr, zr, xr * xr, xr * zr, zr * zr])
        c, _, _, _ = np.linalg.lstsq(A, yr, rcond=None)
        xa = X.astype(np.float64)
        za = Z.astype(np.float64)
        yp = c[0] + c[1] * xa + c[2] * za + c[3] * xa * xa + c[4] * xa * za + c[5] * za * za
        dy_dx = c[1] + 2.0 * c[3] * xa + c[4] * za
        dy_dz = c[2] + c[4] * xa + 2.0 * c[5] * za
        dimple = (
            (np.abs(X) < 0.032) & (Z > 2.005) & (Z < 2.095)
            & (Y > 0.52) & (Y < yp - 0.001)
        )
        cnt = int(np.sum(dimple))
        if cnt > 0:
            E_out[dimple, 1] = yp[dimple].astype(np.float32)
            nrm = np.column_stack([-dy_dx[dimple], np.ones(cnt, dtype=np.float64), -dy_dz[dimple]])
            nrm /= np.maximum(1e-9, np.linalg.norm(nrm, axis=1, keepdims=True))
            E_out[dimple, 3:6] = nrm.astype(np.float32)
            print(f"  [DEBRAND] testa84: smoothed {cnt} hood-nose badge recess verts", flush=True)
        return E_out

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None):
        E, I = cc1._extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        if cid == "testa84" and role == "karosserie":
            E = _flatten_testa84_hood_dimple(E)
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if (
            role in ("glas", "scheinwerferglas", "scheinwerfer", "ruecklicht")
            or o.get("_cc_is_plate")
            or len(o.data.polygons) < 350
            or (grp == "rad" and len(o.data.polygons) < 5500)
        ):
            perf_parts.append((info, E, I))
        else:
            r_use = 0.55 if grp == "rad" else perf_ratio
            dec = base._decimate_copy(o, r_use)
            Ed, Id = cc1._extract_mesh_triangles_app(dec, xform_extra=xform_extra)
            bpy.data.objects.remove(dec, do_unlink=True)
            if Ed is not None and len(Id) >= 3:
                if cid == "testa84" and role == "karosserie":
                    Ed = _flatten_testa84_hood_dimple(Ed)
                perf_parts.append((info, Ed, Id))
            else:
                perf_parts.append((info, E, I))

    for o in final_body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        role = o.get("_cc_role", "anbau")
        tex_fn = get_tex(mat, role, o.name, is_plate=bool(o.get("_cc_is_plate")))
        append_obj_part(o, "auto", role, tex_fn, {})

    if shared_wheel:
        ux = Matrix.Diagonal((1.0 / fl_w, 1.0 / fl_d, 1.0 / fl_d, 1.0)) @ Matrix.Translation(-fl_c)
        for o in wheel_groups["fl"]:
            mat = o.data.materials[0] if o.data.materials else None
            tex_fn = get_tex(mat, "rad", o.name)
            append_obj_part(o, "rad", "rad", tex_fn, {}, xform_extra=ux)
    else:
        for achse, wlist, ctr, diam, wid in (
            ("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w),
            ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w),
        ):
            ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
            for o in wlist:
                mat = o.data.materials[0] if o.data.materials else None
                tex_fn = get_tex(mat, "rad", o.name)
                append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux)

    # Ensure all native cockpit textures are exported BEFORE debranding pass!
    for o in native_int_objs + native_sw_objs:
        mat = o.data.materials[0] if o.data.materials else None
        get_tex(mat, "anbau", o.name)

    # Apply 100% trademark-free texture debranding!
    _debrand_textures(cid, out_dir)

    # Compute exact vehicle physics dimensions
    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(khi.z - max(0.0, lo.z))
    radstand = float(v_achse - h_achse)
    spur_v = float(abs(fl_c.x) + abs(fr_c.x))
    spur_h = float(abs(rl_c.x) + abs(rr_c.x))

    lichter = cc1._measure_lights(final_body_objs, fl_c, rl_c, hi, cfg["lichter"])
    phys = dict(cfg["physik"])
    phys["radstand"] = round(radstand, 4)
    phys["vorderachse"] = round(v_achse, 4)
    phys["hinterachse"] = round(h_achse, 4)
    phys["laenge"] = round(laenge, 4)
    phys["breite"] = round(breite, 4)
    phys["hoehe"] = round(hoehe, 4)
    phys["reifen"] = {
        "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(spur_v, 4), "bodenfreiheit": 0.0, "mu": cfg["mu"]},
        "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(spur_h, 4), "bodenfreiheit": 0.0, "mu": cfg["mu"]},
    }

    base._make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": cfg["name"],
        "kennung": cid,
        "quelle": cfg["quelle"],
        "lizenz": cfg["lizenz"],
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "glas": {"alpha": 0.24, "tint": [0.76, 0.84, 0.90], "glanz": 0.94},
        "lichter": lichter,
        "haube": dict(cfg["haube"]),
        "physik": phys,
        "steckbrief": cfg["steckbrief"],
    }

    nv, nt, np_cnt = base._write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = base._write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    perf_bytes = cc1._pack_perf_k16(out_dir)
    auto_bytes = os.path.getsize(os.path.join(out_dir, "auto.bin"))

    # Build native Sketchfab 6-DOF VR cockpit!
    hide_names = [o.name[:48] for o in ext_int_objs]
    for o in other_ext:
        mn = cc1._mat_name(o)
        if cid == "testa84" and "m_glassopaque_mirror" in o.name.lower():
            hide_names.append(o.name[:48])
        elif cid == "cinque65" and mn == "fiatMI_Mirror_002":
            hide_names.append(o.name[:48])

    c_tris, w_tris, ck_bytes = cc1._build_native_cockpit(
        cid, cfg, out_dir, native_int_objs, native_sw_objs,
        sw_pivot, sw_axis, sw_tilt, sw_radius,
        lambda m, r, n="": get_tex(m, r, n),
        hide_names,
    )

    # Complete attribution LIZENZ.txt
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(
            f"{cfg['name']} ({cid})\n"
            f"Original-Modell: {cfg['orig_title']}\n"
            f"Autor: {cfg['author']} ({cfg['author_url']})\n"
            f"Sketchfab-URL: {cfg['viewer_url']}\n"
            f"Lizenz: {cfg['license_full']}\n"
            f"Bearbeitung: Markenfrei entbrandet, normalisiert auf OmegaSim-Koordinaten (+X links, +Y oben, +Z vorn),\n"
            f"  Radeinheiten & natives 6-DOF-Cockpit extrahiert mit tools/import_cc_wave2a.py.\n"
        )

    # Verify ZERO legacy rolle='licht', clean up any orphan textures, and enforce ALL strict file budgets!
    aj_chk = json.load(open(os.path.join(out_dir, "auto.json"), encoding="utf-8"))
    pj_chk = json.load(open(os.path.join(out_dir, "auto_perf.json"), encoding="utf-8"))
    cj_chk = json.load(open(os.path.join(out_dir, "cockpit.json"), encoding="utf-8"))
    roles_used = sorted({t.get("rolle") for t in aj_chk["teile"]})
    assert "licht" not in roles_used, f"{cid}: legacy rolle='licht' found!"

    ref_tex = set()
    for d_j in (aj_chk, pj_chk, cj_chk):
        for t in d_j.get("teile", []):
            tx = t.get("tex")
            if tx:
                ref_tex.add(os.path.basename(tx))
    for fn in list(os.listdir(out_dir)):
        if fn.startswith("tx_") and fn.endswith(".webp") and fn not in ref_tex:
            try:
                os.remove(os.path.join(out_dir, fn))
                print(f"  CLEANUP orphan tex: {fn}", flush=True)
            except OSError:
                pass

    for fn in os.listdir(out_dir):
        if fn.endswith(".webp"):
            with Image.open(os.path.join(out_dir, fn)) as im_chk:
                assert max(im_chk.size) <= 1024, f"{cid}: {fn} exceeds 1024px ({im_chk.size})"

    print(
        f"  SUMMARY {cid}: auto.bin={auto_bytes/1e6:.2f} MB ({nv}v/{nt}t/{np_cnt}p) | "
        f"auto_perf.bin={perf_bytes/1e3:.1f} KB ({pv}v/{pt}t) | "
        f"cockpit.bin={ck_bytes/1e3:.1f} KB ({c_tris}t+{w_tris}t) | "
        f"L={laenge:.3f}m W={breite:.3f}m H={hoehe:.3f}m WB={radstand:.3f}m | roles={roles_used}",
        flush=True,
    )
    top_p = sorted(full_parts, key=lambda x: -(len(x[1]) * 32 + len(x[2]) * 2))[:8]
    print("  TOP PARTS: " + ", ".join(f"{p[0]['name']}({len(p[1])}v/{len(p[2])//3}t)" for p in top_p), flush=True)
    assert auto_bytes <= 2_200_000, f"{cid}: auto.bin {auto_bytes/1e6:.2f} MB exceeds 2.20 MB budget!"
    assert perf_bytes <= 900_000, f"{cid}: auto_perf.bin {perf_bytes/1e3:.1f} KB exceeds 900 KB budget!"
    assert ck_bytes <= 900_000, f"{cid}: cockpit.bin {ck_bytes/1e3:.1f} KB exceeds 900 KB budget!"

    if not skip_render and proof_dir:
        proof_p = os.path.join(proof_dir, f"proof_{cid}.png")
        cc1._render_proof_sheet_from_exported(cid, out_dir, proof_p, samples=samples)


def main():
    args = parse_args()
    cfgs = _make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_car(cfgs[k], args.proof_dir, skip_render=args.skip_render, samples=args.samples)
    print("IMPORT_CC_WAVE2A_DONE", flush=True)


if __name__ == "__main__":
    main()
