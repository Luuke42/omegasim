"""Texture all circuit scenery buildings (Zolder, Sachsenring, Meppen, Nordschleife) with shared compact
WebP architectural textures (img/tex/b_*.webp + beton.webp) and beautify Circuit Zolder with iconic
trackside landmarks (Start/Finish gantry, Main Grandstand, glazed pedestrian bridges, marshal posts).

Reads existing img/strecken/<name>/szene.{json,bin} (no Overpass download needed), preserves all custom
palette accent faces on palette.png (tex 0), projects world-scale upright architectural UVs on walls/roofs,
and writes clean multi-texture v2 szene.{json,bin} with both 'q' and 'p' LOD tiers.
"""
import json, math, os, sys
import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))
sys.path.insert(0, HERE)
from echt_lib import gel_aus_strecke, gel_wert

SC = 1.845   # ~1.845 map units per real meter across all real 1:1 circuits

SHARED_TEX = [
    {"datei": "palette.png",           "wdh": False},  # 0: original palette accents (cooling tower, flags, blue bridge, trims)
    {"datei": "img/tex/b_fassade.webp", "wdh": True},  # 1: modern European paddock / race building facade
    {"datei": "img/tex/b_ziegel.webp",  "wdh": True},  # 2: Belgian/German brick masonry with windows
    {"datei": "img/tex/beton.webp",     "wdh": True},  # 3: architectural precast concrete
    {"datei": "img/tex/b_dach.webp",    "wdh": True},  # 4: dark standing-seam metal roof / industrial cladding
    {"datei": "img/tex/b_dachrot.webp", "wdh": True},  # 5: European terracotta clay roof tiles
    {"datei": "img/tex/b_glas.webp",    "wdh": True},  # 6: reflective steel-blue glass curtain wall (VIP tower / bridges)
    {"datei": "img/tex/b_tribuene.webp","wdh": True},  # 7: tiered motorsport grandstand seating rows
    {"datei": "img/tex/b_pit.webp",     "wdh": True},  # 8: pitlane garage bays + upper VIP lounge windows
]

TEX_PAL, TEX_FASSADE, TEX_ZIEGEL, TEX_BETON, TEX_DACH, TEX_DACHROT, TEX_GLAS, TEX_TRIB, TEX_PIT = range(9)

# Repeat scale (width_m, height_m) in real meters per 1.0 UV tile
TEX_SCALE = {
    TEX_FASSADE: (14.0, 10.5),
    TEX_ZIEGEL:  (9.0,   6.5),
    TEX_BETON:   (8.0,   8.0),
    TEX_DACH:    (7.0,   7.0),
    TEX_DACHROT: (5.5,   5.5),
    TEX_GLAS:    (10.0, 12.0),
    TEX_TRIB:    (12.0,  9.0),
    TEX_PIT:     (18.0, 11.0),
}

# Per-circuit palette slot -> (wall_tex, roof_tex) mapping. None = keep original palette.png (tex 0).
PAL_MAP = {
    "zolder": {
        0: (TEX_FASSADE, TEX_DACH),     # WAND
        1: (TEX_ZIEGEL,  TEX_DACHROT),  # ZIEGEL
        2: (TEX_BETON,   TEX_BETON),    # BETON
        3: (TEX_DACH,    TEX_DACH),     # DACH
        4: (TEX_DACHROT, TEX_DACHROT),  # DACHROT
        5: (TEX_TRIB,    TEX_TRIB),     # TRIB
        6: (TEX_DACH,    TEX_DACH),     # PLANKE/STAHL
        7: (TEX_BETON,   TEX_BETON),    # ZAUN/WALL
        8: (TEX_GLAS,    TEX_DACH),     # GLAS (VIP Tower)
        9: (TEX_BETON,   TEX_BETON),    # WEISS
    },
    "sachsenring": {
        0: (TEX_FASSADE, TEX_DACH),     # WAND
        1: (TEX_ZIEGEL,  TEX_DACHROT),  # ZIEGEL
        2: (TEX_BETON,   TEX_BETON),    # BETON
        3: (TEX_DACH,    TEX_DACH),     # DACH
        4: (TEX_DACHROT, TEX_DACHROT),  # DACHROT
        5: (TEX_TRIB,    TEX_TRIB),     # TRIB
        6: (TEX_DACH,    TEX_DACH),     # STAHL_HELL
        7: (TEX_DACH,    TEX_DACH),     # STAHL_DUNKEL
        8: (TEX_GLAS,    TEX_DACH),     # GLAS
        11: (TEX_BETON,  TEX_BETON),    # PFEILER
        12: (TEX_FASSADE, TEX_DACH),    # SAND
        13: (TEX_DACH,   TEX_DACH),     # SCHIEFER
        # 9 WEISS, 10 BRUECKE (blue), 14 AKZENT_ROT, 15 AKZENT_GELB stay crisp on palette.png!
    },
    "meppen": {
        0: (TEX_FASSADE, TEX_DACH),     # WAND
        1: (TEX_ZIEGEL,  TEX_DACHROT),  # ZIEGEL
        2: (TEX_BETON,   TEX_BETON),    # BETON
        3: (TEX_DACH,    TEX_DACH),     # DACH
        4: (TEX_DACHROT, TEX_DACHROT),  # DACHROT
        6: (TEX_DACH,    TEX_DACH),     # STAHL_HELL
        7: (TEX_DACH,    TEX_DACH),     # STAHL_DUNKEL
        8: (TEX_GLAS,    TEX_DACH),     # GLAS
        12: (TEX_FASSADE, TEX_DACH),    # SAND
        13: (TEX_DACH,   TEX_DACH),     # SCHIEFER
        # 5 KUEHL_BLAU, 9 WEISS, 10 KUEHL_OCKER, 11 KUEHL_GRUEN, 14 KUEHL_INNEN, 15 KUEHL_SAND stay vibrant on palette.png!
    },
    "nordschleife": {
        0: (TEX_FASSADE, TEX_DACH),     # WAND
        1: (TEX_ZIEGEL,  TEX_DACHROT),  # ZIEGEL
        2: (TEX_BETON,   TEX_BETON),    # BETON
        3: (TEX_DACH,    TEX_DACH),     # DACH
        4: (TEX_DACHROT, TEX_DACHROT),  # DACHROT
        6: (TEX_DACH,    TEX_DACH),     # STAHL_HELL
        7: (TEX_DACH,    TEX_DACH),     # STAHL_DUNKEL
        8: (TEX_GLAS,    TEX_DACH),     # GLAS
        11: (TEX_DACH,   TEX_DACH),     # SCHIEFER
        12: (TEX_BETON,  TEX_BETON),    # SAND (Burg Nuerburg stone)
        # 5 ROT, 9 WEISS, 10 BLAU, 13 HOLZ, 14 GELB, 15 GRAU_DUNKEL stay crisp on palette.png!
    },
}


def project_uv(v0, v1, v2, tex_id, y_base_m=None, y_top_m=None):
    """Project real-world upright architectural UVs (u, v) for one triangle."""
    pts = [v0, v1, v2]
    nx = (v0[3] + v1[3] + v2[3]) / 3.0
    ny = (v0[4] + v1[4] + v2[4]) / 3.0
    nz = (v0[5] + v1[5] + v2[5]) / 3.0
    rw, rh = TEX_SCALE.get(tex_id, (8.0, 8.0))
    scale_m = 100.0 / SC
    out = []
    if abs(ny) < 0.45:
        # Vertical wall: horizontal coordinate along wall tangent, vertical coordinate upward (image top = v 0!)
        hl = math.hypot(nx, nz)
        if hl > 1e-6:
            tx, tz = -nz / hl, nx / hl
        else:
            tx, tz = 1.0, 0.0
        ys = [p[1] * scale_m for p in pts]
        yb = y_base_m if y_base_m is not None else min(ys)
        yt = y_top_m if y_top_m is not None else max(ys)
        h_span = max(yt - yb, 1.0)
        for p in pts:
            xm, ym, zm = p[0] * scale_m, p[1] * scale_m, p[2] * scale_m
            u = (xm * tx + zm * tz) / rw
            if tex_id == TEX_PIT:
                # Fit 1 full pit facade vertically (garage doors at bottom v=1, VIP windows at top v=0)
                t_norm = max(0.0, min(1.0, (ym - yb) / min(max(h_span, 6.5), 14.0)))
                v = 1.0 - t_norm
            else:
                # Upright repeating floors: bottom y=yb -> v=0, going upward -> decreasing v (GL_REPEAT wraps cleanly)
                v = -(ym - yb) / rh
            out.append((u, v))
    else:
        # Horizontal or sloped roof: world-planar (x, z) projection
        for p in pts:
            xm, ym, zm = p[0] * scale_m, p[1] * scale_m, p[2] * scale_m
            if abs(ny) < 0.92:
                # Sloped gable roof: align u along ridge, v down-slope so roof tiles run cleanly downward!
                hl = math.hypot(nx, nz)
                rx, rz = -nz / hl, nx / hl
                u = (xm * rx + zm * rz) / rw
                v = -(ym) / (rh * 0.72)
            else:
                u = xm / rw
                v = zm / rh
            out.append((u, v))
    return out


class MeshBuilder:
    """Builds grouped triangles per texture index (tex_id -> list of (v0, v1, v2) tuples of 8 floats)."""
    def __init__(self):
        self.buckets = {}

    def add_tri(self, tex_id, v0, v1, v2):
        self.buckets.setdefault(tex_id, []).append((v0, v1, v2))

    def add_quad_world(self, tex_id, a, b, c, d, nrm, u_scale=None, v_scale=None, uv_fixed=None):
        """Add a quad in raw map units (automatically divided by 100.0) with upright architectural UVs."""
        pts = [a, b, c, d]
        if uv_fixed is not None:
            uvs = uv_fixed
        elif tex_id == TEX_PAL:
            uvs = [(0.5, 0.5)] * 4
        else:
            rw, rh = TEX_SCALE.get(tex_id, (8.0, 8.0))
            if u_scale: rw = u_scale
            if v_scale: rh = v_scale
            ab = math.hypot(b[0] - a[0], b[2] - a[2]) / SC
            ad = math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]) / SC
            u1 = ab / rw
            v1 = 1.0 if tex_id == TEX_PIT else (ad / rh)
            # a=bottom-left, b=bottom-right, c=top-right, d=top-left -> top gets v=0, bottom gets v=v1
            uvs = [(0.0, v1), (u1, v1), (u1, 0.0), (0.0, 0.0)]
        verts = [
            (p[0] / 100.0, p[1] / 100.0, p[2] / 100.0, nrm[0], nrm[1], nrm[2], uvs[k][0], uvs[k][1])
            for k, p in enumerate(pts)
        ]
        self.add_tri(tex_id, verts[0], verts[1], verts[2])
        self.add_tri(tex_id, verts[0], verts[2], verts[3])

    def add_box_pal(self, cx, y0, cz, ex, ez, w, h, d, pal_slot, zellen=16):
        """Axis-aligned box oriented along unit forward (ex, ez) with palette color."""
        nx, nz = -ez, ex
        hw, hd = w * 0.5, d * 0.5
        def pt(s, q, y):
            return (cx + ex * s + nx * q, y, cz + ez * s + nz * q)
        p00, p10 = pt(-hd, -hw, y0), pt(-hd, hw, y0)
        p11, p01 = pt(hd, hw, y0), pt(hd, -hw, y0)
        q00, q10 = pt(-hd, -hw, y0 + h), pt(-hd, hw, y0 + h)
        q11, q01 = pt(hd, hw, y0 + h), pt(hd, -hw, y0 + h)
        u_p = (pal_slot + 0.5) / zellen
        uvf = [(u_p, 0.5)] * 4
        self.add_quad_world(TEX_PAL, p00, p10, q10, q00, (-ex, 0, -ez), uv_fixed=uvf)
        self.add_quad_world(TEX_PAL, p11, p01, q01, q11, (ex, 0, ez), uv_fixed=uvf)
        self.add_quad_world(TEX_PAL, p01, p00, q00, q01, (-nx, 0, -nz), uv_fixed=uvf)
        self.add_quad_world(TEX_PAL, p10, p11, q11, q10, (nx, 0, nz), uv_fixed=uvf)
        self.add_quad_world(TEX_PAL, q00, q10, q11, q01, (0, 1, 0), uv_fixed=uvf)

    def add_box_tex(self, cx, y0, cz, ex, ez, w, h, d, tex_wall, tex_roof=TEX_DACH):
        """Oriented textured box (width w along right normal, depth d along forward, height h)."""
        nx, nz = -ez, ex
        hw, hd = w * 0.5, d * 0.5
        def pt(s, q, y):
            return (cx + ex * s + nx * q, y, cz + ez * s + nz * q)
        p00, p10 = pt(-hd, -hw, y0), pt(-hd, hw, y0)
        p11, p01 = pt(hd, hw, y0), pt(hd, -hw, y0)
        q00, q10 = pt(-hd, -hw, y0 + h), pt(-hd, hw, y0 + h)
        q11, q01 = pt(hd, hw, y0 + h), pt(hd, -hw, y0 + h)
        self.add_quad_world(tex_wall, p00, p10, q10, q00, (-ex, 0, -ez))
        self.add_quad_world(tex_wall, p11, p01, q01, q11, (ex, 0, ez))
        self.add_quad_world(tex_wall, p01, p00, q00, q01, (-nx, 0, -nz))
        self.add_quad_world(tex_wall, p10, p11, q11, q10, (nx, 0, nz))
        self.add_quad_world(tex_roof, q00, q10, q11, q01, (0, 1, 0))


def add_zolder_landmarks(builders, zj_path):
    """Beautify Circuit Zolder with grounded Start/Finish gantry, Main Grandstand, glazed pedestrian bridges,
    pit roof canopy and marshal posts (100% sponsor-free, verified clear of track & pitlane)."""
    zj = json.load(open(zj_path, encoding="utf-8"))
    pts = np.array([p[:2] for p in zj["pts"]], dtype=float)
    bucht = np.array(zj.get("buchtPkt", [0.0] * len(pts)), dtype=float)
    halb = float(zj.get("halb", 11.07))
    n = len(pts)
    GEL = gel_aus_strecke(zj_path)
    kd = cKDTree(pts)

    def boden(x, z):
        return float(gel_wert(GEL, np.array([x]), np.array([z]))[0])

    def frame_at(idx):
        i0 = (idx - 2) % n
        i1 = (idx + 2) % n
        tx, tz = pts[i1, 0] - pts[i0, 0], pts[i1, 1] - pts[i0, 1]
        tl = math.hypot(tx, tz) or 1.0
        tx, tz = tx / tl, tz / tl
        rx, rz = -tz, tx  # right side looking forward
        return pts[idx, 0], pts[idx, 1], tx, tz, rx, rz

    def clear_of_track(cx, cz, margin_extra=3.0):
        d, j = kd.query([cx, cz])
        return d >= halb + bucht[j] + margin_extra

    # 1) Start/Finish Lights Gantry right at pts[0] (in both 'q' and 'p')
    sx, sz, tx, tz, rx, rz = frame_at(0)
    span_l = halb + 4.5
    span_r = halb + max(float(bucht[0]), 6.0) + 4.5
    lx, lz = sx - rx * span_l, sz - rz * span_l
    rxp, rzp = sx + rx * span_r, sz + rz * span_r
    y_road = max(boden(sx, sz), float(zj["pts"][0][3]) if len(zj["pts"][0]) > 3 else boden(sx, sz))
    y_cl = y_road + 6.6 * SC
    y_bl = min(boden(lx, lz), y_road) - 1.2 * SC
    y_br = min(boden(rxp, rzp), y_road) - 1.2 * SC
    for st in ("q", "p"):
        B = builders[st]
        # Left & right concrete/steel support towers
        B.add_box_tex(lx, y_bl, lz, tx, tz, 1.4 * SC, (y_cl + 2.4 * SC) - y_bl, 1.6 * SC, TEX_BETON, TEX_DACH)
        B.add_box_tex(rxp, y_br, rzp, tx, tz, 1.4 * SC, (y_cl + 2.4 * SC) - y_br, 1.6 * SC, TEX_BETON, TEX_DACH)
        # Overhead gantry beam (dark steel + full-span clean navy timing fascia & dark light-visor bar, all endpoints clear of road)
        gx, gz = (lx + rxp) * 0.5, (lz + rzp) * 0.5
        span_tot = span_l + span_r + 1.4 * SC
        B.add_box_tex(gx, y_cl, gz, tx, tz, span_tot, 2.0 * SC, 1.2 * SC, TEX_DACH, TEX_DACH)
        B.add_box_pal(gx - tx * 0.65 * SC, y_cl + 0.15 * SC, gz - tz * 0.65 * SC, tx, tz, span_tot, 1.55 * SC, 0.25 * SC, 5, 16)
        B.add_box_pal(gx - tx * 0.55 * SC, y_cl - 0.55 * SC, gz - tz * 0.55 * SC, tx, tz, span_tot, 0.55 * SC, 0.30 * SC, 3, 16)

    # 2) Covered Main Grandstand on the LEFT side of Start/Finish straight (opposite the Pit Building!)
    for idx_g, length_m in [(2535, 58.0), (2492, 48.0)]:
        gx0, gz0, gtx, gtz, grx, grz = frame_at(idx_g)
        dist_left = halb + 21.5 * SC
        cx = gx0 - grx * dist_left
        cz = gz0 - grz * dist_left
        # Verify corners are clear of track
        if not (clear_of_track(cx, cz, 4.0) and clear_of_track(cx + gtx * length_m * 0.45 * SC, cz + gtz * length_m * 0.45 * SC, 3.0)):
            continue
        y0 = min(boden(cx, cz), boden(cx + gtx * 15, cz + gtz * 15), boden(cx - gtx * 15, cz - gtz * 15)) - 1.2 * SC
        hl = length_m * 0.5 * SC
        front_d = 5.6 * SC
        back_d = -6.2 * SC
        y_base = y0 + 2.6 * SC
        y_top = y0 + 9.4 * SC
        y_roof = y0 + 12.6 * SC
        # Sloped seating ramp corners facing the track (+grx, +grz)
        fL = (cx + grx * front_d - gtx * hl, y_base, cz + grz * front_d - gtz * hl)
        fR = (cx + grx * front_d + gtx * hl, y_base, cz + grz * front_d + gtz * hl)
        bR = (cx + grx * back_d  + gtx * hl, y_top,  cz + grz * back_d  + gtz * hl)
        bL = (cx + grx * back_d  - gtx * hl, y_top,  cz + grz * back_d  - gtz * hl)
        sn = math.hypot(front_d - back_d, y_top - y_base)
        ny_s = (front_d - back_d) / sn
        nh_s = (y_top - y_base) / sn
        n_ramp = (grx * nh_s, ny_s, grz * nh_s)
        for st in ("q", "p"):
            B = builders[st]
            # Front concrete parapet wall
            B.add_box_tex(cx + grx * front_d, y0, cz + grz * front_d, grx, grz, length_m * SC, 2.8 * SC, 1.0 * SC, TEX_BETON, TEX_BETON)
            # Sloped stadium seating tier facing the track (real seats angled 30 deg!)
            B.add_quad_world(TEX_TRIB, fL, fR, bR, bL, n_ramp, u_scale=12.0, v_scale=10.5)
            # End concrete side walls + rear concrete wall
            B.add_box_tex(cx + grx * back_d, y0, cz + grz * back_d, grx, grz, length_m * SC, 12.8 * SC, 1.2 * SC, TEX_BETON, TEX_DACH)
            B.add_box_tex(cx - gtx * hl, y0, cz - gtz * hl, grx, grz, 0.9 * SC, 9.6 * SC, 11.8 * SC, TEX_BETON, TEX_DACH)
            B.add_box_tex(cx + gtx * hl, y0, cz + gtz * hl, grx, grz, 0.9 * SC, 9.6 * SC, 11.8 * SC, TEX_BETON, TEX_DACH)
            # Cantilevered roof canopy + crisp white fascia
            B.add_box_tex(cx - grx * 0.4 * SC, y_roof, cz - grz * 0.4 * SC, grx, grz, (length_m + 2.0) * SC, 0.85 * SC, 14.0 * SC, TEX_DACH, TEX_DACH)
            B.add_box_pal(cx + grx * 6.6 * SC, y_roof - 0.05 * SC, cz + grz * 6.6 * SC, grx, grz, (length_m + 2.0) * SC, 1.0 * SC, 0.35 * SC, 9, 16)

    # 3) 2 Iconic Glazed Pedestrian Bridges spanning across Zolder's straights
    for b_idx in (430, 1490):
        bx, bz, btx, btz, brx, brz = frame_at(b_idx)
        sp = halb + max(float(bucht[b_idx]), 0.0) + 5.0 * SC
        blx, blz = bx - brx * sp, bz - brz * sp
        brx_p, brz_p = bx + brx * sp, bz + brz * sp
        yr = max(boden(bx, bz), float(zj["pts"][b_idx][3]) if len(zj["pts"][b_idx]) > 3 else boden(bx, bz))
        yc = yr + 6.9 * SC
        ybl = min(boden(blx, blz), yr) - 1.2 * SC
        ybr = min(boden(brx_p, brz_p), yr) - 1.2 * SC
        for st in ("q", "p"):
            B = builders[st]
            B.add_box_tex(blx, ybl, blz, btx, btz, 2.8 * SC, (yc + 3.6 * SC) - ybl, 3.2 * SC, TEX_BETON, TEX_DACH)
            B.add_box_tex(brx_p, ybr, brz_p, btx, btz, 2.8 * SC, (yc + 3.6 * SC) - ybr, 3.2 * SC, TEX_BETON, TEX_DACH)
            B.add_box_tex(bx, yc, bz, btx, btz, sp * 2.0 + 1.0 * SC, 3.1 * SC, 3.0 * SC, TEX_GLAS, TEX_DACH)
            # Clean white bottom & top bridge trim bands
            B.add_box_pal(bx, yc - 0.25 * SC, bz, btx, btz, sp * 2.0 + 1.2 * SC, 0.45 * SC, 3.25 * SC, 9, 16)
            B.add_box_pal(bx, yc + 3.05 * SC, bz, btx, btz, sp * 2.0 + 1.2 * SC, 0.45 * SC, 3.25 * SC, 9, 16)

    # 4) 14 Grounded Marshal Posts around Circuit Zolder (in 'q' LOD)
    B_q = builders["q"]
    for m_k in range(14):
        mi = int((m_k + 0.5) * n / 14) % n
        mx, mz, mtx, mtz, mrx, mrz = frame_at(mi)
        side = -1.0 if (m_k % 2 == 0) else 1.0
        dist_m = halb + max(float(bucht[mi]), 0.0) + 8.5 * SC
        px, pz = mx + mrx * side * dist_m, mz + mrz * side * dist_m
        if not clear_of_track(px, pz, 5.0):
            continue
        ym = boden(px, pz) - 0.5 * SC
        B_q.add_box_tex(px, ym, pz, mtx, mtz, 2.6 * SC, 2.8 * SC, 2.6 * SC, TEX_BETON, TEX_DACH)
        B_q.add_box_pal(px, ym + 2.8 * SC, pz, mtx, mtz, 2.9 * SC, 0.35 * SC, 2.9 * SC, 9, 16)


def upgrade_circuit(name):
    ziel = os.path.join(ROOT, "img", "strecken", name)
    sj_path = os.path.join(ziel, "szene.json")
    sb_path = os.path.join(ziel, "szene.bin")
    zj_path = os.path.join(ROOT, "img", "strecken", name + ".json")

    meta = json.load(open(sj_path, encoding="utf-8"))
    raw = open(sb_path, "rb").read()
    n_e = int(meta["ecken"])
    n_i = int(meta["indizes"])
    ecken = np.frombuffer(raw, dtype="<f4", count=n_e * 8).reshape(n_e, 8)
    idx = np.frombuffer(raw, dtype="<u2", offset=n_e * 32, count=n_i)

    # Track pit straight centerline (for detecting pitlane buildings -> TEX_PIT!)
    zj = json.load(open(zj_path, encoding="utf-8"))
    pts = np.array([p[:2] for p in zj["pts"]], dtype=float)
    bucht = np.array(zj.get("buchtPkt", [0.0] * len(pts)), dtype=float)
    pit_mask = bucht > 0.5
    if not np.any(pit_mask):
        # Fallback: start/finish straight +-60 pts
        pit_pts = np.vstack([pts[:60], pts[-60:]])
    else:
        pit_pts = pts[pit_mask]
    pit_kd = cKDTree(pit_pts)
    halb = float(zj.get("halb", 11.0))

    # Determine number of palette cells (16 across all 4 circuits)
    pmap = PAL_MAP[name]
    builders = {"q": MeshBuilder(), "p": MeshBuilder()}

    # If already upgraded before, refuse to double-process without warning
    if len(meta.get("texturen", [])) > 1:
        print(f"[SKIP] {name} already has {len(meta['texturen'])} textures")
        return

    for teil in meta["teile"]:
        st = teil.get("stufe", "q")
        if st not in builders:
            st = "q"
        B = builders[st]
        e0 = int(teil["ecke0"])
        i0 = int(teil["index0"])
        ni = int(teil["indizes"])
        sub_i = idx[i0:i0 + ni]

        # Group connected quads / triangles sharing vertical wall y-bounds per local building footprint
        # First pass: estimate per-building base/top y in 12-unit spatial grid so pit facades align top-to-bottom!
        grid_y = {}
        for k in range(0, len(sub_i) - 2, 3):
            v0 = ecken[e0 + int(sub_i[k])]
            v1 = ecken[e0 + int(sub_i[k + 1])]
            v2 = ecken[e0 + int(sub_i[k + 2])]
            cx = (v0[0] + v1[0] + v2[0]) * (100.0 / 3.0)
            cz = (v0[2] + v1[2] + v2[2]) * (100.0 / 3.0)
            gk = (int(cx // 30), int(cz // 30))
            ys = [v0[1] * 100.0 / SC, v1[1] * 100.0 / SC, v2[1] * 100.0 / SC]
            lo, hi = grid_y.get(gk, (1e9, -1e9))
            grid_y[gk] = (min(lo, min(ys)), max(hi, max(ys)))

        for k in range(0, len(sub_i) - 2, 3):
            v0 = ecken[e0 + int(sub_i[k])]
            v1 = ecken[e0 + int(sub_i[k + 1])]
            v2 = ecken[e0 + int(sub_i[k + 2])]
            u_avg = float((v0[6] + v1[6] + v2[6]) / 3.0)
            slot = max(0, min(15, int(math.floor(u_avg * 16.0))))
            ny = float((v0[4] + v1[4] + v2[4]) / 3.0)
            is_wall = abs(ny) < 0.45

            mapped = pmap.get(slot)
            if mapped is None:
                # Keep original crisp palette.png color!
                B.add_tri(TEX_PAL, tuple(v0.tolist()), tuple(v1.tolist()), tuple(v2.tolist()))
                continue

            tex_id = mapped[0] if is_wall else mapped[1]

            # Pitlane building detection: tall vertical WAND/BETON walls right alongside the pitlane get TEX_PIT!
            cx = (v0[0] + v1[0] + v2[0]) * (100.0 / 3.0)
            cz = (v0[2] + v1[2] + v2[2]) * (100.0 / 3.0)
            gk = (int(cx // 30), int(cz // 30))
            yb_m, yt_m = grid_y.get(gk, (0.0, 10.0))
            if is_wall and slot in (0, 2) and (yt_m - yb_m) >= 5.0:
                dpit, _ = pit_kd.query([cx, cz])
                if dpit < halb + 28.0 * SC:
                    tex_id = TEX_PIT

            uvs = project_uv(v0, v1, v2, tex_id, yb_m, yt_m)
            nv = []
            for p_i, vp in enumerate((v0, v1, v2)):
                nv.append((float(vp[0]), float(vp[1]), float(vp[2]), float(vp[3]), float(vp[4]), float(vp[5]), uvs[p_i][0], uvs[p_i][1]))
            B.add_tri(tex_id, nv[0], nv[1], nv[2])

    # Add iconic Circuit Zolder landmarks!
    if name == "zolder":
        add_zolder_landmarks(builders, zj_path)

    # Pack into compact szene.bin + szene.json (chunked <= 60000 vertices per teil)
    out_e = []
    out_i = []
    out_teile = []
    tri_counts = {"q": 0, "p": 0}
    used_tex = sorted(set(k for st in ("q", "p") for k in builders[st].buckets.keys()))
    tex_remap = {old_t: new_t for new_t, old_t in enumerate(used_tex)}
    out_texturen = [SHARED_TEX[t] for t in used_tex]

    for st in ("q", "p"):
        for old_t in used_tex:
            tris = builders[st].buckets.get(old_t)
            if not tris:
                continue
            tri_counts[st] += len(tris)
            # Chunk into <= 20000 tris (= 60000 verts) per draw part
            for c0 in range(0, len(tris), 20000):
                chunk = tris[c0:c0 + 20000]
                e0 = len(out_e) // 8
                i0 = len(out_i)
                # Deduplicate identical vertices within this chunk to keep szene.bin super compact!
                vmap = {}
                local_v = []
                local_i = []
                for tri in chunk:
                    for v in tri:
                        key = tuple(round(x, 5) for x in v)
                        vi = vmap.get(key)
                        if vi is None:
                            vi = len(local_v)
                            vmap[key] = vi
                            local_v.append(v)
                        local_i.append(vi)
                for v in local_v:
                    out_e.extend(v)
                out_i.extend(local_i)
                out_teile.append({
                    "name": f"tex_{old_t}",
                    "variante": 0,
                    "tex": tex_remap[old_t],
                    "ecke0": e0,
                    "ecken": len(local_v),
                    "index0": i0,
                    "indizes": len(local_i),
                    "stufe": st,
                })

    bin_bytes = np.array(out_e, dtype="<f4").tobytes() + np.array(out_i, dtype="<u2").tobytes()
    open(sb_path, "wb").write(bin_bytes)
    meta["texturen"] = out_texturen
    meta["teile"] = out_teile
    meta["ecken"] = len(out_e) // 8
    meta["indizes"] = len(out_i)
    meta["dreiecke"] = tri_counts
    json.dump(meta, open(sj_path, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"[OK] {name:14s}: tris={tri_counts}  teile={len(out_teile)}  texs={len(out_texturen)}  bin={len(bin_bytes)//1024} KB")


if __name__ == "__main__":
    targets = sys.argv[1:] or ["zolder", "sachsenring", "meppen", "nordschleife"]
    for t in targets:
        upgrade_circuit(t)
