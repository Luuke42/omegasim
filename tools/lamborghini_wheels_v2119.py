#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.19 — Film-Reference AAA 3D Wheels (Blender 5.3) for BOTH Lamborghinis:
  1. countach89 (Torero Cuneo V12 1989):
     - Authentic 1989 O.Z. Ruote / Campagnolo 5-Hole Deep-Dish Phone-Dial multi-piece alloys
     - 48-seg stepped mirror-chrome outer lip + deep concave rear dish (345-section steamrollers!)
     - 24 real 3D chamfered perimeter titanium assembly bolts around stepped lip
     - True 3D through-cut 5-hole phone-dial concave face (real openings with beveled inner collars!)
     - Recessed lug bowl + 5 real 3D chrome hex lug nuts + black/gold Omega center cap
     - Ventilated cross-drilled steel brake rotor + dark hub bell clearly visible through all 5 holes
     - Meaty classic 1989 15-inch high-profile curved tire sidewall & grooved tread (trademark-free!)

  2. huracangt3 (Torero V10 GT3 #786):
     - Authentic forged 18-inch 5-Twin-Y-Spoke (10-spoke) concave centerlock GT3 racing wheels
     - Chamfered satin gunmetal-black forged spokes catching light cleanly (never a flat black blob)
     - Signature #786 electric acid-yellow (#E4F614) racing accent on one twin-spoke pair + rim flash
     - Precision machined anodized gold-titanium 12-point centerlock hex nut + safety pin (replaces pink nut!)
     - Slotted J-hook motorsport steel brake disc + dark anodized bell clearly visible behind spokes
     - Clean trademark-free GT3 racing slicks (315mm front / 335mm rear) + debrands stationary calipers

Replaces ONLY the 'rad' (wheel) meshes in BOTH auto.bin/json & k16 auto_perf.bin/json,
leaving bodywork, lights, glass, PBR maps & VR cockpits 100% untouched.

Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/lamborghini_wheels_v2119.py
"""
import json
import math
import os
import sys

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS = os.path.join(REPO, "img", "autos")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt


# ---------------------------------------------------------------------------
# HIGH-CRAFT PROCEDURAL WHEEL TEXTURES (100% TRADEMARK-FREE)
# ---------------------------------------------------------------------------

def _gen_countach_textures(out_dir):
    """Generates rich high-contrast metallic/rubber textures for the 1989 Countach deep-dish phone-dial wheels."""
    # 1. Classic 1989 Performance Tire (1024x512): u = angle around tire, v = profile (0=inboard, 0.5=tread, 1=outboard)
    W, H = 1024, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = yy / (H - 1)
    u = xx / (W - 1)

    # Base deep vulcanized matte rubber
    base = np.full((H, W, 3), [27.0, 29.0, 33.0], dtype=np.float32)
    # Subtle micro-grain
    rng = np.random.default_rng(1989)
    base += rng.uniform(-2.0, 2.0, size=(H, W, 1))

    # Tread zone v in [0.28..0.72]: darker recessed circumferential grooves + subtle diagonal sipes
    in_tread = (v >= 0.28) & (v <= 0.72)
    base[in_tread] = [31.0, 33.0, 37.0]
    for gv in (0.37, 0.45, 0.55, 0.63):
        gm = np.abs(v - gv) < 0.014
        base[gm] = [13.0, 14.0, 17.0]
    # Diagonal shoulder blocks (classic Pirelli-era directional tread, zero logos!)
    sipe = in_tread & (np.abs(((u * 36.0 + np.abs(v - 0.5) * 4.2) % 1.0) - 0.5) < 0.07) & (np.abs(v - 0.5) > 0.06)
    base[sipe] *= 0.64

    # Sidewall zones (v < 0.28 and v > 0.72): subtle satin-charcoal sidewall sheen + crisp circumferential bead ribs
    sw = ~in_tread
    dist_rib = np.minimum(np.abs(v - 0.14), np.abs(v - 0.86))
    rib_hi = sw & (dist_rib < 0.012)
    rib_lo = sw & (np.abs(dist_rib - 0.016) < 0.008)
    base[rib_hi] += 7.0
    base[rib_lo] -= 5.0
    # Slight darker AO near rim bead (v < 0.05 or v > 0.95)
    bead_ao = np.clip(np.minimum(v, 1.0 - v) / 0.06, 0.55, 1.0)[:, :, None]
    base *= bead_ao

    Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_countach_tire.webp"), "WEBP", quality=90
    )

    # 2. Stepped Mirror-Polished Chrome Outer Barrel + Titanium Hardware (512x512)
    # NOTE: _extract_unit_wheel_part flips v = 1.0 - uv.y, so outer lip (uv.y near 1.0) maps to TOP of image (vv near 0.0)!
    # Keep bright gleaming polished mirror-silver across the entire outer stepped dish (vv < 0.68) and satin alloy inside!
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    vv = yy / (S - 1)
    t_lip = np.clip((0.78 - vv) / 0.16, 0.0, 1.0)
    dark_in = np.array([72.0, 78.0, 88.0], dtype=np.float32)
    chrome_mid = np.array([224.0, 230.0, 238.0], dtype=np.float32)
    chrome_hi = np.array([252.0, 253.0, 255.0], dtype=np.float32)
    band = 0.5 + 0.5 * np.sin(vv * 28.0)
    lip_col = chrome_mid * (1.0 - 0.30 * band[:, :, None]) + chrome_hi * (0.30 * band[:, :, None])
    seam = np.exp(-((vv - 0.36) / 0.014) ** 2)[:, :, None]
    col = dark_in * (1.0 - t_lip[:, :, None]) + lip_col * t_lip[:, :, None]
    col *= (1.0 - 0.28 * seam)
    col += (np.sin(vv * 320.0) * 3.0)[:, :, None]
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_countach_chrome.webp"), "WEBP", quality=92
    )

    # 3. Sculpted 5-Hole Countach Phone-Dial Alloy Face (1024x1024, planar radial UV centered at 0.5, 0.5!)
    # Includes real radial metallic satin-silver sheen + crisp recessed-pocket shading + dark collar throats
    S = 1024
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx = (xx - S * 0.5) / (S * 0.5)
    ny = (yy - S * 0.5) / (S * 0.5)
    rr = np.hypot(nx, ny)
    ang = np.arctan2(ny, nx)

    # Bright gleaming brushed silver-aluminum (#D0D6E0..#F2F5FA) so phone-dial face gleams crisply in dark studio!
    aniso = 0.5 + 0.5 * np.cos(ang * 2.0 + 0.5)
    face = np.zeros((S, S, 3), dtype=np.float32)
    face[:, :, 0] = 208.0 + 28.0 * aniso + 8.0 * np.sin(rr * 18.0)
    face[:, :, 1] = 213.0 + 28.0 * aniso + 8.0 * np.sin(rr * 18.0)
    face[:, :, 2] = 222.0 + 28.0 * aniso + 8.0 * np.sin(rr * 18.0)
    # Subtle lathe micro-ring brushing
    face += (np.sin(rr * 240.0) * 2.5)[:, :, None]

    # Outer rim flange bevel shadow ring near r = 0.94..1.00
    outer_ao = 1.0 - 0.34 * np.clip((rr - 0.88) / 0.12, 0.0, 1.0) ** 1.4
    face *= outer_ao[:, :, None]

    # Subtle sculptural bevel shading around each of the 5 phone-dial hole locations (orbit r_n = 0.59, hole r_n = 0.275)
    for k in range(5):
        th = k * (2.0 * math.pi / 5.0)
        hx, hy = 0.585 * math.cos(th), 0.585 * math.sin(th)
        dh = np.hypot(nx - hx, ny - hy)
        # Bright chamfer highlight lip right outside hole edge (dh in [0.275..0.325]) + dark shadow inside hole throat (dh < 0.285)
        cham_hi = np.exp(-((dh - 0.305) / 0.022) ** 2)
        face += (cham_hi * 24.0)[:, :, None]
        throat_dk = np.clip((0.288 - dh) / 0.045, 0.0, 1.0)
        face *= (1.0 - 0.62 * throat_dk)[:, :, None]

    # Recessed center lug-nut bowl (r < 0.265): darker recessed aluminum shadow so 5 chrome lug nuts & gold cap POP!
    bowl_ao = 1.0 - 0.38 * np.clip((0.275 - rr) / 0.06, 0.0, 1.0)
    face *= bowl_ao[:, :, None]
    # Crisp bright chamfer edge around center lug bowl
    bowl_lip = np.exp(-((rr - 0.272) / 0.015) ** 2)
    face += (bowl_lip * 26.0)[:, :, None]

    Image.fromarray(np.clip(face, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_countach_rim_face.webp"), "WEBP", quality=92
    )

    # 4. Black & Gold Torero ('T') Center Cap (256x256, planar UV centered at 0.5, 0.5)
    im = Image.new("RGB", (512, 512), (218, 184, 74))
    d = ImageDraw.Draw(im)
    d.ellipse([18, 18, 494, 494], fill=(16, 18, 22), outline=(228, 194, 82), width=26)
    d.ellipse([54, 54, 458, 458], outline=(168, 138, 52), width=6)
    # Crisp geometric gold Torero shield + stylized 'T' bull-horn crest (brand-specific, no Omega spam!)
    d.polygon([(140, 118), (372, 118), (344, 326), (256, 404), (168, 326)], fill=(20, 22, 26), outline=(232, 198, 84), width=12)
    # Stylized golden horned 'T' bar
    d.polygon([(164, 152), (348, 152), (334, 192), (274, 192), (274, 344), (238, 344), (238, 192), (178, 192)], fill=(236, 202, 86))
    im.resize((256, 256), Image.LANCZOS).save(os.path.join(out_dir, "tx_countach_cap.webp"), "WEBP", quality=92)
    # Match nose shield (tx_logo.webp) to the exact same black & gold Torero 'T' crest!
    im_n = Image.new("RGB", (256, 256), (16, 18, 22))
    dn = ImageDraw.Draw(im_n)
    dn.polygon([(38, 22), (218, 22), (200, 174), (128, 236), (56, 174)], fill=(20, 22, 26), outline=(228, 192, 78), width=12)
    dn.polygon([(62, 54), (194, 54), (182, 84), (142, 84), (142, 192), (114, 192), (114, 84), (74, 84)], fill=(236, 202, 86))
    im_n.save(os.path.join(out_dir, "tx_logo.webp"), "WEBP", quality=92)

    # 5. Ventilated Cross-Drilled Steel Brake Rotor + Dark Hub Bell (512x512, planar UV centered at 0.5, 0.5)
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx = (xx - S * 0.5) / (S * 0.5)
    ny = (yy - S * 0.5) / (S * 0.5)
    rr = np.hypot(nx, ny)
    ang = np.arctan2(ny, nx)
    aniso = 0.5 + 0.5 * np.cos(ang * 2.0 + 0.8)
    rot = np.zeros((S, S, 3), dtype=np.float32)
    # Brushed cast-iron steel swept pad track (r in [0.46..0.96])
    rot[:, :, 0] = 128.0 + 38.0 * aniso + 12.0 * np.sin(rr * 190.0)
    rot[:, :, 1] = 132.0 + 38.0 * aniso + 12.0 * np.sin(rr * 190.0)
    rot[:, :, 2] = 140.0 + 40.0 * aniso + 12.0 * np.sin(rr * 190.0)
    # Dark anodized center bell (r < 0.48)
    bell = rr < 0.48
    rot[bell] = [34.0, 36.0, 42.0]
    # Dark outer cooling vane edge (r > 0.95)
    rot[rr > 0.95] = [44.0, 46.0, 50.0]
    # Cross-drilled cooling holes (10 angled rows of 3 holes)
    for k in range(10):
        base_a = k * (2.0 * math.pi / 10.0)
        for j, hr in enumerate((0.58, 0.72, 0.86)):
            ha = base_a + j * 0.11
            dh = np.hypot(nx - hr * math.cos(ha), ny - hr * math.sin(ha))
            rot[dh < 0.024] = [14.0, 15.0, 18.0]
    Image.fromarray(np.clip(rot, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_countach_rotor.webp"), "WEBP", quality=90
    )


def _gen_huracan_textures(out_dir):
    """Generates AAA textures for the #786 Huracan GT3 forged 5-twin-Y-spoke centerlock wheels + clean calipers."""
    # 1. Clean Trademark-Free GT3 Racing Slick Tire (1024x512, ZERO Michelin logos!)
    W, H = 1024, 512
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    v = yy / (H - 1)
    rng = np.random.default_rng(786)
    base = np.full((H, W, 3), [25.0, 27.0, 31.0], dtype=np.float32)
    base += rng.uniform(-2.2, 2.2, size=(H, W, 1))
    # Smooth matte racing slick contact patch (v in [0.24..0.76]) with subtle scrubbed-rubber wear variation
    slick = (v >= 0.24) & (v <= 0.76)
    base[slick] = [33.0, 35.0, 39.0]
    base[slick] += rng.uniform(-3.0, 3.0, size=(int(slick.sum()), 1))
    # Subtle circumferential sidewall molding ribs (no brand text!)
    sw = ~slick
    for rv in (0.11, 0.17, 0.83, 0.89):
        base[sw & (np.abs(v - rv) < 0.009)] += 6.0
    bead_ao = np.clip(np.minimum(v, 1.0 - v) / 0.06, 0.55, 1.0)[:, :, None]
    base *= bead_ao
    Image.fromarray(np.clip(base, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_huracan_tire.webp"), "WEBP", quality=90
    )

    # 2. Satin Forged Dark Gunmetal-Black GT3 Rim & Spokes (512x512)
    # Enough metallic sheen (#262A32..#484F5C) so concave twin-Y spokes read crisply in dark studio lighting!
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    vv = yy / (S - 1)
    col = np.zeros((S, S, 3), dtype=np.float32)
    sheen = 0.5 + 0.5 * np.sin(vv * 18.0)
    col[:, :, 0] = 36.0 + 22.0 * sheen
    col[:, :, 1] = 39.0 + 23.0 * sheen
    col[:, :, 2] = 45.0 + 26.0 * sheen
    # Subtle machined outer lip edge highlight at v > 0.90
    col[vv > 0.90] += 28.0
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_huracan_rim_dark.webp"), "WEBP", quality=92
    )

    # 3. Signature #786 Electric Acid-Yellow Spoke Accent Texture (matching #786 N24h photos!)
    Image.new("RGB", (128, 128), (228, 246, 20)).save(
        os.path.join(out_dir, "tx_huracan_rim_yellow.webp"), "WEBP", quality=92
    )

    # 4. Machined Anodized Titanium-Gold Centerlock Hex Nut (256x256, replaces hot-pink nut!)
    S = 256
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx = (xx - S * 0.5) / (S * 0.5)
    ny = (yy - S * 0.5) / (S * 0.5)
    rr = np.hypot(nx, ny)
    ang = np.arctan2(ny, nx)
    aniso = 0.5 + 0.5 * np.cos(ang * 2.0 + 0.4)
    nut = np.zeros((S, S, 3), dtype=np.float32)
    # Brushed anodized titanium-champagne gold with dark recessed spline core
    nut[:, :, 0] = 178.0 + 38.0 * aniso
    nut[:, :, 1] = 152.0 + 34.0 * aniso
    nut[:, :, 2] = 92.0 + 24.0 * aniso
    nut[rr < 0.34] = [28.0, 30.0, 36.0]
    # Crisp red safety-clip dot inside centerlock collar
    nut[(rr > 0.22) & (rr < 0.34) & (nx > 0.14)] = [212.0, 32.0, 34.0]
    Image.fromarray(np.clip(nut, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_huracan_centerlock.webp"), "WEBP", quality=92
    )

    # 5. Slotted J-Hook Motorsport Steel Brake Disc + Anodized Bell (512x512)
    S = 512
    yy, xx = np.mgrid[0:S, 0:S].astype(np.float32)
    nx = (xx - S * 0.5) / (S * 0.5)
    ny = (yy - S * 0.5) / (S * 0.5)
    rr = np.hypot(nx, ny)
    ang = np.arctan2(ny, nx)
    aniso = 0.5 + 0.5 * np.cos(ang * 2.0 + 0.6)
    rot = np.zeros((S, S, 3), dtype=np.float32)
    rot[:, :, 0] = 144.0 + 44.0 * aniso + 14.0 * np.sin(rr * 220.0)
    rot[:, :, 1] = 148.0 + 44.0 * aniso + 14.0 * np.sin(rr * 220.0)
    rot[:, :, 2] = 156.0 + 46.0 * aniso + 14.0 * np.sin(rr * 220.0)
    # Dark anodized floating rotor hat + 10 bright silver floating bobbins!
    rot[rr < 0.50] = [36.0, 38.0, 44.0]
    for k in range(10):
        ba = k * (2.0 * math.pi / 10.0)
        db = np.hypot(nx - 0.48 * math.cos(ba), ny - 0.48 * math.sin(ba))
        rot[db < 0.032] = [198.0, 204.0, 214.0]
    # Swept motorsport cooling slots
    slot_a = (ang + rr * 1.15) % (2.0 * math.pi / 12.0)
    in_slot = (rr > 0.56) & (rr < 0.94) & (slot_a < 0.034)
    rot[in_slot] = [20.0, 22.0, 26.0]
    rot[rr > 0.96] = [44.0, 46.0, 52.0]
    Image.fromarray(np.clip(rot, 0, 255).astype(np.uint8), "RGB").save(
        os.path.join(out_dir, "tx_huracan_rotor.webp"), "WEBP", quality=90
    )

    # 6. Also debrand tx_wheel.webp (still used by stationary calipers on Huracan body!):
    # Wipe red 'brembo' lettering & all hot-pink/magenta patches cleanly!
    p_wh = os.path.join(out_dir, "tx_wheel.webp")
    if os.path.isfile(p_wh):
        im = Image.open(p_wh).convert("RGB")
        arr = np.asarray(im, dtype=np.float32)
        # Replace hot pink/magenta (high R & B, low G) with dark titanium-gunmetal
        pink = (arr[:, :, 0] > 115) & (arr[:, :, 2] > 85) & (arr[:, :, 1] < arr[:, :, 0] * 0.72)
        arr[pink] = [74.0, 78.0, 86.0]
        # Replace red 'brembo' text on the silver calipers (high R, low G & B) with clean caliper silver
        red_txt = (arr[:, :, 0] > 130) & (arr[:, :, 1] < 85) & (arr[:, :, 2] < 85)
        arr[red_txt] = [156.0, 158.0, 162.0]
        Image.fromarray(arr.astype(np.uint8), "RGB").save(p_wh, "WEBP", quality=90)


# ---------------------------------------------------------------------------
# BLENDER 5.3 HIGH-PRECISION MESH HELPERS (X = WIDTH/OUTBOARD+, Y/Z = WHEEL PLANE)
# ---------------------------------------------------------------------------

def _revolve_profile_x(name, profile_xr, segs=48, smooth=True, close_loop=False):
    """Revolves a list of (x, r) points around the X axis (outboard +X, wheel plane Y-Z) with clean UV (u=angle, v=arc)."""
    bm = bmesh.new()
    n_p = len(profile_xr)
    # Arc length parameterization for clean non-stretched V coordinate
    arc = [0.0]
    for i in range(1, n_p):
        dx = profile_xr[i][0] - profile_xr[i - 1][0]
        dr = profile_xr[i][1] - profile_xr[i - 1][1]
        arc.append(arc[-1] + math.hypot(dx, dr))
    tot_arc = max(1e-6, arc[-1])
    vs_param = [a / tot_arc for a in arc]

    rings = []
    for i in range(segs):
        th = (2.0 * math.pi * i) / segs
        ct, st = math.cos(th), math.sin(th)
        ring = []
        for x_val, r_val in profile_xr:
            ring.append(bm.verts.new((x_val, r_val * st, r_val * ct)))
        rings.append(ring)

    uv_lay = bm.loops.layers.uv.new("UVMap")
    j_max = n_p if close_loop else (n_p - 1)
    for i in range(segs):
        i2 = (i + 1) % segs
        u0 = i / float(segs)
        u1 = (i + 1) / float(segs)
        for j in range(j_max):
            j2 = (j + 1) % n_p
            v0 = vs_param[j]
            v1 = vs_param[j2] if j2 > j else 1.0
            try:
                f = bm.faces.new((rings[i][j], rings[i2][j], rings[i2][j2], rings[i][j2]))
                f.smooth = smooth
                uvs = ((u0, v0), (u1, v0), (u1, v1), (u0, v1))
                for lp, uv in zip(f.loops, uvs):
                    lp[uv_lay].uv = uv
            except ValueError:
                pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return ob


def _assign_planar_yz_uv(obj, r_max):
    """Assigns clean planar UV mapping centered at (0.5, 0.5) across the Y-Z wheel face."""
    me = obj.data
    if not me.uv_layers:
        me.uv_layers.new(name="UVMap")
    uv_data = me.uv_layers.active.data
    inv = 0.5 / max(1e-5, r_max)
    for poly in me.polygons:
        for li in poly.loop_indices:
            co = me.vertices[me.loops[li].vertex_index].co
            uv_data[li].uv = (0.5 + co.z * inv, 0.5 + co.y * inv)


def _extract_unit_wheel_part(obj, width, diam):
    """Triangulates Blender wheel object (already in OmegaSim axes: +X outboard, +Y up, +Z front)
    and normalizes to OmegaSim unit wheel coords (x/width, y/diam, z/diam) -> (E, I) float32/uint32."""
    deps = bpy.context.evaluated_depsgraph_get()
    eo = obj.evaluated_get(deps)
    me = eo.to_mesh()
    bm = bmesh.new()
    bm.from_mesh(me)
    bmesh.ops.triangulate(bm, faces=bm.faces[:])
    bm.to_mesh(me)
    bm.free()

    uv_lay = me.uv_layers.active.data if me.uv_layers.active else None
    mw = obj.matrix_world
    nrm_m = mw.to_3x3().inverted_safe().transposed()
    inv_w = 1.0 / max(1e-5, width)
    inv_d = 1.0 / max(1e-5, diam)

    # Note: normals in normalized space are transformed by WebGL with (1/w, 1/d, 1/d),
    # so store world-proportional normals directly (matches base._extract_mesh_triangles_app!).
    verts_out = []
    idx_out = []
    v_map = {}

    for poly in me.polygons:
        if len(poly.loop_indices) != 3:
            continue
        tri_i = []
        for li in poly.loop_indices:
            lp = me.loops[li]
            co = mw @ me.vertices[lp.vertex_index].co
            no = (nrm_m @ (lp.normal if poly.use_smooth else poly.normal)).normalized()
            if uv_lay:
                uv = uv_lay[li].uv
                u, v = float(uv.x), 1.0 - float(uv.y)
            else:
                u, v = 0.5, 0.5
            px, py, pz = co.x * inv_w, co.y * inv_d, co.z * inv_d
            key = (round(px, 5), round(py, 5), round(pz, 5), round(no.x, 3), round(no.y, 3), round(no.z, 3), round(u, 4), round(v, 4))
            vi = v_map.get(key)
            if vi is None:
                vi = len(verts_out)
                v_map[key] = vi
                verts_out.append((px, py, pz, float(no.x), float(no.y), float(no.z), u, v))
            tri_i.append(vi)
        idx_out.extend(tri_i)

    eo.to_mesh_clear()
    E = np.asarray(verts_out, dtype=np.float32)
    I = np.asarray(idx_out, dtype=np.uint32)
    return E, I


# ---------------------------------------------------------------------------
# 1. COUNTACH 1989 AAA DEEP-DISH 5-HOLE PHONE-DIAL WHEEL BUILDER
# ---------------------------------------------------------------------------

def _build_countach_axle_wheel(achse, radius, width):
    """Builds multi-part film-reference 1989 Countach O.Z./Campagnolo 5-hole deep-dish wheel in real meters."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    diam = radius * 2.0
    hw = width * 0.5
    r_out = radius
    r_bead = radius * 0.715   # Iconic 1989 Countach O.Z. Ruote deep-dish alloy proportion with muscular sidewall!
    r_lip = r_bead * 1.022
    r_step = r_bead * 0.935
    r_deck = r_bead * 0.855
    is_rear = (achse == "hinten")
    # Deep iconic concave dish on massive 345mm rear wheel, refined stepped dish on 225mm front!
    x_lip_out = hw * 0.91
    x_step = hw * (0.46 if is_rear else 0.62)
    x_face = hw * (0.24 if is_rear else 0.48)

    parts = []  # (name, tex_fn, obj)

    # --- A. Meaty 1989 High-Performance Tire (48 radial segments, smooth curved sidewall + bead rib) ---
    tire_prof = [
        (-hw * 0.84, r_bead * 0.985),
        (-hw * 0.89, r_bead * 1.045),
        (-hw * 0.96, r_bead + (r_out - r_bead) * 0.30),
        (-hw * 1.00, r_bead + (r_out - r_bead) * 0.58),
        (-hw * 0.97, r_bead + (r_out - r_bead) * 0.82),
        (-hw * 0.88, r_out * 0.988),
        (-hw * 0.72, r_out * 0.998),
        (-hw * 0.35, r_out * 1.000),
        (0.0,        r_out * 1.000),
        (hw * 0.35,  r_out * 1.000),
        (hw * 0.72,  r_out * 0.998),
        (hw * 0.88,  r_out * 0.988),
        (hw * 0.97,  r_bead + (r_out - r_bead) * 0.82),
        (hw * 1.00,  r_bead + (r_out - r_bead) * 0.58),
        (hw * 0.96,  r_bead + (r_out - r_bead) * 0.30),
        (hw * 0.89,  r_bead * 1.045),
        (hw * 0.84,  r_bead * 0.985),
    ]
    ob_tire = _revolve_profile_x(f"Tire_Countach_{achse}", tire_prof, segs=48, smooth=True)
    parts.append((f"Tire_Countach_{achse}", "tx_countach_tire.webp", ob_tire))

    # --- B. Stepped Multi-Piece Mirror-Chrome Deep-Dish Barrel (48 segs) ---
    barrel_prof = [
        (-hw * 0.86, r_bead * 0.99),
        (-hw * 0.86, r_bead * 0.91),
        (-hw * 0.55, r_bead * 0.87),
        (x_face - 0.018, r_deck * 0.97),
        (x_face,         r_deck * 0.99),
        (x_step - 0.008, r_step * 0.985),
        (x_step,         r_step * 1.005),
        (x_lip_out - 0.012, r_step * 1.012),
        (x_lip_out - 0.004, r_lip * 0.985),
        (x_lip_out,         r_lip * 1.000),
        (x_lip_out - 0.005, r_lip * 1.010),
        (hw * 0.84,         r_bead * 0.995),
    ]
    ob_barrel = _revolve_profile_x(f"Rim_Countach_Barrel_{achse}", barrel_prof, segs=48, smooth=True)
    parts.append((f"Rim_Countach_Barrel_{achse}", "tx_countach_chrome.webp", ob_barrel))

    # --- C. Sculpted 5-Hole Concave Phone-Dial Alloy Face (TRUE 3D THROUGH-CUT HOLES + BEVELED COLLARS!) ---
    # Build solid cylindrical disc then Boolean-cut 5 true beveled circular openings + recessed center lug pocket!
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r_deck * 1.005, depth=0.026, location=(x_face - 0.004, 0, 0), rotation=(0, math.pi * 0.5, 0))
    ob_face = bpy.context.active_object
    ob_face.name = f"Rim_Countach_Face_{achse}"

    # Gently dish the outer face slightly inward toward the center for authentic Campagnolo/O.Z. concavity
    for v in ob_face.data.vertices:
        rn = math.hypot(v.co.y, v.co.z) / max(1e-5, r_deck)
        if v.co.x > 0:
            v.co.x += 0.009 * (rn ** 1.6) - 0.006

    # Cut the 5 true circular phone-dial openings (24 segs each, clean Boolean DIFFERENCE!)
    r_orbit = r_deck * 0.585
    r_hole = r_deck * 0.272
    cutters = []
    for k in range(5):
        th = k * (2.0 * math.pi / 5.0)
        cy, cz = r_orbit * math.sin(th), r_orbit * math.cos(th)
        bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=r_hole, depth=0.09, location=(x_face - 0.004, cy, cz), rotation=(0, math.pi * 0.5, 0))
        cutters.append(bpy.context.active_object)

    # Center recessed lug bowl cutter (partial depth so back wall stays solid!)
    r_bowl = r_deck * 0.268
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=r_bowl, depth=0.032, location=(x_face + 0.012, 0, 0), rotation=(0, math.pi * 0.5, 0))
    cut_bowl = bpy.context.active_object

    # Join all 5 hole cutters into one clean mesh for single exact Boolean op
    bpy.ops.object.select_all(action="DESELECT")
    for c in cutters:
        c.select_set(True)
    bpy.context.view_layer.objects.active = cutters[0]
    bpy.ops.object.join()
    cut_holes = cutters[0]

    for cname, cob in (("CutHoles", cut_holes), ("CutBowl", cut_bowl)):
        mod = ob_face.modifiers.new(cname, "BOOLEAN")
        mod.operation = "DIFFERENCE"
        mod.solver = "EXACT"
        mod.object = cob
        bpy.context.view_layer.objects.active = ob_face
        bpy.ops.object.modifier_apply(modifier=cname)
        bpy.data.objects.remove(cob, do_unlink=True)

    # Add sculpted beveled 3D inner collars inside each of the 5 phone-dial holes so light catches every opening!
    bm_col = bmesh.new()
    for k in range(5):
        th = k * (2.0 * math.pi / 5.0)
        cy, cz = r_orbit * math.sin(th), r_orbit * math.cos(th)
        c_prof = [
            (x_face - 0.018, r_hole * 0.96),
            (x_face - 0.014, r_hole * 0.98),
            (x_face + 0.004, r_hole * 0.99),
            (x_face + 0.010, r_hole * 1.07),
            (x_face + 0.007, r_hole * 1.13),
        ]
        n_c = len(c_prof)
        c_segs = 24
        rings = []
        for s in range(c_segs):
            a = 2.0 * math.pi * s / c_segs
            ca, sa = math.cos(a), math.sin(a)
            rings.append([bm_col.verts.new((px, cy + pr * sa, cz + pr * ca)) for px, pr in c_prof])
        for s in range(c_segs):
            s2 = (s + 1) % c_segs
            for j in range(n_c - 1):
                try:
                    f = bm_col.faces.new((rings[s][j], rings[s2][j], rings[s2][j + 1], rings[s][j + 1]))
                    f.smooth = True
                except ValueError:
                    pass
    bmesh.ops.recalc_face_normals(bm_col, faces=bm_col.faces)
    me_col = bpy.data.meshes.new(f"Rim_Countach_Collars_{achse}")
    bm_col.to_mesh(me_col)
    bm_col.free()
    ob_col = bpy.data.objects.new(f"Rim_Countach_Collars_{achse}", me_col)
    bpy.context.collection.objects.link(ob_col)

    # Join face + beveled hole collars into single crisp alloy face object
    bpy.ops.object.select_all(action="DESELECT")
    ob_face.select_set(True)
    ob_col.select_set(True)
    bpy.context.view_layer.objects.active = ob_face
    bpy.ops.object.join()
    for p in ob_face.data.polygons:
        p.use_smooth = True
    _assign_planar_yz_uv(ob_face, r_deck)
    parts.append((f"Rim_Countach_Face_{achse}", "tx_countach_rim_face.webp", ob_face))

    # --- D. 24 Perimeter Multi-Piece O.Z. Titanium Bolts + 5 Chrome Lug Nuts ---
    bm_hw = bmesh.new()
    # 24 perimeter bolts around stepped lip
    r_bolt_ring = (r_deck + r_step) * 0.515
    x_bolt = x_step + 0.002
    for k in range(24):
        a = k * (2.0 * math.pi / 24.0)
        by, bz = r_bolt_ring * math.sin(a), r_bolt_ring * math.cos(a)
        mat_b = Matrix.Translation((x_bolt, by, bz)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        bmesh.ops.create_cone(bm_hw, cap_ends=True, cap_tris=False, segments=6, radius1=0.0052, radius2=0.0040, depth=0.0085, matrix=mat_b)
    # 5 chrome hex lug nuts inside the recessed center bowl (offset 36 deg from the 5 phone-dial holes!)
    r_lug = r_deck * 0.185
    for k in range(5):
        a = (k + 0.5) * (2.0 * math.pi / 5.0)
        ly, lz = r_lug * math.sin(a), r_lug * math.cos(a)
        mat_l = Matrix.Translation((x_face - 0.002, ly, lz)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
        bmesh.ops.create_cone(bm_hw, cap_ends=True, cap_tris=False, segments=6, radius1=0.0115, radius2=0.0098, depth=0.014, matrix=mat_l)
    bmesh.ops.recalc_face_normals(bm_hw, faces=bm_hw.faces)
    uv_hw = bm_hw.loops.layers.uv.new("UVMap")
    for f in bm_hw.faces:
        f.smooth = False
        for lp in f.loops:
            lp[uv_hw].uv = (0.5, 0.92)  # Bright gleaming mirror-chrome region (v_img=0.08)!
    me_hw = bpy.data.meshes.new(f"Rim_Countach_Bolts_{achse}")
    bm_hw.to_mesh(me_hw)
    bm_hw.free()
    ob_hw = bpy.data.objects.new(f"Rim_Countach_Bolts_{achse}", me_hw)
    bpy.context.collection.objects.link(ob_hw)
    parts.append((f"Rim_Countach_Bolts_{achse}", "tx_countach_chrome.webp", ob_hw))

    # --- E. Black & Gold Omega Center Cap ---
    r_cap = r_deck * 0.145
    cap_prof = [
        (x_face - 0.006, r_cap * 1.02),
        (x_face + 0.004, r_cap * 0.99),
        (x_face + 0.008, r_cap * 0.88),
        (x_face + 0.009, 0.001),
    ]
    ob_cap = _revolve_profile_x(f"Rim_Countach_Cap_{achse}", cap_prof, segs=32, smooth=True)
    _assign_planar_yz_uv(ob_cap, r_cap * 1.02)
    parts.append((f"Rim_Countach_Cap_{achse}", "tx_countach_cap.webp", ob_cap))

    # --- F. Ventilated Cross-Drilled Steel Brake Rotor + Dark Hub Bell (visible cleanly through 5 holes!) ---
    r_rot = r_deck * 0.84
    x_rot = x_face - 0.042
    rot_prof = [
        (x_rot - 0.022, 0.025),
        (x_rot - 0.022, r_rot * 0.98),
        (x_rot - 0.018, r_rot),
        (x_rot + 0.004, r_rot),
        (x_rot + 0.006, r_rot * 0.97),
        (x_rot + 0.006, r_rot * 0.48),
        (x_rot + 0.022, r_rot * 0.44),
        (x_rot + 0.024, 0.020),
    ]
    ob_rot = _revolve_profile_x(f"Wheel_Countach_Rotor_{achse}", rot_prof, segs=36, smooth=True)
    _assign_planar_yz_uv(ob_rot, r_rot)
    parts.append((f"Wheel_Countach_Rotor_{achse}", "tx_countach_rotor.webp", ob_rot))

    out = []
    for pname, tex_fn, ob in parts:
        E, I = _extract_unit_wheel_part(ob, width, diam)
        out.append((pname, tex_fn, E, I))
    return out


# ---------------------------------------------------------------------------
# 2. HURACAN GT3 (#786) AAA FORGED 5-TWIN-Y-SPOKE CENTERLOCK WHEEL BUILDER
# ---------------------------------------------------------------------------

def _build_huracan_axle_wheel(achse, radius, width):
    """Builds multi-part film-reference #786 Forged 5-Twin-Y-Spoke Centerlock GT3 wheel in real meters."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    diam = radius * 2.0
    hw = width * 0.5
    r_out = radius
    r_bead = radius * 0.725   # Crisp 18-inch GT3 motorsport rim inside ~66cm racing slick!
    r_lip = r_bead * 1.018
    r_in = r_bead * 0.915
    is_rear = (achse == "hinten")
    x_lip_out = hw * 0.90
    x_hub = hw * (0.28 if is_rear else 0.40)

    parts = []

    # --- A. Crisp GT3 Racing Slick Tire (48 segs, trademark-free!) ---
    tire_prof = [
        (-hw * 0.86, r_bead * 0.985),
        (-hw * 0.92, r_bead * 1.045),
        (-hw * 0.99, r_bead + (r_out - r_bead) * 0.36),
        (-hw * 1.00, r_bead + (r_out - r_bead) * 0.72),
        (-hw * 0.93, r_out * 0.985),
        (-hw * 0.78, r_out * 0.998),
        (-hw * 0.36, r_out * 1.000),
        (0.0,        r_out * 1.000),
        (hw * 0.36,  r_out * 1.000),
        (hw * 0.78,  r_out * 0.998),
        (hw * 0.93,  r_out * 0.985),
        (hw * 1.00,  r_bead + (r_out - r_bead) * 0.72),
        (hw * 0.99,  r_bead + (r_out - r_bead) * 0.36),
        (hw * 0.92,  r_bead * 1.045),
        (hw * 0.86,  r_bead * 0.985),
    ]
    ob_tire = _revolve_profile_x(f"Tire_ToreroGT3_{achse}", tire_prof, segs=48, smooth=True)
    parts.append((f"Tire_ToreroGT3_{achse}", "tx_huracan_tire.webp", ob_tire))

    # --- B. Forged Stepped Motorsport Barrel + Outer Rim Lip (48 segs) ---
    barrel_prof = [
        (-hw * 0.88, r_bead * 0.99),
        (-hw * 0.88, r_bead * 0.90),
        (-hw * 0.30, r_bead * 0.88),
        (x_lip_out - 0.040, r_in * 0.97),
        (x_lip_out - 0.016, r_in * 1.005),
        (x_lip_out - 0.005, r_lip * 0.988),
        (x_lip_out,         r_lip * 1.000),
        (x_lip_out - 0.005, r_lip * 1.008),
        (hw * 0.86,         r_bead * 0.995),
    ]
    ob_barrel = _revolve_profile_x(f"Rim_ToreroGT3_Barrel_{achse}", barrel_prof, segs=48, smooth=True)
    parts.append((f"Rim_ToreroGT3_Barrel_{achse}", "tx_huracan_rim_dark.webp", ob_barrel))

    # --- C. 10 Sculpted Concave Forged Twin-Y Spokes (5 Y-Pairs) + Center Hub Collar ---
    # Build dark forged spokes AND 1 signature acid-yellow accented twin-spoke pair (exact #786 photos!)
    bm_sp_dark = bmesh.new()
    bm_sp_yel = bmesh.new()

    def _add_tapered_spoke(bm, r0, r1, a0, a1, x0, x1, w0, w1, t0, t1, steps=6):
        """Adds a sleek beveled concave forged motorsport spoke along radial curve (r0,a0,x0) -> (r1,a1,x1)."""
        # Cross-section: 6-point chamfered I-beam/hex spoke profile so light catches every edge!
        rings = []
        for s in range(steps + 1):
            u = s / float(steps)
            r = r0 + (r1 - r0) * u
            a = a0 + (a1 - a0) * (u ** 1.15)
            # Graceful concave sweep
            x = x0 + (x1 - x0) * (u ** 0.78)
            w = (w0 + (w1 - w0) * u) * 0.5
            t = (t0 + (t1 - t0) * u) * 0.5
            # Tangent unit vector in Y-Z plane
            sy, sz = math.sin(a), math.cos(a)
            ty, tz = sz, -sy
            cy, cz = r * sy, r * sz
            # 6-point beveled cross section: front narrow ridge, front beveled shoulders, rear beveled shoulders, rear spine
            pts = [
                (x + t,        cy - w * 0.58 * ty, cz - w * 0.58 * tz),
                (x + t * 0.55, cy - w * ty,        cz - w * tz),
                (x - t * 0.65, cy - w * 0.78 * ty, cz - w * 0.78 * tz),
                (x - t,        cy + w * 0.78 * ty, cz + w * 0.78 * tz),
                (x + t * 0.55, cy + w * ty,        cz + w * tz),
                (x + t,        cy + w * 0.58 * ty, cz + w * 0.58 * tz),
            ]
            rings.append([bm.verts.new(p) for p in pts])
        for s in range(steps):
            for j in range(6):
                j2 = (j + 1) % 6
                try:
                    f = bm.faces.new((rings[s][j], rings[s + 1][j], rings[s + 1][j2], rings[s][j2]))
                    f.smooth = True
                except ValueError:
                    pass
        try:
            bm.faces.new(rings[0][::-1])
            bm.faces.new(rings[-1])
        except ValueError:
            pass

    r_hub_out = r_bead * 0.34
    r_split = r_bead * 0.50
    r_rim_in = r_in * 1.005
    x_rim_sp = x_lip_out - 0.022
    x_split = x_hub + (x_rim_sp - x_hub) * 0.24

    for k in range(5):
        a_base = k * (2.0 * math.pi / 5.0)
        # 5 Y-stems from hub collar -> split point
        _add_tapered_spoke(bm_sp_dark, r_hub_out * 0.88, r_split, a_base, a_base, x_hub + 0.004, x_split, 0.032, 0.028, 0.024, 0.020, steps=3)
        # Twin diverging Y-branches per pair -> rim barrel
        for side in (-1.0, 1.0):
            a_end = a_base + side * math.radians(17.5)
            a_start = a_base + side * math.radians(3.2)
            _add_tapered_spoke(bm_sp_dark, r_split * 0.94, r_rim_in, a_start, a_end, x_split, x_rim_sp, 0.019, 0.015, 0.021, 0.016, steps=6)
            # Signature #786 acid-yellow racing accent strip sitting cleanly on the front face of spoke pair k==0!
            if k == 0:
                _add_tapered_spoke(bm_sp_yel, r_split * 1.04, r_rim_in * 0.975, a_start + side * math.radians(1.5), a_end, x_split + 0.0115, x_rim_sp + 0.0085, 0.0095, 0.0075, 0.0042, 0.0035, steps=5)

    # Also add thin #786 acid-yellow outer rim-lip flash spanning the accented spoke pair (k==0)!
    a_fl0, a_fl1 = -math.radians(20.0), math.radians(20.0)
    fl_steps = 12
    fl_rings = []
    for s in range(fl_steps + 1):
        a = a_fl0 + (a_fl1 - a_fl0) * (s / float(fl_steps))
        sy, sz = math.sin(a), math.cos(a)
        r_a, r_b = r_in * 0.995, r_lip * 0.985
        xa, xb = x_lip_out - 0.014, x_lip_out - 0.002
        fl_rings.append([
            bm_sp_yel.verts.new((xa, r_a * sy, r_a * sz)),
            bm_sp_yel.verts.new((xb, r_b * sy, r_b * sz)),
            bm_sp_yel.verts.new((xb - 0.005, (r_b - 0.005) * sy, (r_b - 0.005) * sz)),
            bm_sp_yel.verts.new((xa - 0.004, (r_a - 0.004) * sy, (r_a - 0.004) * sz)),
        ])
    for s in range(fl_steps):
        for j in range(4):
            j2 = (j + 1) % 4
            try:
                f = bm_sp_yel.faces.new((fl_rings[s][j], fl_rings[s + 1][j], fl_rings[s + 1][j2], fl_rings[s][j2]))
                f.smooth = True
            except ValueError:
                pass

    # Center forged hub ring connecting all 5 Y-stems
    hub_prof = [
        (x_hub - 0.018, r_hub_out * 0.50),
        (x_hub - 0.018, r_hub_out * 1.02),
        (x_hub + 0.014, r_hub_out * 0.98),
        (x_hub + 0.018, r_hub_out * 0.72),
        (x_hub + 0.006, r_hub_out * 0.56),
    ]
    ob_hub = _revolve_profile_x(f"Rim_ToreroGT3_Hub_{achse}", hub_prof, segs=32, smooth=True)

    for bm_s, nm_s, tx_s in (
        (bm_sp_dark, f"Rim_ToreroGT3_Spokes_{achse}", "tx_huracan_rim_dark.webp"),
        (bm_sp_yel, f"Rim_ToreroGT3_Accent_{achse}", "tx_huracan_rim_yellow.webp"),
    ):
        bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
        uv_s = bm_s.loops.layers.uv.new("UVMap")
        for f in bm_s.faces:
            for lp in f.loops:
                rn = math.hypot(lp.vert.co.y, lp.vert.co.z) / max(1e-5, r_bead)
                lp[uv_s].uv = (0.5, min(0.95, max(0.05, rn)))
        me_s = bpy.data.meshes.new(nm_s)
        bm_s.to_mesh(me_s)
        bm_s.free()
        ob_s = bpy.data.objects.new(nm_s, me_s)
        bpy.context.collection.objects.link(ob_s)
        parts.append((nm_s, tx_s, ob_s))

    # Join hub collar cleanly into barrel or export as Rim part
    parts.append((f"Rim_ToreroGT3_Hub_{achse}", "tx_huracan_rim_dark.webp", ob_hub))

    # --- D. Machined Anodized Gold-Titanium Centerlock Hex Nut (NO PINK!) ---
    r_cl = r_hub_out * 0.54
    bm_cl = bmesh.new()
    # Hex outer body
    mat_hex = Matrix.Translation((x_hub + 0.018, 0.0, 0.0)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
    bmesh.ops.create_cone(bm_cl, cap_ends=True, cap_tris=False, segments=6, radius1=r_cl, radius2=r_cl * 0.90, depth=0.022, matrix=mat_hex)
    # Recessed inner collar ring
    mat_in = Matrix.Translation((x_hub + 0.029, 0.0, 0.0)) @ Matrix.Rotation(math.pi * 0.5, 4, "Y")
    bmesh.ops.create_cone(bm_cl, cap_ends=True, cap_tris=False, segments=16, radius1=r_cl * 0.56, radius2=r_cl * 0.44, depth=0.010, matrix=mat_in)
    bmesh.ops.recalc_face_normals(bm_cl, faces=bm_cl.faces)
    me_cl = bpy.data.meshes.new(f"Rim_ToreroGT3_Centerlock_{achse}")
    bm_cl.to_mesh(me_cl)
    bm_cl.free()
    ob_cl = bpy.data.objects.new(f"Rim_ToreroGT3_Centerlock_{achse}", me_cl)
    bpy.context.collection.objects.link(ob_cl)
    _assign_planar_yz_uv(ob_cl, r_cl)
    parts.append((f"Rim_ToreroGT3_Centerlock_{achse}", "tx_huracan_centerlock.webp", ob_cl))

    # --- E. Slotted J-Hook Motorsport Steel Brake Disc + Anodized Floating Bell ---
    r_rot = r_bead * 0.81
    x_rot = x_hub - 0.044
    rot_prof = [
        (x_rot - 0.026, 0.030),
        (x_rot - 0.026, r_rot * 0.985),
        (x_rot - 0.020, r_rot),
        (x_rot + 0.005, r_rot),
        (x_rot + 0.008, r_rot * 0.975),
        (x_rot + 0.008, r_rot * 0.50),
        (x_rot + 0.028, r_rot * 0.46),
        (x_rot + 0.030, 0.024),
    ]
    ob_rot = _revolve_profile_x(f"Wheel_ToreroGT3_Rotor_{achse}", rot_prof, segs=40, smooth=True)
    _assign_planar_yz_uv(ob_rot, r_rot)
    parts.append((f"Wheel_ToreroGT3_Rotor_{achse}", "tx_huracan_rotor.webp", ob_rot))

    out = []
    for pname, tex_fn, ob in parts:
        E, I = _extract_unit_wheel_part(ob, width, diam)
        out.append((pname, tex_fn, E, I))
    return out


# ---------------------------------------------------------------------------
# SURGICAL WHEEL REPLACEMENT IN auto.bin/json & k16 auto_perf.bin/json
# ---------------------------------------------------------------------------

def _replace_wheels_in_model(car_dir, new_wheels_by_axle, width_overrides=None):
    """Replaces all gruppe=='rad' parts cleanly in BOTH auto.bin/json and k16 auto_perf.bin/json."""
    for is_perf in (False, True):
        jf = os.path.join(car_dir, "auto_perf.json" if is_perf else "auto.json")
        bf = os.path.join(car_dir, "auto_perf.bin" if is_perf else "auto.bin")
        meta, V_old, I_old = bin_kompakt.lesen(jf, bf)

        if width_overrides and "physik" in meta and "reifen" in meta["physik"]:
            for ax, new_w in width_overrides.items():
                if ax in meta["physik"]["reifen"]:
                    meta["physik"]["reifen"][ax]["breite"] = round(float(new_w), 4)

        parts_out = []
        E_list = []
        I_list = []
        v_off = 0
        i_off = 0

        # 1. Preserve ALL non-wheel body parts identically!
        for t in meta["teile"]:
            if t.get("gruppe") == "rad":
                continue
            e0 = int(t.get("ecke0") or 0)
            i0 = int(t["index0"])
            ni = int(t["indizes"])
            idx_local = I_old[i0:i0 + ni].astype(np.int64) + e0
            uniq, inv = np.unique(idx_local, return_inverse=True)
            E_p = V_old[uniq].astype(np.float32)
            assert len(E_p) < 65535, f"Part {t['name']} exceeds uint16 vertex limit ({len(E_p)})"
            I_p = inv.astype(np.uint16)
            nt = dict(t)
            nt["ecke0"] = v_off
            nt["index0"] = i_off
            nt["indizes"] = int(len(I_p))
            parts_out.append(nt)
            E_list.append(E_p)
            I_list.append(I_p)
            v_off += len(E_p)
            i_off += len(I_p)

        # 2. Append brand-new AAA 3D wheel parts!
        w_tris = 0
        for achse in ("vorn", "hinten"):
            for pname, tex_fn, E_w, I_w in new_wheels_by_axle[achse]:
                assert len(E_w) < 65535, f"Wheel part {pname} exceeds uint16 vertex limit ({len(E_w)})"
                nt = {
                    "name": pname,
                    "rolle": "rad",
                    "gruppe": "rad",
                    "achse": achse,
                    "tex": tex_fn,
                    "ecke0": v_off,
                    "index0": i_off,
                    "indizes": int(len(I_w)),
                }
                parts_out.append(nt)
                E_list.append(E_w.astype(np.float32))
                I_list.append(I_w.astype(np.uint16))
                v_off += len(E_w)
                i_off += len(I_w)
                w_tris += len(I_w) // 3

        E_all = np.concatenate(E_list, axis=0)
        I_all = np.concatenate(I_list, axis=0).astype(np.uint16)
        meta["teile"] = parts_out
        meta["ecken"] = int(len(E_all))
        meta["indizes"] = int(len(I_all))

        if is_perf:
            meta_k, raw_k = bin_kompakt.packen(meta, E_all, I_all)
            with open(bf, "wb") as f:
                f.write(raw_k)
            with open(jf, "w", encoding="utf-8", newline="\n") as f:
                json.dump(meta_k, f, ensure_ascii=False, indent=1)
            print(f"  [OK] {os.path.basename(car_dir)} auto_perf.bin (k16): {len(raw_k)/1e6:.2f} MB | wheels={w_tris}t", flush=True)
        else:
            meta_f, raw_f = bin_kompakt.float_bytes(meta, E_all, I_all)
            with open(bf, "wb") as f:
                f.write(raw_f)
            with open(jf, "w", encoding="utf-8", newline="\n") as f:
                json.dump(meta_f, f, ensure_ascii=False, indent=1)
            print(f"  [OK] {os.path.basename(car_dir)} auto.bin: {len(raw_f)/1e6:.2f} MB | wheels={w_tris}t", flush=True)


def main():
    print("=== Building AAA 3D Wheels for BOTH Lamborghinis (v2.1.19) ===", flush=True)

    # 1. Countach 1989 (Torero Cuneo V12 1989)
    cdir = os.path.join(AUTOS, "countach89")
    _gen_countach_textures(cdir)
    meta_c = json.load(open(os.path.join(cdir, "auto.json"), encoding="utf-8"))
    rc = meta_c["physik"]["reifen"]
    w_cnt = {
        "vorn": _build_countach_axle_wheel("vorn", rc["vorn"]["radius"], rc["vorn"]["breite"]),
        "hinten": _build_countach_axle_wheel("hinten", rc["hinten"]["radius"], rc["hinten"]["breite"]),
    }
    _replace_wheels_in_model(cdir, w_cnt)

    # 2. Huracan GT3 (Torero V10 GT3 #786)
    hdir = os.path.join(AUTOS, "huracangt3")
    _gen_huracan_textures(hdir)
    meta_h = json.load(open(os.path.join(hdir, "auto.json"), encoding="utf-8"))
    rh = meta_h["physik"]["reifen"]
    # Authentic GT3 tire widths (315mm front / 335mm rear instead of inflated 390mm Sketchfab hub bleed!)
    w_hur = {
        "vorn": _build_huracan_axle_wheel("vorn", rh["vorn"]["radius"], 0.315),
        "hinten": _build_huracan_axle_wheel("hinten", rh["hinten"]["radius"], 0.335),
    }
    _replace_wheels_in_model(hdir, w_hur, width_overrides={"vorn": 0.315, "hinten": 0.335})

    print("LAMBORGHINI_WHEELS_V2119_DONE", flush=True)


if __name__ == "__main__":
    main()
