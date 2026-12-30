#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""100% Brand-Free 2048x2048 PBR Texture Generators for OmegaSim MX 3-Pack:
  - mx450f  (TerraCross 450F):  rosso (#42), cobalt (#14), lime (#21) + metal + MX rider
  - mx450sx (AlpenCross 450 SX): orange (#18), weiss (#07) + metal + MX rider
  - mx125_2t (KuroCross 125 2T): blau (#27), gelb (#84) + metal + MX rider

ZERO real brand logos anywhere (no Honda/CRF/BACKYARD/MMAH/KTM/READY TO RACE/WP/Monster/
FOX/Dunlop/Akrapovic/Renthal/ProTaper/DID/BRAAAP/Yamaha/YZ/GYTR/Yamalube/KYB/Pro Circuit/
Twin Air/Works Connection/NGK/Bridgestone/tuning forks/Lone Wolf/Metaverse/Cool Motors).
"""
import io
import json
import math
import os
import struct
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

SCRATCH_RAW = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\mx_build\raw"
)
SCRATCH_INSPECT = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\mx_build\inspect"
)


def _font(size, bold=True):
    cands = (
        ("C:/Windows/Fonts/impact.ttf", "C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf")
        if bold
        else ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf")
    )
    for c in cands:
        if os.path.isfile(c):
            try:
                return ImageFont.truetype(c, size)
            except OSError:
                pass
    return ImageFont.load_default()


def _font_sans(size, bold=True):
    cands = (
        ("C:/Windows/Fonts/segoeuib.ttf", "C:/Windows/Fonts/arialbd.ttf")
        if bold
        else ("C:/Windows/Fonts/segoeui.ttf", "C:/Windows/Fonts/arial.ttf")
    )
    for c in cands:
        if os.path.isfile(c):
            try:
                return ImageFont.truetype(c, size)
            except OSError:
                pass
    return ImageFont.load_default()


def save_webp(im, path, quality=91):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path, "WEBP", quality=quality, method=6)


def extract_glb_images(glb_path):
    with open(glb_path, "rb") as f:
        magic, _ver, _length = struct.unpack("<4sII", f.read(12))
        assert magic == b"glTF", f"Invalid GLB: {glb_path}"
        j_len, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(j_len).decode("utf-8"))
        b_len, _ = struct.unpack("<II", f.read(8))
        bin_buf = f.read(b_len)
    bvs = gltf.get("bufferViews", [])
    out = {}
    for idx, img_def in enumerate(gltf.get("images", [])):
        bv_idx = img_def.get("bufferView")
        if bv_idx is None:
            continue
        bv = bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        raw = bin_buf[off : off + bv["byteLength"]]
        out[idx] = Image.open(io.BytesIO(raw)).convert("RGBA")
    return out


def _draw_centered(dr, cx, cy, text, font, fill, outline=None, outline_w=3):
    bb = dr.textbbox((0, 0), text, font=font)
    tw, th = bb[2] - bb[0], bb[3] - bb[1]
    tx = cx - tw // 2 - bb[0]
    ty = cy - th // 2 - bb[1]
    if outline:
        for ox in range(-outline_w, outline_w + 1):
            for oy in range(-outline_w, outline_w + 1):
                if ox * ox + oy * oy <= outline_w * outline_w:
                    dr.text((tx + ox, ty + oy), text, fill=outline, font=font)
    dr.text((tx, ty), text, fill=fill, font=font)


def _paste_rotated_text(dst_im, cx, cy, text, font, fill, outline=None, outline_w=3,
                        angle_deg=0.0, flip_x=False, flip_y=False, box_w=420, box_h=260):
    """Render crisp text into an RGBA buffer, apply optional flips/rotation, and alpha-paste centered at (cx, cy)."""
    tmp = Image.new("RGBA", (box_w, box_h), (0, 0, 0, 0))
    dr = ImageDraw.Draw(tmp)
    _draw_centered(dr, box_w // 2, box_h // 2, text, font, fill=fill, outline=outline, outline_w=outline_w)
    if flip_x:
        tmp = tmp.transpose(Image.Transpose.FLIP_LEFT_RIGHT)
    if flip_y:
        tmp = tmp.transpose(Image.Transpose.FLIP_TOP_BOTTOM)
    if abs(angle_deg) > 0.1:
        tmp = tmp.rotate(angle_deg, resample=Image.Resampling.BICUBIC, expand=True)
    w, h = tmp.size
    dst_im.paste(tmp, (int(round(cx - w / 2.0)), int(round(cy - h / 2.0))), tmp)


def _make_carbon(w, h, base=30, amp=12, pitch=8):
    yy, xx = np.mgrid[0:h, 0:w]
    phase = ((xx // (pitch // 2)) + (yy // (pitch // 2))) % 4
    sub_x = (xx % (pitch // 2)) / float(pitch // 2)
    sub_y = (yy % (pitch // 2)) / float(pitch // 2)
    warp = (phase < 2)
    grad = np.where(warp, np.sin(sub_x * math.pi), np.sin(sub_y * math.pi))
    val = np.clip(base + np.where(warp, amp * (0.4 + 0.6 * grad), -amp * 0.45 + amp * 0.55 * grad), 10, 82)
    return np.stack([val, val + 1.0, val + 2.5], axis=-1).astype(np.uint8)


def _add_plastic_micrograin(im, amp=2.2, seed=42):
    arr = np.asarray(im, dtype=np.float32)
    rng = np.random.default_rng(seed)
    noise = rng.normal(0.0, amp, size=(arr.shape[0], arr.shape[1], 1)).astype(np.float32)
    return Image.fromarray(np.clip(arr + noise, 0, 255).astype(np.uint8), "RGB")


def _recolor_red_channel(im_rgb, target_rgb):
    """Replace vivid red plastic pixels (R > 120, R > G*1.6, R > B*1.6) cleanly with target_rgb preserving shading."""
    arr = np.asarray(im_rgb, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    is_red = (r > 100.0) & (r > g * 1.55 + 15.0) & (r > b * 1.55 + 15.0)
    lum = np.clip(r / 215.0, 0.35, 1.15)
    tr, tg, tb = target_rgb
    out = arr.copy()
    out[:, :, 0] = np.where(is_red, np.clip(tr * lum, 0, 255), r)
    out[:, :, 1] = np.where(is_red, np.clip(tg * lum, 0, 255), g)
    out[:, :, 2] = np.where(is_red, np.clip(tb * lum, 0, 255), b)
    return Image.fromarray(out.astype(np.uint8), "RGB")


def _recolor_blue_channel(im_rgb, target_rgb):
    """Replace vivid blue plastic pixels (B > 95, B > R*1.5, B > G*1.35) cleanly with target_rgb."""
    arr = np.asarray(im_rgb, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    is_blue = (b > 95.0) & (b > r * 1.55 + 15.0) & (b > g * 1.35 + 10.0)
    lum = np.clip(b / 170.0, 0.45, 1.12)
    tr, tg, tb = target_rgb
    out = arr.copy()
    out[:, :, 0] = np.where(is_blue, np.clip(tr * lum, 0, 255), r)
    out[:, :, 1] = np.where(is_blue, np.clip(tg * lum, 0, 255), g)
    out[:, :, 2] = np.where(is_blue, np.clip(tb * lum, 0, 255), b)
    return Image.fromarray(out.astype(np.uint8), "RGB")


def _recolor_orange_channel(im_rgb, target_rgb):
    """Replace vivid orange pixels (R > 160, G in [50..165], B < 65) cleanly with target_rgb."""
    arr = np.asarray(im_rgb, dtype=np.float32)
    r, g, b = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]
    is_ora = (r > 155.0) & (g > 42.0) & (g < 175.0) & (b < 70.0) & ((r - b) > 120.0)
    lum = np.clip(r / 245.0, 0.55, 1.08)
    tr, tg, tb = target_rgb
    out = arr.copy()
    out[:, :, 0] = np.where(is_ora, np.clip(tr * lum, 0, 255), r)
    out[:, :, 1] = np.where(is_ora, np.clip(tg * lum, 0, 255), g)
    out[:, :, 2] = np.where(is_ora, np.clip(tb * lum, 0, 255), b)
    return Image.fromarray(out.astype(np.uint8), "RGB")


# =============================================================================
# 1. MX450F (TERRACROSS 450F) TEXTURES — 3 LIVERIES + METAL ATLAS
# =============================================================================
MX450F_LIVERIES = {
    "rosso": {
        "name": "Factory Rot / Weiß #42",
        "num": "42",
        "primary": (208, 22, 26),
        "accent": (244, 246, 250),
        "dark": (22, 24, 28),
        "plate_bg": (246, 248, 250),
        "plate_fg": (18, 20, 24),
        "spring": (212, 26, 28),
        "forkguard": (210, 22, 26),
    },
    "cobalt": {
        "name": "Cobalt Blau / Weiß #14",
        "num": "14",
        "primary": (20, 74, 198),
        "accent": (244, 246, 250),
        "dark": (18, 22, 30),
        "plate_bg": (246, 248, 250),
        "plate_fg": (16, 22, 36),
        "spring": (26, 92, 224),
        "forkguard": (240, 244, 250),
    },
    "lime": {
        "name": "Racing Grün / Schwarz #21",
        "num": "21",
        "primary": (38, 178, 36),
        "accent": (242, 246, 240),
        "dark": (18, 20, 22),
        "plate_bg": (22, 24, 28),
        "plate_fg": (246, 250, 244),
        "spring": (48, 198, 42),
        "forkguard": (24, 26, 30),
    },
}


def generate_mx450f_paint(lid, out_path):
    """2048x2048 unified MX450F paint atlas (4 x 1024x1024 quadrants):
      TL [0..1024,    0..1024]:    SHROUDS (BACKYARD completely removed + factory 450F racing graphics!)
      TR [1024..2048, 0..1024]:    NUMBERPLATES (MMAH removed + crisp #42/#14/#21 on front & both sides!)
      BL [0..1024,    1024..2048]: FENDERS (recolored clean front + rear fenders)
      BR [1024..2048, 1024..2048]: FORKGUARDS (left half) + SHOCK SPRING (top-right) + BARPAD (bottom-right)
    """
    cfg = MX450F_LIVERIES[lid]
    img_dir = os.path.join(SCRATCH_INSPECT, "mx450f", "images")
    im_fend = Image.open(os.path.join(img_dir, "00_img_00.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    im_nump = Image.open(os.path.join(img_dir, "02_img_02.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    im_shrd = Image.open(os.path.join(img_dir, "04_img_04.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)

    # Recolor vivid red plastic base cleanly for each livery
    im_fend = _recolor_red_channel(im_fend, cfg["primary"])
    im_nump = _recolor_red_channel(im_nump, cfg["primary"])
    im_shrd = _recolor_red_channel(im_shrd, cfg["primary"])

    # --- 1. SHROUDS: Erase 'BACKYARD' vertically on BOTH shrouds and paint crisp neutral racing slash + '450F'! ---
    dr_s = ImageDraw.Draw(im_shrd)
    # Left shroud black bar sits at x=100..186, y=120..576; Right shroud black bar at x=596..682, y=365..820
    dr_s.polygon([(102, 128), (176, 128), (186, 574), (100, 574)], fill=cfg["dark"])
    dr_s.polygon([(598, 368), (682, 368), (674, 814), (596, 814)], fill=cfg["dark"])
    # Crisp factory geometric speed stripes inside the cleaned black bands (100% clean, razor sharp!)
    for x0, y0, y1 in ((108, 152, 548), (604, 392, 788)):
        dr_s.rectangle([x0 + 8, y0, x0 + 22, y1], fill=cfg["primary"])
        dr_s.rectangle([x0 + 28, y0 + 18, x0 + 40, y1 - 18], fill=cfg["accent"])
        dr_s.rectangle([x0 + 46, y0 + 42, x0 + 54, y1 - 42], fill=cfg["primary"])

    # --- 2. NUMBERPLATES: Erase 'MMAH' on front plate & paint crisp race number on Front + Left + Right plates! ---
    dr_n = ImageDraw.Draw(im_nump)
    # Erase 'MMAH' on bottom black bar of front plate (x=550..680, y=905..960)
    dr_n.polygon([(372, 912), (680, 912), (684, 982), (368, 982)], fill=cfg["dark"])
    # Add clean livery accent pinstripe across the black chin strip
    dr_n.rectangle([418, 926, 634, 940], fill=cfg["primary"])
    # If lime livery uses black number plates, tint the white plates to dark carbon-black cleanly
    if lid == "lime":
        arr_n = np.asarray(im_nump, dtype=np.float32)
        is_white = (arr_n[:, :, 0] > 215) & (arr_n[:, :, 1] > 215) & (arr_n[:, :, 2] > 215)
        arr_n[is_white] = np.array(cfg["plate_bg"], dtype=np.float32)
        im_nump = Image.fromarray(arr_n.astype(np.uint8), "RGB")
        dr_n = ImageDraw.Draw(im_nump)

    num_txt = cfg["num"]
    # Front plate (px=[362..712], py=[666..1024]): corr_py_y=+1.0 (bottom of PIL is TOP in 3D!), corr_px_x=+1.0 (+x is viewer RIGHT)
    # -> flip_y=True makes it 100% upright and left-to-right!
    _paste_rotated_text(
        im_nump, 526, 822, num_txt,
        _font(154, bold=True), fill=cfg["plate_fg"], outline=cfg["primary"], outline_w=5,
        flip_y=True, box_w=340, box_h=240,
    )
    # Right side plate (B_R, px=[128..350], py=[240..640]): corr_px_y=+0.95 (+pil_x = UP!), corr_py_z=-1.0 (+pil_y = REAR -> viewer LEFT is REAR, viewer RIGHT is FRONT = -pil_y!)
    # Wait: viewed from Right (-X): Rear (-Z) is LEFT, Front (+Z) is RIGHT!
    # Since +pil_y = -Z (Rear = viewer LEFT) and -pil_y = +Z (Front = viewer RIGHT), going RIGHT on viewer = -pil_y, going UP on viewer = +pil_x!
    # Rotating text +90° CCW sends text-right (+x) -> -y (up in PIL = -pil_y = viewer RIGHT!) and text-up (-y) -> -x (wrong, we want +pil_x = UP!).
    # Wait: if text-right -> -pil_y AND text-up -> +pil_x: check det([0, +1; -1, 0]) = +1 (pure rotation!) -> angle = +90° CCW in standard math, wait in PIL +y is down:
    # Let's verify: in PIL (x right, y down), standard upright text has right=(+1, 0), up=(0, -1).
    # Rotate +90° CCW in PIL (im.rotate(90)): (x, y) -> (y, -x) => right=(+1, 0) becomes (0, -1) = -pil_y! And up=(0, -1) becomes (-1, 0) = -pil_x!
    # Wait: we want up = +pil_x! So rotate -90° (270°) sends right=(+1,0)->(0,+1)=+pil_y, up=(0,-1)->(+1,0)=+pil_x!
    # Check Right side plate: if right = -pil_y and up = +pil_x, that's det((0, -1), (+1, 0)) = +1? No: cross product of right=(0,-1) and down=(-1,0) in PIL is 0*0 - (-1)*(-1) = -1 (mirrored!).
    # Wait let's check both side plates directly in UV space:
    # Left side (B_L, px=[475..705], py=[30..440]): corr_px_y=+0.97 (+pil_x = UP), corr_py_z=+1.0 (+pil_y = FRONT).
    # Viewed from Left (+X): Front (+Z) is LEFT, Rear (-Z) is RIGHT -> viewer RIGHT = -Z = -pil_y! Viewer UP = +Y = +pil_x!
    # Wait: for BOTH B_L and B_R, let's check:
    # In B_L (viewed from +X): right = -Z (-pil_y), up = +Y (+pil_x).
    # Wait: in 2D PIL coords (x right, y down), right=(0,-1), down=(-1,0) -> det = 0*0 - (-1)(-1) = -1 (flipped!).
    # Let's check B_R (viewed from -X): right = +Z (-pil_y since corr_py_z=-1.0!), up = +Y (+pil_x)! ALSO right=(0,-1), up=(+1,0) -> wait: flip_x then rotate +90° sends right=(-1,0)->(0,+1) no, flip_y then rotate +90°:
    # Standard text: right=(+1,0), up=(0,-1).
    # Step 1 flip_y: right=(+1,0), up=(0,+1).
    # Step 2 rotate(+90) [which maps (dx,dy) -> (dy, -dx)]: right=(+1,0) -> (0,-1) = -pil_y! up=(0,+1) -> (+1,0) = +pil_x!!
    # CHECK THAT AGAIN!!
    # PIL rotate(90) rotates counter-clockwise on screen: top moves to left, right moves to top!
    # So (dx=+1, dy=0) [text right] -> (0, -1) [-pil_y]!
    # And with flip_y BEFORE rotate(90), text-up is (0, +1) [bottom of tmp], which moves to (+1, 0) [+pil_x]!!
    # THAT MEANS flip_y=True + angle_deg=90.0 gives right=-pil_y AND up=+pil_x! Let's verify visually on the Cycles audit renders!
    _paste_rotated_text(
        im_nump, 245, 435, num_txt,
        _font(148, bold=True), fill=cfg["plate_fg"], outline=cfg["primary"], outline_w=5,
        angle_deg=90.0, flip_y=True, box_w=320, box_h=240,
    )
    _paste_rotated_text(
        im_nump, 588, 225, num_txt,
        _font(148, bold=True), fill=cfg["plate_fg"], outline=cfg["primary"], outline_w=5,
        angle_deg=90.0, flip_y=True, box_w=320, box_h=240,
    )

    # --- 3. FENDERS: Clean racing stripe on top of front fender (x=0..280) & rear fender (x=280..600) ---
    im_fend = _add_plastic_micrograin(im_fend, amp=1.8, seed=10)

    # --- 4. BR Quadrant [1024..2048, 1024..2048]: Forkguards + Shock Spring + Barpad ---
    br = Image.new("RGB", (1024, 1024), cfg["forkguard"])
    dr_br = ImageDraw.Draw(br)
    # Left half [0..512, 0..1024]: Fork guards with clean racing band
    dr_br.rectangle([0, 0, 512, 1024], fill=cfg["forkguard"])
    dr_br.rectangle([0, 420, 512, 510], fill=cfg["dark"])
    dr_br.rectangle([0, 448, 512, 482], fill=cfg["accent"])
    # Top-right [512..1024, 0..512]: Anodized Rear Shock Coil Spring
    dr_br.rectangle([512, 0, 1024, 512], fill=cfg["spring"])
    # Bottom-right [512..1024, 512..1024]: Brand-free Factory MX Barpad (dark matte + crisp racing stripes)
    dr_br.rectangle([512, 512, 1024, 1024], fill=cfg["dark"])
    dr_br.rectangle([512, 720, 1024, 758], fill=cfg["primary"])
    dr_br.rectangle([512, 766, 1024, 786], fill=cfg["accent"])

    atlas = Image.new("RGB", (2048, 2048), cfg["primary"])
    atlas.paste(_add_plastic_micrograin(im_shrd, 1.8, 11), (0, 0))
    atlas.paste(_add_plastic_micrograin(im_nump, 1.6, 12), (1024, 0))
    atlas.paste(im_fend, (0, 1024))
    atlas.paste(_add_plastic_micrograin(br, 2.0, 13), (1024, 1024))
    save_webp(atlas, out_path, quality=91)
    return atlas


def generate_mx450f_metal(out_path):
    """2048x2048 4x4 PBR mechanical atlas for mx450f (512px per tile)."""
    T = 512
    atlas = Image.new("RGB", (2048, 2048), (28, 30, 34))
    rng = np.random.default_rng(450)
    yy = np.linspace(0.0, 1.0, T)[:, None]
    xx = np.linspace(0.0, 1.0, T)[None, :]

    def paste_arr(c, r, arr):
        atlas.paste(Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB"), (c * T, r * T))

    # (0,0) Brushed Cast Billet Aluminum (Twin-spar frame, swingarm, triple clamps, engine)
    alu = 186 + 10 * np.sin(yy * 64.0)[:, :, None] + rng.normal(0, 4.2, (T, T, 1))
    paste_arr(0, 0, np.concatenate([alu, alu + 3, alu + 6], axis=-1))

    # (1,0) Anodized Gold USD Fork Outer Tubes & Gold Drive Chain
    sh = 0.88 + 0.15 * np.sin(xx * math.pi * 2.0) + 0.03 * np.sin(yy * 40.0)
    paste_arr(1, 0, np.stack([204 * sh, 150 * sh, 42 * sh], axis=-1))

    # (2,0) Mirror Chrome Inner Fork Stanchions
    ch = 216 + 26 * np.sin(xx * math.pi * 2.0)[:, :, None] + rng.normal(0, 2.0, (T, T, 1))
    paste_arr(2, 0, np.concatenate([ch, ch + 3, ch + 7], axis=-1))

    # (3,0) Heat-Tinted Titanium Exhaust Header (golden-bronze with subtle heat-bluing)
    ti = 158 + 12 * np.sin(yy * 70.0)[:, :, None] + rng.normal(0, 3.5, (T, T, 1))
    paste_arr(3, 0, np.concatenate([ti * 1.04, ti * 0.84, ti * 0.56], axis=-1))

    # (0,1) Satin Titanium Muffler Canister
    mf = 122 + 8 * np.sin(yy * 55.0)[:, :, None] + rng.normal(0, 3.5, (T, T, 1))
    paste_arr(0, 1, np.concatenate([mf * 1.03, mf * 0.92, mf * 0.78], axis=-1))

    # (1,1) Radial Brushed Steel Wave Brake Rotor
    rot = Image.new("RGB", (T, T), (184, 190, 198))
    dr_r = ImageDraw.Draw(rot)
    for rr in range(18, 355, 6):
        cv = 198 if (rr // 6) % 2 else 166
        dr_r.ellipse([256 - rr, 256 - rr, 256 + rr, 256 + rr], outline=(cv, cv + 2, cv + 5), width=3)
    atlas.paste(rot, (1 * T, 1 * T))

    # (2,1) Satin Black Anodized MX Rim & Spokes
    rm = 34 + rng.normal(0, 2.8, (T, T, 1))
    paste_arr(2, 1, np.concatenate([rm, rm + 1.5, rm + 3.5], axis=-1))

    # (3,1) Matte Knobby MX Tire Rubber
    tr = 26 + 3.5 * np.sin(yy * 48.0)[:, :, None] + rng.normal(0, 3.5, (T, T, 1))
    paste_arr(3, 1, np.concatenate([tr, tr + 1, tr + 1.5], axis=-1))

    # (0,2) Ribbed Gripper MX Seat (matte charcoal with raised anti-slip ribs!)
    st = np.full((T, T, 3), (26, 27, 30), dtype=np.float32) + rng.normal(0, 3.2, (T, T, 1))
    for y in range(12, T, 28):
        st[y : y + 7, :, :] *= 1.32
        st[y + 7 : y + 11, :, :] *= 0.68
    paste_arr(0, 2, st)

    # (1,2) Matte Black Plastics (airbox, mudguard, bashguard, levers)
    bp = 28 + rng.normal(0, 2.5, (T, T, 1))
    paste_arr(1, 2, np.concatenate([bp, bp + 1, bp + 2], axis=-1))

    # (2,2) Satin Gunmetal Handlebars & Brake Calipers
    gm = 62 + 6 * np.sin(xx * math.pi * 2.0)[:, :, None] + rng.normal(0, 3.0, (T, T, 1))
    paste_arr(2, 2, np.concatenate([gm, gm + 2, gm + 5], axis=-1))

    # (3,2) Carbon Endcap / Lap-Timer Pod Housing (2x2 Twill Carbon!)
    paste_arr(3, 2, _make_carbon(T, T, base=30, amp=13, pitch=8))

    # (0,3) Black Hydraulic Hoses / Cables
    hs = 20 + rng.normal(0, 2.0, (T, T, 1))
    paste_arr(0, 3, np.concatenate([hs, hs + 1, hs + 2], axis=-1))

    # (1,3) Radiator Fin Matrix
    rad = np.full((T, T, 3), (156, 162, 170), dtype=np.float32) + rng.normal(0, 4.0, (T, T, 1))
    rad[::6, :, :] *= 0.58
    rad[:, ::16, :] *= 0.78
    paste_arr(1, 3, rad)

    # (2,3) Dark Engine Magnesium Cover
    mg = np.full((T, T, 3), (96, 98, 102), dtype=np.float32) + rng.normal(0, 3.5, (T, T, 1))
    paste_arr(2, 3, mg)

    # (3,3) Neutral Barpad Matte Black
    pad = np.full((T, T, 3), (24, 26, 30), dtype=np.float32) + rng.normal(0, 2.8, (T, T, 1))
    paste_arr(3, 3, pad)

    save_webp(atlas, out_path, quality=90)
    return atlas


# =============================================================================
# 2. MX450SX (ALPENCROSS 450 SX) TEXTURES — 2 LIVERIES + METAL ATLAS
# =============================================================================
MX450SX_LIVERIES = {
    "orange": {
        "name": "Factory Orange / Schwarz #18",
        "num": "18",
        "plastic_rgb": (244, 96, 12),
        "accent_rgb": (244, 246, 250),
        "stripe2_rgb": (26, 44, 118),
        "plate_bg": (22, 24, 28),
        "plate_fg": (246, 248, 252),
        "plate_border": (244, 96, 12),
    },
    "weiss": {
        "name": "Factory Weiß / Navy #07",
        "num": "07",
        "plastic_rgb": (238, 241, 246),
        "accent_rgb": (244, 96, 12),
        "stripe2_rgb": (20, 36, 86),
        "plate_bg": (20, 36, 86),
        "plate_fg": (248, 250, 252),
        "plate_border": (244, 96, 12),
    },
}


def generate_mx450sx_paint(lid, out_path):
    """2048x2048 unified MX450SX paint atlas:
      TL [0..1024,    0..1024]: Cleaned & 100% de-branded T_Factory (from 09_img_09.png)
      TR [1024..2048, 0..1024]: Recolored T_Orange_Plastics (orange or pearl white)
      Bottom half: clean color backup
    """
    cfg = MX450SX_LIVERIES[lid]
    img_dir = os.path.join(SCRATCH_INSPECT, "mx450sx", "images")
    im_fac = Image.open(os.path.join(img_dir, "09_img_09.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)

    # Recolor orange background of T_Factory for 'weiss' livery!
    if lid == "weiss":
        im_fac = _recolor_orange_channel(im_fac, cfg["plastic_rgb"])
    dr = ImageDraw.Draw(im_fac)

    # 1. Top-left PROTAPER box [0..84, 0..32] -> clean plastic/navy racing badge
    dr.rectangle([0, 0, 88, 36], fill=cfg["stripe2_rgb"])
    dr.rectangle([10, 12, 74, 22], fill=cfg["accent_rgb"])

    # 2. Shroud 'READY TO RACE' upper (x=590..726, y=224..295) & lower (x=590..726, y=710..795) -> clean navy-to-accent racing slash!
    # Paint cleanly over BOTH text spots on the blue-violet triangle!
    dr.polygon([(588, 214), (748, 232), (694, 286), (602, 272)], fill=cfg["stripe2_rgb"])
    dr.polygon([(604, 236), (722, 248), (710, 260), (608, 248)], fill=cfg["accent_rgb"])
    dr.polygon([(588, 712), (748, 730), (694, 786), (602, 768)], fill=cfg["stripe2_rgb"])
    dr.polygon([(604, 734), (722, 748), (710, 760), (608, 746)], fill=cfg["accent_rgb"])
    # Also crisp '450 SX' text on upper shroud (right side) & horizontally mirrored on lower shroud?
    # Note: lower shroud had mirrored 'READY TO RACE' -> keep geometric racing slash so BOTH sides are crisp & non-mirrored!

    # 3. Middle row [y=404..576]: COMPLETELY WIPE Monster Energy, FOX, DUNLOP, D.I.D!
    # 3a. Right side number plate [2..276, 405..572] (SM_KtmSxf_ShroudR_16 B_R)
    dr.rectangle([0, 404, 276, 574], fill=cfg["plate_bg"])
    dr.polygon([(18, 412), (260, 480), (244, 566), (12, 566)], fill=cfg["plate_bg"], outline=cfg["plate_border"], width=5)
    dr.line([(16, 554), (248, 554)], fill=cfg["plate_border"], width=6)
    _draw_centered(dr, 126, 496, cfg["num"], _font(84, bold=True), fill=cfg["plate_fg"], outline=cfg["plate_border"], outline_w=3)

    # 3b. Left side number plate [276..552, 404..574] (SM_KtmSxf_ShroudL_15 B_L)
    dr.rectangle([276, 404, 552, 574], fill=cfg["plate_bg"])
    dr.polygon([(534, 412), (292, 480), (308, 566), (540, 566)], fill=cfg["plate_bg"], outline=cfg["plate_border"], width=5)
    dr.line([(304, 554), (536, 554)], fill=cfg["plate_border"], width=6)
    _draw_centered(dr, 426, 496, cfg["num"], _font(84, bold=True), fill=cfg["plate_fg"], outline=cfg["plate_border"], outline_w=3)

    # 3c. Rear tail top graphic [552..650, 404..562] (SM_KtmSxf_Tail_19)
    dr.rectangle([552, 404, 650, 562], fill=cfg["plate_bg"])
    dr.rectangle([562, 414, 640, 552], fill=cfg["plate_bg"], outline=cfg["plate_border"], width=4)
    dr.rectangle([588, 424, 614, 542], fill=cfg["plate_border"])
    dr.rectangle([596, 424, 606, 542], fill=cfg["accent_rgb"])

    # 3d. Front number plate [650..826, 404..560] (SM_KtmSxf_Mask_11: px=[656..820], py=[412..552], upright & non-mirrored!)
    dr.rectangle([650, 404, 826, 560], fill=cfg["plate_bg"])
    dr.polygon([(676, 414), (800, 414), (816, 456), (784, 548), (692, 548), (660, 456)],
               fill=cfg["plate_bg"], outline=cfg["plate_border"], width=5)
    _draw_centered(dr, 738, 480, cfg["num"], _font(102, bold=True), fill=cfg["plate_fg"], outline=cfg["plate_border"], outline_w=3)

    # 3e. Front fender white box [826..952, 404..496] (was FOX RACING) & yellow box [952..1016, 404..446] (was D.I.D)
    dr.rectangle([826, 404, 952, 496], fill=cfg["plastic_rgb"])
    dr.rectangle([838, 434, 940, 466], fill=cfg["stripe2_rgb"])
    dr.rectangle([852, 444, 926, 456], fill=cfg["accent_rgb"])
    dr.rectangle([952, 404, 1020, 450], fill=cfg["plastic_rgb"])

    # 4. Bottom decal strip [0..1024, 900..1024]: COMPLETELY WIPE Monster, AKRAPOVIC, Renthal, BRAAAP, D.I.D, DUNLOP, PROTAPER!
    # 4a. Fork guard decals [0..162, 916..1000] (was Monster claws)
    dr.rectangle([0, 916, 162, 1002], fill=cfg["plate_bg"])
    for x0 in (14, 94):
        dr.polygon([(x0, 926), (x0 + 54, 926), (x0 + 44, 988), (x0 + 10, 988)], fill=cfg["plate_bg"], outline=cfg["plate_border"], width=3)
        dr.polygon([(x0 + 14, 936), (x0 + 40, 936), (x0 + 34, 978), (x0 + 18, 978)], fill=cfg["plate_border"])

    # 4b. Muffler badge [162..274, 916..996] (was AKRAPOVIC) -> clean dark carbon-titanium racing plate!
    dr.rectangle([162, 916, 274, 996], fill=(42, 45, 50))
    dr.polygon([(176, 938), (260, 962), (254, 978), (170, 954)], fill=cfg["plate_border"])
    dr.polygon([(180, 928), (264, 952), (262, 958), (178, 934)], fill=cfg["accent_rgb"])

    # 4c. Swingarm & chassis decals [274..974, 916..974] (was Renthal, BRAAAP!, D.I.D, DUNLOP, PROTAPER) -> clean factory alloy/dark tech bands!
    dr.rectangle([274, 914, 980, 978], fill=(176, 182, 190))
    for bx0, bx1, col in (
        (280, 392, (28, 30, 36)),
        (398, 496, cfg["plate_border"]),
        (502, 616, (28, 30, 36)),
        (622, 720, cfg["stripe2_rgb"]),
        (726, 784, (36, 40, 46)),
        (790, 884, cfg["plate_border"]),
        (890, 968, (28, 30, 36)),
    ):
        dr.rectangle([bx0, 924, bx1, 964], fill=col)
        dr.rectangle([bx0 + 8, 940, bx1 - 8, 948], fill=cfg["accent_rgb"])

    # Top-Right quadrant: Solid recolored plastic base
    pl_im = Image.new("RGB", (1024, 1024), cfg["plastic_rgb"])
    pl_im = _add_plastic_micrograin(pl_im, amp=2.2, seed=450)

    atlas = Image.new("RGB", (2048, 2048), cfg["plastic_rgb"])
    atlas.paste(_add_plastic_micrograin(im_fac, 1.6, 451), (0, 0))
    atlas.paste(pl_im, (1024, 0))
    atlas.paste(pl_im, (0, 1024))
    atlas.paste(pl_im, (1024, 1024))
    save_webp(atlas, out_path, quality=91)
    return atlas


def generate_mx450sx_metal(out_path):
    """2048x2048 mechanical atlas for mx450sx:
      TL [0..1024, 0..1024]:    T_Polymer (00_img_00.png, already 100% logo-free!)
      TR [1024..2048, 0..1024]: T_Alloy (06_img_06.png, already 100% logo-free!)
      BL [0..1024, 1024..2048]: Twill carbon fiber (cockpit lap pod & details)
      BR [1024..2048, 1024..2048]: Brushed billet aluminum
    """
    img_dir = os.path.join(SCRATCH_INSPECT, "mx450sx", "images")
    im_poly = Image.open(os.path.join(img_dir, "00_img_00.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    im_alloy = Image.open(os.path.join(img_dir, "06_img_06.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)

    atlas = Image.new("RGB", (2048, 2048), (32, 34, 38))
    atlas.paste(im_poly, (0, 0))
    atlas.paste(im_alloy, (1024, 0))
    atlas.paste(Image.fromarray(_make_carbon(1024, 1024, base=28, amp=12, pitch=8), "RGB"), (0, 1024))
    rng = np.random.default_rng(452)
    yy = np.linspace(0, 1, 1024)[:, None]
    alu = 182 + 10 * np.sin(yy * 75.0)[:, :, None] + rng.normal(0, 3.5, (1024, 1024, 1))
    atlas.paste(Image.fromarray(np.clip(np.concatenate([alu, alu + 2, alu + 5], axis=-1), 0, 255).astype(np.uint8), "RGB"), (1024, 1024))
    save_webp(atlas, out_path, quality=90)
    return atlas


# =============================================================================
# 3. MX125_2T (KUROCROSS 125 2T) TEXTURES — 2 LIVERIES + METAL ATLAS
# =============================================================================
MX125_LIVERIES = {
    "blau": {
        "name": "Factory Blau / Weiß #27",
        "num": "27",
        "plastic_rgb": (16, 56, 178),
        "accent_rgb": (244, 248, 252),
        "stripe2_rgb": (20, 24, 32),
        "stripe3_rgb": (48, 172, 248),
        "plate_bg": (246, 248, 252),
        "plate_fg": (18, 22, 30),
        "plate_border": (16, 56, 178),
    },
    "gelb": {
        "name": "Classic Gelb / Schwarz #84",
        "num": "84",
        "plastic_rgb": (236, 192, 18),
        "accent_rgb": (246, 248, 250),
        "stripe2_rgb": (20, 22, 26),
        "stripe3_rgb": (214, 34, 28),
        "plate_bg": (20, 22, 26),
        "plate_fg": (248, 250, 252),
        "plate_border": (236, 192, 18),
    },
}


def generate_mx125_paint(lid, out_path):
    """2048x2048 unified MX125_2T paint atlas:
      TL [0..1024,    0..1024]: Cleaned & 100% de-branded T_Factory (from 00_img_00.png)
      TR [1024..2048, 0..1024]: Cleaned & 100% de-branded T_Blue_Plastics (from 09_img_09.png)
    """
    cfg = MX125_LIVERIES[lid]
    img_dir = os.path.join(SCRATCH_INSPECT, "mx125_2t", "images")
    im_fac = Image.open(os.path.join(img_dir, "00_img_00.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    im_blu = Image.open(os.path.join(img_dir, "09_img_09.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)

    # Recolor vivid blue plastic to primary color (Factory Blue or Classic Yellow!)
    im_fac = _recolor_blue_channel(im_fac, cfg["plastic_rgb"])
    im_blu = _recolor_blue_channel(im_blu, cfg["plastic_rgb"])

    # ---- A. CLEAN T_Factory (1024x1024) ----
    dr_f = ImageDraw.Draw(im_fac)

    # 1. Front Fender Top Graphic [0..672, 0..272] (was MONSTER, YAMAHA, WORKS CONNECTION, Twin Air)
    dr_f.rectangle([0, 0, 672, 272], fill=cfg["plastic_rgb"])
    fend_poly = [(14, 92), (82, 42), (400, 14), (636, 16), (664, 42), (664, 224), (636, 250), (400, 252), (82, 224), (14, 174)]
    dr_f.polygon(fend_poly, fill=cfg["stripe2_rgb"], outline=cfg["accent_rgb"], width=6)
    # Classic MX center speed stripe on front fender
    dr_f.rectangle([80, 104, 628, 162], fill=cfg["plastic_rgb"])
    dr_f.rectangle([80, 92, 628, 100], fill=cfg["accent_rgb"])
    dr_f.rectangle([80, 166, 628, 174], fill=cfg["accent_rgb"])
    if lid == "gelb":
        # Heritage 1970s/80s speedblock checkers along front fender!
        for i in range(10):
            bx = 104 + i * 50
            dr_f.rectangle([bx, 110, bx + 26, 156], fill=cfg["stripe2_rgb"] if i % 2 == 0 else cfg["accent_rgb"])
    else:
        dr_f.rectangle([120, 122, 580, 144], fill=cfg["accent_rgb"])

    # 2. Handlebar Pad [672..1024, 0..370] (was YAMAHA + tuning forks!)
    dr_f.rectangle([672, 0, 1024, 370], fill=cfg["stripe2_rgb"])
    dr_f.rectangle([736, 16, 748, 354], fill=cfg["accent_rgb"])
    dr_f.rectangle([918, 16, 930, 354], fill=cfg["accent_rgb"])
    dr_f.rectangle([758, 144, 908, 226], fill=cfg["plastic_rgb"], outline=cfg["accent_rgb"], width=4)
    _draw_centered(dr_f, 833, 184, "125 2T", _font_sans(38, bold=True), fill=cfg["accent_rgb"] if lid == "blau" else cfg["stripe2_rgb"])

    # 3. Mid-right tuning fork badge [654..760, 372..486] -> clean neutral fuel/cross emblem
    dr_f.rectangle([654, 368, 760, 492], fill=cfg["stripe2_rgb"])
    dr_f.ellipse([668, 388, 746, 466], fill=cfg["plastic_rgb"], outline=cfg["accent_rgb"], width=5)
    _draw_centered(dr_f, 707, 427, cfg["num"], _font_sans(34, bold=True), fill=cfg["accent_rgb"] if lid == "blau" else cfg["stripe2_rgb"])

    # 4. Shroud Graphics Upper (Right shroud: [0..660, 280..640]) & Lower (Left shroud: [0..660, 650..1024])
    # Wipe YZ 125 + YAMAHA + GYTR + YAMALUBE completely!
    dr_f.rectangle([0, 280, 640, 1024], fill=cfg["plastic_rgb"])
    # Draw crisp angular factory 2-stroke shroud graphics on BOTH upper & lower shrouds!
    # Upper shroud (Right side: px increases toward FRONT +Z!)
    dr_f.polygon([(140, 396), (620, 344), (585, 398), (110, 412)], fill=cfg["stripe2_rgb"])
    dr_f.polygon([(125, 412), (590, 398), (570, 418), (118, 426)], fill=cfg["accent_rgb"])
    dr_f.polygon([(290, 498), (566, 446), (506, 544), (298, 546)], fill=cfg["stripe2_rgb"])
    dr_f.polygon([(312, 462), (560, 434), (552, 446), (308, 472)], fill=cfg["stripe3_rgb"])
    if lid == "gelb":
        # Classic Yellow/Black heritage speedblocks on shroud!
        for i in range(6):
            bx = 220 + i * 58
            by = int(386 - i * 8)
            dr_f.rectangle([bx, by, bx + 34, by + 26], fill=cfg["accent_rgb"] if i % 2 else cfg["stripe2_rgb"])
    _draw_centered(dr_f, 434, 498, "125 2T", _font(54, bold=True), fill=cfg["accent_rgb"], outline=cfg["stripe2_rgb"], outline_w=3)

    # Lower shroud (Left side: px increases toward REAR -Z!)
    dr_f.polygon([(40, 728), (510, 772), (540, 796), (56, 774)], fill=cfg["stripe2_rgb"])
    dr_f.polygon([(52, 774), (534, 796), (520, 814), (62, 788)], fill=cfg["accent_rgb"])
    dr_f.polygon([(64, 822), (344, 874), (336, 922), (124, 920)], fill=cfg["stripe2_rgb"])
    dr_f.polygon([(70, 810), (320, 838), (316, 850), (66, 822)], fill=cfg["stripe3_rgb"])
    if lid == "gelb":
        for i in range(6):
            bx = 110 + i * 58
            by = int(748 + i * 8)
            dr_f.rectangle([bx, by, bx + 34, by + 26], fill=cfg["accent_rgb"] if i % 2 else cfg["stripe2_rgb"])
    _draw_centered(dr_f, 206, 874, "125 2T", _font(54, bold=True), fill=cfg["accent_rgb"], outline=cfg["stripe2_rgb"], outline_w=3)

    # ---- B. CLEAN T_Blue_Plastics (1024x1024) ----
    dr_b = ImageDraw.Draw(im_blu)

    # 1. Wipe ALL sponsor stickers at bottom & center (Twin Air, Monster, NGK, FOX RACING, BRAAAP!, BRIDGESTONE)!
    dr_b.rectangle([0, 845, 560, 1024], fill=cfg["plastic_rgb"])
    dr_b.rectangle([422, 520, 564, 846], fill=cfg["plastic_rgb"])
    # Repaint sleek dark fork-guard / mud-flap wedge cleanly without Monster claws [564..1000, 580..1000] -> keep the dark navy silhouette, erase Monster claws at [428..598, 636..748]
    dr_b.rectangle([426, 632, 600, 748], fill=(32, 38, 56))
    dr_b.polygon([(434, 668), (586, 668), (586, 704), (434, 704)], fill=cfg["plastic_rgb"])
    dr_b.rectangle([434, 680, 586, 692], fill=cfg["accent_rgb"])
    # Clean racing stripes where FOX/BRAAAP/BRIDGESTONE sat along bottom edge
    dr_b.rectangle([16, 886, 520, 916], fill=cfg["stripe2_rgb"])
    dr_b.rectangle([16, 922, 520, 938], fill=cfg["accent_rgb"])

    # 2. Front Number Plate [6..424, 504..844] (was MONSTER ENERGY) -> clean factory MX number plate + bold #27 / #84!
    dr_b.rectangle([4, 502, 426, 846], fill=cfg["plastic_rgb"])
    front_poly = [(48, 514), (378, 514), (414, 600), (392, 828), (34, 828), (12, 600)]
    dr_b.polygon(front_poly, fill=cfg["plate_bg"], outline=cfg["plate_border"], width=8)
    dr_b.polygon([(56, 526), (370, 526), (398, 600), (380, 814), (46, 814), (26, 600)],
                 outline=cfg["stripe2_rgb"] if lid == "blau" else cfg["accent_rgb"], width=4)
    _draw_centered(dr_b, 132, 666, cfg["num"], _font(115, bold=True), fill=cfg["plate_fg"], outline=cfg["plate_border"], outline_w=4)

    # 3. Upper-Right Side Number Plate [500..1018, 2..262] (was MONSTER + FOX + BRIDGESTONE)
    dr_b.rectangle([498, 0, 1024, 262], fill=cfg["plastic_rgb"])
    side1 = [(544, 16), (866, 8), (1006, 108), (772, 248), (558, 198)]
    dr_b.polygon(side1, fill=cfg["plate_bg"], outline=cfg["plate_border"], width=8)
    dr_b.rectangle([508, 10, 522, 200], fill=cfg["stripe2_rgb"])
    dr_b.rectangle([526, 10, 538, 200], fill=cfg["accent_rgb"])
    _draw_centered(dr_b, 742, 120, cfg["num"], _font(148, bold=True), fill=cfg["plate_fg"], outline=cfg["plate_border"], outline_w=4)

    # 4. Mid-Right Side Number Plate [500..1018, 262..546] (was MONSTER + FOX + BRIDGESTONE)
    dr_b.rectangle([498, 262, 1024, 546], fill=cfg["plastic_rgb"])
    side2 = [(678, 272), (968, 280), (954, 466), (748, 528), (514, 386)]
    dr_b.polygon(side2, fill=cfg["plate_bg"], outline=cfg["plate_border"], width=8)
    dr_b.rectangle([978, 276, 990, 466], fill=cfg["accent_rgb"])
    dr_b.rectangle([994, 276, 1008, 466], fill=cfg["stripe2_rgb"])
    _draw_centered(dr_b, 774, 396, cfg["num"], _font(148, bold=True), fill=cfg["plate_fg"], outline=cfg["plate_border"], outline_w=4)

    pl_bg = Image.new("RGB", (1024, 1024), cfg["plastic_rgb"])
    atlas = Image.new("RGB", (2048, 2048), cfg["plastic_rgb"])
    atlas.paste(_add_plastic_micrograin(im_fac, 1.6, 125), (0, 0))
    atlas.paste(_add_plastic_micrograin(im_blu, 1.6, 126), (1024, 0))
    atlas.paste(_add_plastic_micrograin(pl_bg, 2.0, 127), (0, 1024))
    atlas.paste(_add_plastic_micrograin(pl_bg, 2.0, 128), (1024, 1024))
    save_webp(atlas, out_path, quality=91)
    return atlas


def generate_mx125_metal(out_path):
    """2048x2048 mechanical atlas for mx125_2t:
      TL [0..1024, 0..1024]:    De-branded T_Polymer (03_img_03.png — Renthal, KYB, PRO CIRCUIT, D.I.D 100% ERASED!
                                Blue seat swatch upgraded to sleek charcoal ribbed gripper seat!)
      TR [1024..2048, 0..1024]: T_Alloy (06_img_06.png — bright blue rim swatch toned to stealth satin gunmetal so BOTH blue & yellow liveries look killer!)
      BL [0..1024, 1024..2048]: Twill carbon fiber (cockpit lap pod)
      BR [1024..2048, 1024..2048]: Brushed billet aluminum
    """
    img_dir = os.path.join(SCRATCH_INSPECT, "mx125_2t", "images")
    im_poly = Image.open(os.path.join(img_dir, "03_img_03.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)
    im_alloy = Image.open(os.path.join(img_dir, "06_img_06.png")).convert("RGB").resize((1024, 1024), Image.Resampling.LANCZOS)

    # 1. Clean T_Polymer:
    #    - Replace bright blue seat swatch [512..1024, 256..512] with dark ribbed charcoal gripper seat!
    dr_p = ImageDraw.Draw(im_poly)
    dr_p.rectangle([512, 256, 1024, 512], fill=(26, 28, 34))
    for y in range(264, 512, 16):
        dr_p.line([(512, y), (1024, y)], fill=(38, 40, 48), width=4)
    #    - COMPLETELY ERASE Renthal, KYB, PRO CIRCUIT, D.I.D in bottom area [0..1024, 685..1024]!
    #      Keep the underlying gold fork-tube swatch (bottom-left) & silver swingarm swatch (bottom-right) clean!
    #      Left fork gold swatch: x=0..300, y=825..1024 -> clean anodized gold!
    dr_p.rectangle([0, 748, 400, 832], fill=(172, 174, 172))      # erase left Renthal
    dr_p.rectangle([0, 832, 310, 1024], fill=(182, 152, 104))     # erase both KYB logos -> clean gold fork swatch!
    dr_p.rectangle([296, 832, 540, 960], fill=(156, 160, 166))    # erase PRO CIRCUIT -> clean cast alloy!
    dr_p.rectangle([490, 688, 930, 980], fill=(172, 174, 172))    # erase right Renthal + both D.I.D logos!
    # Add subtle clean dark graphite technical accent bands (ZERO text/brands!)
    dr_p.rectangle([310, 868, 512, 902], fill=(32, 34, 40))
    dr_p.rectangle([318, 880, 504, 890], fill=(214, 218, 224))
    dr_p.rectangle([552, 804, 704, 832], fill=(34, 36, 42))
    dr_p.rectangle([552, 894, 704, 922], fill=(34, 36, 42))

    # 2. Clean T_Alloy: tone the 2 bright blue rim tiles into dark factory gunmetal-anodized rims
    #    (so both blau & gelb liveries look authentically factory pro!)
    im_alloy = _recolor_blue_channel(im_alloy, (36, 40, 48))

    atlas = Image.new("RGB", (2048, 2048), (32, 34, 38))
    atlas.paste(im_poly, (0, 0))
    atlas.paste(im_alloy, (1024, 0))
    atlas.paste(Image.fromarray(_make_carbon(1024, 1024, base=28, amp=12, pitch=8), "RGB"), (0, 1024))
    rng = np.random.default_rng(129)
    yy = np.linspace(0, 1, 1024)[:, None]
    alu = 184 + 10 * np.sin(yy * 75.0)[:, :, None] + rng.normal(0, 3.5, (1024, 1024, 1))
    atlas.paste(Image.fromarray(np.clip(np.concatenate([alu, alu + 2, alu + 5], axis=-1), 0, 255).astype(np.uint8), "RGB"), (1024, 1024))
    save_webp(atlas, out_path, quality=90)
    return atlas


# =============================================================================
# 4. AUTHENTIC MOTOCROSS RIDER 2048x2048 GEAR ATLAS (PER BIKE TEAM THEME!)
# =============================================================================
# Matches cb400_84.textures.RIDER_UV_TILES EXACTLY + adds BR corner for sculpted 3D MX helmet peak & goggles!
#   [0..1024,    0..1024]:    Wolf3D_Outfit_Top      -> Breathable MX Jersey (ZERO Lone Wolf / Metaverse / Cool Motors!)
#   [1024..2048, 0..1024]:    Wolf3D_Outfit_Bottom   -> Armored MX Pants + Leather Inner Knee Panels + Knee Brace Cuffs
#   [0..1024,    1024..2048]: Wolf3D_Headwear        -> MX Helmet Shell
#   [1024..1536, 1024..1536]: Wolf3D_Outfit_Footwear -> Tall 4-Buckle MX Boots
#   [1536..2048, 1024..1536]: Wolf3D_Body            -> Grip-Palm MX Gloves
#   [1024..1536, 1536..2048]: Wolf3D_Skin            -> Matte Dark Charcoal MX Neck Brace / Balaclava
#   [1536..2048, 1536..2048]: MX Helmet Extra 3D Parts:
#       Top-left [1536..1792, 1536..1792]:  MX Helmet Roost Visor Peak (primary + white racing stripe)
#       Top-right[1792..2048, 1536..1792]:  MX Goggles Mirrored Iridium Lens
#       Bot-left [1536..1792, 1792..2048]:  MX Goggles Frame & Elastic Strap + Chinbar Vent
#       Bot-right[1792..2048, 1792..2048]:  MX Knee Brace Carbon / Boot Buckle Hardware
MX_EXTRA_UV = {
    "peak":    (0.758, 0.133, 0.867, 0.242),
    "lens":    (0.883, 0.133, 0.992, 0.242),
    "strap":   (0.758, 0.008, 0.867, 0.117),
    "brace":   (0.883, 0.008, 0.992, 0.117),
}

RIDER_THEMES = {
    "mx450f": {
        "primary": (44, 48, 56),      # Stealth Factory Graphite/Black/White gear looks awesome on Red, Blue & Green liveries!
        "accent":  (212, 28, 32),     # Subtle red helmet/goggle pro accent
        "secondary": (244, 246, 250),
        "dark": (20, 22, 26),
        "goggle": (245, 138, 28),
        "num": "42",
    },
    "mx450sx": {
        "primary": (34, 40, 54),      # Stealth Factory Navy-Graphite/White gear matches both Orange & White/Navy liveries!
        "accent":  (244, 98, 14),
        "secondary": (244, 246, 250),
        "dark": (18, 22, 32),
        "goggle": (42, 184, 248),
        "num": "18",
    },
    "mx125_2t": {
        "primary": (36, 40, 50),      # Stealth Factory Charcoal/White gear matches both Blue & Classic Yellow liveries!
        "accent":  (238, 194, 24),
        "secondary": (244, 248, 252),
        "dark": (18, 20, 26),
        "goggle": (248, 206, 28),
        "num": "27",
    },
}


def generate_mx_rider_atlas(bike_key, out_path):
    """Build a 2048x2048 brand-free Motocross Pro Rider gear atlas for `bike_key`."""
    th = RIDER_THEMES[bike_key]
    prim, acc, sec, dark, gog, num = th["primary"], th["accent"], th["secondary"], th["dark"], th["goggle"], th["num"]

    rider_glb = os.path.join(SCRATCH_RAW, "rider", "rider.glb")
    imgs = extract_glb_images(rider_glb)
    # 3 = Headwear, 7 = Bottom, 9 = Footwear, 11 = Top
    atlas = Image.new("RGB", (2048, 2048), dark)
    rng = np.random.default_rng(hash(bike_key) & 0xFFFF)

    # --- 1. MX Jersey (`Wolf3D_Outfit_Top`, [0..1024, 0..1024]) ---
    im_top_src = imgs[11].convert("L").resize((1024, 1024), Image.Resampling.LANCZOS)
    shade = np.clip(np.asarray(im_top_src, dtype=np.float32) / 140.0, 0.54, 1.15)
    jer = Image.new("RGB", (1024, 1024), dark)
    dj = ImageDraw.Draw(jer)
    dj.rectangle([0, 0, 1024, 1024], fill=dark)
    # Back torso halves (UV back is upside-down: y=50 waist -> y=490 shoulders)
    dj.rectangle([0, 40, 232, 505], fill=prim)
    dj.rectangle([530, 40, 768, 505], fill=prim)
    # Bold white + thin accent athletic motocross chevrons across upper back & chest
    dj.polygon([(0, 290), (225, 345), (225, 395), (0, 340)], fill=sec)
    dj.polygon([(0, 395), (225, 412), (225, 430), (0, 412)], fill=acc)
    dj.polygon([(768, 290), (538, 345), (538, 395), (768, 340)], fill=sec)
    dj.polygon([(768, 395), (538, 412), (538, 430), (768, 412)], fill=acc)
    dj.rectangle([0, 430, 225, 505], fill=dark)
    dj.rectangle([538, 430, 768, 505], fill=dark)
    # Front chest panel [226..536, 40..512]: clean bold racing bars (no seam-split text!)
    dj.rectangle([226, 40, 536, 512], fill=prim)
    dj.rectangle([226, 175, 536, 235], fill=sec)
    dj.rectangle([226, 240, 536, 258], fill=acc)
    dj.rectangle([226, 264, 536, 315], fill=dark)
    # Sleeves [0..1024, 512..1024]: Athletic MX raglan sleeves with bold white & graphite bands!
    dj.rectangle([0, 512, 1024, 1024], fill=sec)
    dj.rectangle([0, 512, 1024, 650], fill=prim)
    dj.rectangle([0, 650, 1024, 682], fill=dark)
    dj.rectangle([0, 682, 1024, 696], fill=acc)
    dj.rectangle([0, 815, 1024, 855], fill=prim)
    dj.rectangle([0, 855, 1024, 882], fill=dark)
    dj.rectangle([0, 945, 1024, 1024], fill=dark)
    j_arr = np.asarray(jer, dtype=np.float32) * (0.74 + 0.30 * shade[:, :, None])
    j_arr[::6, ::6, :] *= 0.91
    im_top = Image.fromarray(np.clip(j_arr, 0, 255).astype(np.uint8), "RGB")
    dr_t = ImageDraw.Draw(im_top)
    dr_t.rounded_rectangle([310, 725, 438, 805], radius=12, fill=dark, outline=sec, width=4)
    _draw_centered(dr_t, 374, 765, num, _font(44, bold=True), fill=sec)
    dr_t.rounded_rectangle([602, 725, 730, 805], radius=12, fill=dark, outline=sec, width=4)
    _draw_centered(dr_t, 666, 765, num, _font(44, bold=True), fill=sec)
    atlas.paste(im_top, (0, 0))

    # --- 2. MX Pants + Knee Brace Pads (`Wolf3D_Outfit_Bottom`, [1024..2048, 0..1024]) ---
    im_bot_src = imgs[7].convert("L").resize((1024, 1024), Image.Resampling.LANCZOS)
    b_sh = np.clip(np.asarray(im_bot_src, dtype=np.float32) / 115.0, 0.45, 1.18)
    pants = Image.new("RGB", (1024, 1024), dark)
    dp = ImageDraw.Draw(pants)
    dp.rectangle([280, 140, 500, 560], fill=prim)
    dp.rectangle([760, 140, 980, 560], fill=prim)
    dp.rectangle([380, 140, 428, 560], fill=sec)
    dp.rectangle([850, 140, 898, 560], fill=sec)
    dp.rounded_rectangle([40, 730, 220, 900], radius=20, fill=(38, 40, 46), outline=sec, width=5)
    dp.rounded_rectangle([460, 620, 660, 840], radius=24, fill=(44, 46, 52), outline=sec, width=5)
    p_arr = np.asarray(pants, dtype=np.float32) * (0.68 + 0.36 * b_sh[:, :, None]) + rng.normal(0, 2.5, (1024, 1024, 1))
    atlas.paste(Image.fromarray(np.clip(p_arr, 0, 255).astype(np.uint8), "RGB"), (1024, 0))

    # --- 3. MX Helmet Shell (`Wolf3D_Headwear`, [0..1024, 1024..2048]) ---
    im_hd = Image.new("RGB", (1024, 1024), dark)
    dh = ImageDraw.Draw(im_hd)
    dh.polygon([(0, 0), (1024, 0), (1024, 240), (0, 340)], fill=sec)
    dh.polygon([(0, 340), (1024, 240), (1024, 290), (0, 390)], fill=acc)
    dh.polygon([(0, 530), (1024, 440), (1024, 505), (0, 595)], fill=sec)
    dh.polygon([(0, 595), (1024, 505), (1024, 660), (0, 700)], fill=dark)
    dh.rectangle([40, 700, 340, 1020], fill=(14, 16, 20))
    atlas.paste(_add_plastic_micrograin(im_hd, 1.4, 200), (0, 1024))

    # --- 4. Tall 4-Buckle MX Boots (`Wolf3D_Outfit_Footwear`, [1024..1536, 1024..1536]) ---
    boot = Image.new("RGB", (512, 512), sec)
    db = ImageDraw.Draw(boot)
    db.rectangle([0, 340, 512, 512], fill=(22, 24, 28))
    db.rectangle([0, 0, 512, 52], fill=dark)
    db.rectangle([0, 52, 512, 78], fill=prim)
    for by in (106, 166, 226, 286):
        db.rectangle([0, by, 512, by + 26], fill=dark)
        db.rounded_rectangle([180, by - 4, 310, by + 30], radius=6, fill=(196, 202, 210), outline=(44, 48, 56), width=3)
    b_arr = np.asarray(boot, dtype=np.float32) + rng.normal(0, 3.0, (512, 512, 1))
    atlas.paste(Image.fromarray(np.clip(b_arr, 0, 255).astype(np.uint8), "RGB"), (1024, 1024))

    # --- 5. Grip-Palm MX Gloves (`Wolf3D_Body`, [1536..2048, 1024..1536]) ---
    glv = Image.new("RGB", (512, 512), dark)
    g_arr = np.asarray(glv, dtype=np.float32) + rng.normal(0, 3.5, (512, 512, 1))
    g_arr[5::9, 5::9] *= 0.72
    glv = Image.fromarray(np.clip(g_arr, 0, 255).astype(np.uint8), "RGB")
    dg = ImageDraw.Draw(glv)
    dg.rounded_rectangle([230, 228, 376, 294], radius=14, fill=prim, outline=sec, width=5)
    dg.rounded_rectangle([386, 216, 478, 282], radius=12, fill=prim, outline=sec, width=4)
    dg.line([(170, 440), (510, 440)], fill=sec, width=7)
    dg.line([(170, 454), (510, 454)], fill=acc, width=8)
    atlas.paste(glv, (1536, 1024))

    # --- 6. MX Neck Brace / Balaclava (`Wolf3D_Skin`, [1024..1536, 1536..2048]) ---
    bal = Image.new("RGB", (512, 512), (24, 26, 30))
    dbl = ImageDraw.Draw(bal)
    for y in range(0, 512, 8):
        v = 22 + (5 if (y // 8) % 2 else 0)
        dbl.line([(0, y), (512, y)], fill=(v, v + 1, v + 2), width=3)
    atlas.paste(bal, (1024, 1536))

    # --- 7. Sculpted 3D MX Helmet Peak, Iridium Goggles, Strap & Knee Brace/Chinbar Tiles ---
    pk = Image.new("RGB", (256, 256), dark)
    dpk = ImageDraw.Draw(pk)
    dpk.rectangle([94, 0, 162, 256], fill=sec)
    dpk.rectangle([82, 0, 92, 256], fill=acc)
    dpk.rectangle([164, 0, 174, 256], fill=acc)
    atlas.paste(pk, (1536, 1536))

    ln = Image.new("RGB", (256, 256), gog)
    dln = ImageDraw.Draw(ln)
    for y in range(256):
        t = y / 255.0
        sh = 0.55 + 0.55 * math.exp(-((t - 0.32) / 0.22) ** 2)
        c = tuple(min(255, int(v * sh + (40 if t < 0.35 else 0))) for v in gog)
        dln.line([(0, y), (255, y)], fill=c)
    atlas.paste(ln, (1792, 1536))

    stp = Image.new("RGB", (256, 256), dark)
    dstp = ImageDraw.Draw(stp)
    dstp.rectangle([0, 96, 256, 160], fill=sec)
    dstp.rectangle([0, 118, 256, 138], fill=acc)
    atlas.paste(stp, (1536, 1792))

    # Matte carbon chinbar + knee-brace hardware tile (dark sleek carbon weave with subtle vent slots!)
    cb_im = Image.fromarray(_make_carbon(256, 256, base=28, amp=11, pitch=8), "RGB")
    dcb = ImageDraw.Draw(cb_im)
    for vy in range(96, 164, 14):
        dcb.rectangle([96, vy, 160, vy + 5], fill=(12, 14, 16))
    atlas.paste(cb_im, (1792, 1792))

    save_webp(atlas, out_path, quality=89)
    return atlas
