#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.11: Film-Reference / AAA Hockenheimring Grandstands Overhaul.

Upgrades ALL Hockenheimring grandstands in Blender 5.3 Cycles GPU to cohesive
multi-layered architectural AAA quality while preserving 100% of non-grandstand
scenery (pit garages, pit wall, start gantry & OMEGASIM/GRAND PRIX signs,
Congress Pavilion, radio towers, overhead bridges, jumbotrons, tents/marquees,
marshal huts/cranes, and lm_hero_q/p landmarks: PEC, BW Center, 4 Motodrom
floodlight towers, 3 wind turbines).

Upgraded Grandstand Complexes (Q & P LODs sharing 2048x2048 Cycles PBR+AO atlas):
  1. Haupttribune (Start/Finish): 144m covered main grandstand — stepped concrete
     bowl, stair aisles, recessed vomitories, upper mullioned-glass VIP/press
     skybox gallery, deep cantilevered steel-truss wing roof with exposed trusses
     & purlins, 24-seg tubular steel columns w/ flanged plinths, stair towers.
  2. Sudtribune (Iconic Motodrom Bowl):
     - West Wing (Blocks F-H): 182m stepped concrete stadium bowl w/ cantilevered
       upper canopy, vomitories, rear concrete colonnade & safety balustrades.
     - Oberrang + Unterrang Centerpiece: 118m towering 43m double-deck Motodrom
       cathedral — lower bowl, mid-level panoramic glazed VIP hospitality deck,
       steep soaring upper deck, monumental cantilevered space-frame wing roof,
       24-seg cylindrical columns, rear tension stays & twin stair cores.
     - East Wing (Blocks A-C): 158m curved eastern bowl recessed cleanly behind
       Motodrom floodlight towers FL_1 & FL_4 and clear of radio mast/jumbotron.
  3. Nordtribune A/B/C (Turn 1 / Nordkurve): 340m continuous sweeping stand from
     north end of Haupttribune around Nordkurve apex to Turn 1 exit — stepped
     terrace bowl, sector seating, vomitories, sweeping cantilevered roof canopy
     with exposed underside ribs & 24-seg rear tubular columns.
  4. Innentribune / Sachskurve (Motodrom Infield Bowl): 355m iconic J-shaped
     amphitheater wrapping from Mobil 1 straight around Sachskurve — stepped bowl,
     vomitories, rear architectural concrete buttresses & cantilevered sun awning.
  5. Mercedes-Tribune (Mercedes-Arena — strictly de-branded): 138m x 35m x 39m
     sweeping double-deck modern arena grandstand — sculptural cambered white
     airfoil wing canopy with curved arch ribs, twin raked 24-seg tubular steel
     masts & diagonal cable stays, panoramic dark-glass VIP gallery, stair towers.
  6. Osttribune / Spitzkehre: 76m covered Hairpin spectator grandstand cleanly
     placed outside Spitzkehre exit with cantilevered truss roof & 24-seg columns.

Usage:
  blender --background --python tools/blender/hockenheim_tribunes_v2111.py
  blender --background --python tools/blender/hockenheim_tribunes_v2111.py -- --proof <out_jpg>
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import barycentric_transform
from PIL import Image, ImageDraw, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import szene_io

HOCK_DIR = os.path.join(REPO, 'img', 'strecken', 'hockenheim')
HOCK_JSON = os.path.join(REPO, 'img', 'strecken', 'hockenheim.json')
ATLAS_NAME = 'hockenheim_tribunes.webp'
ATLAS_PATH = os.path.join(HOCK_DIR, ATLAS_NAME)

SC = 1.845  # OmegaSim map units per real meter
MAX_VERTS_SAFE = 60000

# Material-type tags stored in loop layer 'tr_mat'.R for procedural Cycles PBR bake
MAT_CONCRETE = 0.00
MAT_SEAT     = 0.25
MAT_GLASS    = 0.50
MAT_ROOF     = 0.75
MAT_STEEL    = 1.00


def _srgb_lin(r, g, b):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b))


# Architectural Linear-RGB PBR Palette (rich film-reference Hockenheimring contrast — concrete mid-grey so white wing roofs POP!)
C_CONC_LT     = _srgb_lin(0.48, 0.47, 0.44)
C_CONC_MID    = _srgb_lin(0.36, 0.35, 0.34)
C_CONC_DARK   = _srgb_lin(0.22, 0.22, 0.22)
C_CONC_STAIR  = _srgb_lin(0.43, 0.42, 0.39)
C_VOM_DARK    = _srgb_lin(0.06, 0.07, 0.09)
C_WHITE_ARCH  = _srgb_lin(0.90, 0.91, 0.93)
C_ROOF_SILVER = _srgb_lin(0.75, 0.78, 0.82)
C_ROOF_SOFFIT = _srgb_lin(0.36, 0.39, 0.45)
C_STEEL_LT    = _srgb_lin(0.58, 0.62, 0.67)
C_STEEL_MID   = _srgb_lin(0.32, 0.35, 0.40)
C_STEEL_DARK  = _srgb_lin(0.14, 0.16, 0.20)
C_NAVY        = _srgb_lin(0.05, 0.12, 0.30)
C_HOC_BLUE    = _srgb_lin(0.06, 0.21, 0.50)
C_HOC_BLUE_LT = _srgb_lin(0.12, 0.33, 0.62)
C_HOC_RED     = _srgb_lin(0.60, 0.09, 0.08)
C_SEAT_SILVER = _srgb_lin(0.40, 0.43, 0.48)
C_SEAT_CHAR   = _srgb_lin(0.15, 0.17, 0.21)
C_SEAT_WHITE  = _srgb_lin(0.52, 0.55, 0.60)
C_YELLOW_STEP = _srgb_lin(0.84, 0.66, 0.12)
C_GLASS_VIP   = _srgb_lin(0.09, 0.18, 0.30)
C_GLASS_LT    = _srgb_lin(0.16, 0.29, 0.44)
C_LAMP_WARM   = _srgb_lin(0.96, 0.94, 0.86)


# ---- Track & Terrain Helpers (matching src/60d3-echt-strecke.js & szene_io.py) ------------------

def load_hockenheim_ctx():
    tj = json.load(open(HOCK_JSON, encoding='utf-8'))
    pts = np.array([[p[0], p[1]] for p in tj['pts']], dtype=np.float64)
    pts_y = np.array([p[3] if len(p) > 3 else 0.0 for p in tj['pts']], dtype=np.float64)
    quer = np.array(tj.get('quer') or [0.0] * len(pts), dtype=np.float64)
    bucht = np.array(tj.get('buchtPkt') or [0.0] * len(pts), dtype=np.float64)
    halb = float(tj.get('halb', 12.454))
    seite = 1 if (tj.get('boxSeite') or -1) < 0 else -1
    gel = tj['gelaende']
    if 'dem' in gel:
        gel = gel['dem']
    n = len(pts)
    dp = np.roll(pts, -1, axis=0) - np.roll(pts, 1, axis=0)
    dl = np.hypot(dp[:, 0], dp[:, 1]) + 1e-12
    tg = dp / dl[:, None]
    nr = np.c_[-tg[:, 1], tg[:, 0]]
    Hdem = np.array(gel['h'], dtype=np.float64).reshape(int(gel['ny']), int(gel['nx']))
    return {
        'tj': tj, 'pts': pts, 'pts_y': pts_y, 'quer': quer, 'bucht': bucht,
        'halb': halb, 'seite': seite, 'gel': gel, 'Hdem': Hdem, 'tg': tg, 'nr': nr,
    }


def dem_height(ctx, mx, mz):
    g = ctx['gel']
    nx, ny = int(g['nx']), int(g['ny'])
    fx = max(0.0, min(nx - 1.0001, (mx - float(g['x0'])) / float(g['d'])))
    fy = max(0.0, min(ny - 1.0001, (mz - float(g['y0'])) / float(g['d'])))
    ix, iy = int(fx), int(fy)
    ux, uy = fx - ix, fy - iy
    H = ctx['Hdem']
    return float(
        H[iy, ix] * (1.0 - ux) * (1.0 - uy) + H[iy, ix + 1] * ux * (1.0 - uy) +
        H[iy + 1, ix] * (1.0 - ux) * uy + H[iy + 1, ix + 1] * ux * uy
    )


def ground_height(ctx, mx, mz):
    """Exact blended terrain height matching OmegaSim vfGelG (track shoulder + DEM)."""
    D = dem_height(ctx, mx, mz)
    pts = ctx['pts']
    d2 = (pts[:, 0] - mx) ** 2 + (pts[:, 1] - mz) ** 2
    bi = int(np.argmin(d2))
    dist = math.sqrt(float(d2[bi]))
    halb = ctx['halb']
    if dist > halb + 18.5 + 92.0 + 25.0:
        return D
    lat = (mx - pts[bi, 0]) * ctx['nr'][bi, 0] + (mz - pts[bi, 1]) * ctx['nr'][bi, 1]
    aq = abs(lat)
    kante = halb + (ctx['bucht'][bi] if (lat >= 0) == (ctx['seite'] > 0) else 0.0)
    qc = max(-halb, min(halb, lat))
    Ht = float(ctx['pts_y'][bi]) + qc * float(ctx['quer'][bi])
    t = max(0.0, min(1.0, (aq - (kante + 18.5)) / 92.0))
    w = t * t * (3.0 - 2.0 * t)
    H = Ht * (1.0 - w) + D * w
    t2 = max(0.0, min(1.0, (aq - (kante + 2.6)) / 8.1))
    dip = 0.44 * (1.0 - t2 * t2 * (3.0 - 2.0 * t2))
    return H - dip


def track_clearance_m(ctx, mx, mz):
    pts = ctx['pts']
    d = np.hypot(pts[:, 0] - mx, pts[:, 1] - mz)
    mi = int(np.argmin(d))
    clr = (float(d[mi]) - ctx['halb'] - float(ctx['bucht'][mi])) / SC
    return clr, mi, float(d[mi])


def map_to_bl_xy(mx, mz):
    return (float(mx), float(-mz))


# ---- Architectural BMesh Accumulator with Per-Loop Material & Local Coords ----------------------

class TribuneBM:
    """High-craftsmanship BMesh builder storing:
      - tr_col:   linear RGB albedo
      - tr_mat:   (mat_type, rough_hint, accent_flag, 1.0)
      - tr_coord: (u_along_m * 0.01, v_depth_m * 0.01, h_local_m * 0.01, 1.0)
                  (scaled to [0..1+], float_color preserves unbounded floats cleanly in Blender!)
    """
    def __init__(self):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('tr_col')
        self.mat = self.bm.loops.layers.float_color.new('tr_mat')
        self.crd = self.bm.loops.layers.float_color.new('tr_coord')

    def _paint(self, faces, rgb, mat_type=MAT_CONCRETE, rough=0.75, accent=0.0, coord_fn=None):
        c4 = (rgb[0], rgb[1], rgb[2], 1.0)
        m4 = (mat_type, rough, accent, 1.0)
        for f in faces:
            for lp in f.loops:
                lp[self.col] = c4
                lp[self.mat] = m4
                if coord_fn is not None:
                    u, v, h = coord_fn(lp.vert.co)
                    lp[self.crd] = (
                        max(0.0, min(1.0, u / 400.0)),
                        max(0.0, min(1.0, (v + 10.0) / 80.0)),
                        max(0.0, min(1.0, (h + 5.0) / 65.0)),
                        1.0,
                    )
                else:
                    co = lp.vert.co
                    lp[self.crd] = (
                        ((co.x / SC) % 400.0) / 400.0,
                        ((co.y / SC) % 80.0) / 80.0,
                        max(0.0, min(1.0, (co.z / SC + 5.0) / 65.0)),
                        1.0,
                    )

    def box(self, center, size, rot=None, rgb=C_CONC_MID, mat_type=MAT_CONCRETE,
            bevel=0.0, segs=1, rough=0.75, accent=0.0, smooth=False, coord_fn=None):
        m = Matrix.Translation(Vector(center))
        if rot is not None:
            m = m @ rot.to_4x4()
        m = m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        vset = set(res['verts'])
        if bevel > 0.0:
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            if edges:
                bmesh.ops.bevel(
                    self.bm, geom=edges, offset=bevel, offset_type='OFFSET',
                    segments=segs, profile=0.5, affect='EDGES', clamp_overlap=True,
                )
        new_f = [f for f in self.bm.faces if f not in before]
        for f in new_f:
            f.smooth = smooth or (bevel > 0.0 and segs >= 2)
        self._paint(new_f, rgb, mat_type, rough, accent, coord_fn)
        return new_f

    def cyl(self, p0, p1, r0, r1=None, segs=24, rgb=C_STEEL_LT, mat_type=MAT_STEEL,
            cap0=True, cap1=True, rough=0.45, accent=0.0, smooth=True):
        if r1 is None:
            r1 = r0
        v0, v1 = Vector(p0), Vector(p1)
        d = v1 - v0
        L = d.length
        if L < 1e-4:
            return []
        z_ax = Vector((0.0, 0.0, 1.0))
        rot = z_ax.rotation_difference(d.normalized()).to_matrix().to_4x4()
        mat = Matrix.Translation((v0 + v1) * 0.5) @ rot
        before = set(self.bm.faces)
        bmesh.ops.create_cone(
            self.bm, cap_ends=False, segments=segs,
            radius1=r0, radius2=r1, depth=L, matrix=mat,
        )
        new_f = [f for f in self.bm.faces if f not in before]
        for f in new_f:
            f.smooth = smooth
        if cap0 or cap1:
            new_e = {e for f in new_f for e in f.edges}
            b_edges = [e for e in new_e if sum(1 for lf in e.link_faces if lf in new_f) == 1]
            u = d.normalized()
            mid = (v0 + v1) * 0.5
            low_e, hi_e = [], []
            for e in b_edges:
                em = (e.verts[0].co + e.verts[1].co) * 0.5
                if (em - mid).dot(u) < 0:
                    low_e.append(e)
                else:
                    hi_e.append(e)
            for want, elist, center_pt, out_n in ((cap0, low_e, v0, -u), (cap1, hi_e, v1, u)):
                if not want or len(elist) < 3:
                    continue
                vlist = list({v for e in elist for v in e.verts})
                ref = Vector((1.0, 0.0, 0.0)) if abs(u.z) > 0.9 else Vector((0.0, 0.0, 1.0))
                tx = u.cross(ref).normalized()
                ty = u.cross(tx).normalized()
                vlist.sort(key=lambda vv: math.atan2((vv.co - center_pt).dot(ty), (vv.co - center_pt).dot(tx)))
                try:
                    cf = self.bm.faces.new(vlist)
                    cf.normal_update()
                    if cf.normal.dot(out_n) < 0:
                        cf.normal_flip()
                    cf.smooth = False
                    new_f.append(cf)
                except ValueError:
                    pass
        self._paint(new_f, rgb, mat_type, rough, accent)
        return new_f

    def quad_strip_closed(self, stations_pts, stations_uvh, face_specs, cap_ends=True, smooth=False):
        """Loft a closed cross-section profile along a list of spine stations.
        stations_pts: list[len=S] of list[len=P] of 3D points (x,y,z).
        stations_uvh: list[len=S] of list[len=P] of (u_along_m, v_depth_m, h_m).
        face_specs:   list[len=P] of (rgb, mat_type, rough, accent) or callable(s, p).
        Automatically enforces outward-facing normals via signed-area check on end cap!
        """
        S = len(stations_pts)
        P = len(stations_pts[0])
        # Check cross-section orientation at mid station against spine tangent
        sm = S // 2
        p_prev = Vector(stations_pts[max(0, sm - 1)][0])
        p_next = Vector(stations_pts[min(S - 1, sm + 1)][0])
        tang = (p_next - p_prev)
        if tang.length < 1e-6:
            tang = Vector((1.0, 0.0, 0.0))
        else:
            tang.normalize()
        # Newell normal of profile polygon at sm
        prof = [Vector(pt) for pt in stations_pts[sm]]
        newell = Vector((0.0, 0.0, 0.0))
        for i in range(P):
            a = prof[i]
            b = prof[(i + 1) % P]
            newell.x += (a.y - b.y) * (a.z + b.z)
            newell.y += (a.z - b.z) * (a.x + b.x)
            newell.z += (a.x - b.x) * (a.y + b.y)
        # If newell points along +tang, then quad (rA[i], rA[i+1], rB[i+1], rB[i]) faces INWARD!
        flip = newell.dot(tang) > 0.0

        vgrid = [[self.bm.verts.new(pt) for pt in ring] for ring in stations_pts]
        new_f = []
        for s in range(S - 1):
            rA, rB = vgrid[s], vgrid[s + 1]
            uA, uB = stations_uvh[s], stations_uvh[s + 1]
            for i in range(P):
                inext = (i + 1) % P
                if not flip:
                    verts = (rA[i], rA[inext], rB[inext], rB[i])
                    uvhs  = (uA[i], uA[inext], uB[inext], uB[i])
                else:
                    verts = (rA[inext], rA[i], rB[i], rB[inext])
                    uvhs  = (uA[inext], uA[i], uB[i], uB[inext])
                spec = face_specs(s, i) if callable(face_specs) else face_specs[i]
                rgb, mt, rgh, acc = spec
                try:
                    f = self.bm.faces.new(verts)
                    f.smooth = smooth
                    c4 = (rgb[0], rgb[1], rgb[2], 1.0)
                    m4 = (mt, rgh, acc, 1.0)
                    for lp, uvh in zip(f.loops, uvhs):
                        lp[self.col] = c4
                        lp[self.mat] = m4
                        lp[self.crd] = (
                            max(0.0, min(1.0, uvh[0] / 400.0)),
                            max(0.0, min(1.0, (uvh[1] + 10.0) / 80.0)),
                            max(0.0, min(1.0, (uvh[2] + 5.0) / 65.0)),
                            1.0,
                        )
                    new_f.append(f)
                except ValueError:
                    pass
        if cap_ends and P >= 3:
            # Cap at s=0 (normal along -tang) and s=S-1 (normal along +tang)
            c_spec = face_specs(0, 0) if callable(face_specs) else (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)
            for s_idx, rev in ((0, not flip), (S - 1, flip)):
                ring_v = list(reversed(vgrid[s_idx])) if rev else list(vgrid[s_idx])
                ring_u = list(reversed(stations_uvh[s_idx])) if rev else list(stations_uvh[s_idx])
                try:
                    cf = self.bm.faces.new(ring_v)
                    cf.smooth = False
                    rgb, mt, rgh, acc = c_spec
                    c4 = (rgb[0], rgb[1], rgb[2], 1.0)
                    m4 = (mt, rgh, acc, 1.0)
                    for lp, uvh in zip(cf.loops, ring_u):
                        lp[self.col] = c4
                        lp[self.mat] = m4
                        lp[self.crd] = (
                            max(0.0, min(1.0, uvh[0] / 400.0)),
                            max(0.0, min(1.0, (uvh[1] + 10.0) / 80.0)),
                            max(0.0, min(1.0, (uvh[2] + 5.0) / 65.0)),
                            1.0,
                        )
                    new_f.append(cf)
                except ValueError:
                    pass
        return new_f

    def to_blender_object(self, name, stufe='q'):
        # Clean tiny degenerate faces before splitting
        bad = [f for f in self.bm.faces if f.calc_area() < 1e-4 or len(f.verts) < 3]
        if bad:
            bmesh.ops.delete(self.bm, geom=bad, context='FACES')
        loose = [v for v in self.bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(self.bm, geom=loose, context='VERTS')
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        # Split sharp architectural corners (> 65 deg), then smooth all continuous curved/beveled surfaces
        # so curved stadium bowls & 24-seg cylinders share welded normals (~2.5x smaller szene.bin!)
        # while 90-deg risers, fascias & walls stay razor-sharp!
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(65.0)]
        if sharp:
            bmesh.ops.split_edges(self.bm, edges=sharp)
        for f in self.bm.faces:
            f.smooth = True
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        obj = bpy.data.objects.new(name, me)
        obj['os_name'] = name
        obj['os_stufe'] = stufe
        obj['os_variante'] = 0
        obj['os_teil_idx'] = 800 if stufe == 'q' else 850
        bpy.context.scene.collection.objects.link(obj)
        return obj


def split_object_safe(obj, max_verts=46000):
    """Splits a Blender mesh object into uint16-safe chunks (< max_verts vertices each,
    strictly below 60,000 so szene_io never triggers its NumPy 2.x overflow branch),
    preserving exact UVs, normals, and materials!"""
    me = obj.data
    n_verts = len(me.vertices)
    if n_verts <= max_verts:
        return [obj]

    base_name = str(obj.get('os_name', obj.name))
    stufe = str(obj.get('os_stufe', 'q'))
    variante = int(obj.get('os_variante', 0))
    teil_idx = int(obj.get('os_teil_idx', 800))
    mats = list(me.materials)

    # Read vertices, polygons, loops, UVs once
    v_co = np.empty(n_verts * 3, dtype=np.float32)
    me.vertices.foreach_get('co', v_co)
    v_co = v_co.reshape(-1, 3)

    n_polys = len(me.polygons)
    p_starts = np.empty(n_polys, dtype=np.int32)
    p_totals = np.empty(n_polys, dtype=np.int32)
    p_smooth = np.empty(n_polys, dtype=bool)
    me.polygons.foreach_get('loop_start', p_starts)
    me.polygons.foreach_get('loop_total', p_totals)
    me.polygons.foreach_get('use_smooth', p_smooth)

    n_loops = len(me.loops)
    l_vidx = np.empty(n_loops, dtype=np.int32)
    me.loops.foreach_get('vertex_index', l_vidx)

    has_uv = me.uv_layers.active is not None
    if has_uv:
        l_uv = np.empty(n_loops * 2, dtype=np.float32)
        me.uv_layers.active.data.foreach_get('uv', l_uv)
        l_uv = l_uv.reshape(-1, 2)

    # All faces are triangulated (loop_total == 3)
    tris = l_vidx.reshape(-1, 3)
    tri_uvs = l_uv.reshape(-1, 3, 2) if has_uv else None

    # Sort triangles spatially by centroid X+Y so chunks separate cleanly by grandstand complex (zero cross-chunk vert bloat!)
    tri_cx = v_co[tris[:, 0], 0] + v_co[tris[:, 0], 1] * 0.35
    order = np.argsort(tri_cx)
    tris = tris[order]
    p_smooth = p_smooth[order]
    if tri_uvs is not None:
        tri_uvs = tri_uvs[order]

    out_objs = []
    start = 0
    ci = 0
    while start < n_polys:
        # Greedily grow chunk until unique verts <= max_verts (keep room for UV seam splits in szene_io -> cap at 28,000 mesh verts!)
        cap_v = min(max_verts, 28000)
        step = min(n_polys - start, 32000)
        while step > 1 and len(np.unique(tris[start:start + step])) > cap_v:
            step = max(1, step // 2)
        while start + step < n_polys:
            nxt = min(n_polys - start, step + 4000)
            if len(np.unique(tris[start:start + nxt])) <= cap_v:
                step = nxt
            else:
                break
        sub_tris = tris[start:start + step]
        uverts, inv = np.unique(sub_tris.ravel(), return_inverse=True)
        sub_co = v_co[uverts]
        sub_loops = inv.astype(np.int32)
        sub_smooth = p_smooth[start:start + step]

        cname = f'{base_name}_{ci}'
        cme = bpy.data.meshes.new(cname)
        cme.vertices.add(len(sub_co))
        cme.vertices.foreach_set('co', sub_co.reshape(-1))
        cme.loops.add(step * 3)
        cme.loops.foreach_set('vertex_index', sub_loops)
        cme.polygons.add(step)
        cme.polygons.foreach_set('loop_start', np.arange(0, step * 3, 3, dtype=np.int32))
        cme.polygons.foreach_set('loop_total', np.full(step, 3, dtype=np.int32))
        cme.polygons.foreach_set('use_smooth', sub_smooth)
        cme.update(calc_edges=True)
        if has_uv:
            uvl = cme.uv_layers.new(name='UVMap')
            uvl.data.foreach_set('uv', tri_uvs[start:start + step].reshape(-1))
        for m in mats:
            cme.materials.append(m)

        cobj = bpy.data.objects.new(cname, cme)
        cobj['os_name'] = cname
        cobj['os_stufe'] = stufe
        cobj['os_variante'] = variante
        cobj['os_teil_idx'] = teil_idx + ci
        bpy.context.scene.collection.objects.link(cobj)
        out_objs.append(cobj)
        print(f'  [Split] {cname}: {len(sub_co):,} verts, {step:,} tris', flush=True)
        start += step
        ci += 1

    bpy.data.objects.remove(obj, do_unlink=True)
    return out_objs


# ---- Smooth Spine Sampling & Local Architectural Frame Helpers ----------------------------------

def resample_polyline(ctrl_pts_map, n_bays, smooth_passes=2):
    """Smoothly resample a map-space (mx, mz) control polyline into n_bays+1 equally-spaced stations.
    Returns:
      pts_bl:   list of Vector((bx, by, 0))
      s_m:      cumulative distance along spine in meters
      tang_bl:  unit tangent Vector in Blender XY
      back_bl:  unit back-direction Vector (initially left of tangent; caller verifies away-from-track)
    """
    pts = [np.array(p, dtype=np.float64) for p in ctrl_pts_map]
    # Chaikin corner-rounding smoothing while clamping endpoints
    for _ in range(smooth_passes):
        if len(pts) < 3:
            break
        nxt = [pts[0]]
        for i in range(len(pts) - 1):
            p0, p1 = pts[i], pts[i + 1]
            if i == 0:
                nxt.append(0.35 * p0 + 0.65 * p1)
            elif i == len(pts) - 2:
                nxt.append(0.65 * p0 + 0.35 * p1)
            else:
                nxt.append(0.75 * p0 + 0.25 * p1)
                nxt.append(0.25 * p0 + 0.75 * p1)
        nxt.append(pts[-1])
        pts = nxt

    # Arc-length parameterization
    seg_lens = [float(np.linalg.norm(pts[i + 1] - pts[i])) for i in range(len(pts) - 1)]
    cum = [0.0]
    for sl in seg_lens:
        cum.append(cum[-1] + sl)
    total_u = cum[-1]
    out_map = []
    s_m = []
    for k in range(n_bays + 1):
        target = total_u * (k / float(n_bays))
        s_m.append(target / SC)
        # Find segment
        idx = 0
        while idx < len(seg_lens) - 1 and cum[idx + 1] < target:
            idx += 1
        u = (target - cum[idx]) / max(1e-9, seg_lens[idx])
        p = pts[idx] * (1.0 - u) + pts[idx + 1] * u
        out_map.append(p)

    # Convert to Blender XY: (mx, -mz)
    pts_bl = [Vector((p[0], -p[1], 0.0)) for p in out_map]
    tang_bl = []
    for k in range(len(pts_bl)):
        p0 = pts_bl[max(0, k - 1)]
        p1 = pts_bl[min(len(pts_bl) - 1, k + 1)]
        d = (p1 - p0)
        d.z = 0.0
        tang_bl.append(d.normalized())
    return out_map, pts_bl, s_m, tang_bl


def compute_station_frames(ctx, ctrl_pts_map, n_bays, face_target_map, smooth_passes=2):
    """Build verified station frames along a grandstand front polyline.
    face_target_map: reference point (mx, mz) on the TRACK SIDE so back_dir ALWAYS points AWAY from track!
    Returns list of dicts per station: {'bl': Vector(bx,by,z_g), 't': Vector, 'b': Vector, 's_m': float, 'z_g': float, 'rot': Matrix3}
    """
    out_map, pts_bl, s_m, tang_bl = resample_polyline(ctrl_pts_map, n_bays, smooth_passes=smooth_passes)
    # Determine whether +90 deg or -90 deg from tang_bl points AWAY from face_target_map
    mid = len(pts_bl) // 2
    tgt_bl = Vector((face_target_map[0], -face_target_map[1], 0.0))
    to_track = (tgt_bl - pts_bl[mid]).normalized()
    left_mid = Vector((-tang_bl[mid].y, tang_bl[mid].x, 0.0))
    # We want back_dir to point OPPOSITE to_track
    sign = -1.0 if left_mid.dot(to_track) > 0.0 else 1.0

    # If sign < 0, reverse the station order so (T, B, Z) is always right-handed!
    if sign < 0.0:
        out_map = list(reversed(out_map))
        pts_bl = list(reversed(pts_bl))
        total_m = s_m[-1]
        s_m = [total_m - x for x in reversed(s_m)]
        tang_bl = [-t for t in reversed(tang_bl)]
        sign = 1.0

    frames = []
    for k in range(len(pts_bl)):
        t = tang_bl[k]
        b = Vector((-t.y, t.x, 0.0)).normalized()  # right-handed: T x B = +Z!
        # Ground height at front and mid-back (use minimum so nothing floats!)
        mx0, mz0 = out_map[k][0], out_map[k][1]
        mx1, mz1 = mx0 + b.x * (16.0 * SC), mz0 - b.y * (16.0 * SC)
        zg = min(ground_height(ctx, mx0, mz0), ground_height(ctx, mx1, mz1))
        # Rotation matrix where local +X = T (along stand), local +Y = B (back/up bleachers), local +Z = Up
        rot = Matrix((
            (t.x, b.x, 0.0),
            (t.y, b.y, 0.0),
            (0.0, 0.0, 1.0),
        ))
        frames.append({
            'bl': Vector((pts_bl[k].x, pts_bl[k].y, zg)),
            't': t, 'b': b, 's_m': s_m[k], 'z_g': zg, 'rot': rot,
            'map': (mx0, mz0),
        })
    return frames


def st_pt(fr, back_m, up_m, along_m=0.0):
    """World Blender point from station frame: along T, back B, up Z (in meters)."""
    v = fr['bl'] + fr['t'] * (along_m * SC) + fr['b'] * (back_m * SC) + Vector((0.0, 0.0, up_m * SC))
    return (v.x, v.y, v.z)


# ---- Film-Reference Architectural Grandstand Builders -------------------------------------------

def build_stadium_ribbon_stand(
    T, ctx, ctrl_pts_map, face_target_map,
    n_bays=16, depth_m=27.0, apron_h_m=2.8, seat_top_h_m=15.5,
    n_tiers_q=10, n_tiers_p=5,
    sector_palette=(C_HOC_BLUE, C_SEAT_SILVER, C_HOC_BLUE_LT, C_SEAT_WHITE, C_HOC_RED),
    accent_band_rgb=C_HOC_BLUE,
    roof_mode='full',      # 'full', 'upper_canopy', 'none'
    roof_h_front_m=23.5,
    roof_h_back_m=20.0,
    roof_overhang_m=3.5,
    with_vip_glass=False,
    with_stair_towers=False,
    smooth_passes=2,
    lod='q',
):
    """Builds a monumental curved or straight Film-Reference Hockenheim grandstand along ctrl_pts_map!
    Features:
      - Sunk concrete foundation skirt (-2.4m underground -> zero floating!)
      - Beveled concrete front apron wall + motorsport accent fascia + tubular safety railing
      - Stepped 3D concrete seating bowl with crisp risers & sector-colored molded seat decks
      - Concrete vertical stair aisles with yellow safety nosings & recessed dark vomitory portals
      - Optional elevated recessed mullioned-glass VIP/press hospitality skybox gallery
      - Rear architectural concrete colonnade / diagonal raker buttresses & elevated concourse deck
      - Optional cantilevered steel-truss wing roof with exposed underside trusses, purlins & 24-seg steel columns!
      - Concrete beveled end shear walls & optional architectural stair towers!
    """
    is_q = (lod == 'q')
    n_b = n_bays if is_q else max(6, n_bays // 2)
    n_tiers = n_tiers_q if is_q else n_tiers_p
    col_segs = 24 if is_q else 12
    frames = compute_station_frames(ctx, ctrl_pts_map, n_b, face_target_map, smooth_passes=smooth_passes)
    total_len_m = frames[-1]['s_m']

    # 1. CONTINUOUS STEPPED CONCRETE BOWL + REAR CONCOURSE + FOUNDATION SKIRT (Lofted Closed Profile!)
    # Cross-section in (back_m, up_m) going clockwise around front -> steps -> top walkway -> back wall -> foundation
    foot_z = -2.6  # sunk -2.6m underground!
    step_d0 = 1.6  # front apron top walkway width
    step_d1 = depth_m - 4.2  # top of seating before rear concourse
    prof_pts = []
    prof_specs = []  # (kind, tier_idx)

    # Bottom front -> apron vertical wall (prof_specs[i] = edge from prof_pts[i] to prof_pts[i+1])
    prof_pts.append((0.0, foot_z));             prof_specs.append(('conc_dk', -1))   # lower plinth wall
    prof_pts.append((0.0, apron_h_m - 1.15));   prof_specs.append(('accent', -1))    # motorsport accent fascia!
    prof_pts.append((0.0, apron_h_m - 0.30));   prof_specs.append(('conc_lt', -1))   # beveled coping front
    prof_pts.append((-0.18, apron_h_m));        prof_specs.append(('conc_mid', -1))  # front walkway top
    prof_pts.append((step_d0, apron_h_m));      prof_specs.append(('riser', 0))      # riser of tier 0!

    # Stepped stadium seating tiers (each tier has crisp concrete riser + seat tread + 3D molded backrest lip!)
    for k in range(n_tiers):
        u0 = k / float(n_tiers)
        u1 = (k + 1) / float(n_tiers)
        b0 = step_d0 + u0 * (step_d1 - step_d0)
        b1 = step_d0 + u1 * (step_d1 - step_d0)
        h1 = apron_h_m + (u1 ** 1.08) * (seat_top_h_m - apron_h_m)
        if is_q:
            # 3D sculpted bucket-seat row profile: concrete footwell -> seat pan -> raised seat backrest lip!
            bm_s = b0 + (b1 - b0) * 0.36
            bm_b = b0 + (b1 - b0) * 0.84
            prof_pts.append((b0, h1));              prof_specs.append(('conc_mid', -1))   # concrete walkway tread
            prof_pts.append((bm_s, h1));            prof_specs.append(('seat', k))        # seat front face
            prof_pts.append((bm_s, h1 + 0.32));     prof_specs.append(('seat', k))        # seat pan/crest
            prof_pts.append((bm_b, h1 + 0.44));     prof_specs.append(('seat_dk', k))     # backrest top bevel
            prof_pts.append((b1, h1 + 0.08));       prof_specs.append(('riser', k + 1) if k + 1 < n_tiers else ('conc_mid', -1))
        else:
            prof_pts.append((b0, h1));              prof_specs.append(('seat', k))
            prof_pts.append((b1, h1));              prof_specs.append(('riser', k + 1) if k + 1 < n_tiers else ('conc_mid', -1))

    # Upper rear concourse walkway + rear concrete parapet wall
    rear_wall_h = seat_top_h_m + (2.6 if not with_vip_glass else 1.4)
    prof_pts.append((depth_m - 0.8, seat_top_h_m));       prof_specs.append(('conc_lt', -1))
    prof_pts.append((depth_m - 0.8, rear_wall_h));        prof_specs.append(('conc_lt', -1))
    prof_pts.append((depth_m + 0.25, rear_wall_h));       prof_specs.append(('conc_mid', -1))
    prof_pts.append((depth_m + 0.25, rear_wall_h - 0.6)); prof_specs.append(('conc_mid', -1))
    prof_pts.append((depth_m, seat_top_h_m * 0.42));      prof_specs.append(('conc_dk', -1))
    prof_pts.append((depth_m - 1.2, foot_z));             prof_specs.append(('conc_dk', -1))

    P = len(prof_pts)
    stations_3d = []
    stations_uvh = []
    for fr in frames:
        ring3 = [st_pt(fr, bm, hm) for (bm, hm) in prof_pts]
        ringu = [(fr['s_m'], bm, hm) for (bm, hm) in prof_pts]
        stations_3d.append(ring3)
        stations_uvh.append(ringu)

    # Sector coloring along stand length (authentic Hockenheim color blocks!)
    n_sectors = max(3, int(round(total_len_m / 28.0)))

    def bowl_spec(s_idx, p_idx):
        # Face p_idx connects prof_pts[p_idx] -> prof_pts[(p_idx+1)%P]
        kind, t_idx = prof_specs[p_idx]
        if kind in ('seat', 'seat_dk'):
            sec = int((s_idx / max(1.0, float(n_b))) * n_sectors) % len(sector_palette)
            col = sector_palette[sec]
            if kind == 'seat_dk':
                col = tuple(c * 0.72 for c in col)
            elif (t_idx % 4) == 0:
                col = tuple(min(1.0, c * 1.12 + 0.02) for c in col)
            elif (t_idx % 4) == 3:
                col = tuple(c * 0.86 for c in col)
            return (col, MAT_SEAT, 0.58, 0.0)
        if kind == 'riser':
            return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)
        if kind == 'accent':
            return (accent_band_rgb, MAT_STEEL, 0.42, 0.2)
        if kind == 'conc_lt':
            return (C_CONC_LT, MAT_CONCRETE, 0.78, 0.0)
        if kind == 'conc_dk':
            return (C_CONC_DARK, MAT_CONCRETE, 0.88, 0.0)
        return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)

    T.quad_strip_closed(stations_3d, stations_uvh, bowl_spec, cap_ends=True, smooth=False)

    # 2. FRONT DUAL-RAIL TUBULAR STEEL SAFETY BALUSTRADE (Top + mid rail + stanchions every 7m)
    if is_q:
        rail_uvh = [[(fr['s_m'], 0.0, apron_h_m + 1.0)] * 4 for fr in frames]
        for rh0, rh1, rb0, rb1, rcol in (
            (apron_h_m + 0.94, apron_h_m + 1.08, 0.05, 0.18, C_STEEL_LT),
            (apron_h_m + 0.48, apron_h_m + 0.57, 0.07, 0.16, C_STEEL_MID),
        ):
            rpts = [[st_pt(fr, rb0, rh0), st_pt(fr, rb0, rh1), st_pt(fr, rb1, rh1), st_pt(fr, rb1, rh0)] for fr in frames]
            T.quad_strip_closed(rpts, rail_uvh, [(rcol, MAT_STEEL, 0.35, 0.0)] * 4, cap_ends=True)
        post_step = max(1, int(round(7.0 / (total_len_m / n_b))))
        for k in range(0, len(frames), post_step):
            fr = frames[k]
            T.cyl(st_pt(fr, 0.11, apron_h_m - 0.05), st_pt(fr, 0.11, apron_h_m + 1.04),
                  0.06 * SC, 0.06 * SC, segs=6, rgb=C_STEEL_DARK, mat_type=MAT_STEEL, cap0=False, cap1=False)

    # 3. VERTICAL CONCRETE STAIR AISLES + RECESSED DARK VOMITORY TUNNEL PORTALS
    if is_q:
        aisle_step = max(1, int(round(22.0 / (total_len_m / n_b))))
        for k in range(1, len(frames) - 1, aisle_step):
            fr = frames[k]
            # Flush concrete stair strip running up the seating rake with crisp yellow center safety guide
            b_mid = (step_d0 + step_d1) * 0.5
            h_mid = (apron_h_m + seat_top_h_m) * 0.5 + 0.14
            rake_len = math.hypot(step_d1 - step_d0, seat_top_h_m - apron_h_m) * 0.96
            rake_ang = math.atan2(seat_top_h_m - apron_h_m, step_d1 - step_d0)
            s_rot = fr['rot'] @ Matrix.Rotation(rake_ang, 3, 'X')
            T.box(st_pt(fr, b_mid, h_mid), (1.75 * SC, rake_len * SC, 0.38 * SC), s_rot,
                  rgb=C_CONC_STAIR, mat_type=MAT_CONCRETE)
            T.box(st_pt(fr, b_mid, h_mid + 0.16), (0.24 * SC, rake_len * 0.97 * SC, 0.12 * SC),
                  s_rot, rgb=C_YELLOW_STEP, mat_type=MAT_STEEL)
            # Recessed dark vomitory portal partway up the bowl (every 2nd aisle!)
            if ((k // aisle_step) % 2) == 0:
                vb = step_d0 + (step_d1 - step_d0) * 0.34
                vh = apron_h_m + (0.34 ** 1.08) * (seat_top_h_m - apron_h_m) + 1.35
                # Concrete beveled hood frame + dark-navy sector header + deep dark tunnel opening
                T.box(st_pt(fr, vb + 0.6, vh), (4.2 * SC, 2.2 * SC, 3.0 * SC), fr['rot'],
                      rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.14 * SC)
                T.box(st_pt(fr, vb - 0.45, vh + 1.15), (3.8 * SC, 0.22 * SC, 0.55 * SC), fr['rot'],
                      rgb=accent_band_rgb, mat_type=MAT_STEEL)
                T.box(st_pt(fr, vb - 0.35, vh - 0.18), (3.2 * SC, 0.9 * SC, 2.3 * SC), fr['rot'],
                      rgb=C_VOM_DARK, mat_type=MAT_CONCRETE, rough=0.95)

    # 4. OPTIONAL ELEVATED RECESSED MULLIONED-GLASS VIP / PRESS HOSPITALITY SKYBOX GALLERY
    if with_vip_glass:
        vip_b0 = depth_m - 4.6
        vip_b1 = depth_m + 0.3
        vip_h0 = seat_top_h_m + 0.6
        vip_h1 = seat_top_h_m + 4.3
        # Continuous glazed gallery box with projecting white floor/ceiling ledges
        g_prof = [
            (vip_b0 - 0.7, vip_h0 - 0.35), (vip_b0 - 0.7, vip_h0 + 0.25),
            (vip_b0 + 0.2, vip_h0 + 0.25), (vip_b0 + 0.2, vip_h1 - 0.35),
            (vip_b0 - 0.8, vip_h1 - 0.35), (vip_b0 - 0.8, vip_h1 + 0.25),
            (vip_b1, vip_h1 + 0.25), (vip_b1, vip_h0 - 0.35),
        ]
        g_specs = [
            (C_WHITE_ARCH, MAT_CONCRETE, 0.65, 0.0),
            (C_WHITE_ARCH, MAT_CONCRETE, 0.65, 0.0),
            (C_GLASS_VIP,  MAT_GLASS,    0.14, 0.0),  # front panoramic glass facade!
            (C_WHITE_ARCH, MAT_CONCRETE, 0.65, 0.0),
            (C_WHITE_ARCH, MAT_CONCRETE, 0.65, 0.0),
            (C_CONC_LT,    MAT_CONCRETE, 0.75, 0.0),
            (C_CONC_MID,   MAT_CONCRETE, 0.78, 0.0),
            (C_CONC_DARK,  MAT_CONCRETE, 0.85, 0.0),
        ]
        g3, gu = [], []
        for fr in frames:
            g3.append([st_pt(fr, bm, hm) for (bm, hm) in g_prof])
            gu.append([(fr['s_m'], bm, hm) for (bm, hm) in g_prof])
        T.quad_strip_closed(g3, gu, g_specs, cap_ends=True, smooth=False)
        # Crisp dark aluminum vertical glass mullions (Q)
        if is_q:
            for k in range(len(frames)):
                fr = frames[k]
                T.box(st_pt(fr, vip_b0 + 0.05, (vip_h0 + vip_h1) * 0.5),
                      (0.24 * SC, 0.42 * SC, (vip_h1 - vip_h0 - 0.4) * SC),
                      fr['rot'], rgb=C_STEEL_DARK, mat_type=MAT_STEEL)

    # 5. REAR ARCHITECTURAL CONCRETE COLONNADE / RAKER BUTTRESSES & END SHEAR WALLS
    pier_step = max(1, int(round(16.0 / (total_len_m / n_b)))) if is_q else max(2, int(round(26.0 / (total_len_m / n_b))))
    for k in range(0, len(frames), pier_step):
        fr = frames[k]
        # Rear concrete structural buttress column
        h_pier = rear_wall_h + (3.2 if with_vip_glass else 0.0)
        T.box(st_pt(fr, depth_m + 0.55, h_pier * 0.5 - 1.0),
              (0.95 * SC, 1.85 * SC, (h_pier + 2.0) * SC),
              fr['rot'], rgb=C_CONC_LT, mat_type=MAT_CONCRETE)
        if is_q:
            # Diagonal structural concrete raker strut under rear overhang
            T.cyl(st_pt(fr, depth_m - 4.2, -1.5), st_pt(fr, depth_m + 0.4, h_pier * 0.62),
                  0.36 * SC, 0.30 * SC, segs=6, rgb=C_CONC_DARK, mat_type=MAT_CONCRETE, cap0=False, cap1=False, smooth=False)

    # Beveled End Shear Walls (flanking both ends cleanly)
    for end_idx in (0, -1):
        fr = frames[end_idx]
        T.box(st_pt(fr, depth_m * 0.52, (apron_h_m + seat_top_h_m) * 0.42),
              (0.85 * SC, (depth_m + 0.4) * SC, (seat_top_h_m * 0.85 + 2.5) * SC),
              fr['rot'], rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.14 * SC)
        if with_stair_towers:
            # Architectural concrete + recessed vertical glass stair tower at both ends
            side_sgn = -1.0 if end_idx == 0 else 1.0
            th = (roof_h_back_m if roof_mode != 'none' else rear_wall_h) + 1.8
            T.box(st_pt(fr, depth_m - 2.2, th * 0.5 - 1.0, along_m=side_sgn * 3.4),
                  (5.8 * SC, 6.4 * SC, (th + 2.0) * SC),
                  fr['rot'], rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.20 * SC)
            T.box(st_pt(fr, depth_m - 5.45, th * 0.52, along_m=side_sgn * 3.4),
                  (2.2 * SC, 0.35 * SC, (th * 0.78) * SC),
                  fr['rot'], rgb=C_GLASS_VIP, mat_type=MAT_GLASS)
            # Rooftop cap lip
            T.box(st_pt(fr, depth_m - 2.2, th + 0.25, along_m=side_sgn * 3.4),
                  (6.4 * SC, 7.0 * SC, 0.55 * SC),
                  fr['rot'], rgb=C_WHITE_ARCH, mat_type=MAT_ROOF, bevel=0.08 * SC)

    # 6. CANTILEVERED STEEL-TRUSS WING ROOF + 24-SEG CYLINDRICAL COLUMNS + EXPOSED TRUSSES
    if roof_mode in ('full', 'upper_canopy'):
        r_b0 = -roof_overhang_m if roof_mode == 'full' else (depth_m * 0.32)
        r_b1 = depth_m + 1.8
        # Aerodynamic chamfered wing-roof cross-section (sleek white front fascia + standing-seam top + cool soffit)
        r_prof = [
            (r_b0,        roof_h_front_m - 0.15),
            (r_b0 - 0.35, roof_h_front_m + 0.55),
            (r_b0 + 0.15, roof_h_front_m + 1.15),
            (r_b1,        roof_h_back_m  + 0.75),
            (r_b1 + 0.25, roof_h_back_m  + 0.10),
            (r_b1 - 0.4,  roof_h_back_m  - 0.35),
            (r_b0 + 0.5,  roof_h_front_m - 0.35),
        ]
        r_specs = [
            (C_WHITE_ARCH,  MAT_ROOF,  0.38, 0.0),  # front fascia lower bevel
            (C_WHITE_ARCH,  MAT_ROOF,  0.38, 0.0),  # front fascia vertical face
            (C_ROOF_SILVER, MAT_ROOF,  0.42, 0.0),  # standing-seam upper deck
            (C_WHITE_ARCH,  MAT_ROOF,  0.40, 0.0),  # rear fascia
            (C_STEEL_DARK,  MAT_STEEL, 0.50, 0.0),  # rear drip trim
            (C_ROOF_SOFFIT, MAT_ROOF,  0.68, 0.0),  # shaded roof underside soffit!
            (accent_band_rgb, MAT_STEEL, 0.42, 0.2),# crisp colored fascia underside lip!
        ]
        r3, ru = [], []
        for fr in frames:
            r3.append([st_pt(fr, bm, hm) for (bm, hm) in r_prof])
            ru.append([(fr['s_m'], bm, hm) for (bm, hm) in r_prof])
        T.quad_strip_closed(r3, ru, r_specs, cap_ends=True, smooth=False)

        # Exposed underside structural steel trusses, longitudinal purlins & 24-seg cylindrical columns!
        truss_step = max(1, int(round(16.0 / (total_len_m / n_b)))) if is_q else max(2, int(round(26.0 / (total_len_m / n_b))))
        col_b = depth_m + 0.6
        for k in range(0, len(frames), truss_step):
            fr = frames[k]
            # 24-seg cylindrical tubular steel support column + flanged concrete pedestal + top steel collar!
            col_z0 = seat_top_h_m * 0.25 if roof_mode == 'upper_canopy' else -1.5
            T.cyl(st_pt(fr, col_b, col_z0), st_pt(fr, col_b, roof_h_back_m + 0.2),
                  0.42 * SC, 0.38 * SC, segs=col_segs, rgb=C_STEEL_LT, mat_type=MAT_STEEL, cap0=False)
            if is_q:
                # Flanged steel base collar & top capital ring
                T.cyl(st_pt(fr, col_b, max(0.0, col_z0)), st_pt(fr, col_b, max(0.0, col_z0) + 0.9),
                      0.68 * SC, 0.56 * SC, segs=col_segs, rgb=C_CONC_DARK, mat_type=MAT_CONCRETE, cap0=False)
                T.cyl(st_pt(fr, col_b, roof_h_back_m - 0.6), st_pt(fr, col_b, roof_h_back_m + 0.1),
                      0.62 * SC, 0.62 * SC, segs=col_segs, rgb=C_STEEL_DARK, mat_type=MAT_STEEL, cap0=False, cap1=False)
            # Main cantilever upper & lower steel truss chords under roof
            p_bk_top = st_pt(fr, col_b, roof_h_back_m - 0.15)
            p_bk_bot = st_pt(fr, col_b, roof_h_back_m - 2.35)
            p_fr_tip = st_pt(fr, r_b0 + 1.0, roof_h_front_m - 0.35)
            T.cyl(p_bk_top, p_fr_tip, 0.24 * SC, 0.16 * SC, segs=8 if is_q else 6, rgb=C_STEEL_DARK, mat_type=MAT_STEEL, cap0=False, cap1=False)
            T.cyl(p_bk_bot, p_fr_tip, 0.26 * SC, 0.15 * SC, segs=8 if is_q else 6, rgb=C_STEEL_MID, mat_type=MAT_STEEL, cap0=False, cap1=False)
            if is_q:
                # Diagonal truss web struts + rear tension tie-back!
                for u_w in (0.28, 0.58):
                    p_u = Vector(p_bk_top).lerp(Vector(p_fr_tip), u_w)
                    p_d = Vector(p_bk_bot).lerp(Vector(p_fr_tip), u_w - 0.14)
                    T.cyl(tuple(p_u), tuple(p_d), 0.11 * SC, 0.11 * SC, segs=6, rgb=C_STEEL_MID, mat_type=MAT_STEEL, cap0=False, cap1=False)
                # External steel diagonal backstay bracing column to rear plinth
                T.cyl(st_pt(fr, col_b, roof_h_back_m - 1.2), st_pt(fr, col_b + 3.2, max(0.0, col_z0)),
                      0.18 * SC, 0.18 * SC, segs=6, rgb=C_STEEL_DARK, mat_type=MAT_STEEL, cap0=False, cap1=False)

        # Longitudinal underside steel purlin beams + roof-edge LED stadium light pods (Q)
        if is_q:
            for pf in (0.28, 0.65):
                pb = r_b0 + pf * (r_b1 - r_b0)
                ph = roof_h_front_m + pf * (roof_h_back_m - roof_h_front_m) - 0.65
                p_pts = []
                p_uv = []
                for fr in frames:
                    p_pts.append([
                        st_pt(fr, pb - 0.16, ph - 0.24), st_pt(fr, pb - 0.16, ph + 0.12),
                        st_pt(fr, pb + 0.16, ph + 0.12), st_pt(fr, pb + 0.16, ph - 0.24),
                    ])
                    p_uv.append([(fr['s_m'], pb, ph)] * 4)
                T.quad_strip_closed(p_pts, p_uv, [(C_STEEL_DARK, MAT_STEEL, 0.48, 0.0)] * 4, cap_ends=True)
            if roof_mode == 'full':
                # Sleek roof-lip stadium LED floodlight housings facing the track!
                for k in range(1, len(frames) - 1, 2):
                    fr = frames[k]
                    l_rot = fr['rot'] @ Matrix.Rotation(math.radians(-22.0), 3, 'X')
                    T.box(st_pt(fr, r_b0 - 0.15, roof_h_front_m + 1.45), (2.2 * SC, 0.75 * SC, 0.65 * SC),
                          l_rot, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
                    T.box(st_pt(fr, r_b0 - 0.52, roof_h_front_m + 1.38), (1.9 * SC, 0.16 * SC, 0.42 * SC),
                          l_rot, rgb=C_LAMP_WARM, mat_type=MAT_STEEL)


def build_sudtribune_oberrang(T, ctx, ctrl_pts_map, face_target_map, lod='q'):
    """Builds the ICONIC towering 43m double-deck Hockenheimring Sudtribune Oberrang + Unterrang!
    Motodrom Cathedral Architecture:
      - Lower Bowl (Unterrang): 8 stepped concrete tiers + vomitories + stair aisles
      - Mid-Level Concourse & Panoramic Mullioned-Glass VIP Hospitality Deck (14m..19m)
      - Soaring Steep Upper Bowl (Oberrang): 11 stepped concrete tiers rising 19m..34m
      - Monumental Sweeping Cantilevered Space-Frame Wing Roof (37m..43.5m) with exposed
        deep steel trusses, longitudinal purlins, white architectural fascia & Hockenheim blue trim
      - Towering 24-seg cylindrical steel masts + diagonal tension roof stays + monumental
        rear concrete buttress colonnade + twin sculpted vertical stair cores!
    """
    is_q = (lod == 'q')
    n_b = 20 if is_q else 7
    col_segs = 24 if is_q else 12
    frames = compute_station_frames(ctx, ctrl_pts_map, n_b, face_target_map, smooth_passes=2)
    total_len_m = frames[-1]['s_m']

    depth_m = 45.0
    foot_z = -2.8
    apron_h = 3.0
    low_d0, low_d1 = 1.6, 17.5
    low_h1 = 12.2
    vip_h0, vip_h1 = 12.2, 17.2
    up_d0, up_d1 = 13.5, 39.5
    up_h0, up_h1 = 17.6, 33.8
    roof_h_front, roof_h_back = 42.8, 37.5

    # 1. LOWER BOWL (UNTERRANG) + MID CONCOURSE + REAR PODIUM BASE
    n_low = 7 if is_q else 4
    p_low = [(0.0, foot_z), (0.0, apron_h - 1.1), (0.0, apron_h - 0.3), (-0.2, apron_h), (low_d0, apron_h)]
    s_low = [('conc_dk', -1), ('accent', -1), ('conc_lt', -1), ('conc_mid', -1), ('riser', 0)]
    for k in range(n_low):
        u0, u1 = k / float(n_low), (k + 1) / float(n_low)
        b0 = low_d0 + u0 * (low_d1 - low_d0)
        b1 = low_d0 + u1 * (low_d1 - low_d0)
        h1 = apron_h + u1 * (low_h1 - apron_h)
        if is_q:
            bm_s = b0 + (b1 - b0) * 0.35
            bm_b = b0 + (b1 - b0) * 0.85
            p_low.append((b0, h1)); s_low.append(('conc_mid', -1))
            p_low.append((bm_s, h1)); s_low.append(('seat_low', k))
            p_low.append((bm_s, h1 + 0.32)); s_low.append(('seat_low', k))
            p_low.append((bm_b, h1 + 0.44)); s_low.append(('seat_low_dk', k))
            p_low.append((b1, h1 + 0.08)); s_low.append(('riser', k + 1) if k + 1 < n_low else ('conc_mid', -1))
        else:
            p_low.append((b0, h1)); s_low.append(('seat_low', k))
            p_low.append((b1, h1)); s_low.append(('riser', k + 1) if k + 1 < n_low else ('conc_mid', -1))
    p_low.extend([(depth_m, low_h1), (depth_m, foot_z)])
    s_low.extend([('conc_dk', -1), ('conc_dk', -1)])

    Pl = len(p_low)
    st3, stu = [], []
    for fr in frames:
        st3.append([st_pt(fr, bm, hm) for (bm, hm) in p_low])
        stu.append([(fr['s_m'], bm, hm) for (bm, hm) in p_low])

    pal_low = (C_HOC_BLUE, C_SEAT_CHAR, C_HOC_RED, C_HOC_BLUE_LT)

    def low_spec(si, pi):
        kind, ti = s_low[pi]
        if kind in ('seat_low', 'seat_low_dk'):
            c = pal_low[(si // max(1, n_b // 4)) % len(pal_low)]
            if kind == 'seat_low_dk':
                c = tuple(x * 0.72 for x in c)
            return (c, MAT_SEAT, 0.58, 0.0)
        if kind == 'accent':
            return (C_HOC_RED, MAT_STEEL, 0.42, 0.2)
        if kind == 'riser':
            return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)
        if kind == 'conc_lt':
            return (C_CONC_LT, MAT_CONCRETE, 0.78, 0.0)
        if kind == 'conc_dk':
            return (C_CONC_DARK, MAT_CONCRETE, 0.88, 0.0)
        return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)

    T.quad_strip_closed(st3, stu, low_spec, cap_ends=True)

    # 2. MID-LEVEL PANORAMIC GLAZED VIP / HOSPITALITY SUITE GALLERY (12.2m..17.6m)
    v_prof = [
        (low_d1 - 1.2, vip_h0), (low_d1 - 1.2, vip_h0 + 0.45),
        (low_d1 + 0.6, vip_h0 + 0.45), (low_d1 + 0.6, vip_h1 - 0.35),
        (up_d0 - 0.8, vip_h1 - 0.35), (up_d0 - 0.8, up_h0 + 0.35),
        (depth_m + 0.5, up_h0 + 0.35), (depth_m + 0.5, vip_h0),
    ]
    v_specs = [
        (C_WHITE_ARCH, MAT_CONCRETE, 0.65, 0.0),
        (C_CONC_MID,   MAT_CONCRETE, 0.78, 0.0),
        (C_GLASS_VIP,  MAT_GLASS,    0.14, 0.0),  # panoramic dark mullioned VIP glass!
        (C_ROOF_SOFFIT, MAT_CONCRETE, 0.72, 0.0),
        (C_WHITE_ARCH, MAT_ROOF,     0.42, 0.0),  # cantilevered upper-deck concrete fascia!
        (C_CONC_LT,    MAT_CONCRETE, 0.76, 0.0),
        (C_CONC_MID,   MAT_CONCRETE, 0.80, 0.0),
        (C_CONC_DARK,  MAT_CONCRETE, 0.86, 0.0),
    ]
    v3, vu = [], []
    for fr in frames:
        v3.append([st_pt(fr, bm, hm) for (bm, hm) in v_prof])
        vu.append([(fr['s_m'], bm, hm) for (bm, hm) in v_prof])
    T.quad_strip_closed(v3, vu, v_specs, cap_ends=True)

    # 3. SOARING STEEP UPPER BOWL (OBERRANG: 17.6m..33.8m)
    n_up = 10 if is_q else 5
    p_up = [(up_d0 - 0.3, up_h0 - 0.4), (up_d0 - 0.3, up_h0 + 1.15), (up_d0 + 0.9, up_h0 + 1.15)]
    s_up = [('accent_up', -1), ('conc_lt', -1), ('riser', 0)]
    for k in range(n_up):
        u0, u1 = k / float(n_up), (k + 1) / float(n_up)
        b0 = (up_d0 + 0.9) + u0 * (up_d1 - (up_d0 + 0.9))
        b1 = (up_d0 + 0.9) + u1 * (up_d1 - (up_d0 + 0.9))
        h1 = (up_h0 + 1.15) + (u1 ** 1.06) * (up_h1 - (up_h0 + 1.15))
        if is_q:
            bm_s = b0 + (b1 - b0) * 0.35
            bm_b = b0 + (b1 - b0) * 0.85
            p_up.append((b0, h1)); s_up.append(('conc_mid', -1))
            p_up.append((bm_s, h1)); s_up.append(('seat_up', k))
            p_up.append((bm_s, h1 + 0.34)); s_up.append(('seat_up', k))
            p_up.append((bm_b, h1 + 0.46)); s_up.append(('seat_up_dk', k))
            p_up.append((b1, h1 + 0.08)); s_up.append(('riser', k + 1) if k + 1 < n_up else ('conc_mid', -1))
        else:
            p_up.append((b0, h1)); s_up.append(('seat_up', k))
            p_up.append((b1, h1)); s_up.append(('riser', k + 1) if k + 1 < n_up else ('conc_mid', -1))
    p_up.extend([
        (depth_m - 0.4, up_h1), (depth_m - 0.4, up_h1 + 2.6),
        (depth_m + 0.6, up_h1 + 2.6), (depth_m + 0.6, up_h0),
    ])
    s_up.extend([('conc_lt', -1), ('conc_lt', -1), ('conc_dk', -1), ('conc_dk', -1)])

    Pu = len(p_up)
    u3, uu = [], []
    for fr in frames:
        u3.append([st_pt(fr, bm, hm) for (bm, hm) in p_up])
        uu.append([(fr['s_m'], bm, hm) for (bm, hm) in p_up])

    pal_up = (C_HOC_BLUE, C_NAVY, C_HOC_BLUE_LT, C_HOC_RED, C_SEAT_CHAR)

    def up_spec(si, pi):
        kind, ti = s_up[pi]
        if kind in ('seat_up', 'seat_up_dk'):
            c = pal_up[(si // max(1, n_b // 5)) % len(pal_up)]
            if kind == 'seat_up_dk':
                c = tuple(x * 0.72 for x in c)
            elif ti % 3 == 0:
                c = tuple(min(1.0, x * 1.10) for x in c)
            return (c, MAT_SEAT, 0.58, 0.0)
        if kind == 'accent_up':
            return (C_NAVY, MAT_STEEL, 0.40, 0.2)
        if kind == 'riser':
            return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)
        if kind == 'conc_lt':
            return (C_CONC_LT, MAT_CONCRETE, 0.78, 0.0)
        if kind == 'conc_dk':
            return (C_CONC_DARK, MAT_CONCRETE, 0.88, 0.0)
        return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)

    T.quad_strip_closed(u3, uu, up_spec, cap_ends=True)

    # 4. MONUMENTAL CANTILEVERED SPACE-FRAME ROOF CANOPY (sweeping from b=6m to b=47m!)
    r_b0, r_b1 = 6.5, depth_m + 2.6
    r_prof = [
        (r_b0,        roof_h_front - 0.35),
        (r_b0 - 0.55, roof_h_front + 0.65),
        (r_b0 + 0.25, roof_h_front + 1.55),
        (r_b1,        roof_h_back  + 1.05),
        (r_b1 + 0.4,  roof_h_back  + 0.10),
        (r_b1 - 0.6,  roof_h_back  - 0.55),
        (r_b0 + 0.8,  roof_h_front - 0.65),
    ]
    r_specs = [
        (C_WHITE_ARCH,  MAT_ROOF,  0.36, 0.0),
        (C_WHITE_ARCH,  MAT_ROOF,  0.36, 0.0),
        (C_ROOF_SILVER, MAT_ROOF,  0.40, 0.0),
        (C_WHITE_ARCH,  MAT_ROOF,  0.40, 0.0),
        (C_STEEL_DARK,  MAT_STEEL, 0.48, 0.0),
        (C_ROOF_SOFFIT, MAT_ROOF,  0.66, 0.0),
        (C_HOC_BLUE,    MAT_STEEL, 0.40, 0.2),
    ]
    r3, ru = [], []
    for fr in frames:
        r3.append([st_pt(fr, bm, hm) for (bm, hm) in r_prof])
        ru.append([(fr['s_m'], bm, hm) for (bm, hm) in r_prof])
    T.quad_strip_closed(r3, ru, r_specs, cap_ends=True)

    # 5. TOWERING 24-SEG STEEL COLUMNS, EXPOSED ROOF TRUSSES, TENSION STAYS & STAIR CORES
    truss_step = 2 if is_q else 2
    col_b = depth_m + 1.2
    for k in range(0, len(frames), truss_step):
        fr = frames[k]
        # Towering 24-seg cylindrical steel mast column rising ABOVE roof to anchor tension stays!
        mast_top = roof_h_back + 7.2
        T.cyl(st_pt(fr, col_b, -2.0), st_pt(fr, col_b, mast_top),
              0.68 * SC, 0.52 * SC, segs=col_segs, rgb=C_STEEL_LT, mat_type=MAT_STEEL)
        # Flanged concrete pedestal & mast cap
        T.cyl(st_pt(fr, col_b, -2.0), st_pt(fr, col_b, 3.2),
              1.15 * SC, 0.92 * SC, segs=col_segs, rgb=C_CONC_DARK, mat_type=MAT_CONCRETE)
        # Top tension cable stay from mast tip out to front roof canopy!
        T.cyl(st_pt(fr, col_b, mast_top - 0.6), st_pt(fr, r_b0 + 6.5, roof_h_front + 1.35),
              0.14 * SC, 0.14 * SC, segs=8 if is_q else 6, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
        if is_q:
            # Secondary mid stay + rear anchor stay
            T.cyl(st_pt(fr, col_b, mast_top - 0.6), st_pt(fr, (r_b0 + r_b1) * 0.5, (roof_h_front + roof_h_back) * 0.5 + 1.2),
                  0.12 * SC, 0.12 * SC, segs=8, rgb=C_STEEL_MID, mat_type=MAT_STEEL)
            T.cyl(st_pt(fr, col_b, mast_top - 0.6), st_pt(fr, col_b + 5.0, 2.0),
                  0.16 * SC, 0.16 * SC, segs=8, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
        # Deep exposed underside cantilever steel space-frame trusses
        p_bk_top = st_pt(fr, col_b, roof_h_back - 0.3)
        p_bk_bot = st_pt(fr, col_b, roof_h_back - 3.6)
        p_fr_tip = st_pt(fr, r_b0 + 1.4, roof_h_front - 0.6)
        T.cyl(p_bk_top, p_fr_tip, 0.34 * SC, 0.20 * SC, segs=10 if is_q else 6, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
        T.cyl(p_bk_bot, p_fr_tip, 0.36 * SC, 0.18 * SC, segs=10 if is_q else 6, rgb=C_STEEL_MID, mat_type=MAT_STEEL)
        if is_q:
            for u_w in (0.20, 0.42, 0.64, 0.82):
                p_u = Vector(p_bk_top).lerp(Vector(p_fr_tip), u_w)
                p_d = Vector(p_bk_bot).lerp(Vector(p_fr_tip), u_w - 0.12)
                T.cyl(tuple(p_u), tuple(p_d), 0.14 * SC, 0.14 * SC, segs=6, rgb=C_STEEL_MID, mat_type=MAT_STEEL)
            # Rear architectural concrete buttress pier
            T.box(st_pt(fr, depth_m + 0.6, up_h1 * 0.48), (1.35 * SC, 2.6 * SC, (up_h1 + 2.0) * SC),
                  fr['rot'], rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.14 * SC)

    # Vertical stair aisles + vomitory portals + VIP mullions (Q)
    if is_q:
        for k in range(1, len(frames) - 1, 2):
            fr = frames[k]
            # Upper deck stair aisle
            bm = (up_d0 + 0.9 + up_d1) * 0.5
            hm = (up_h0 + 1.15 + up_h1) * 0.5 + 0.36
            rl = math.hypot(up_d1 - (up_d0 + 0.9), up_h1 - (up_h0 + 1.15))
            ra = math.atan2(up_h1 - (up_h0 + 1.15), up_d1 - (up_d0 + 0.9))
            s_rot = fr['rot'] @ Matrix.Rotation(ra, 3, 'X')
            T.box(st_pt(fr, bm, hm), (2.0 * SC, rl * SC, 0.5 * SC), s_rot,
                  rgb=C_CONC_STAIR, mat_type=MAT_CONCRETE, bevel=0.05 * SC)
            # Lower deck vomitory tunnel
            vb = low_d0 + (low_d1 - low_d0) * 0.42
            vh = apron_h + 0.42 * (low_h1 - apron_h) + 1.4
            T.box(st_pt(fr, vb + 0.5, vh), (4.4 * SC, 2.2 * SC, 3.0 * SC), fr['rot'],
                  rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.14 * SC)
            T.box(st_pt(fr, vb - 0.35, vh - 0.18), (3.4 * SC, 0.85 * SC, 2.35 * SC), fr['rot'],
                  rgb=C_VOM_DARK, mat_type=MAT_CONCRETE)
        # VIP glass vertical mullions & roof-lip LED floodlight pods + upper balcony safety rail
        for fr in frames:
            T.box(st_pt(fr, low_d1 + 0.45, (vip_h0 + vip_h1) * 0.5),
                  (0.28 * SC, 0.45 * SC, (vip_h1 - vip_h0 - 0.6) * SC),
                  fr['rot'], rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
        # Upper-deck balcony tubular handrail
        ub_uv = [[(fr['s_m'], up_d0, up_h0 + 1.8)] * 4 for fr in frames]
        ub_pts = [[st_pt(fr, up_d0 - 0.25, up_h0 + 1.75), st_pt(fr, up_d0 - 0.25, up_h0 + 1.92),
                   st_pt(fr, up_d0 - 0.10, up_h0 + 1.92), st_pt(fr, up_d0 - 0.10, up_h0 + 1.75)] for fr in frames]
        T.quad_strip_closed(ub_pts, ub_uv, [(C_STEEL_LT, MAT_STEEL, 0.35, 0.0)] * 4, cap_ends=True)
        for k in range(1, len(frames) - 1, 2):
            fr = frames[k]
            l_rot = fr['rot'] @ Matrix.Rotation(math.radians(-24.0), 3, 'X')
            T.box(st_pt(fr, r_b0 - 0.2, roof_h_front + 1.85), (2.6 * SC, 0.85 * SC, 0.75 * SC),
                  l_rot, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
            T.box(st_pt(fr, r_b0 - 0.62, roof_h_front + 1.78), (2.2 * SC, 0.18 * SC, 0.48 * SC),
                  l_rot, rgb=C_LAMP_WARM, mat_type=MAT_STEEL)
        # Twin sculptural cylindrical/beveled concrete end stair cores
        for end_idx in (0, -1):
            fr = frames[end_idx]
            sgn = -1.0 if end_idx == 0 else 1.0
            T.cyl(st_pt(fr, depth_m - 4.0, -2.5, along_m=sgn * 4.5),
                  st_pt(fr, depth_m - 4.0, up_h1 + 3.5, along_m=sgn * 4.5),
                  4.4 * SC, 4.2 * SC, segs=24, rgb=C_CONC_LT, mat_type=MAT_CONCRETE)
            T.cyl(st_pt(fr, depth_m - 4.0, up_h1 + 3.4, along_m=sgn * 4.5),
                  st_pt(fr, depth_m - 4.0, up_h1 + 4.4, along_m=sgn * 4.5),
                  4.8 * SC, 4.6 * SC, segs=24, rgb=C_WHITE_ARCH, mat_type=MAT_ROOF)


def build_mercedes_tribune(T, ctx, center_map, axis_map, face_target_map,
                           length_m=138.0, depth_m=34.5, lod='q'):
    """Builds the iconic sweeping modern Mercedes-Arena Grandstand (STRICTLY DE-BRANDED!).
    Signature Film-Reference Architecture:
      - Monumental double-deck stadium seating bowl (lower + steep upper deck) in sleek
        silver, charcoal & Hockenheim-blue seating blocks
      - Recessed panoramic dark mullioned-glass VIP / hospitality skybox gallery running
        the full 138m length with projecting silver-white architectural slabs
      - Sculptural cambered airfoil white/silver cantilevered wing roof (rising gracefully
        in an arch toward the center!) with exposed curved transverse arch ribs underneath
      - Signature TWIN RAKED 24-SEGMENT TUBULAR STEEL MASTS soaring 41m high with taut
        diagonal steel cable stays suspending the forward canopy edge
      - Rear angled architectural concrete buttress piers & flanking glass-slit stair towers!
    """
    is_q = (lod == 'q')
    n_b = 22 if is_q else 8
    col_segs = 24 if is_q else 12

    ax = np.array(axis_map, dtype=np.float64)
    ax /= np.linalg.norm(ax)
    c = np.array(center_map, dtype=np.float64)
    p0 = c - ax * (length_m * 0.5 * SC)
    p1 = c + ax * (length_m * 0.5 * SC)
    # Build gentle architectural front polyline (straight with crisp bays)
    frames = compute_station_frames(ctx, [p0, p1], n_b, face_target_map, smooth_passes=0)

    foot_z = -2.6
    apron_h = 3.2
    low_d0, low_d1 = 1.8, 15.0
    low_h1 = 11.4
    vip_h0, vip_h1 = 11.4, 15.6
    up_d0, up_d1 = 11.5, 31.0
    up_h0, up_h1 = 16.0, 28.8

    # 1. LOWER DECK BOWL + APRON
    n_low = 7 if is_q else 4
    p_low = [(0.0, foot_z), (0.0, apron_h - 1.2), (0.0, apron_h - 0.35), (-0.25, apron_h), (low_d0, apron_h)]
    s_low = [('conc_dk', -1), ('accent', -1), ('white', -1), ('conc_mid', -1), ('riser', 0)]
    for k in range(n_low):
        u0, u1 = k / float(n_low), (k + 1) / float(n_low)
        b0 = low_d0 + u0 * (low_d1 - low_d0)
        b1 = low_d0 + u1 * (low_d1 - low_d0)
        h1 = apron_h + u1 * (low_h1 - apron_h)
        if is_q:
            bm_s = b0 + (b1 - b0) * 0.35
            bm_b = b0 + (b1 - b0) * 0.85
            p_low.append((b0, h1)); s_low.append(('conc_mid', -1))
            p_low.append((bm_s, h1)); s_low.append(('seat', k))
            p_low.append((bm_s, h1 + 0.32)); s_low.append(('seat', k))
            p_low.append((bm_b, h1 + 0.44)); s_low.append(('seat_dk', k))
            p_low.append((b1, h1 + 0.08)); s_low.append(('riser', k + 1) if k + 1 < n_low else ('conc_mid', -1))
        else:
            p_low.append((b0, h1)); s_low.append(('seat', k))
            p_low.append((b1, h1)); s_low.append(('riser', k + 1) if k + 1 < n_low else ('conc_mid', -1))
    p_low.extend([(depth_m, low_h1), (depth_m, foot_z)])
    s_low.extend([('conc_dk', -1), ('conc_dk', -1)])

    Pl = len(p_low)
    st3, stu = [], []
    for fr in frames:
        st3.append([st_pt(fr, bm, hm) for (bm, hm) in p_low])
        stu.append([(fr['s_m'], bm, hm) for (bm, hm) in p_low])

    pal = (C_SEAT_CHAR, C_HOC_BLUE, C_NAVY, C_HOC_BLUE_LT, C_SEAT_CHAR)

    def m_low_spec(si, pi):
        kind, ti = s_low[pi]
        if kind in ('seat', 'seat_dk'):
            c_s = pal[(si // max(1, n_b // 5)) % len(pal)]
            if kind == 'seat_dk':
                c_s = tuple(x * 0.72 for x in c_s)
            elif ti % 3 == 0:
                c_s = tuple(min(1.0, x * 1.12) for x in c_s)
            return (c_s, MAT_SEAT, 0.55, 0.0)
        if kind == 'accent':
            return (C_NAVY, MAT_STEEL, 0.38, 0.2)
        if kind == 'white':
            return (C_WHITE_ARCH, MAT_ROOF, 0.42, 0.0)
        if kind == 'riser':
            return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)
        if kind == 'conc_dk':
            return (C_CONC_DARK, MAT_CONCRETE, 0.88, 0.0)
        return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)

    T.quad_strip_closed(st3, stu, m_low_spec, cap_ends=True)

    # 2. PANORAMIC DARK-GLASS VIP SKYBOX GALLERY (11.4m..16.0m)
    v_prof = [
        (low_d1 - 1.0, vip_h0), (low_d1 - 1.0, vip_h0 + 0.4),
        (low_d1 + 0.5, vip_h0 + 0.4), (low_d1 + 0.5, vip_h1 - 0.35),
        (up_d0 - 0.9, vip_h1 - 0.35), (up_d0 - 0.9, up_h0 + 0.35),
        (depth_m + 0.4, up_h0 + 0.35), (depth_m + 0.4, vip_h0),
    ]
    v_specs = [
        (C_WHITE_ARCH,  MAT_ROOF,     0.42, 0.0),
        (C_CONC_MID,    MAT_CONCRETE, 0.78, 0.0),
        (C_GLASS_VIP,   MAT_GLASS,    0.12, 0.0),
        (C_ROOF_SOFFIT, MAT_CONCRETE, 0.70, 0.0),
        (C_WHITE_ARCH,  MAT_ROOF,     0.38, 0.0),
        (C_STEEL_LT,    MAT_STEEL,    0.45, 0.0),
        (C_CONC_MID,    MAT_CONCRETE, 0.80, 0.0),
        (C_CONC_DARK,   MAT_CONCRETE, 0.86, 0.0),
    ]
    v3, vu = [], []
    for fr in frames:
        v3.append([st_pt(fr, bm, hm) for (bm, hm) in v_prof])
        vu.append([(fr['s_m'], bm, hm) for (bm, hm) in v_prof])
    T.quad_strip_closed(v3, vu, v_specs, cap_ends=True)

    # 3. STEEP UPPER DECK BOWL (16.0m..28.8m)
    n_up = 9 if is_q else 4
    p_up = [(up_d0 - 0.4, up_h0 - 0.3), (up_d0 - 0.4, up_h0 + 1.05), (up_d0 + 0.8, up_h0 + 1.05)]
    s_up = [('accent', -1), ('white', -1), ('riser', 0)]
    for k in range(n_up):
        u0, u1 = k / float(n_up), (k + 1) / float(n_up)
        b0 = (up_d0 + 0.8) + u0 * (up_d1 - (up_d0 + 0.8))
        b1 = (up_d0 + 0.8) + u1 * (up_d1 - (up_d0 + 0.8))
        h1 = (up_h0 + 1.05) + (u1 ** 1.06) * (up_h1 - (up_h0 + 1.05))
        if is_q:
            bm_s = b0 + (b1 - b0) * 0.35
            bm_b = b0 + (b1 - b0) * 0.85
            p_up.append((b0, h1)); s_up.append(('conc_mid', -1))
            p_up.append((bm_s, h1)); s_up.append(('seat', k))
            p_up.append((bm_s, h1 + 0.34)); s_up.append(('seat', k))
            p_up.append((bm_b, h1 + 0.46)); s_up.append(('seat_dk', k))
            p_up.append((b1, h1 + 0.08)); s_up.append(('riser', k + 1) if k + 1 < n_up else ('conc_mid', -1))
        else:
            p_up.append((b0, h1)); s_up.append(('seat', k))
            p_up.append((b1, h1)); s_up.append(('riser', k + 1) if k + 1 < n_up else ('conc_mid', -1))
    p_up.extend([
        (depth_m - 0.4, up_h1), (depth_m - 0.4, up_h1 + 2.2),
        (depth_m + 0.4, up_h1 + 2.2), (depth_m + 0.4, up_h0),
    ])
    s_up.extend([('conc_lt', -1), ('white', -1), ('conc_dk', -1), ('conc_dk', -1)])

    Pu = len(p_up)
    u3, uu = [], []
    for fr in frames:
        u3.append([st_pt(fr, bm, hm) for (bm, hm) in p_up])
        uu.append([(fr['s_m'], bm, hm) for (bm, hm) in p_up])

    def m_up_spec(si, pi):
        kind, ti = s_up[pi]
        if kind in ('seat', 'seat_dk'):
            c_s = pal[(si // max(1, n_b // 5)) % len(pal)]
            if kind == 'seat_dk':
                c_s = tuple(x * 0.72 for x in c_s)
            return (c_s, MAT_SEAT, 0.55, 0.0)
        if kind == 'accent':
            return (C_HOC_BLUE, MAT_STEEL, 0.38, 0.2)
        if kind == 'white':
            return (C_WHITE_ARCH, MAT_ROOF, 0.40, 0.0)
        if kind == 'riser':
            return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)
        if kind == 'conc_lt':
            return (C_CONC_LT, MAT_CONCRETE, 0.78, 0.0)
        if kind == 'conc_dk':
            return (C_CONC_DARK, MAT_CONCRETE, 0.88, 0.0)
        return (C_CONC_MID, MAT_CONCRETE, 0.82, 0.0)

    T.quad_strip_closed(u3, uu, m_up_spec, cap_ends=True)

    # 4. SIGNATURE SCULPTURAL CAMBERED AIRFOIL WHITE WING CANOPY ROOF!
    # Arches smoothly upward toward the center of the grandstand (classic Arena wing silhouette!)
    r3, ru = [], []
    r_specs = [
        (C_WHITE_ARCH,  MAT_ROOF,  0.34, 0.0),  # leading edge bevel
        (C_WHITE_ARCH,  MAT_ROOF,  0.34, 0.0),  # front upper airfoil
        (C_ROOF_SILVER, MAT_ROOF,  0.38, 0.0),  # mid upper airfoil
        (C_WHITE_ARCH,  MAT_ROOF,  0.38, 0.0),  # rear upper airfoil
        (C_STEEL_DARK,  MAT_STEEL, 0.48, 0.0),  # trailing edge trim
        (C_ROOF_SOFFIT, MAT_ROOF,  0.64, 0.0),  # rear soffit
        (C_ROOF_SOFFIT, MAT_ROOF,  0.64, 0.0),  # mid soffit
        (C_NAVY,        MAT_STEEL, 0.38, 0.2),  # sleek dark-navy underside leading accent
    ]
    for k, fr in enumerate(frames):
        u_len = k / float(n_b)
        arch = 3.2 * math.sin(u_len * math.pi)  # +3.2m graceful central arch!
        over = 3.8 + 2.4 * math.sin(u_len * math.pi)  # sweeping forward wing curve!
        b_le = 3.0 - over
        b_mid1 = 10.5
        b_mid2 = 23.0
        b_te = depth_m + 2.5
        h_le = 33.8 + arch
        h_m1 = 35.6 + arch
        h_m2 = 34.4 + arch * 0.75
        h_te = 31.2 + arch * 0.45
        prof = [
            (b_le,        h_le - 0.15),
            (b_le + 0.6,  h_le + 0.55),
            (b_mid1,      h_m1 + 0.75),
            (b_mid2,      h_m2 + 0.65),
            (b_te,        h_te + 0.35),
            (b_te - 0.5,  h_te - 0.45),
            (b_mid2,      h_m2 - 0.55),
            (b_mid1,      h_m1 - 0.55),
        ]
        r3.append([st_pt(fr, bm, hm) for (bm, hm) in prof])
        ru.append([(fr['s_m'], bm, hm) for (bm, hm) in prof])
    T.quad_strip_closed(r3, ru, r_specs, cap_ends=True, smooth=True)

    # 5. SIGNATURE TWIN RAKED 24-SEGMENT TUBULAR STEEL MASTS + CABLE STAYS + CURVED ARCH RIBS!
    mast_indices = [int(round(n_b * 0.24)), int(round(n_b * 0.76))]
    for mi in mast_indices:
        fr = frames[mi]
        u_len = mi / float(n_b)
        arch = 3.2 * math.sin(u_len * math.pi)
        # Dramatic raked tubular steel pylon mast leaning slightly backward (-back_m at top -> actually leaning forward or back!)
        p_base = st_pt(fr, depth_m + 1.8, -2.5)
        p_top  = st_pt(fr, depth_m - 1.5, 43.5 + arch)
        T.cyl(p_base, p_top, 0.85 * SC, 0.56 * SC, segs=col_segs, rgb=C_WHITE_ARCH, mat_type=MAT_STEEL)
        # Flanged concrete anchor plinth + steel mast collar rings
        T.cyl(st_pt(fr, depth_m + 1.8, -2.5), st_pt(fr, depth_m + 1.8, 3.8),
              1.65 * SC, 1.25 * SC, segs=col_segs, rgb=C_CONC_DARK, mat_type=MAT_CONCRETE)
        # Fan of taut diagonal steel cable stays out to wing canopy!
        for dk in (-3, -1, 1, 3):
            ti = max(0, min(n_b, mi + dk))
            tfr = frames[ti]
            tu = ti / float(n_b)
            tarch = 3.2 * math.sin(tu * math.pi)
            tover = 3.8 + 2.4 * math.sin(tu * math.pi)
            T.cyl(p_top, st_pt(tfr, 3.0 - tover + 3.5, 34.4 + tarch),
                  0.13 * SC, 0.13 * SC, segs=8 if is_q else 6, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
        # Heavy rear anchor backstay tension rod down to concrete tie-down block
        T.cyl(p_top, st_pt(fr, depth_m + 7.5, -1.5),
              0.24 * SC, 0.24 * SC, segs=10 if is_q else 6, rgb=C_STEEL_MID, mat_type=MAT_STEEL)
        T.box(st_pt(fr, depth_m + 7.5, 0.8), (2.8 * SC, 3.2 * SC, 3.6 * SC), fr['rot'],
              rgb=C_CONC_DARK, mat_type=MAT_CONCRETE, bevel=0.18 * SC)

    # Transverse exposed roof steel arch ribs & rear concrete buttresses
    rib_step = 2 if is_q else 2
    for k in range(0, len(frames), rib_step):
        fr = frames[k]
        u_len = k / float(n_b)
        arch = 3.2 * math.sin(u_len * math.pi)
        over = 3.8 + 2.4 * math.sin(u_len * math.pi)
        # Rear tubular steel column supporting trailing edge of wing
        T.cyl(st_pt(fr, depth_m + 0.8, -2.0), st_pt(fr, depth_m + 0.8, 31.2 + arch * 0.45),
              0.45 * SC, 0.40 * SC, segs=col_segs if (k % 4 == 0) else (12 if is_q else 8),
              rgb=C_STEEL_LT, mat_type=MAT_STEEL)
        # Exposed underside curved roof rib (2 segments following airfoil camber)
        pA = st_pt(fr, depth_m + 0.8, 30.7 + arch * 0.45)
        pB = st_pt(fr, 14.0, 34.8 + arch * 0.92)
        pC = st_pt(fr, 3.0 - over + 1.2, 33.4 + arch)
        T.cyl(pA, pB, 0.30 * SC, 0.26 * SC, segs=8 if is_q else 6, rgb=C_WHITE_ARCH, mat_type=MAT_STEEL)
        T.cyl(pB, pC, 0.26 * SC, 0.16 * SC, segs=8 if is_q else 6, rgb=C_WHITE_ARCH, mat_type=MAT_STEEL)
        if is_q:
            # Diagonal knee brace from column to rib
            T.cyl(st_pt(fr, depth_m + 0.8, 27.2 + arch * 0.4), st_pt(fr, depth_m - 6.0, 32.5 + arch * 0.6),
                  0.22 * SC, 0.20 * SC, segs=8, rgb=C_STEEL_MID, mat_type=MAT_STEEL)
            # Rear concrete buttress fin
            T.box(st_pt(fr, depth_m + 0.2, up_h1 * 0.48), (0.95 * SC, 2.2 * SC, (up_h1 + 2.0) * SC),
                  fr['rot'], rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.10 * SC)

    # Front safety rail, VIP mullions, stair aisles, vomitories & flanking glass-slit stair towers (Q)
    if is_q:
        # Front balustrade rail
        r_pts, r_uv = [], []
        for fr in frames:
            r_pts.append([
                st_pt(fr, 0.08, apron_h + 0.92), st_pt(fr, 0.08, apron_h + 1.06),
                st_pt(fr, 0.20, apron_h + 1.06), st_pt(fr, 0.20, apron_h + 0.92),
            ])
            r_uv.append([(fr['s_m'], 0.0, apron_h + 1.0)] * 4)
        T.quad_strip_closed(r_pts, r_uv, [(C_STEEL_LT, MAT_STEEL, 0.35, 0.0)] * 4, cap_ends=True)
        for k in range(1, len(frames) - 1, 3):
            fr = frames[k]
            # Upper stair aisle
            bm = (up_d0 + 0.8 + up_d1) * 0.5
            hm = (up_h0 + 1.05 + up_h1) * 0.5 + 0.34
            rl = math.hypot(up_d1 - (up_d0 + 0.8), up_h1 - (up_h0 + 1.05))
            ra = math.atan2(up_h1 - (up_h0 + 1.05), up_d1 - (up_d0 + 0.8))
            T.box(st_pt(fr, bm, hm), (1.9 * SC, rl * SC, 0.46 * SC),
                  fr['rot'] @ Matrix.Rotation(ra, 3, 'X'), rgb=C_CONC_STAIR, mat_type=MAT_CONCRETE)
            # Lower vomitory portal
            vb = low_d0 + (low_d1 - low_d0) * 0.42
            vh = apron_h + 0.42 * (low_h1 - apron_h) + 1.35
            T.box(st_pt(fr, vb + 0.5, vh), (4.2 * SC, 2.0 * SC, 2.9 * SC), fr['rot'],
                  rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.14 * SC)
            T.box(st_pt(fr, vb - 0.35, vh - 0.16), (3.2 * SC, 0.8 * SC, 2.25 * SC), fr['rot'],
                  rgb=C_VOM_DARK, mat_type=MAT_CONCRETE)
        # Mullions along VIP glass + upper balcony safety rail + wing-edge LED floodlight pods
        for fr in frames:
            T.box(st_pt(fr, low_d1 + 0.35, (vip_h0 + vip_h1) * 0.5),
                  (0.24 * SC, 0.42 * SC, (vip_h1 - vip_h0 - 0.5) * SC),
                  fr['rot'], rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
        mb_uv = [[(fr['s_m'], up_d0, up_h0 + 1.7)] * 4 for fr in frames]
        mb_pts = [[st_pt(fr, up_d0 - 0.35, up_h0 + 1.65), st_pt(fr, up_d0 - 0.35, up_h0 + 1.82),
                   st_pt(fr, up_d0 - 0.20, up_h0 + 1.82), st_pt(fr, up_d0 - 0.20, up_h0 + 1.65)] for fr in frames]
        T.quad_strip_closed(mb_pts, mb_uv, [(C_STEEL_LT, MAT_STEEL, 0.35, 0.0)] * 4, cap_ends=True)
        for k in range(2, len(frames) - 2, 3):
            fr = frames[k]
            u_len = k / float(n_b)
            arch = 3.2 * math.sin(u_len * math.pi)
            over = 3.8 + 2.4 * math.sin(u_len * math.pi)
            b_le = 3.0 - over
            l_rot = fr['rot'] @ Matrix.Rotation(math.radians(-22.0), 3, 'X')
            T.box(st_pt(fr, b_le + 0.1, 34.7 + arch), (2.4 * SC, 0.78 * SC, 0.65 * SC),
                  l_rot, rgb=C_STEEL_DARK, mat_type=MAT_STEEL)
            T.box(st_pt(fr, b_le - 0.32, 34.62 + arch), (2.0 * SC, 0.16 * SC, 0.42 * SC),
                  l_rot, rgb=C_LAMP_WARM, mat_type=MAT_STEEL)
        # Flanking architectural glass-slit stair towers
        for end_idx in (0, -1):
            fr = frames[end_idx]
            sgn = -1.0 if end_idx == 0 else 1.0
            T.box(st_pt(fr, depth_m - 3.5, up_h1 * 0.52, along_m=sgn * 3.8),
                  (6.2 * SC, 7.2 * SC, (up_h1 + 3.2) * SC),
                  fr['rot'], rgb=C_CONC_LT, mat_type=MAT_CONCRETE, bevel=0.22 * SC)
            T.box(st_pt(fr, depth_m - 7.15, up_h1 * 0.54, along_m=sgn * 3.8),
                  (2.4 * SC, 0.4 * SC, (up_h1 * 0.80) * SC),
                  fr['rot'], rgb=C_GLASS_LT, mat_type=MAT_GLASS)
            T.box(st_pt(fr, depth_m - 3.5, up_h1 + 1.8, along_m=sgn * 3.8),
                  (6.8 * SC, 7.8 * SC, 0.6 * SC),
                  fr['rot'], rgb=C_WHITE_ARCH, mat_type=MAT_ROOF, bevel=0.10 * SC)


# ---- All 6 Hockenheimring Grandstand Complexes Placement ----------------------------------------

def build_all_hockenheim_grandstands(ctx, lod='q'):
    T = TribuneBM()

    # 1. HAUPTTRIBUNE (Start/Finish Main Covered Grandstand, 144m, facing ENE toward #0..#90)
    # Verified clear of Start/Finish track (~75u clear) & FL_2 (-1280, +480) (~47u east of FL_2!)
    haupt_ctrl = [
        (-1168.0, 524.0),
        (-1225.0, 405.0),
        (-1283.0, 286.0),
    ]
    build_stadium_ribbon_stand(
        T, ctx, haupt_ctrl, face_target_map=(-1120.0, 420.0),
        n_bays=22, depth_m=25.5, apron_h_m=3.0, seat_top_h_m=15.0,
        n_tiers_q=10, n_tiers_p=5,
        sector_palette=(C_NAVY, C_HOC_BLUE, C_SEAT_CHAR, C_HOC_BLUE_LT, C_HOC_RED),
        accent_band_rgb=C_NAVY,
        roof_mode='full', roof_h_front_m=24.8, roof_h_back_m=21.2, roof_overhang_m=4.2,
        with_vip_glass=True, with_stair_towers=True, smooth_passes=0, lod=lod,
    )

    # 2. NORDTRIBUNE A / B / C (Turn 1 / Nordkurve Sweeping Covered Grandstand, ~340m)
    # Continues cleanly from north end of Haupttribune up past pit building and around Turn 1!
    nord_ctrl = [
        (-1292.0,  264.0),   # Nord C south end (near Haupttribune)
        (-1336.0,  160.0),   # Nord C mid
        (-1372.0,   58.0),   # Nord C north
        (-1398.0,  -36.0),   # Turn 1 entry
        (-1418.0, -118.0),   # Turn 1 apex (Nord B)
        (-1414.0, -188.0),   # Turn 1 mid-exit
        (-1378.0, -248.0),   # Nord A entry
        (-1296.0, -342.0),   # Nord A exit (cleanly south of m0[13] at Z=-395!)
    ]
    build_stadium_ribbon_stand(
        T, ctx, nord_ctrl, face_target_map=(-1220.0, -40.0),
        n_bays=32, depth_m=26.5, apron_h_m=2.8, seat_top_h_m=15.8,
        n_tiers_q=10, n_tiers_p=5,
        sector_palette=(C_HOC_BLUE, C_SEAT_CHAR, C_HOC_BLUE_LT, C_HOC_RED, C_NAVY),
        accent_band_rgb=C_HOC_BLUE,
        roof_mode='upper_canopy', roof_h_front_m=22.4, roof_h_back_m=19.8, roof_overhang_m=2.0,
        with_vip_glass=False, with_stair_towers=False, smooth_passes=2, lod=lod,
    )

    # 3A. SUDTRIBUNE WEST (Blocks F-H, connecting south from Haupttribune toward Sudkurve, ~182m)
    sud_w_ctrl = [
        (-1142.0, 554.0),    # South of Haupttribune
        (-1096.0, 648.0),
        (-1046.0, 742.0),
        (-1002.0, 826.0),
        ( -978.0, 874.0),    # Meets Sudtribune Oberrang smoothly
    ]
    build_stadium_ribbon_stand(
        T, ctx, sud_w_ctrl, face_target_map=(-910.0, 670.0),
        n_bays=20, depth_m=26.5, apron_h_m=2.8, seat_top_h_m=15.6,
        n_tiers_q=10, n_tiers_p=5,
        sector_palette=(C_HOC_BLUE, C_NAVY, C_HOC_RED, C_HOC_BLUE_LT, C_SEAT_CHAR),
        accent_band_rgb=C_HOC_BLUE,
        roof_mode='upper_canopy', roof_h_front_m=21.8, roof_h_back_m=19.4, roof_overhang_m=1.8,
        with_vip_glass=False, with_stair_towers=False, smooth_passes=2, lod=lod,
    )

    # 3B. SUDTRIBUNE OBERRANG + UNTERRANG (Iconic 43m Double-Deck Motodrom Cathedral Centerpiece!)
    sud_ober_ctrl = [
        (-976.0, 878.0),
        (-932.0, 910.0),
        (-878.0, 924.0),
        (-826.0, 920.0),
        (-778.0, 906.0),
    ]
    build_sudtribune_oberrang(T, ctx, sud_ober_ctrl, face_target_map=(-860.0, 740.0), lod=lod)

    # 3C. SUDTRIBUNE EAST (Blocks A-C, Motodrom Entry Wing, ~156m)
    # Verified 25m+ south (behind) FL_4 (-700, 810) & 34m+ south (behind) FL_1 (-620, 740)
    # and 130u+ clear of Radio Tower (-404, 754) & Jumbotron (-412, 679)!
    sud_e_ctrl = [
        (-774.0, 904.0),
        (-714.0, 868.0),
        (-650.0, 826.0),
        (-590.0, 784.0),
        (-536.0, 748.0),
    ]
    build_stadium_ribbon_stand(
        T, ctx, sud_e_ctrl, face_target_map=(-740.0, 720.0),
        n_bays=20, depth_m=26.0, apron_h_m=2.8, seat_top_h_m=15.6,
        n_tiers_q=10, n_tiers_p=5,
        sector_palette=(C_HOC_RED, C_SEAT_CHAR, C_HOC_BLUE, C_NAVY, C_HOC_BLUE_LT),
        accent_band_rgb=C_HOC_RED,
        roof_mode='upper_canopy', roof_h_front_m=21.8, roof_h_back_m=19.4, roof_overhang_m=1.8,
        with_vip_glass=False, with_stair_towers=False, smooth_passes=2, lod=lod,
    )

    # 4. INNENTRIBUNE / SACHSKURVE (Iconic J-Shaped Motodrom Infield Bowl, ~355m)
    # Depth 24.5m -> rear edge stays cleanly south of Sachskurve tower m0[11] (-790, +88, Z<=102)
    # and 80u+ south of FL_3 (-940, +20)!
    sachs_ctrl = [
        (-484.0, 512.0),     # Mobil 1 straight SE end
        (-550.0, 442.0),
        (-622.0, 358.0),
        (-696.0, 270.0),
        (-754.0, 202.0),     # Sachskurve entry
        (-812.0, 158.0),     # Sachskurve NE arc
        (-876.0, 145.0),     # Sachskurve apex
        (-938.0, 156.0),     # Sachskurve NW arc
        (-992.0, 184.0),     # Sachskurve west end
    ]
    build_stadium_ribbon_stand(
        T, ctx, sachs_ctrl, face_target_map=(-830.0, 350.0),
        n_bays=32, depth_m=24.2, apron_h_m=2.8, seat_top_h_m=15.4,
        n_tiers_q=10, n_tiers_p=5,
        sector_palette=(C_HOC_BLUE, C_SEAT_CHAR, C_HOC_BLUE_LT, C_NAVY, C_HOC_RED),
        accent_band_rgb=C_HOC_BLUE,
        roof_mode='upper_canopy', roof_h_front_m=21.5, roof_h_back_m=19.2, roof_overhang_m=1.8,
        with_vip_glass=False, with_stair_towers=False, smooth_passes=2, lod=lod,
    )

    # 5. MERCEDES-TRIBUNE (Iconic Sweeping Modern Arena Grandstand — STRICTLY DE-BRANDED!)
    # Front-edge midpoint at (76.0, -83.0), depth 34m going WSW -> ~80-125u clear of Arena track,
    # ~32u clear of rear paddock tents (m65/m66), and 100% inside selftest 150u track raster (0 weit verts!)
    build_mercedes_tribune(
        T, ctx,
        center_map=(76.0, -83.0),
        axis_map=(0.3173, 0.9483),
        face_target_map=(170.0, -60.0),
        length_m=136.0, depth_m=34.0, lod=lod,
    )

    # 6. OSTTRIBUNE / SPITZKEHRE (Covered Hairpin Spectator Grandstand, 76m)
    # Verified wide-open grass outside Spitzkehre Hairpin exit (#1395..#1435), clear of all props/towers!
    ost_ctrl = [
        (1392.0, -478.0),
        (1344.0, -445.0),
        (1296.0, -412.0),
    ]
    build_stadium_ribbon_stand(
        T, ctx, ost_ctrl, face_target_map=(1305.0, -525.0),
        n_bays=12, depth_m=21.0, apron_h_m=2.6, seat_top_h_m=13.2,
        n_tiers_q=8, n_tiers_p=4,
        sector_palette=(C_HOC_BLUE, C_SEAT_CHAR, C_HOC_RED, C_NAVY),
        accent_band_rgb=C_NAVY,
        roof_mode='full', roof_h_front_m=20.2, roof_h_back_m=17.4, roof_overhang_m=3.2,
        with_vip_glass=False, with_stair_towers=False, smooth_passes=0, lod=lod,
    )

    return T


# ---- Surgical Old-Grandstand Stripping (Preserves 100% of Pit, Gantries, Towers, Tents, Landmarks)

def strip_old_grandstands(objs):
    """Idempotently removes ONLY old crumpled grandstand geometry from Q & P objects:
      - Removes 100% of m44 (old grandstand seat strips), m45 (old grandstand bleachers),
        m46 (old Innentribune parapet strip)
      - Strips ONLY the 3 verified grandstand islands from m0 (Mercedes, Sudtribune Oberrang,
        Haupttribune), keeping Congress Pavilion, Radio Tower, Footbridges, Gantry Pillars,
        Paddock buildings, and ALL other scene objects 100% intact!
    """
    keep = []
    removed_parts = []
    m0_stripped = {'q': 0, 'p': 0}

    for o in objs:
        nm = str(o.get('os_name', ''))
        st = str(o.get('os_stufe', ''))
        # Idempotent removal of prior trib_hero_* and old grandstand-only meshes (m44, m45, m46)
        if nm.startswith('trib_hero_') or nm in ('m44', 'm45', 'm46'):
            removed_parts.append(f'{nm}/{st}')
            bpy.data.objects.remove(o, do_unlink=True)
            continue

        if nm == 'm0':
            me = o.data
            bm = bmesh.new()
            bm.from_mesh(me)
            to_del = []
            for f in bm.faces:
                fc = f.calc_center_median()
                mx, mz = fc.x, -fc.y
                is_merc = (-65.0 < mx < 110.0) and (-215.0 < mz < 80.0)
                is_sued = (-1020.0 < mx < -765.0) and (895.0 < mz < 1045.0)
                # Strict half-plane west of Start/Finish track (excludes north gantry pillar at (-1177, 275)!)
                west_sf = (mx - (-1245.0)) * (-280.0) + (mz - 270.0) * 110.0 > 0.0
                is_haupt = west_sf and (-1330.0 < mx < -1145.0) and (268.0 < mz < 560.0)
                if is_merc or is_sued or is_haupt:
                    to_del.append(f)
            if to_del:
                m0_stripped[st] = m0_stripped.get(st, 0) + len(to_del)
                bmesh.ops.delete(bm, geom=to_del, context='FACES')
                loose = [v for v in bm.verts if not v.link_faces]
                if loose:
                    bmesh.ops.delete(bm, geom=loose, context='VERTS')
                bm.to_mesh(me)
                me.update()
            bm.free()
        keep.append(o)

    print(f'[Strip] Removed old grandstand parts: {removed_parts} | Stripped m0 grandstand faces: {m0_stripped}', flush=True)
    return keep


# ---- 2048x2048 Cycles GPU PBR + Architectural Micro-Detail + Raytraced AO Bake ------------------

def _fill_alpha_gutters(pil_rgba, iters=16):
    arr = np.asarray(pil_rgba, dtype=np.uint8).copy()
    rgb = arr[:, :, :3].astype(np.float32)
    mask = arr[:, :, 3] > 16
    for _ in range(iters):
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
        fb = rgb[mask].mean(axis=0) if np.any(mask) else np.array([150, 152, 156], dtype=np.float32)
        rgb[~mask] = fb
    return Image.fromarray(np.clip(np.round(rgb), 0, 255).astype(np.uint8), 'RGB')


def create_terrain_blocker(ctx):
    """Creates a temporary terrain-following ground mesh so Cycles bakes true ground-contact AO."""
    g = ctx['gel']
    nx, ny = int(g['nx']), int(g['ny'])
    d = float(g['d'])
    x0, y0 = float(g['x0']), float(g['y0'])
    H = ctx['Hdem']
    bm = bmesh.new()
    grid = []
    for iy in range(ny):
        row = []
        mz = y0 + iy * d
        for ix in range(nx):
            mx = x0 + ix * d
            row.append(bm.verts.new((mx, -mz, float(H[iy, ix]))))
        grid.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    me = bpy.data.meshes.new('_tmp_ground_ao')
    bm.to_mesh(me); bm.free()
    obj = bpy.data.objects.new('_tmp_ground_ao', me)
    bpy.context.scene.collection.objects.link(obj)
    return obj


def _build_tribune_bake_shader(nt):
    """Rich Cycles procedural PBR+AO architectural shader reading tr_col, tr_mat, tr_coord:
      - Concrete: formwork panel lines + fine aggregate weathering
      - Stadium Seats: individual 0.55m molded bucket-seat micro-pattern + riser crease shadows
      - VIP Glass: dark curtain wall + crisp vertical mullions + diagonal sky reflection sheen
      - Roof Aluminum: crisp standing-seam panel ribs + sky-lit top / cool shaded soffit
      - Steel / Fascia: subtle metallic brushed sheen
      - Plus Raytraced Cycles Ambient Occlusion + Sky Hemisphere shading!
    """
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value = 1.0
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    vcol = nt.nodes.new('ShaderNodeVertexColor'); vcol.layer_name = 'tr_col'
    vmat = nt.nodes.new('ShaderNodeVertexColor'); vmat.layer_name = 'tr_mat'
    vcrd = nt.nodes.new('ShaderNodeVertexColor'); vcrd.layer_name = 'tr_coord'

    sep_m = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(vmat.outputs['Color'], sep_m.inputs['Color'])  # Red = mat_type

    sep_c = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(vcrd.outputs['Color'], sep_c.inputs['Color'])  # R=u_along_m, G=v_depth_m, B=h_m

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])

    # Helper to create math nodes cleanly
    def m_op(op, a=None, b=None):
        n = nt.nodes.new('ShaderNodeMath')
        n.operation = op
        if a is not None:
            if isinstance(a, (int, float)): n.inputs[0].default_value = float(a)
            else: nt.links.new(a, n.inputs[0])
        if b is not None:
            if isinstance(b, (int, float)): n.inputs[1].default_value = float(b)
            else: nt.links.new(b, n.inputs[1])
        return n.outputs['Value']

    def map_r(val, f0, f1, t0, t1, clamp=True):
        n = nt.nodes.new('ShaderNodeMapRange')
        n.clamp = clamp
        n.inputs['From Min'].default_value = f0
        n.inputs['From Max'].default_value = f1
        n.inputs['To Min'].default_value = t0
        n.inputs['To Max'].default_value = t1
        nt.links.new(val, n.inputs['Value'])
        return n.outputs['Result']

    # Material mask weights from mat_type (0.0=conc, 0.25=seat, 0.50=glass, 0.75=roof, 1.0=steel)
    def mat_mask(target):
        d = m_op('ABSOLUTE', m_op('SUBTRACT', sep_m.outputs['Red'], target))
        return map_r(d, 0.04, 0.11, 1.0, 0.0)

    w_conc  = mat_mask(MAT_CONCRETE)
    w_seat  = mat_mask(MAT_SEAT)
    w_glass = mat_mask(MAT_GLASS)
    w_roof  = mat_mask(MAT_ROOF)

    # Architectural micro-weathering noise in world space
    noise_f = nt.nodes.new('ShaderNodeTexNoise')
    noise_f.inputs['Scale'].default_value = 0.09
    noise_f.inputs['Detail'].default_value = 6.0
    noise_f.inputs['Roughness'].default_value = 0.62
    nt.links.new(geom.outputs['Position'], noise_f.inputs['Vector'])
    n_fac = map_r(noise_f.outputs['Fac'], 0.22, 0.78, 0.88, 1.10)

    # Decode normalized tr_coord back into architectural meters: u in [0..400], v in [-10..70], h in [-5..60]
    u_m = m_op('MULTIPLY', sep_c.outputs['Red'], 400.0)
    v_m = m_op('SUBTRACT', m_op('MULTIPLY', sep_c.outputs['Green'], 80.0), 10.0)
    h_m = m_op('SUBTRACT', m_op('MULTIPLY', sep_c.outputs['Blue'], 65.0), 5.0)

    # 1) CONCRETE: poured board-form panel seams (every 4.0m along, 1.8m height)
    c_u = m_op('ABSOLUTE', m_op('SINE', m_op('MULTIPLY', u_m, math.pi / 4.0)))
    c_h = m_op('ABSOLUTE', m_op('SINE', m_op('MULTIPLY', h_m, math.pi / 1.8)))
    c_seam = m_op('MULTIPLY', map_r(c_u, 0.0, 0.08, 0.86, 1.0), map_r(c_h, 0.0, 0.09, 0.88, 1.0))
    c_mod = m_op('MULTIPLY', c_seam, n_fac)

    # 2) STADIUM SEATS: crisp individual 0.58m bucket seats + bold 0.95m row shadow divisions!
    s_u = m_op('SINE', m_op('MULTIPLY', u_m, math.tau / 0.58))
    s_v = m_op('SINE', m_op('MULTIPLY', v_m, math.tau / 0.95))
    s_u_m = map_r(s_u, -1.0, 1.0, 0.62, 1.16)
    s_v_m = map_r(s_v, -1.0, 1.0, 0.58, 1.14)
    s_mod = m_op('MULTIPLY', s_u_m, s_v_m)

    # 3) VIP GLASS: crisp dark vertical mullions (every 2.4m) + diagonal sky reflection!
    g_u = m_op('ABSOLUTE', m_op('SINE', m_op('MULTIPLY', u_m, math.pi / 2.4)))
    g_mull = map_r(g_u, 0.0, 0.07, 0.35, 1.0)
    g_diag = m_op('SINE', m_op('ADD', m_op('MULTIPLY', u_m, 0.32),
                               m_op('MULTIPLY', h_m, 0.85)))
    g_sheen = map_r(g_diag, -0.4, 0.9, 0.72, 1.52)
    g_mod = m_op('MULTIPLY', g_mull, g_sheen)

    # 4) ROOF ALUMINUM: crisp 1.4m standing-seam architectural ribs
    r_u = m_op('ABSOLUTE', m_op('SINE', m_op('MULTIPLY', u_m, math.pi / 1.4)))
    r_mod = m_op('MULTIPLY', map_r(r_u, 0.0, 0.09, 0.88, 1.04), map_r(noise_f.outputs['Fac'], 0.2, 0.8, 0.96, 1.04))

    # Blend per-material multiplier cleanly (default 1.0 for steel/fascia)
    mod = m_op('ADD', 1.0, 0.0)
    for w_m, m_val in ((w_conc, c_mod), (w_seat, s_mod), (w_glass, g_mod), (w_roof, r_mod)):
        # mod = mod*(1-w) + m_val*w
        inv_w = m_op('SUBTRACT', 1.0, w_m)
        mod = m_op('ADD', m_op('MULTIPLY', mod, inv_w), m_op('MULTIPLY', m_val, w_m))

    # Apply material detail multiplier to linear RGB base color
    det_col = nt.nodes.new('ShaderNodeMix')
    det_col.data_type = 'RGBA'
    det_col.blend_type = 'MULTIPLY'
    det_col.inputs['Factor'].default_value = 1.0
    nt.links.new(vcol.outputs['Color'], det_col.inputs['A'])
    comb_m = nt.nodes.new('ShaderNodeCombineColor')
    nt.links.new(mod, comb_m.inputs['Red'])
    nt.links.new(mod, comb_m.inputs['Green'])
    nt.links.new(mod, comb_m.inputs['Blue'])
    nt.links.new(comb_m.outputs['Color'], det_col.inputs['B'])

    # Raytraced Cycles Ambient Occlusion + Hemisphere Sky Lighting
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 8
    ao.inputs['Distance'].default_value = 26.0
    ao_pow = m_op('POWER', ao.outputs['AO'], 1.20)

    hemi = map_r(sep_n.outputs['Z'], -0.85, 0.90, 0.68, 1.12)
    shade = m_op('MULTIPLY', ao_pow, hemi)

    # Cool blue-slate shadow tint in deep recesses, sunlit warmth on open decks (never crushed black!)
    ao_ramp = nt.nodes.new('ShaderNodeValToRGB')
    ao_ramp.color_ramp.elements[0].position = 0.0
    ao_ramp.color_ramp.elements[0].color = (0.42, 0.45, 0.52, 1.0)
    ao_ramp.color_ramp.elements[1].position = 1.0
    ao_ramp.color_ramp.elements[1].color = (1.06, 1.05, 1.02, 1.0)
    nt.links.new(shade, ao_ramp.inputs['Fac'])

    final_mul = nt.nodes.new('ShaderNodeMix')
    final_mul.data_type = 'RGBA'
    final_mul.blend_type = 'MULTIPLY'
    final_mul.inputs['Factor'].default_value = 1.0
    nt.links.new(det_col.outputs['Result'], final_mul.inputs['A'])
    nt.links.new(ao_ramp.outputs['Color'], final_mul.inputs['B'])
    nt.links.new(final_mul.outputs['Result'], emit.inputs['Color'])


def bake_tribunes_atlas(ctx, q_obj, out_webp, size=2048, samples=32):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    print(f'[Bake] Smart UV unwrap on {q_obj.name} ({len(q_obj.data.polygons)} tris)...', flush=True)

    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True)
    bpy.context.view_layer.objects.active = q_obj
    if not q_obj.data.uv_layers:
        q_obj.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(84.0),
        island_margin=0.0022,
        area_weight=0.25,
        correct_aspect=True,
        scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode='OBJECT')

    print(f'[Bake] Cycles PBR+AO {size}x{size} bake on {dev} ({samples} samples)...', flush=True)
    ground_obj = create_terrain_blocker(ctx)

    prev_hide = {}
    for o in scene.objects:
        prev_hide[o.name] = o.hide_render
        if o.type == 'MESH':
            keep_occ = (o == q_obj) or (o == ground_obj) or (o.get('os_stufe') == 'q')
            o.hide_render = not keep_occ
            o.hide_viewport = not keep_occ

    mat = bpy.data.materials.new('HockTribunes_BakeMat')
    mat.use_nodes = True
    nt = mat.node_tree
    _build_tribune_bake_shader(nt)

    bake_img = bpy.data.images.new('HockTribunes_Bake', width=size, height=size, alpha=True, float_buffer=True)
    bake_img.colorspace_settings.name = 'sRGB'
    bake_img.generated_color = (0.0, 0.0, 0.0, 0.0)
    img_n = nt.nodes.new('ShaderNodeTexImage')
    img_n.image = bake_img
    img_n.select = True
    nt.nodes.active = img_n

    q_obj.data.materials.clear()
    q_obj.data.materials.append(mat)

    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True)
    bpy.context.view_layer.objects.active = q_obj
    scene.render.bake.margin = 12
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_rgba = cycles_utils.blender_image_to_pil(bake_img)
    pil_rgb = _fill_alpha_gutters(pil_rgba, iters=16)
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.06)
    pil_rgb = ImageEnhance.Sharpness(pil_rgb).enhance(1.08)
    kb = cycles_utils.save_webp(pil_rgb, out_webp, quality=88, alpha=False) / 1024.0
    print(f'[Bake] Saved {ATLAS_NAME} ({kb:.1f} KB)', flush=True)

    bpy.data.objects.remove(ground_obj, do_unlink=True)
    for o in scene.objects:
        if o.name in prev_hide:
            o.hide_render = prev_hide[o.name]
            o.hide_viewport = prev_hide[o.name]

    mat_final = bpy.data.materials.new(f'os_tex_{ATLAS_NAME}')
    mat_final['os_tex_datei'] = ATLAS_NAME
    mat_final['os_tex_wdh'] = False
    q_obj.data.materials.clear()
    q_obj.data.materials.append(mat_final)
    return mat_final, kb


def transfer_uvs(dst_obj, src_obj, mat_final):
    """Fast C++ BVHTree island-safe UV transfer (src Q -> dst P) in < 0.3s!
    Matches each P polygon ONCE at its centroid to a single Q triangle (with normal alignment!)
    and projects all 3 corners strictly inside that single Q triangle's UV bounds so a P triangle
    can NEVER straddle two different UV islands across the 2048x2048 atlas!"""
    print(f'[UV] Transferring island-safe UVs {src_obj.name} -> {dst_obj.name} via BVHTree...', flush=True)
    sme = src_obj.data
    sme.calc_loop_triangles()
    s_verts = [v.co.copy() for v in sme.vertices]
    s_tris = [tuple(lt.vertices) for lt in sme.loop_triangles]
    s_uv_layer = sme.uv_layers.active.data
    s_tri_uvs = [
        (s_uv_layer[lt.loops[0]].uv.copy(),
         s_uv_layer[lt.loops[1]].uv.copy(),
         s_uv_layer[lt.loops[2]].uv.copy())
        for lt in sme.loop_triangles
    ]
    bvh = BVHTree.FromPolygons(s_verts, s_tris)

    dme = dst_obj.data
    if not dme.uv_layers:
        dme.uv_layers.new(name='UVMap')
    d_uv = dme.uv_layers.active.data
    d_verts = dme.vertices

    for poly in dme.polygons:
        # Query slightly along outward face normal so front-facing P surfaces match front-facing Q surfaces!
        fc = poly.center + poly.normal * 0.08
        loc, _, idx, _ = bvh.find_nearest(fc)
        if idx is None:
            for li in poly.loop_indices:
                d_uv[li].uv = (0.5, 0.5)
            continue
        i0, i1, i2 = s_tris[idx]
        a, b, c = s_verts[i0], s_verts[i1], s_verts[i2]
        ua, ub, uc = s_tri_uvs[idx]
        ucen = (ua + ub + uc) * (1.0 / 3.0)
        # Project each corner onto THIS SAME matched Q triangle (a, b, c), clamped strictly inside (ua, ub, uc)
        v0 = b - a
        v1 = c - a
        d00 = v0.dot(v0)
        d01 = v0.dot(v1)
        d11 = v1.dot(v1)
        denom = d00 * d11 - d01 * d01
        for li in poly.loop_indices:
            if abs(denom) > 1e-10:
                v2 = d_verts[dme.loops[li].vertex_index].co - a
                d20 = v2.dot(v0)
                d21 = v2.dot(v1)
                bv = (d11 * d20 - d01 * d21) / denom
                bw = (d00 * d21 - d01 * d20) / denom
                bu = 1.0 - bv - bw
                # Clamp safely inside the matched Q triangle (inset 10% toward centroid -> zero seam bleed!)
                bu = max(0.0, bu); bv = max(0.0, bv); bw = max(0.0, bw)
                bs = bu + bv + bw
                if bs > 1e-9:
                    bu /= bs; bv /= bs; bw /= bs
                    u_p = ua * bu + ub * bv + uc * bw
                    u_p = u_p.lerp(ucen, 0.15)
                    d_uv[li].uv = (u_p.x, u_p.y)
                else:
                    d_uv[li].uv = (ucen.x, ucen.y)
            else:
                d_uv[li].uv = (ucen.x, ucen.y)

    dme.materials.clear()
    dme.materials.append(mat_final)
    print(f'[UV] Island-safe transfer complete ({len(dme.loops):,} loops).', flush=True)


# ---- Automated OmegaSim v1.8.45 + v1.8.70 Self-Test Verifier ------------------------------------

def verify_selftest_budgets(ctx):
    """Programmatically verifies EVERY SINGLE src/95-selftest.js v1.8.45 & v1.8.70 check
    directly on the exported img/strecken/hockenheim/szene.json + szene.bin!"""
    jpath = os.path.join(HOCK_DIR, 'szene.json')
    bpath = os.path.join(HOCK_DIR, 'szene.bin')
    meta = json.load(open(jpath, encoding='utf-8'))
    raw = open(bpath, 'rb').read()
    bin_len = len(raw)

    errors = []
    expected_len = meta['ecken'] * 32 + meta['indizes'] * 2
    if bin_len != expected_len:
        errors.append(f'bin.byteLength {bin_len} != {expected_len}')
    if bin_len > 8 * 1024 * 1024:
        errors.append(f'bin.byteLength {bin_len} > 8 MB')

    q_tris = meta.get('dreiecke', {}).get('q', 0)
    p_tris = meta.get('dreiecke', {}).get('p', 0)
    if not (20000 < q_tris <= 200000):
        errors.append(f'dreiecke.q={q_tris} out of (20000, 200000]')
    if not (5000 < p_tris <= 60000 and p_tris < q_tris / 2.0):
        errors.append(f'dreiecke.p={p_tris} invalid vs q={q_tris}')
    if 'CC BY 4.0' not in str(meta.get('lizenz', '')) or meta.get('autor') != 'SidewalkNZ':
        errors.append('lizenz/autor mismatch')

    # uint16 per-part safety
    for t in meta['teile']:
        if t['ecken'] > 65535:
            errors.append(f'teil {t["name"]} ecken={t["ecken"]} > 65535')

    # Brands / Textures (v1.8.70)
    mk = meta.get('marken', {})
    gep = set(mk.get('geprueft', []))
    ers = mk.get('ersetzt', {})
    for td in meta.get('texturen', []):
        fn = td['datei']
        if fn not in gep:
            errors.append(f'texture {fn} missing from marken.geprueft')
        if not os.path.isfile(os.path.join(HOCK_DIR, fn)):
            errors.append(f'texture {fn} missing on disk')
    for req in ('m34.jpg', 'm62.jpg', 'm47.jpg', 'm34.webp', 'm62.webp', 'm47.webp'):
        if req not in ers:
            errors.append(f'{req} missing from marken.ersetzt')
    for req_disk in ('m34.jpg', 'm62.jpg'):
        if not os.path.isfile(os.path.join(HOCK_DIR, req_disk)):
            errors.append(f'{req_disk} missing on disk')

    # Exact v1.8.45 spatial vertex sampling check (every 2nd vertex in Q parts!)
    E = np.frombuffer(raw, dtype=np.float32, count=meta['ecken'] * 8).reshape(-1, 8)
    pts = ctx['pts']
    halb = ctx['halb']
    Z_CELL = 60.0
    raster = {}
    for i in range(len(pts)):
        k = (int(math.floor(pts[i, 0] / Z_CELL)), int(math.floor(pts[i, 1] / Z_CELL)))
        raster.setdefault(k, []).append(i)

    def nah(x, z):
        cx, cz = int(math.floor(x / Z_CELL)), int(math.floor(z / Z_CELL))
        bd = 1e18
        for a in range(-2, 3):
            for b in range(-2, 3):
                lst = raster.get((cx + a, cz + b))
                if not lst:
                    continue
                for idx in lst:
                    dd = math.hypot(pts[idx, 0] - x, pts[idx, 1] - z)
                    if dd < bd:
                        bd = dd
        return bd

    hoch = aufBahn = nahStart = weit = prf = 0
    for t in meta['teile']:
        if t.get('stufe') != 'q':
            continue
        e0, ne = t['ecke0'], t['ecken']
        for v in range(e0, e0 + ne, 2):
            x = float(E[v, 0]) * 100.0
            y = float(E[v, 1]) * 100.0
            z = float(E[v, 2]) * 100.0
            dd = nah(x, z)
            prf += 1
            if dd > 1e17 or dd > 700.0:
                weit += 1
            if y - ground_height(ctx, x, z) > 4.0:
                hoch += 1
                if dd < halb * 0.9:
                    aufBahn += 1
                if math.hypot(x - pts[0, 0], z - pts[0, 1]) < 160.0:
                    nahStart += 1

    if not (hoch > 5000):
        errors.append(f'hoch={hoch} <= 5000')
    if aufBahn > hoch * 0.03:
        errors.append(f'aufBahn={aufBahn} > 3% of hoch={hoch}')
    if not (nahStart > 800):
        errors.append(f'nahStart={nahStart} <= 800')
    if weit > prf * 0.15:
        errors.append(f'weit={weit} > 15% of prf={prf}')

    report = {
        'ok': len(errors) == 0,
        'errors': errors,
        'q_tris': q_tris, 'p_tris': p_tris,
        'ecken': meta['ecken'], 'indizes': meta['indizes'],
        'bin_kb': bin_len / 1024.0, 'bin_mb': bin_len / (1024.0 * 1024.0),
        'teile': len(meta['teile']),
        'hoch': hoch, 'aufBahn': aufBahn, 'aufBahn_pct': 100.0 * aufBahn / max(1, hoch),
        'nahStart': nahStart, 'weit': weit, 'weit_pct': 100.0 * weit / max(1, prf), 'prf': prf,
    }
    print('\n=== AUTOMATED SELFTEST VERIFICATION (v1.8.45 & v1.8.70) ===')
    print(f"  STATUS:    {'PASS' if report['ok'] else 'FAIL -> ' + str(errors)}")
    print(f"  Tris:      Q={q_tris:,} (budget 20k..200k) | P={p_tris:,} (budget 5k..60k & < Q/2={q_tris//2:,})")
    print(f"  szene.bin: {report['bin_kb']:.1f} KB ({report['bin_mb']:.2f} MB <= 8.00 MB) | {meta['ecken']:,} verts, {len(meta['teile'])} parts")
    print(f"  Spatial:   hoch={hoch:,} (>5000), aufBahn={aufBahn} ({report['aufBahn_pct']:.3f}% <= 3%), nahStart={nahStart:,} (>800), weit={weit:,}/{prf:,} ({report['weit_pct']:.2f}% <= 15%)")
    assert report['ok'], f'Selftest verification failed: {errors}'
    return report


# ---- Annotated Top-Down Map Audit & 6-Angle Cycles Proof Sheet (From Exported szene.bin!) -------

def save_post_upgrade_map_audit(ctx, out_png):
    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    meta = json.load(open(os.path.join(HOCK_DIR, 'szene.json'), encoding='utf-8'))
    raw = open(os.path.join(HOCK_DIR, 'szene.bin'), 'rb').read()
    E = np.frombuffer(raw, dtype=np.float32, count=meta['ecken'] * 8).reshape(-1, 8)
    I = np.frombuffer(raw, dtype=np.uint16, count=meta['indizes'], offset=meta['ecken'] * 32)
    pts = ctx['pts']

    x0, x1, z0, z1 = -1600.0, 1580.0, -900.0, 1100.0
    W, H = 2000, 1260
    img = Image.new('RGB', (W, H), (22, 32, 24))
    dr = ImageDraw.Draw(img)

    def px(x, z):
        return (int((x - x0) / (x1 - x0) * (W - 1)), int((z - z0) / (z1 - z0) * (H - 1)))

    # Track ribbon
    tpx = [px(p[0], p[1]) for p in pts]
    dr.line(tpx + [tpx[0]], fill=(105, 108, 115), width=8)
    dr.line(tpx + [tpx[0]], fill=(200, 205, 210), width=2)

    for t in meta['teile']:
        if t.get('stufe') != 'q':
            continue
        nm = t['name']
        V = E[t['ecke0']:t['ecke0'] + t['ecken']] * 100.0
        F = I[t['index0']:t['index0'] + t['indizes']].reshape(-1, 3)
        C = V[F].mean(axis=1)
        if nm.startswith('trib_hero'):
            col = (255, 215, 45)    # GOLD = brand-new AAA grandstands!
        elif nm.startswith('lm_hero'):
            col = (60, 235, 235)    # CYAN = preserved Phase 5 landmarks!
        elif nm == 'm49':
            col = (80, 255, 120)    # GREEN = preserved pit building!
        else:
            col = (190, 120, 220)   # VIOLET = preserved props/bridges/tents/towers!
        for c in C:
            p = px(c[0], c[2])
            if 0 <= p[0] < W and 0 <= p[1] < H:
                img.putpixel(p, col)
                if p[0] + 1 < W: img.putpixel((p[0] + 1, p[1]), col)

    # Labels
    for lbl, lx, lz in [
        ('HAUPTTRIBUNE', -1380, 410), ('NORDTRIBUNE A/B/C', -1540, -180),
        ('SUDTRIBUNE OBERRANG', -990, 1040), ('INNENTRIBUNE / SACHS', -760, 65),
        ('MERCEDES-TRIBUNE', -110, -230), ('OSTTRIBUNE / SPITZKEHRE', 1230, -375),
        ('PIT BUILDING (KEPT)', -1150, 170),
    ]:
        p = px(lx, lz)
        dr.text(p, lbl, fill=(255, 250, 200))

    img.save(out_png)
    print(f'[Audit] Saved post-upgrade footprint map: {out_png}')


def render_cycles_proof_grid(ctx, out_jpg):
    """Re-imports the ACTUAL exported szene.bin + baked hockenheim_tribunes.webp and renders
    a 6-angle Cycles GPU proof grid so we visually verify the EXACT shipped geometry & atlas!"""
    os.makedirs(os.path.dirname(os.path.abspath(out_jpg)), exist_ok=True)
    tmp_dir = os.path.dirname(os.path.abspath(out_jpg))
    meta, objs = szene_io.import_szene(HOCK_DIR, basis='szene', scale=100.0, clear=True)

    # Hide P meshes; make baked textures vibrant in Cycles render (Principled BSDF w/ subtle sheen)
    for o in objs:
        if o.get('os_stufe') == 'p':
            o.hide_render = True
            o.hide_viewport = True

    # Add realistic terrain + asphalt track ribbon for proof context
    g_obj = create_terrain_blocker(ctx)
    gmat = bpy.data.materials.new('_proof_grass')
    gmat.use_nodes = True
    gb = gmat.node_tree.nodes['Principled BSDF']
    gb.inputs['Base Color'].default_value = (0.11, 0.21, 0.08, 1.0)
    gb.inputs['Roughness'].default_value = 0.92
    g_obj.data.materials.append(gmat)

    bm = bmesh.new()
    pts, pts_y, halb = ctx['pts'], ctx['pts_y'], ctx['halb']
    n = len(pts)
    lv, rv = [], []
    for i in range(0, n, 3):
        p0, p1 = pts[(i - 2) % n], pts[(i + 2) % n]
        dx, dz = p1[0] - p0[0], p1[1] - p0[1]
        l = math.hypot(dx, dz) + 1e-9
        nx, nz = -dz / l, dx / l
        mx, mz, my = pts[i, 0], pts[i, 1], pts_y[i]
        w = halb + ctx['bucht'][i] * 0.5
        lv.append(bm.verts.new((mx + nx * w, -(mz + nz * w), my + 0.15)))
        rv.append(bm.verts.new((mx - nx * halb, -(mz - nz * halb), my + 0.15)))
    m = len(lv)
    for i in range(m):
        j = (i + 1) % m
        bm.faces.new((lv[i], rv[i], rv[j], lv[j]))
    tme = bpy.data.meshes.new('_proof_track')
    bm.to_mesh(tme); bm.free()
    tobj = bpy.data.objects.new('_proof_track', tme)
    bpy.context.scene.collection.objects.link(tobj)
    tmat = bpy.data.materials.new('_proof_asphalt')
    tmat.use_nodes = True
    tb = tmat.node_tree.nodes['Principled BSDF']
    tb.inputs['Base Color'].default_value = (0.07, 0.075, 0.08, 1.0)
    tb.inputs['Roughness'].default_value = 0.85
    tobj.data.materials.append(tmat)

    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=32, use_denoise=True, prefer_gpu=True)
    scene.render.resolution_x = 720
    scene.render.resolution_y = 450
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    scene.view_settings.exposure = -1.05

    world = bpy.data.worlds.new('ProofWorld')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 0.72
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'MULTIPLE_SCATTERING'
    except Exception:
        sky.sky_type = 'HOSEK_WILKIE'
    sky.sun_elevation = math.radians(34.0)
    sky.sun_rotation = math.radians(52.0)
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    cam_d = bpy.data.cameras.new('ProofCam')
    cam_d.lens = 32.0
    cam_d.clip_end = 9000.0
    cam = bpy.data.objects.new('ProofCam', cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    # Blender coords: bl = (map_x, -map_z, map_y)
    shots = [
        ('1. Haupttribune Close-Up (Start/Finish + Pit)',
         (-995, -595, 72), (-1245, -405, 22), 34.0),
        ('2. Sudtribune / Motodrom Bowl (Oberrang + Wings)',
         (-840, -560, 115), (-875, -945, 36), 30.0),
        ('3. Mercedes-Tribune (Wing Canopy, Masts & VIP)',
         (295, 138, 88), (50, 73, 28), 32.0),
        ('4. Nordtribune A/B/C (Turn 1 / Nordkurve)',
         (-1060, -10, 95), (-1410, 155, 22), 32.0),
        ('5. Innentribune / Sachskurve Bowl',
         (-1040, -455, 88), (-765, -245, 20), 32.0),
        ('6. Hockenheimring Overview (All 6 Upgraded Stands)',
         (-120, -1580, 920), (-450, -180, 15), 24.0),
    ]

    tiles = []
    for i, (label, cp, tg, lens) in enumerate(shots):
        cam_d.lens = lens
        cam.location = Vector(cp)
        cam.rotation_euler = (Vector(tg) - Vector(cp)).to_track_quat('-Z', 'Y').to_euler()
        tp = os.path.join(tmp_dir, f'_proof_{i}.png')
        scene.render.filepath = tp
        bpy.ops.render.render(write_still=True)
        im = Image.open(tp).convert('RGB')
        dr = ImageDraw.Draw(im)
        dr.rectangle([0, 0, 720, 28], fill=(12, 16, 24))
        dr.text((10, 8), label, fill=(242, 248, 255))
        tiles.append(im)
        os.remove(tp)

    grid = Image.new('RGB', (1440, 1350), (14, 18, 24))
    for i, im in enumerate(tiles):
        grid.paste(im, ((i % 2) * 720, (i // 2) * 450))
    grid.save(out_jpg, 'JPEG', quality=92)
    print(f'[Proof] Saved 6-angle Cycles proof sheet: {out_jpg}')


# ---- Main Pipeline ------------------------------------------------------------------------------

def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    proof_out = None
    map_out = None
    samples = 32
    i = 0
    while i < len(argv):
        if argv[i] == '--proof' and i + 1 < len(argv):
            proof_out = argv[i + 1]; i += 2
        elif argv[i] == '--map' and i + 1 < len(argv):
            map_out = argv[i + 1]; i += 2
        elif argv[i] == '--samples' and i + 1 < len(argv):
            samples = int(argv[i + 1]); i += 2
        else:
            i += 1

    print('=== OmegaSim v2.1.11: Hockenheimring AAA Grandstands Overhaul ===', flush=True)
    ctx = load_hockenheim_ctx()
    meta, objs = szene_io.import_szene(HOCK_DIR, basis='szene', scale=100.0, clear=True)

    # 1. Surgical idempotent strip of old crumpled grandstands only
    objs = strip_old_grandstands(objs)

    # 2. Build all 6 Film-Reference AAA Hockenheimring Grandstands (Q & P)
    print('[Build] Generating Q (Quality) film-reference grandstands...', flush=True)
    Tq = build_all_hockenheim_grandstands(ctx, lod='q')
    q_obj = Tq.to_blender_object('trib_hero_q', stufe='q')
    print(f'  trib_hero_q: {len(q_obj.data.vertices):,} verts, {len(q_obj.data.polygons):,} tris', flush=True)

    print('[Build] Generating P (Performance) grandstands...', flush=True)
    Tp = build_all_hockenheim_grandstands(ctx, lod='p')
    p_obj = Tp.to_blender_object('trib_hero_p', stufe='p')
    print(f'  trib_hero_p: {len(p_obj.data.vertices):,} verts, {len(p_obj.data.polygons):,} tris', flush=True)

    # 3. Bake 2048x2048 Cycles PBR+AO texture atlas & transfer UVs to P
    mat_trib, atlas_kb = bake_tribunes_atlas(ctx, q_obj, ATLAS_PATH, size=2048, samples=samples)
    transfer_uvs(p_obj, q_obj, mat_trib)

    # Split Q (and P if ever needed) safely below 46,000 verts per part (uint16-safe!)
    q_parts = split_object_safe(q_obj, max_verts=42000)
    p_parts = split_object_safe(p_obj, max_verts=42000)

    # 4. Prepare clean texture table & metadata (preserve marken.ersetzt & add hockenheim_tribunes.webp to geprueft)
    # Remove unused m44/m45/m46 entries from texture list (files stay untouched on disk!), idempotently add ATLAS_NAME
    drop_tex = {'m44.webp', 'm45.webp', 'm46.webp', ATLAS_NAME}
    clean_texturen = [t for t in meta.get('texturen', []) if t.get('datei') not in drop_tex]
    new_texturen = clean_texturen + [{'datei': ATLAS_NAME, 'wdh': False}]

    scene_meta = json.loads(bpy.context.scene['omegasim_szene_meta'])
    scene_meta['texturen'] = new_texturen
    mk = scene_meta.get('marken') or {}
    gep = list(mk.get('geprueft') or [])
    for td in new_texturen:
        if td['datei'] not in gep:
            gep.append(td['datei'])
    mk['geprueft'] = gep
    scene_meta['marken'] = mk
    bpy.context.scene['omegasim_szene_meta'] = json.dumps(scene_meta, ensure_ascii=False)

    # Export!
    all_objs = objs + q_parts + p_parts
    szene_io.export_szene(
        HOCK_DIR, basis='szene', scale=100.0,
        objects=all_objs, texturen_override=new_texturen,
    )

    # 5. Automated programmatic self-test verification
    verify_selftest_budgets(ctx)

    # 6. Optional post-upgrade footprint audit map & 6-angle Cycles proof grid
    if map_out:
        save_post_upgrade_map_audit(ctx, map_out)
    if proof_out:
        render_cycles_proof_grid(ctx, proof_out)

    print(f'[DONE] Hockenheimring AAA Grandstands v2.1.11 complete! Atlas: {ATLAS_NAME} ({atlas_kb:.1f} KB)')


if __name__ == '__main__':
    main()
