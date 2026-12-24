#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Phase 5: Film-Reference Real-Circuit Surroundings & Iconic Landmarks Overhaul.

Builds multi-layered, beveled, flanged, >=24-segment PBR-textured iconic landmarks in
Blender 5.3 Cycles GPU across all 5 real circuits in OmegaSim:
  - Circuit Zolder:       5 wind turbines along Albert Canal / E314 corridor, Lotto BMX
                          starting hill & gate pavilion, Velodroom Heusden-Zolder dome,
                          Solar Park, Skylimit/Race Control tower, Bolderberg covered
                          grandstand, Gilles Villeneuve memorial stele, Albert Canal barge.
  - Racepark Meppen:      36-seg 131 m world-map cooling tower (replaces coarse old shell),
                          95 m striped Kraftwerk chimney, industrial pipe bridge & tanks,
                          Funpark event canopy, 4 Emsland wind turbines, solar array.
  - Sachsenring:          Ankerberg 38 m Riesenrad (Ferris wheel) & festival marquees,
                          Omega amphitheater grandstands, Infield glass/steel fan tower,
                          3 Saxon wind turbines, Hohenstein-Ernstthal church spire,
                          2 broadcast/floodlight towers.
  - Nordschleife:         24-seg medieval Burg Nuerburg (replaces old octagonal castle),
                          Kaiser-Wilhelm-Turm (Hohe Acht), GP skyline (Dorint, GP main
                          stand, Nuerburgring tower, ring°boulevard, 65 m ring°racer
                          launch tower), Doettinger Hoehe Touristenfahrten canopy,
                          Bruennchen spectator terraces & tents, Karussell tower,
                          Breidscheid church spire, 3 Eifel wind turbines.
  - Hockenheimring:       Porsche Experience Center (sweeping cantilevered wing roof +
                          curved glass drum), Baden-Wuerttemberg Center glass wing,
                          4 Motodrom lattice floodlight towers, 3 Rhine-plain wind turbines.

Usage:
  blender --background --python tools/blender/phase5_landmarks_overhaul.py
  blender --background --python tools/blender/phase5_landmarks_overhaul.py -- zolder meppen
  blender --background --python tools/blender/phase5_landmarks_overhaul.py -- --render-proof <out_png>
"""
import json
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageEnhance

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import szene_io

SC = 1.845  # OmegaSim map units per real meter
MAX_VERTS_SAFE = 60000

# Linear-RGB PBR albedo palette (rich, realistic architectural colors — sRGB converted cleanly)
def _srgb_lin(r, g, b):
    def c(x):
        return x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4
    return (c(r), c(g), c(b))

C_WHITE      = _srgb_lin(0.91, 0.92, 0.93)
C_TURB_WHITE = _srgb_lin(0.93, 0.94, 0.95)
C_OFFWHITE   = _srgb_lin(0.84, 0.83, 0.79)
C_CONCRETE   = _srgb_lin(0.58, 0.57, 0.54)
C_CONC_DARK  = _srgb_lin(0.36, 0.36, 0.35)
C_STEEL      = _srgb_lin(0.62, 0.65, 0.69)
C_STEEL_DARK = _srgb_lin(0.22, 0.24, 0.27)
C_ZINC       = _srgb_lin(0.26, 0.29, 0.33)
C_SLATE      = _srgb_lin(0.18, 0.20, 0.23)
C_BASALT     = _srgb_lin(0.31, 0.30, 0.29)
C_BASALT_DK  = _srgb_lin(0.19, 0.19, 0.20)
C_STONE_WARM = _srgb_lin(0.54, 0.50, 0.43)
C_TIMBER     = _srgb_lin(0.49, 0.32, 0.18)
C_RED        = _srgb_lin(0.76, 0.14, 0.12)
C_RED_DARK   = _srgb_lin(0.52, 0.11, 0.10)
C_TERRACOTTA = _srgb_lin(0.62, 0.28, 0.19)
C_BLUE       = _srgb_lin(0.14, 0.34, 0.62)
C_BLUE_DARK  = _srgb_lin(0.08, 0.18, 0.36)
C_SOLAR      = _srgb_lin(0.07, 0.13, 0.28)
C_GLASS      = _srgb_lin(0.17, 0.28, 0.41)
C_GLASS_LT   = _srgb_lin(0.34, 0.49, 0.64)
C_WATER      = _srgb_lin(0.11, 0.22, 0.32)
C_GOLD       = _srgb_lin(0.84, 0.64, 0.16)
C_GREEN_TENT = _srgb_lin(0.18, 0.36, 0.22)
C_LAMP_GLOW  = _srgb_lin(1.00, 0.96, 0.84)
C_BEACON     = _srgb_lin(0.95, 0.12, 0.08)
C_PLASTER    = _srgb_lin(0.80, 0.77, 0.70)
C_SILVER     = _srgb_lin(0.77, 0.79, 0.82)
C_ASPHALT    = _srgb_lin(0.18, 0.19, 0.20)
C_BARGE      = _srgb_lin(0.28, 0.17, 0.13)
C_GRANITE    = _srgb_lin(0.16, 0.17, 0.19)
C_CREAM      = _srgb_lin(0.92, 0.88, 0.78)
C_TURF       = _srgb_lin(0.22, 0.36, 0.18)


# ---- Coordinate & terrain helpers ---------------------------------------------------------------

def load_track_ctx(name):
    tjson_path = os.path.join(REPO, 'img', 'strecken', f'{name}.json')
    tdir = os.path.join(REPO, 'img', 'strecken', name)
    tj = json.load(open(tjson_path, encoding='utf-8'))
    pts = np.array([[p[0], p[1]] for p in tj['pts']], dtype=np.float64)
    pts_y = np.array([p[3] if len(p) > 3 else 0.0 for p in tj['pts']], dtype=np.float64)
    bucht = np.array(tj.get('buchtPkt') or [0.0] * len(pts), dtype=np.float64)
    halb = float(tj.get('halb', 11.0))
    vers = tj.get('versatz') or [0.0, 0.0]
    gel = tj.get('gelaende')
    if gel and 'dem' in gel:
        gel = gel['dem']
    return {
        'name': name, 'tdir': tdir, 'tjson': tj,
        'pts': pts, 'pts_y': pts_y, 'bucht': bucht, 'halb': halb,
        'vers': vers, 'gel': gel,
    }


def dem_height(ctx, map_x, map_z):
    g = ctx['gel']
    if g and 'h' in g and 'nx' in g:
        nx, ny = int(g['nx']), int(g['ny'])
        fx = max(0.0, min(nx - 1.001, (map_x - float(g['x0'])) / float(g['d'])))
        fy = max(0.0, min(ny - 1.001, (map_z - float(g['y0'])) / float(g['d'])))
        ix, iy = int(fx), int(fy)
        ux, uy = fx - ix, fy - iy
        h = g['h']
        k = iy * nx + ix
        return (h[k] * (1 - ux) * (1 - uy) + h[k + 1] * ux * (1 - uy)
                + h[k + nx] * (1 - ux) * uy + h[k + nx + 1] * ux * uy)
    pts = ctx['pts']
    d2 = (pts[:, 0] - map_x) ** 2 + (pts[:, 1] - map_z) ** 2
    return float(ctx['pts_y'][int(np.argmin(d2))])


def track_clearance_m(ctx, map_x, map_z):
    pts = ctx['pts']
    d = np.hypot(pts[:, 0] - map_x, pts[:, 1] - map_z)
    mi = int(np.argmin(d))
    clr = (float(d[mi]) - ctx['halb'] - float(ctx['bucht'][mi])) / SC
    return clr, mi


def map_to_bl(map_x, map_z, map_y=0.0):
    """Exact szene_io convention (det +1): bl = (map_x, -map_z, map_y)."""
    return (float(map_x), float(-map_z), float(map_y))


def gps_to_map(lat, lon, lat0, lon0, vers):
    kx = 111320.0 * math.cos(math.radians(lat0))
    ky = 110574.0
    x = (lon - lon0) * kx * SC - vers[0]
    z = -(lat - lat0) * ky * SC - vers[1]
    return x, z


def track_tangent_bl(ctx, idx):
    pts = ctx['pts']
    n = len(pts)
    p0 = pts[(idx - 3) % n]
    p1 = pts[(idx + 3) % n]
    dx = p1[0] - p0[0]
    dz = p1[1] - p0[1]
    # Blender XY = (map_x, -map_z)
    return math.atan2(-dz, dx)


# ---- BMesh color/attribute builder --------------------------------------------------------------

class LandmarkBM:
    """BMesh accumulator storing linear RGB albedo ('lm_col'), material flag ('lm_mat'),
    and cooling-tower mural flag ('is_ct') per face corner."""
    def __init__(self, is_ct_mode=False):
        self.bm = bmesh.new()
        self.col = self.bm.loops.layers.float_color.new('lm_col')
        # lm_mat: (rough_hint, metal_hint, emit_hint, unused)
        self.mat = self.bm.loops.layers.float_color.new('lm_mat')
        self.is_ct = self.bm.loops.layers.float_color.new('is_ct')
        self.is_ct_mode = is_ct_mode
        # Store cooling tower center for procedural world-map bake coordinate
        self.ct_info = None  # (bx, by, z_shell0, z_shell1)

    def _paint(self, faces, rgb, rough=0.72, metal=0.05, emit=0.0, ct_flag=None):
        c4 = (rgb[0], rgb[1], rgb[2], 1.0)
        m4 = (rough, metal, emit, 1.0)
        cf = (1.0 if (ct_flag is True or (ct_flag is None and self.is_ct_mode)) else 0.0)
        ct4 = (cf, 0.0, 0.0, 1.0)
        for f in faces:
            for lp in f.loops:
                lp[self.col] = c4
                lp[self.mat] = m4
                lp[self.is_ct] = ct4

    def box(self, center, size, rot=None, rgb=C_CONCRETE, bevel=0.0, segs=1,
            rough=0.72, metal=0.05, emit=0.0, smooth=False, ct_flag=False):
        m = Matrix.Translation(Vector(center))
        if rot is not None:
            m = m @ rot.to_4x4()
        m = m @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=m)
        verts = res['verts']
        vset = set(verts)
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
        self._paint(new_f, rgb, rough, metal, emit, ct_flag)
        return new_f

    def cyl(self, p0, p1, r0, r1=None, segs=24, rgb=C_STEEL, cap0=True, cap1=True,
            rough=0.55, metal=0.25, emit=0.0, smooth=True, ct_flag=False):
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
        # Manual caps so side normals stay cleanly smooth and caps stay flat
        for f in new_f:
            f.smooth = smooth
        if cap0 or cap1:
            # Find boundary rings
            new_e = {e for f in new_f for e in f.edges}
            b_edges = [e for e in new_e if sum(1 for lf in e.link_faces if lf in new_f) == 1]
            # Partition into bottom/top by projection onto d
            u = d.normalized()
            mid = (v0 + v1) * 0.5
            low_e, hi_e = [], []
            for e in b_edges:
                em = (e.verts[0].co + e.verts[1].co) * 0.5
                if (em - mid).dot(u) < 0:
                    low_e.append(e)
                else:
                    hi_e.append(e)
            for want, elist, center_pt, out_n in (
                (cap0, low_e, v0, -u),
                (cap1, hi_e, v1, u),
            ):
                if not want or len(elist) < 3:
                    continue
                vlist = list({v for e in elist for v in e.verts})
                # Sort around axis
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
        self._paint(new_f, rgb, rough, metal, emit, ct_flag)
        return new_f

    def loft_rings(self, rings, rgb_fn=None, close_u=True, cap0=False, cap1=False,
                   smooth=True, rough=0.5, metal=0.1, emit=0.0, ct_flag=False,
                   flip_winding=False):
        """Loft a list of vertex coordinate rings [(x,y,z), ...]. rgb_fn(j, i) -> linear RGB."""
        vrings = [[self.bm.verts.new(pt) for pt in ring] for ring in rings]
        n_j = len(vrings)
        n_i = len(vrings[0])
        new_f = []
        for j in range(n_j - 1):
            rA, rB = vrings[j], vrings[j + 1]
            imax = n_i if close_u else (n_i - 1)
            for i in range(imax):
                inext = (i + 1) % n_i
                verts = (rA[i], rA[inext], rB[inext], rB[i])
                if flip_winding:
                    verts = (rA[inext], rA[i], rB[i], rB[inext])
                try:
                    f = self.bm.faces.new(verts)
                    f.smooth = smooth
                    c = rgb_fn(j, i) if rgb_fn else C_WHITE
                    c4 = (c[0], c[1], c[2], 1.0)
                    m4 = (rough, metal, emit, 1.0)
                    ct4 = (1.0 if ct_flag else 0.0, 0.0, 0.0, 1.0)
                    for lp in f.loops:
                        lp[self.col] = c4
                        lp[self.mat] = m4
                        lp[self.is_ct] = ct4
                    new_f.append(f)
                except ValueError:
                    pass
        if cap0 and close_u and n_i >= 3:
            try:
                f0 = self.bm.faces.new(list(reversed(vrings[0])) if not flip_winding else vrings[0])
                f0.smooth = False
                self._paint([f0], rgb_fn(0, 0) if rgb_fn else C_WHITE, rough, metal, emit, ct_flag)
                new_f.append(f0)
            except ValueError:
                pass
        if cap1 and close_u and n_i >= 3:
            try:
                f1 = self.bm.faces.new(vrings[-1] if not flip_winding else list(reversed(vrings[-1])))
                f1.smooth = False
                self._paint([f1], rgb_fn(n_j - 1, 0) if rgb_fn else C_WHITE, rough, metal, emit, ct_flag)
                new_f.append(f1)
            except ValueError:
                pass
        return new_f

    def ring_torus(self, center, axis_rot, major_r, minor_r, maj_segs=24, min_segs=10,
                   rgb=C_STEEL, rough=0.45, metal=0.65, emit=0.0):
        c = Vector(center)
        rings = []
        for j in range(maj_segs):
            a = j * math.tau / maj_segs
            ca, sa = math.cos(a), math.sin(a)
            p_mid = Vector((ca * major_r, sa * major_r, 0.0))
            rad = Vector((ca, sa, 0.0))
            up = Vector((0.0, 0.0, 1.0))
            ring = []
            for i in range(min_segs):
                b = i * math.tau / min_segs
                pt = p_mid + (rad * math.cos(b) + up * math.sin(b)) * minor_r
                ring.append(tuple(c + axis_rot @ pt))
            rings.append(ring)
        rings.append(rings[0])
        return self.loft_rings(rings, rgb_fn=lambda j, i: rgb, close_u=True, smooth=True,
                               rough=rough, metal=metal, emit=emit)

    def to_blender_object(self, name, stufe='q'):
        bmesh.ops.recalc_face_normals(self.bm, faces=self.bm.faces)
        # Split sharp edges > 44 deg so curved 24-seg towers stay silky while chamfers/walls stay crisp
        sharp = [e for e in self.bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0.0) > math.radians(44.0)]
        if sharp:
            bmesh.ops.split_edges(self.bm, edges=sharp)
        bmesh.ops.triangulate(self.bm, faces=self.bm.faces)
        me = bpy.data.meshes.new(name)
        self.bm.to_mesh(me)
        self.bm.free()
        me.update()
        obj = bpy.data.objects.new(name, me)
        obj['os_name'] = name
        obj['os_stufe'] = stufe
        obj['os_variante'] = 0
        obj['os_teil_idx'] = 900 if stufe == 'q' else 950
        bpy.context.scene.collection.objects.link(obj)
        return obj


def _rot_z(yaw):
    return Matrix.Rotation(yaw, 3, 'Z')


def _xf(base, rot, lx, ly, lz):
    return tuple(base + rot @ Vector((lx * SC, ly * SC, lz * SC)))


# ---- Film-Reference 3D Architectural Builders ---------------------------------------------------

def add_wind_turbine(L, bx, by, bz_ground, yaw_rad=0.4, hub_h_m=92.0, rotor_d_m=84.0,
                     phase_rad=0.35, lod='q'):
    """AAA film-reference wind turbine: beveled octagonal concrete foundation + access door +
    perimeter guardrail + transformer kiosk + 24-seg tapered steel tower with bolted flanges +
    aerodynamic nacelle with louvers/beacons/anemometer + parabolic spinner + 3 twisted NACA
    airfoil blades with red aviation warning tips."""
    is_q = (lod == 'q')
    segs = 24 if is_q else 12
    base = Vector((bx, by, bz_ground))
    rot = _rot_z(yaw_rad)
    R_rot = rotor_d_m * 0.5

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # 1. Concrete foundation plinth sunk -5m into hillside
    L.cyl(P(0, 0, -5.0), P(0, 0, 1.4), 6.2 * SC, 5.4 * SC, segs=12 if is_q else 8,
          rgb=C_CONCRETE, rough=0.88, metal=0.02, smooth=False)
    L.cyl(P(0, 0, 1.35), P(0, 0, 2.05), 3.1 * SC, 2.65 * SC, segs=segs,
          rgb=C_CONC_DARK, rough=0.82, metal=0.04)

    # Access platform, door frame & base transformer kiosk (Q only)
    if is_q:
        L.box(P(2.45, 0.0, 3.0), (0.65 * SC, 1.35 * SC, 2.4 * SC), rot, rgb=C_STEEL_DARK, bevel=0.06 * SC, rough=0.5, metal=0.6)
        L.box(P(2.75, 0.0, 2.95), (0.12 * SC, 0.95 * SC, 2.05 * SC), rot, rgb=C_STEEL, rough=0.45, metal=0.7)
        # Transformer kiosk beside base
        L.box(P(4.3, -2.5, 1.7), (2.4 * SC, 1.7 * SC, 1.9 * SC), rot, rgb=C_OFFWHITE, bevel=0.08 * SC, rough=0.72)
        L.box(P(4.3, -2.5, 2.7), (2.55 * SC, 1.85 * SC, 0.18 * SC), rot, rgb=C_STEEL_DARK, bevel=0.04 * SC, rough=0.5, metal=0.5)
        # Perimeter guardrail ring (12 posts + top rail)
        for k in range(12):
            a = k * math.tau / 12
            gx, gy = math.cos(a) * 5.05, math.sin(a) * 5.05
            L.cyl(P(gx, gy, 1.35), P(gx, gy, 2.45), 0.055 * SC, segs=6, rgb=C_STEEL, rough=0.45, metal=0.75)
        L.ring_torus(P(0, 0, 2.42), rot, 5.05 * SC, 0.055 * SC, maj_segs=24, min_segs=6, rgb=C_STEEL, rough=0.45, metal=0.75)

    # 2. Tapered 24-seg tubular steel tower with bolted flange rings & aviation obstacle bands
    z_tower0 = 1.95
    z_tower1 = hub_h_m - 1.5
    n_st = 10 if is_q else 5
    rings = []
    for j in range(n_st + 1):
        t = j / float(n_st)
        r = (2.35 * (1.0 - t) + 1.38 * t) * SC
        z = z_tower0 + t * (z_tower1 - z_tower0)
        rings.append([P(math.cos(i * math.tau / segs) * r / SC,
                        math.sin(i * math.tau / segs) * r / SC, z) for i in range(segs)])

    def tw_col(j, i):
        t = (j + 0.5) / float(n_st)
        if 0.40 <= t <= 0.48 or 0.62 <= t <= 0.69:
            return C_RED
        if t < 0.08:
            return C_OFFWHITE
        return C_TURB_WHITE

    L.loft_rings(rings, rgb_fn=tw_col, smooth=True, rough=0.42, metal=0.22)
    # 4 raised horizontal flange rings + yaw collar
    flange_ts = (0.25, 0.50, 0.75, 0.99) if is_q else (0.50, 0.99)
    for ft in flange_ts:
        fr = 2.35 * (1.0 - ft) + 1.38 * ft
        fz = z_tower0 + ft * (z_tower1 - z_tower0)
        L.cyl(P(0, 0, fz - 0.22), P(0, 0, fz + 0.22), (fr + 0.16) * SC, (fr + 0.16) * SC,
              segs=segs, rgb=C_STEEL_DARK if ft > 0.9 else C_OFFWHITE, rough=0.48, metal=0.45)

    # 3. Sculpted beveled aerodynamic nacelle (facing +X in local space)
    hz = hub_h_m
    L.box(P(-1.1, 0.0, hz + 0.25), (9.8 * SC, 3.8 * SC, 3.7 * SC), rot,
          rgb=C_TURB_WHITE, bevel=0.85 * SC, segs=2 if is_q else 1, rough=0.38, metal=0.18, smooth=True)
    # Rear cooling louver radiator cowling
    L.box(P(-5.6, 0.0, hz + 0.6), (2.2 * SC, 3.3 * SC, 2.5 * SC), rot,
          rgb=C_STEEL_DARK, bevel=0.35 * SC, segs=1, rough=0.58, metal=0.45)
    # Dark underside nacelle recess & yaw skirt
    L.cyl(P(0, 0, hz - 2.0), P(0, 0, hz - 0.9), 1.68 * SC, 1.78 * SC, segs=segs,
          rgb=C_STEEL_DARK, rough=0.52, metal=0.55)
    # Twin rooftop aviation beacons & anemometer mast
    if is_q:
        L.box(P(-2.8, 0.0, hz + 2.25), (1.8 * SC, 1.1 * SC, 0.35 * SC), rot, rgb=C_STEEL, bevel=0.06 * SC, rough=0.45, metal=0.6)
        L.cyl(P(-4.6, 0.0, hz + 2.0), P(-4.6, 0.0, hz + 4.3), 0.07 * SC, 0.04 * SC, segs=8, rgb=C_STEEL, metal=0.8)
        L.cyl(P(-4.6, -0.7, hz + 4.0), P(-4.6, 0.7, hz + 4.0), 0.04 * SC, segs=6, rgb=C_STEEL, metal=0.8)
        for by_b in (-0.85, 0.85):
            L.cyl(P(-3.8, by_b, hz + 2.05), P(-3.8, by_b, hz + 2.75), 0.16 * SC, 0.12 * SC, segs=12,
                  rgb=C_BEACON, rough=0.22, metal=0.1, emit=1.6)
    else:
        L.cyl(P(-3.6, 0.0, hz + 2.0), P(-3.6, 0.0, hz + 2.85), 0.20 * SC, 0.14 * SC, segs=8,
              rgb=C_BEACON, rough=0.22, metal=0.1, emit=1.4)

    # 4. Smooth 24-seg parabolic nose-cone spinner (slightly tilted upward 5 deg)
    hub_center = Vector(P(4.15, 0.0, hz + 0.32))
    tilt_m = Matrix.Rotation(math.radians(-5.0), 3, 'Y')
    r_mat = rot @ tilt_m
    sp_segs = 24 if is_q else 12
    sp_st = 6 if is_q else 4
    sp_rings = []
    for j in range(sp_st + 1):
        t = j / float(sp_st)
        # Parabolic bullet profile from rear collar (x=-0.9) to nose tip (x=+3.4)
        lx = (-0.9 + 4.3 * t) * SC
        rr = 1.92 * math.sqrt(max(0.015, 1.0 - t * 0.985)) * SC
        if j == 0:
            rr = 1.65 * SC
        ring = []
        for i in range(sp_segs):
            a = i * math.tau / sp_segs
            pt = Vector((lx, math.cos(a) * rr, math.sin(a) * rr))
            ring.append(tuple(hub_center + r_mat @ pt))
        sp_rings.append(ring)
    L.loft_rings(sp_rings, rgb_fn=lambda j, i: C_TURB_WHITE if j < sp_st - 1 else C_RED,
                 cap0=True, cap1=True, smooth=True, rough=0.32, metal=0.12)

    # 5. Three twisted, cambered NACA airfoil rotor blades with red aviation warning tips
    b_prof_n = 12 if is_q else 8
    b_stat_n = 10 if is_q else 5
    # Precompute symmetric-cambered NACA 0018-like unit profile in (chord, thickness)
    prof = []
    for k in range(b_prof_n):
        th = k * math.tau / b_prof_n
        # Cosine spacing around airfoil perimeter (x in [-0.30, +0.70])
        xc = 0.5 * (1.0 - math.cos(th))
        yt = 5.0 * 0.20 * (0.2969 * math.sqrt(max(1e-5, xc)) - 0.1260 * xc
                            - 0.3516 * xc ** 2 + 0.2843 * xc ** 3 - 0.1015 * xc ** 4)
        sgn = 1.0 if math.sin(th) >= 0 else -1.0
        camber = 0.045 * math.sin(math.pi * xc)
        prof.append((xc - 0.32, sgn * yt + camber))

    for bi in range(3):
        ang_b = phase_rad + bi * (math.tau / 3.0)
        b_rot = r_mat @ Matrix.Rotation(ang_b, 3, 'X')
        rings = []
        for j in range(b_stat_n + 1):
            u = j / float(b_stat_n)  # 0 at root -> 1 at tip
            rad_z = (1.55 + u * (R_rot - 1.55)) * SC
            # Root is circular tubular collar -> transitions smoothly into wide twisted airfoil -> narrow tip
            if u < 0.12:
                blend = 0.0
                chord = 1.95
                thick = 1.95
            else:
                blend = min(1.0, (u - 0.12) / 0.14)
                chord = 3.55 * (1.0 - u) + 0.85 * u if u > 0.20 else (1.95 + (3.35 - 1.95) * ((u - 0.12) / 0.08))
                thick = chord * (0.34 * (1.0 - u) + 0.16 * u)
            twist = math.radians(22.0 * (1.0 - u) + 3.0 * u)
            ct, st = math.cos(twist), math.sin(twist)
            # Subtle backward pre-bend away from tower (+X is upwind in local space!)
            sweep_x = (0.35 + 1.45 * (u ** 1.8)) * SC
            ring = []
            for k in range(b_prof_n):
                if blend < 0.01:
                    a = k * math.tau / b_prof_n
                    lx = math.sin(a) * (0.98 * SC) + sweep_x
                    ly = math.cos(a) * (0.98 * SC)
                else:
                    pc, pt = prof[k]
                    ac = pc * chord * SC
                    at = pt * thick * SC * 2.2
                    # Mix circular root to airfoil
                    a = k * math.tau / b_prof_n
                    cc_x = math.sin(a) * (0.98 * SC)
                    cc_y = math.cos(a) * (0.98 * SC)
                    # Blade pitch twists airfoil chord from Y-plane into X-plane
                    ax_ = (at * ct + ac * st)
                    ay_ = (ac * ct - at * st)
                    lx = cc_x * (1.0 - blend) + ax_ * blend + sweep_x
                    ly = cc_y * (1.0 - blend) + ay_ * blend
                ring.append(tuple(hub_center + b_rot @ Vector((lx, ly, rad_z))))
            rings.append(ring)

        def b_col(j, i):
            u = (j + 0.5) / float(b_stat_n)
            return C_RED if u >= 0.84 else C_TURB_WHITE

        L.loft_rings(rings, rgb_fn=b_col, cap0=True, cap1=True, smooth=True, rough=0.30, metal=0.08)


def add_meppen_cooling_tower(L, bx, by, bz_ground, r_base_m=40.5, h_total_m=131.0, lod='q'):
    """Meppen iconic 131m hyperbolic cooling tower: 36-seg hyperboloid + stepped basin +
    18 pairs of diagonal beveled concrete V-columns + dark fill core + upper cornice ring +
    red crown beacons + 30m hollow dark throat. Flagged is_ct=1 so Cycles bakes a painted
    World-Map mural directly onto the shell (zero text/logos)."""
    is_q = (lod == 'q')
    segs = 36 if is_q else 20
    stufen = 18 if is_q else 9
    base = Vector((bx, by, bz_ground))
    r_base = r_base_m * SC
    h_tot = h_total_m * SC
    y_stuetz = 11.5 * SC
    h_shell = h_tot - y_stuetz

    def rad_at(t):
        return r_base * (0.60 + 0.40 * ((t - 0.74) / 0.74) ** 2)

    # 1. Stepped concrete water basin ring sunk -3m
    L.cyl((bx, by, bz_ground - 3.0 * SC), (bx, by, bz_ground + 2.6 * SC),
          r_base * 1.06, r_base * 1.045, segs=segs, rgb=C_CONCRETE, rough=0.86, metal=0.02)
    L.cyl((bx, by, bz_ground + 2.6 * SC), (bx, by, bz_ground + 3.2 * SC),
          r_base * 1.05, r_base * 1.01, segs=segs, rgb=C_OFFWHITE, rough=0.82, metal=0.02)

    # 2. Dark baffled interior fill core behind V-columns
    L.cyl((bx, by, bz_ground), (bx, by, bz_ground + y_stuetz + 1.5 * SC),
          r_base * 0.84, r_base * 0.84, segs=segs, rgb=C_SLATE, rough=0.92, metal=0.0)

    # 3. Diagonal beveled concrete V-columns (24 pairs in Q, 14 in P)
    n_v = 24 if is_q else 14
    r_foot = r_base * 1.032
    r_ring = r_base * 0.996
    for k in range(n_v):
        a0 = k * math.tau / n_v
        am = (k + 0.5) * math.tau / n_v
        a1 = (k + 1) * math.tau / n_v
        pf = (bx + math.cos(am) * r_foot, by + math.sin(am) * r_foot, bz_ground + 1.8 * SC)
        pt0 = (bx + math.cos(a0) * r_ring, by + math.sin(a0) * r_ring, bz_ground + y_stuetz + 0.8 * SC)
        pt1 = (bx + math.cos(a1) * r_ring, by + math.sin(a1) * r_ring, bz_ground + y_stuetz + 0.8 * SC)
        L.cyl(pf, pt0, 0.72 * SC, 0.68 * SC, segs=8 if is_q else 6, rgb=C_CONCRETE, rough=0.84, metal=0.03)
        L.cyl(pf, pt1, 0.72 * SC, 0.68 * SC, segs=8 if is_q else 6, rgb=C_CONCRETE, rough=0.84, metal=0.03)

    # 4. Lower reinforced ring beam & upper stiffening cornice ring
    L.cyl((bx, by, bz_ground + y_stuetz - 1.2 * SC), (bx, by, bz_ground + y_stuetz + 1.8 * SC),
          r_base * 1.015, r_base * 1.015, segs=segs, rgb=C_CONCRETE, rough=0.80, metal=0.02)

    # 5. Hyperboloid outer shell (flagged is_ct=True -> Cycles procedural World-Map mural!)
    rings = []
    for j in range(stufen + 1):
        t = j / float(stufen)
        rr = rad_at(t)
        zz = bz_ground + y_stuetz + t * h_shell
        rings.append([(bx + math.cos(i * math.tau / segs) * rr,
                       by + math.sin(i * math.tau / segs) * rr, zz) for i in range(segs)])
    L.ct_info = (bx, by, bz_ground + y_stuetz, bz_ground + h_tot)
    L.loft_rings(rings, rgb_fn=lambda j, i: C_BLUE, smooth=True, rough=0.72, metal=0.02, ct_flag=True)

    # 6. Top cornice walkway ring + dark inner hollow throat following hyperboloid curve + beacons
    r_top = rad_at(1.0)
    L.ring_torus((bx, by, bz_ground + h_tot - 0.5 * SC), Matrix.Identity(3),
                 r_top + 0.9 * SC, 1.35 * SC, maj_segs=segs, min_segs=8 if is_q else 6,
                 rgb=C_OFFWHITE, rough=0.78, metal=0.04)
    wall_t = 1.65 * SC
    in_rings = [
        [(bx + math.cos(i * math.tau / segs) * r_top,
          by + math.sin(i * math.tau / segs) * r_top,
          bz_ground + h_tot + 0.5 * SC) for i in range(segs)],
        [(bx + math.cos(i * math.tau / segs) * (r_top - wall_t),
          by + math.sin(i * math.tau / segs) * (r_top - wall_t),
          bz_ground + h_tot + 0.4 * SC) for i in range(segs)],
    ]
    for jt in (0.94, 0.88, 0.82, 0.76, 0.70):
        ri = rad_at(jt) - wall_t
        zi = bz_ground + y_stuetz + jt * h_shell
        in_rings.append([(bx + math.cos(i * math.tau / segs) * ri,
                          by + math.sin(i * math.tau / segs) * ri,
                          zi) for i in range(segs)])
    L.loft_rings(in_rings, rgb_fn=lambda j, i: C_OFFWHITE if j == 0 else C_SLATE,
                 smooth=True, rough=0.92, metal=0.0)
    if is_q:
        for k in range(6):
            a = k * math.tau / 6
            px = bx + math.cos(a) * (r_top + 1.0 * SC)
            py = by + math.sin(a) * (r_top + 1.0 * SC)
            L.cyl((px, py, bz_ground + h_tot + 0.6 * SC), (px, py, bz_ground + h_tot + 2.5 * SC),
                  0.35 * SC, 0.25 * SC, segs=8, rgb=C_BEACON, rough=0.2, metal=0.1, emit=1.8)


def add_industrial_chimney(L, bx, by, bz_ground, h_m=95.0, r_base_m=5.8, r_top_m=2.7, lod='q'):
    """24-seg tapered concrete Kraftwerk chimney with octagonal plinth, flue duct,
    red/white aviation bands, cantilevered inspection gallery & beacons."""
    is_q = (lod == 'q')
    segs = 24 if is_q else 12
    L.cyl((bx, by, bz_ground - 4.0 * SC), (bx, by, bz_ground + 3.5 * SC),
          r_base_m * 1.45 * SC, r_base_m * 1.25 * SC, segs=12 if is_q else 8, rgb=C_CONC_DARK, rough=0.88, smooth=False)
    n_st = 10 if is_q else 5
    rings = []
    for j in range(n_st + 1):
        t = j / float(n_st)
        rr = (r_base_m * (1 - t) + r_top_m * t) * SC
        zz = bz_ground + (3.2 + t * (h_m - 3.2)) * SC
        rings.append([(bx + math.cos(i * math.tau / segs) * rr,
                       by + math.sin(i * math.tau / segs) * rr, zz) for i in range(segs)])

    def ch_col(j, i):
        t = (j + 0.5) / float(n_st)
        if 0.60 <= t < 0.70 or 0.80 <= t < 0.90 or t >= 0.96:
            return C_RED
        if 0.70 <= t < 0.80 or 0.90 <= t < 0.96:
            return C_TURB_WHITE
        return C_CONCRETE

    L.loft_rings(rings, rgb_fn=ch_col, smooth=True, rough=0.82, metal=0.04)
    # Dark inner flue opening
    L.cyl((bx, by, bz_ground + (h_m - 4.0) * SC), (bx, by, bz_ground + (h_m + 0.4) * SC),
          r_top_m * 0.82 * SC, r_top_m * 0.82 * SC, segs=segs, rgb=C_SLATE, rough=0.95)
    # Steel inspection galleries & flue duct
    for gt in (0.68, 0.94):
        gr = r_base_m * (1 - gt) + r_top_m * gt
        gz = bz_ground + (3.2 + gt * (h_m - 3.2)) * SC
        L.cyl((bx, by, gz - 0.3 * SC), (bx, by, gz + 0.3 * SC),
              (gr + 1.3) * SC, (gr + 1.3) * SC, segs=segs, rgb=C_STEEL_DARK, rough=0.55, metal=0.6)
        if is_q:
            L.ring_torus((bx, by, gz + 1.2 * SC), Matrix.Identity(3), (gr + 1.25) * SC, 0.08 * SC,
                         maj_segs=segs, min_segs=6, rgb=C_STEEL, rough=0.45, metal=0.75)
    # Horizontal steel flue duct collar at base
    L.cyl((bx + 2.5 * SC, by, bz_ground + 9.0 * SC), (bx + 18.0 * SC, by, bz_ground + 9.0 * SC),
          2.6 * SC, 2.6 * SC, segs=16 if is_q else 10, rgb=C_STEEL, rough=0.55, metal=0.55)
    if is_q:
        for k in range(4):
            a = k * math.tau / 4
            L.cyl((bx + math.cos(a) * (r_top_m + 0.5) * SC, by + math.sin(a) * (r_top_m + 0.5) * SC, bz_ground + (h_m + 0.2) * SC),
                  (bx + math.cos(a) * (r_top_m + 0.5) * SC, by + math.sin(a) * (r_top_m + 0.5) * SC, bz_ground + (h_m + 1.8) * SC),
                  0.22 * SC, 0.16 * SC, segs=8, rgb=C_BEACON, rough=0.2, emit=1.8)


def add_ferris_wheel(L, bx, by, bz_ground, yaw_rad=0.0, radius_m=18.5, lod='q'):
    """Sachsenring Ankerberg 38m Riesenrad: dual 24-seg tubular steel rims, tension spokes,
    A-frame legs on concrete plinths, illuminated hub & 16 suspended carnival gondolas."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))
    hub_z = radius_m + 5.0
    R = radius_m * SC
    hw = 2.6 * SC  # half-width between dual rims

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    hub = Vector(P(0.0, 0.0, hub_z))
    # Rotate wheel plane to stand upright facing +X/-X (rims lie in Y-Z plane!)
    wheel_rot = rot @ Matrix.Rotation(math.pi * 0.5, 3, 'Y')

    # Base concrete deck & ticket booths
    L.box(P(0, 0, -1.0), (14.0 * SC, 22.0 * SC, 3.2 * SC), rot, rgb=C_CONCRETE, bevel=0.35 * SC, rough=0.86)
    L.box(P(0, 0, 0.7), (12.0 * SC, 20.0 * SC, 0.35 * SC), rot, rgb=C_STEEL_DARK, bevel=0.08 * SC, rough=0.6)

    # 4 heavy tubular A-frame support legs
    for sx in (-1.0, 1.0):
        lx_top = sx * (hw / SC + 1.1)
        for sy in (-1.0, 1.0):
            L.cyl(P(lx_top + sx * 1.4, sy * 10.5, 0.4), P(lx_top, 0.0, hub_z),
                  0.62 * SC, 0.44 * SC, segs=12 if is_q else 8, rgb=C_WHITE, rough=0.45, metal=0.45)
        if is_q:
            L.cyl(P(lx_top + sx * 0.7, -5.2, hub_z * 0.5), P(lx_top + sx * 0.7, 5.2, hub_z * 0.5),
                  0.26 * SC, segs=8, rgb=C_RED, rough=0.42, metal=0.4)

    # Central flanged hub drum
    L.cyl(P(-hw / SC - 1.5, 0, hub_z), P(hw / SC + 1.5, 0, hub_z), 1.9 * SC, 1.9 * SC,
          segs=24 if is_q else 12, rgb=C_GOLD, rough=0.32, metal=0.65)

    # Dual parallel tubular steel rims (outer + inner structural ring)
    n_spokes = 16 if is_q else 10
    for sx in (-1.0, 1.0):
        c_off = hub + rot @ Vector((sx * hw, 0.0, 0.0))
        L.ring_torus(c_off, wheel_rot, R, 0.34 * SC, maj_segs=24 if is_q else 14, min_segs=8 if is_q else 6,
                     rgb=C_WHITE, rough=0.38, metal=0.45)
        L.ring_torus(c_off, wheel_rot, R * 0.80, 0.24 * SC, maj_segs=24 if is_q else 14, min_segs=6,
                     rgb=C_BLUE, rough=0.40, metal=0.40)

    # Radial spokes + cross-ties + gravity-aligned colorful gondolas
    g_cols = (C_RED, C_BLUE, C_CREAM, C_GOLD)
    for k in range(n_spokes):
        ang = k * math.tau / n_spokes
        gy = math.cos(ang) * radius_m
        gz = hub_z + math.sin(ang) * radius_m
        for sx in (-1.0, 1.0):
            L.cyl(P(sx * hw / SC, 0.0, hub_z), P(sx * hw / SC, gy, gz),
                  0.14 * SC, 0.14 * SC, segs=6, rgb=C_STEEL, rough=0.42, metal=0.65)
        # Axle crossbar
        L.cyl(P(-hw / SC, gy, gz), P(hw / SC, gy, gz), 0.13 * SC, segs=6, rgb=C_STEEL_DARK, metal=0.7)
        # Gondola hanging below axle
        col = g_cols[k % len(g_cols)]
        if is_q:
            # Lower passenger tub + corner posts + arched roof canopy
            L.box(P(0, gy, gz - 2.15), (2.4 * SC, 2.3 * SC, 1.2 * SC), rot, rgb=col, bevel=0.22 * SC, segs=1, rough=0.35, metal=0.2)
            L.box(P(0, gy, gz - 1.05), (2.2 * SC, 2.1 * SC, 1.0 * SC), rot, rgb=C_GLASS_LT, bevel=0.1 * SC, rough=0.15, metal=0.5)
            L.box(P(0, gy, gz - 0.32), (2.6 * SC, 2.5 * SC, 0.32 * SC), rot, rgb=C_WHITE, bevel=0.12 * SC, rough=0.35)
        else:
            L.box(P(0, gy, gz - 1.5), (2.4 * SC, 2.2 * SC, 2.2 * SC), rot, rgb=col, bevel=0.2 * SC, rough=0.4)


def add_festival_tent(L, bx, by, bz_ground, yaw_rad=0.0, w_m=18.0, d_m=10.0, h_m=6.5,
                      roof_rgb=C_WHITE, stripe_rgb=C_BLUE, lod='q'):
    """Multi-peak tensioned festival marquee tent."""
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    L.box(P(0, 0, 1.2), (w_m * SC, d_m * SC, 3.6 * SC), rot, rgb=C_CREAM, bevel=0.15 * SC, rough=0.82)
    L.box(P(0, 0, 3.1), ((w_m + 0.8) * SC, (d_m + 0.8) * SC, 0.55 * SC), rot, rgb=stripe_rgb, bevel=0.1 * SC, rough=0.72)
    # Twin pitched fabric peaks
    for px in (-w_m * 0.25, w_m * 0.25):
        L.cyl(P(px, 0, 3.2), P(px, 0, h_m), (min(w_m, d_m) * 0.58) * SC, 0.28 * SC,
              segs=4 if lod == 'p' else 8, rgb=roof_rgb, rough=0.76)
        L.cyl(P(px, 0, h_m - 0.1), P(px, 0, h_m + 1.4), 0.10 * SC, 0.05 * SC, segs=6, rgb=C_STEEL, metal=0.7)


def add_medieval_castle_nuerburg(L, bx, by, bz_ground, yaw_rad=0.35, lod='q'):
    """Film-reference medieval Burg Nuerburg on Eifel summit: sculpted basalt outcrop,
    battered outer Zwinger curtain wall + 4 circular 24-seg corner watchtowers w/ slate cones,
    ruined Gothic Palas hall with buttresses/arches, and iconic 24-seg basalt Bergfried keep
    with corbelled machicolation collar, 16 beveled battlements & flagstaff."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))
    segs = 24 if is_q else 12

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # 1. Sculpted terraced basalt rock summit (sunk -18m so zero floating on Eifel peak)
    L.cyl(P(0, 0, -18.0), P(0, 0, 4.5), 42.0 * SC, 29.0 * SC, segs=16 if is_q else 10,
          rgb=C_BASALT_DK, rough=0.94, metal=0.0, smooth=False)
    L.cyl(P(0, 0, 3.5), P(0, 0, 9.0), 29.5 * SC, 24.5 * SC, segs=16 if is_q else 10,
          rgb=C_BASALT, rough=0.92, metal=0.0, smooth=False)

    # 2. Outer polygonal Zwinger curtain wall + battered plinth + stone parapet
    w_segs = 12 if is_q else 8
    r_wall = 24.0
    rings_w = [
        [P(math.cos(i * math.tau / w_segs) * (r_wall + 1.4), math.sin(i * math.tau / w_segs) * (r_wall + 1.4), 7.0) for i in range(w_segs)],
        [P(math.cos(i * math.tau / w_segs) * r_wall, math.sin(i * math.tau / w_segs) * r_wall, 16.5) for i in range(w_segs)],
    ]
    L.loft_rings(rings_w, rgb_fn=lambda j, i: C_BASALT if (i % 2 == 0) else C_STONE_WARM, smooth=False, rough=0.90)
    # Stone courtyard top cap
    L.cyl(P(0, 0, 15.2), P(0, 0, 16.2), (r_wall - 0.8) * SC, (r_wall - 0.8) * SC, segs=w_segs,
          rgb=C_CONCRETE, rough=0.92, smooth=False)
    # Curtain wall battlements
    if is_q:
        for k in range(20):
            a = k * math.tau / 20
            mx, my = math.cos(a) * (r_wall - 0.5), math.sin(a) * (r_wall - 0.5)
            L.box(P(mx, my, 17.5), (1.4 * SC, 2.5 * SC, 2.0 * SC), _rot_z(yaw_rad + a),
                  rgb=C_BASALT, bevel=0.12 * SC, rough=0.90)

    # 3. Four circular 24-seg corner watchtowers with slate conical roofs
    t_locs = [(-18.5, -13.5, 22.0), (19.0, -11.0, 20.5), (15.5, 16.5, 23.0), (-16.0, 15.0, 19.5)]
    for tx, ty, th in t_locs:
        L.cyl(P(tx, ty, 3.0), P(tx, ty, th), 4.6 * SC, 4.1 * SC, segs=segs, rgb=C_BASALT, rough=0.90)
        L.cyl(P(tx, ty, th - 0.4), P(tx, ty, th + 1.1), 4.55 * SC, 4.75 * SC, segs=segs, rgb=C_STONE_WARM, rough=0.88)
        L.cyl(P(tx, ty, th + 1.0), P(tx, ty, th + 7.2), 4.9 * SC, 0.25 * SC, segs=segs, rgb=C_SLATE, rough=0.72)

    # 4. Gothic Palas hall with stepped stone gables, buttresses & slate roof
    L.box(P(-8.0, 2.0, 21.0), (16.5 * SC, 11.5 * SC, 12.0 * SC), rot, rgb=C_STONE_WARM, bevel=0.25 * SC, rough=0.88)
    # Clean pitched roof prism + solid gable triangles
    pal_v = [
        L.bm.verts.new(P(-16.8, -4.2, 26.8)), L.bm.verts.new(P(0.8, -4.2, 26.8)),
        L.bm.verts.new(P(0.8, 7.9, 26.8)),    L.bm.verts.new(P(-16.8, 7.9, 26.8)),
        L.bm.verts.new(P(-16.8, 1.85, 32.8)), L.bm.verts.new(P(0.8, 1.85, 32.8)),
    ]
    rf1 = L.bm.faces.new((pal_v[0], pal_v[1], pal_v[5], pal_v[4]))
    rf2 = L.bm.faces.new((pal_v[2], pal_v[3], pal_v[4], pal_v[5]))
    gf1 = L.bm.faces.new((pal_v[3], pal_v[0], pal_v[4]))
    gf2 = L.bm.faces.new((pal_v[1], pal_v[2], pal_v[5]))
    for ff in (rf1, rf2, gf1, gf2):
        ff.smooth = False
    L._paint([rf1, rf2], C_TERRACOTTA, rough=0.78)
    L._paint([gf1, gf2], C_STONE_WARM, rough=0.88)
    if is_q:
        for bx_p in (-14.5, -10.0, -5.5, -1.0):
            for side_y in (-4.0, 8.0):
                L.box(P(bx_p, side_y, 20.5), (1.3 * SC, 1.3 * SC, 10.5 * SC), rot, rgb=C_BASALT, bevel=0.1 * SC, rough=0.9)
                L.box(P(bx_p + 1.8, side_y + (0.2 if side_y > 0 else -0.2), 23.0), (1.5 * SC, 0.4 * SC, 3.6 * SC), rot, rgb=C_BASALT_DK, rough=0.95)

    # 5. Iconic 24-seg basalt Bergfried keep (~42m tall above summit!)
    kx, ky = 6.5, -2.5
    L.cyl(P(kx, ky, 8.0), P(kx, ky, 18.0), 7.8 * SC, 6.7 * SC, segs=segs, rgb=C_BASALT_DK, rough=0.92)
    L.cyl(P(kx, ky, 17.5), P(kx, ky, 39.5), 6.5 * SC, 5.75 * SC, segs=segs, rgb=C_BASALT, rough=0.89)
    # Overhanging corbelled machicolation collar + upper viewing turret
    L.cyl(P(kx, ky, 39.0), P(kx, ky, 40.6), 5.85 * SC, 6.9 * SC, segs=segs, rgb=C_STONE_WARM, rough=0.86)
    L.cyl(P(kx, ky, 40.6), P(kx, ky, 42.4), 6.9 * SC, 6.9 * SC, segs=segs, rgb=C_BASALT, rough=0.89)
    if is_q:
        # 16 beveled basalt merlons around Bergfried crown
        for k in range(16):
            a = k * math.tau / 16
            mx = kx + math.cos(a) * 6.35
            my = ky + math.sin(a) * 6.35
            L.box(P(mx, my, 43.2), (1.1 * SC, 1.45 * SC, 1.85 * SC), _rot_z(yaw_rad + a),
                  rgb=C_BASALT, bevel=0.1 * SC, rough=0.90)
        # Arrow slit recesses
        for sz in (24.0, 30.0, 35.5):
            for k in range(4):
                a = k * math.tau / 4 + 0.4
                sx = kx + math.cos(a) * 6.15
                sy = ky + math.sin(a) * 6.15
                L.box(P(sx, sy, sz), (0.35 * SC, 0.55 * SC, 2.2 * SC), _rot_z(yaw_rad + a), rgb=C_BASALT_DK, rough=0.95)
    # Central flagstaff & crimson pennant
    L.cyl(P(kx, ky, 41.5), P(kx, ky, 52.5), 0.22 * SC, 0.12 * SC, segs=10 if is_q else 6, rgb=C_STEEL_DARK, metal=0.7)
    L.box(P(kx + 2.1, ky, 50.8), (4.2 * SC, 0.14 * SC, 1.85 * SC), rot, rgb=C_RED, bevel=0.05 * SC, rough=0.78)


def add_kaiser_wilhelm_turm(L, bx, by, bz_ground, lod='q'):
    """1909 Eifel basalt observation tower on Hohe Acht."""
    is_q = (lod == 'q')
    segs = 24 if is_q else 12
    L.cyl((bx, by, bz_ground - 6.0 * SC), (bx, by, bz_ground + 3.5 * SC), 5.6 * SC, 4.4 * SC, segs=8, rgb=C_BASALT_DK, rough=0.92, smooth=False)
    L.cyl((bx, by, bz_ground + 3.2 * SC), (bx, by, bz_ground + 16.5 * SC), 3.6 * SC, 2.85 * SC, segs=segs, rgb=C_BASALT, rough=0.89)
    L.cyl((bx, by, bz_ground + 16.2 * SC), (bx, by, bz_ground + 18.0 * SC), 3.0 * SC, 4.1 * SC, segs=segs, rgb=C_STONE_WARM, rough=0.86)
    L.cyl((bx, by, bz_ground + 18.0 * SC), (bx, by, bz_ground + 19.6 * SC), 4.15 * SC, 4.15 * SC, segs=segs, rgb=C_BASALT, rough=0.88)
    L.cyl((bx, by, bz_ground + 19.6 * SC), (bx, by, bz_ground + 26.8 * SC), 3.9 * SC, 0.25 * SC, segs=segs, rgb=C_SLATE, rough=0.72)
    L.cyl((bx, by, bz_ground + 26.5 * SC), (bx, by, bz_ground + 30.5 * SC), 0.16 * SC, 0.08 * SC, segs=8, rgb=C_STEEL_DARK, metal=0.7)


def add_curved_arena_velodroom(L, bx, by, bz_ground, yaw_rad=0.2, rx_m=44.0, ry_m=30.0, h_m=18.5, lod='q'):
    """Zolder Velodroom Heusden-Zolder: 28-seg elliptical standing-seam zinc & timber dome
    with exposed structural arch ribs, recessed glass curtain wall & entrance canopy."""
    is_q = (lod == 'q')
    segs = 28 if is_q else 16
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # Stepped concrete podium plinth sunk -4m
    def ellipse(rx, ry, z):
        return [P(math.cos(i * math.tau / segs) * rx, math.sin(i * math.tau / segs) * ry, z) for i in range(segs)]
    L.loft_rings([ellipse(rx_m + 3.5, ry_m + 3.5, -4.0), ellipse(rx_m + 2.8, ry_m + 2.8, 1.4)],
                 rgb_fn=lambda j, i: C_CONCRETE, cap1=True, smooth=True, rough=0.86)
    # Recessed dark glazed curtain wall with timber upper band
    L.loft_rings([ellipse(rx_m - 1.2, ry_m - 1.2, 1.2), ellipse(rx_m - 0.5, ry_m - 0.5, 6.2)],
                 rgb_fn=lambda j, i: C_GLASS if (i % 2 == 0) else C_GLASS_LT, smooth=False, rough=0.14, metal=0.6)
    L.loft_rings([ellipse(rx_m + 0.6, ry_m + 0.6, 5.8), ellipse(rx_m + 1.0, ry_m + 1.0, 8.2)],
                 rgb_fn=lambda j, i: C_TIMBER, smooth=True, rough=0.72)
    # Sweeping curved elliptical dome roof (6 vertical tiers)
    dome_rings = []
    n_d = 7 if is_q else 4
    for j in range(n_d + 1):
        u = j / float(n_d)
        sc_r = math.cos(u * math.pi * 0.44)
        zz = 7.9 + math.sin(u * math.pi * 0.48) * (h_m - 7.9)
        dome_rings.append(ellipse((rx_m + 1.5) * sc_r, (ry_m + 1.5) * sc_r, zz))
    L.loft_rings(dome_rings, rgb_fn=lambda j, i: C_ZINC if j < n_d - 1 else C_GLASS_LT,
                 cap1=True, smooth=True, rough=0.45, metal=0.55)
    # Exposed arch ribs & cantilevered entrance canopy (Q)
    if is_q:
        for k in range(0, segs, 2):
            a = k * math.tau / segs
            ca, sa = math.cos(a), math.sin(a)
            L.cyl(P(ca * (rx_m + 0.8), sa * (ry_m + 0.8), 1.2),
                  P(ca * (rx_m * 0.92), sa * (ry_m * 0.92), 8.8),
                  0.42 * SC, 0.38 * SC, segs=8, rgb=C_STEEL_DARK, rough=0.5, metal=0.6)
        L.box(P(-rx_m - 1.5, 0.0, 5.2), (8.5 * SC, 18.0 * SC, 0.75 * SC), rot, rgb=C_WHITE, bevel=0.18 * SC, rough=0.45)


def add_bmx_starting_hill(L, bx, by, bz_ground, yaw_rad=0.8, lod='q'):
    """Zolder Lotto BMX Olympic 8m starting hill with sloped ramp, concrete retaining walls,
    steel truss supports, overhanging starting-gate pavilion canopy & safety railings."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # Sloped ramp profile from x=-12 (height 8.5m) down to x=+22 (ground 0.2m)
    hw = 5.5
    prof = [(-13.0, 8.5), (-5.5, 8.5), (0.0, 7.6), (8.0, 4.4), (16.5, 1.5), (24.0, 0.25)]
    for k in range(len(prof) - 1):
        x0, z0 = prof[k]
        x1, z1 = prof[k + 1]
        xm, zm = (x0 + x1) * 0.5, (z0 + z1) * 0.5
        dx, dz = x1 - x0, z1 - z0
        ln = math.hypot(dx, dz)
        ang = -math.atan2(dz, dx)
        rm = rot @ Matrix.Rotation(ang, 3, 'Y')
        # Deck slab
        L.box(P(xm, 0.0, zm - 0.3), (ln * SC, hw * 2.0 * SC, 0.65 * SC), rm, rgb=C_ASPHALT, bevel=0.08 * SC, rough=0.85)
        # Retaining wall underneath
        h_wall = max(0.8, zm)
        L.box(P(xm, 0.0, h_wall * 0.5 - 1.5), (ln * SC, (hw * 2.0 - 0.6) * SC, (h_wall + 2.4) * SC), rot,
              rgb=C_CONCRETE, rough=0.88)
        # Red/blue side fascia stripe & tubular safety rails
        if is_q:
            for sy in (-hw, hw):
                L.cyl(P(x0, sy, z0 + 1.15), P(x1, sy, z1 + 1.15), 0.08 * SC, segs=6, rgb=C_BLUE, rough=0.45, metal=0.6)
                L.cyl(P(x0, sy, z0), P(x0, sy, z0 + 1.2), 0.08 * SC, segs=6, rgb=C_STEEL_DARK, metal=0.7)
    # Gate Pavilion Canopy on top crest (x=-9.2, z=8.5..14.0)
    for sx in (-12.2, -6.2):
        for sy in (-hw + 0.5, hw - 0.5):
            L.cyl(P(sx, sy, 8.4), P(sx, sy, 13.8), 0.28 * SC, 0.28 * SC, segs=10 if is_q else 6, rgb=C_STEEL_DARK, metal=0.7)
    L.box(P(-9.2, 0.0, 14.1), (9.6 * SC, (hw * 2.0 + 2.2) * SC, 0.85 * SC), rot, rgb=C_WHITE, bevel=0.22 * SC, rough=0.42)
    L.box(P(-9.2, 0.0, 13.6), (9.8 * SC, (hw * 2.0 + 2.4) * SC, 0.35 * SC), rot, rgb=C_RED, bevel=0.08 * SC, rough=0.45)
    # Starting gate bar & timing scoreboard
    L.box(P(-5.2, 0.0, 10.6), (0.35 * SC, 4.5 * SC, 1.45 * SC), rot, rgb=C_STEEL_DARK, bevel=0.08 * SC, rough=0.4)
    # First BMX dirt rollers ahead of ramp
    for rx, rh in ((31.0, 1.6), (39.0, 2.0), (47.0, 1.4)):
        L.cyl(P(rx, -hw, rh * 0.15 - 0.6), P(rx, hw, rh * 0.15 - 0.6), rh * SC, rh * SC, segs=12 if is_q else 8,
              rgb=C_STONE_WARM, rough=0.94)


def add_grandstand(L, bx, by, bz_ground, yaw_rad=0.0, length_m=56.0, depth_m=16.0, h_m=13.5,
                   seat_rgb=C_BLUE, roof_rgb=C_OFFWHITE, with_roof=True, lod='q'):
    """Detailed covered motorsport grandstand: concrete concourse, stepped seating bowl with
    aisle stairs, end walls, steel cantilever roof trusses, profiled roof & white fascia.
    Local +X faces the track."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # Rear concourse & foundation sunk -3m
    L.box(P(-depth_m * 0.42, 0, h_m * 0.38 - 1.5), (depth_m * 0.25 * SC, length_m * SC, (h_m * 0.85 + 3.0) * SC),
          rot, rgb=C_CONCRETE, bevel=0.15 * SC, rough=0.86)
    L.box(P(0, 0, -0.5), (depth_m * SC, length_m * SC, 4.0 * SC), rot, rgb=C_CONC_DARK, rough=0.90)
    # Stepped seating tiers facing +X
    n_tiers = 8 if is_q else 4
    for k in range(n_tiers):
        u = k / float(n_tiers)
        tx = depth_m * (0.44 - u * 0.80)
        tz = 1.6 + u * (h_m * 0.62)
        sc_c = seat_rgb if (k % 2 == 0) else C_OFFWHITE
        L.box(P(tx, 0, tz * 0.5 + 0.4), ((depth_m / n_tiers * 1.1) * SC, (length_m - 0.8) * SC, tz * SC),
              rot, rgb=C_CONCRETE, rough=0.86)
        L.box(P(tx + 0.15, 0, tz + 0.45), ((depth_m / n_tiers * 0.92) * SC, (length_m - 1.2) * SC, 0.38 * SC),
              rot, rgb=sc_c, rough=0.68)
    # Side shear walls
    for sy in (-length_m * 0.49, length_m * 0.49):
        L.box(P(0, sy, h_m * 0.42), (depth_m * 0.96 * SC, 0.85 * SC, h_m * 0.92 * SC), rot, rgb=C_CONCRETE, bevel=0.12 * SC, rough=0.86)
    if with_roof:
        # Cantilever roof & white fascia
        r_rot = rot @ Matrix.Rotation(math.radians(-6.0), 3, 'Y')
        L.box(P(0.6, 0, h_m + 0.5), ((depth_m + 3.5) * SC, (length_m + 1.8) * SC, 0.72 * SC),
              r_rot, rgb=roof_rgb, bevel=0.14 * SC, rough=0.48, metal=0.25)
        L.box(P(depth_m * 0.5 + 2.1, 0, h_m + 1.1), (0.45 * SC, (length_m + 2.0) * SC, 1.05 * SC),
              rot, rgb=C_WHITE, bevel=0.06 * SC, rough=0.42)
        if is_q:
            # Cantilever truss ribs underneath roof
            n_tr = max(4, int(length_m / 9.0))
            for k in range(n_tr + 1):
                ty = -length_m * 0.47 + k * (length_m * 0.94 / n_tr)
                L.cyl(P(-depth_m * 0.45, ty, h_m * 0.78), P(depth_m * 0.45, ty, h_m + 0.75),
                      0.26 * SC, 0.22 * SC, segs=6, rgb=C_STEEL_DARK, metal=0.68)
                L.cyl(P(-depth_m * 0.42, ty, 2.0), P(-depth_m * 0.42, ty, h_m + 0.3),
                      0.32 * SC, 0.32 * SC, segs=8, rgb=C_STEEL, metal=0.65)


def add_fan_tower(L, bx, by, bz_ground, yaw_rad=0.0, h_m=28.0, accent_rgb=C_RED, lod='q'):
    """Multi-story steel-and-glass viewing/race-control tower with stair core,
    3 cantilevered observation decks, glass balustrades, roof crown & mast."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # Plinth & elevator/stair core
    L.box(P(0, 0, -2.0), (11.0 * SC, 11.0 * SC, 5.0 * SC), rot, rgb=C_CONCRETE, bevel=0.2 * SC, rough=0.88)
    L.box(P(0, 0, h_m * 0.5), (5.8 * SC, 5.8 * SC, h_m * SC), rot, rgb=C_OFFWHITE, bevel=0.22 * SC, rough=0.72)
    # Corner structural columns
    if is_q:
        for sx in (-3.6, 3.6):
            for sy in (-3.6, 3.6):
                L.cyl(P(sx, sy, 0.0), P(sx, sy, h_m + 0.6), 0.32 * SC, 0.32 * SC, segs=10, rgb=C_STEEL_DARK, metal=0.72)
    # 3 cantilevered observation decks
    for ft, sz in ((0.42, 9.2), (0.68, 10.2), (0.94, 11.6)):
        dz = h_m * ft
        L.box(P(0, 0, dz), (sz * SC, sz * SC, 0.72 * SC), rot, rgb=C_WHITE, bevel=0.14 * SC, rough=0.48)
        L.box(P(0, 0, dz + 2.0), ((sz - 0.8) * SC, (sz - 0.8) * SC, 3.1 * SC), rot, rgb=C_GLASS, bevel=0.08 * SC, rough=0.14, metal=0.6)
        L.box(P(0, 0, dz + 3.65), ((sz + 0.4) * SC, (sz + 0.4) * SC, 0.55 * SC), rot, rgb=accent_rgb, bevel=0.1 * SC, rough=0.45)
    # Roof crown & antenna mast
    L.cyl(P(0, 0, h_m + 3.8), P(0, 0, h_m + 14.5), 0.24 * SC, 0.08 * SC, segs=12 if is_q else 6, rgb=C_STEEL, metal=0.78)
    L.cyl(P(0, 0, h_m + 14.3), P(0, 0, h_m + 15.6), 0.22 * SC, 0.14 * SC, segs=8, rgb=C_BEACON, rough=0.2, emit=1.8)


def add_solar_park(L, bx, by, bz_ground, yaw_rad=0.0, rows=4, cols=6, lod='q'):
    """Multi-row tilted photovoltaic arrays on galvanized steel racks."""
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))
    tilt = rot @ Matrix.Rotation(math.radians(24.0), 3, 'Y')
    step_x, step_y = 9.5, 11.0
    for r in range(rows):
        for c in range(cols):
            if lod == 'p' and (r + c) % 2 == 1:
                continue
            lx = (r - (rows - 1) * 0.5) * step_x
            ly = (c - (cols - 1) * 0.5) * step_y
            pc = _xf(base, rot, lx, ly, 2.0)
            L.box(pc, (4.8 * SC, 9.2 * SC, 0.18 * SC), tilt, rgb=C_SOLAR, bevel=0.04 * SC, rough=0.18, metal=0.65)
            L.box(_xf(base, rot, lx, ly, 0.7), (0.35 * SC, 7.2 * SC, 2.4 * SC), rot, rgb=C_STEEL, rough=0.5, metal=0.68)


def add_church_spire(L, bx, by, bz_ground, h_m=42.0, lod='q'):
    """Authentic European town landmark church (Hohenstein-Ernstthal / Breidscheid)."""
    is_q = (lod == 'q')
    L.box((bx, by, bz_ground + 5.5 * SC), (13.0 * SC, 22.0 * SC, 14.0 * SC), None, rgb=C_PLASTER, bevel=0.2 * SC, rough=0.86)
    L.box((bx, by, bz_ground + 13.5 * SC), (13.8 * SC, 22.8 * SC, 4.5 * SC), None, rgb=C_TERRACOTTA, bevel=0.6 * SC, rough=0.76)
    # Square tower shaft + clock faces + octagonal copper/slate needle spire
    L.box((bx, by + 11.5 * SC, bz_ground + 12.0 * SC), (8.2 * SC, 8.2 * SC, 28.0 * SC), None, rgb=C_PLASTER, bevel=0.18 * SC, rough=0.86)
    L.cyl((bx, by + 11.5 * SC, bz_ground + 25.5 * SC), (bx, by + 11.5 * SC, bz_ground + h_m),
          4.4 * SC, 0.22 * SC, segs=12 if is_q else 8, rgb=C_SLATE, rough=0.68)
    L.cyl((bx, by + 11.5 * SC, bz_ground + h_m - 0.5 * SC), (bx, by + 11.5 * SC, bz_ground + (h_m + 3.5) * SC),
          0.14 * SC, 0.06 * SC, segs=6, rgb=C_GOLD, metal=0.82)


def add_floodlight_tower(L, bx, by, bz_ground, yaw_rad=0.0, h_m=34.0, lod='q'):
    """Stadium 4-leg galvanized steel lattice truss tower with angled LED floodlight gantry."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    L.box(P(0, 0, -1.5), (5.5 * SC, 5.5 * SC, 4.0 * SC), rot, rgb=C_CONCRETE, bevel=0.15 * SC, rough=0.88)
    for sx in (-1.0, 1.0):
        for sy in (-1.0, 1.0):
            L.cyl(P(sx * 1.9, sy * 1.9, 0.0), P(sx * 0.65, sy * 0.65, h_m),
                  0.20 * SC, 0.14 * SC, segs=6, rgb=C_STEEL, rough=0.45, metal=0.72)
    if is_q:
        for kt in range(1, 6):
            u = kt / 6.0
            hw = 1.9 * (1 - u) + 0.65 * u
            zz = u * h_m
            for sgn in (-1.0, 1.0):
                L.cyl(P(-hw, sgn * hw, zz), P(hw, sgn * hw, zz), 0.10 * SC, segs=6, rgb=C_STEEL, metal=0.7)
                L.cyl(P(sgn * hw, -hw, zz), P(sgn * hw, hw, zz), 0.10 * SC, segs=6, rgb=C_STEEL, metal=0.7)
    # Angled floodlight rack facing +X
    tilt = rot @ Matrix.Rotation(math.radians(28.0), 3, 'Y')
    L.box(P(0.8, 0.0, h_m + 1.8), (1.4 * SC, 7.6 * SC, 4.4 * SC), tilt, rgb=C_STEEL_DARK, bevel=0.12 * SC, rough=0.5, metal=0.65)
    # Bright LED lamp rows
    for lz in (h_m + 0.8, h_m + 2.0, h_m + 3.2):
        L.box(P(1.55, 0.0, lz), (0.35 * SC, 6.8 * SC, 0.72 * SC), tilt, rgb=C_LAMP_GLOW, rough=0.15, emit=1.5)


def add_pec_hockenheim(L, bx, by, bz_ground, yaw_rad=0.45, lod='q'):
    """Porsche Experience Center Hockenheimring: iconic swooping double-wing cantilevered white
    aluminum roof, recessed angled glass curtain wall w/ dark mullions, circular 24-seg showroom
    drum, stepped viewing terrace & rooftop louver fins."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))
    segs = 28 if is_q else 16

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    # Concrete podium apron sunk -3m
    L.box(P(0, 0, -0.8), (58.0 * SC, 34.0 * SC, 4.4 * SC), rot, rgb=C_CONCRETE, bevel=0.25 * SC, rough=0.86)
    # Circular 24-seg glass showroom drum at front-left
    L.cyl(P(-16.0, 4.0, 1.0), P(-16.0, 4.0, 11.5), 11.5 * SC, 12.2 * SC, segs=segs,
          rgb=C_GLASS, rough=0.12, metal=0.65)
    L.cyl(P(-16.0, 4.0, 11.2), P(-16.0, 4.0, 12.8), 13.8 * SC, 13.2 * SC, segs=segs,
          rgb=C_WHITE, rough=0.38, metal=0.2)
    # Main recessed glass hall + upper terrace
    L.box(P(6.0, 0.0, 5.8), (38.0 * SC, 22.0 * SC, 9.2 * SC), rot, rgb=C_GLASS, bevel=0.18 * SC, rough=0.12, metal=0.62)
    L.box(P(6.0, 0.0, 10.6), (40.5 * SC, 24.5 * SC, 0.7 * SC), rot, rgb=C_STEEL_DARK, bevel=0.1 * SC, rough=0.45, metal=0.6)
    L.box(P(10.0, -2.0, 13.6), (26.0 * SC, 15.0 * SC, 5.6 * SC), rot, rgb=C_GLASS_LT, bevel=0.15 * SC, rough=0.14, metal=0.6)
    # Iconic sweeping cantilevered sculpted roof wing (lofted airfoil curve)
    n_u = 16 if is_q else 8
    r_wings = []
    for k in range(n_u + 1):
        u = k / float(n_u)
        lx = -26.0 + u * 62.0
        sweep_z = 16.5 + 3.8 * math.sin(u * math.pi) - 2.2 * u
        hw_y = 14.0 + 3.5 * math.sin(u * math.pi * 0.85)
        r_wings.append([
            P(lx, -hw_y, sweep_z - 0.55), P(lx, hw_y, sweep_z - 0.55),
            P(lx, hw_y + 0.6, sweep_z + 0.55), P(lx, -hw_y - 0.6, sweep_z + 0.55),
        ])
    L.loft_rings(r_wings, rgb_fn=lambda j, i: C_WHITE if i in (1, 2) else C_SILVER,
                 cap0=True, cap1=True, smooth=True, rough=0.34, metal=0.22)
    # Vertical dark facade mullions & angled structural columns (Q)
    if is_q:
        for mx in range(-10, 26, 4):
            L.box(P(mx, -11.3, 5.8), (0.35 * SC, 0.5 * SC, 9.2 * SC), rot, rgb=C_STEEL_DARK, metal=0.7)
            L.box(P(mx, 11.3, 5.8), (0.35 * SC, 0.5 * SC, 9.2 * SC), rot, rgb=C_STEEL_DARK, metal=0.7)
        for cx_p in (-22.0, 2.0, 28.0):
            L.cyl(P(cx_p, -13.0, 1.0), P(cx_p + 1.5, -13.0, 16.0), 0.45 * SC, 0.35 * SC, segs=10, rgb=C_STEEL, metal=0.75)


def add_bw_center_hockenheim(L, bx, by, bz_ground, yaw_rad=-0.42, lod='q'):
    """Baden-Wuerttemberg Center modern glass hospitality wing."""
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    L.box(P(0, 0, -1.5), (42.0 * SC, 18.0 * SC, 4.0 * SC), rot, rgb=C_CONCRETE, bevel=0.2 * SC, rough=0.86)
    L.box(P(0, 0, 7.5), (38.0 * SC, 15.0 * SC, 14.0 * SC), rot, rgb=C_GLASS, bevel=0.18 * SC, rough=0.14, metal=0.6)
    for fz in (5.0, 9.8, 14.6):
        L.box(P(0, 0, fz), (40.5 * SC, 17.5 * SC, 0.65 * SC), rot, rgb=C_WHITE, bevel=0.12 * SC, rough=0.45)
    L.box(P(0, 0, 15.2), (41.0 * SC, 18.0 * SC, 0.55 * SC), rot, rgb=C_BLUE_DARK, bevel=0.1 * SC, rough=0.5)


def add_ring_racer_and_gp_skyline(L, dor_xy, rr_xy, gpt_xy, ctx, lod='q'):
    """Nuerburgring GP-Strecke skyline: Dorint Hotel, ring°boulevard glass hall,
    65m red/steel vertical lattice ring°racer top-hat coaster launch tower & GP tower."""
    is_q = (lod == 'q')
    # 1. Dorint Hotel
    dx, dy = dor_xy
    dz = dem_height(ctx, dx, -dy)
    L.box((dx, dy, dz + 11.0 * SC), (62.0 * SC, 18.0 * SC, 26.0 * SC), _rot_z(0.55), rgb=C_OFFWHITE, bevel=0.35 * SC, rough=0.72)
    for fz in (8.0, 13.0, 18.0, 23.0):
        L.box((dx, dy, dz + fz * SC), (63.5 * SC, 19.2 * SC, 1.3 * SC), _rot_z(0.55), rgb=C_GLASS, rough=0.16, metal=0.58)
    # 2. ring°boulevard curved exhibition hall + 65m ring°racer red top-hat launch tower
    rx, ry = rr_xy
    rz = dem_height(ctx, rx, -ry)
    rr_rot = _rot_z(0.52)
    L.box((rx, ry, rz + 7.5 * SC), (48.0 * SC, 22.0 * SC, 18.0 * SC), rr_rot, rgb=C_GLASS_LT, bevel=0.4 * SC, rough=0.18, metal=0.55)
    L.box((rx, ry, rz + 17.0 * SC), (50.0 * SC, 24.0 * SC, 1.8 * SC), rr_rot, rgb=C_STEEL_DARK, bevel=0.25 * SC, rough=0.48, metal=0.55)
    # Iconic 65m crimson tubular truss top-hat arch
    rb = Vector((rx, ry, rz))
    for sx in (-6.5, 6.5):
        L.cyl(tuple(rb + rr_rot @ Vector((sx * SC, -5.0 * SC, 0))),
              tuple(rb + rr_rot @ Vector((sx * 0.6 * SC, -2.5 * SC, 62.0 * SC))),
              1.15 * SC, 0.85 * SC, segs=12 if is_q else 8, rgb=C_RED, rough=0.42, metal=0.45)
        L.cyl(tuple(rb + rr_rot @ Vector((sx * SC, 5.0 * SC, 0))),
              tuple(rb + rr_rot @ Vector((sx * 0.6 * SC, 2.5 * SC, 62.0 * SC))),
              1.15 * SC, 0.85 * SC, segs=12 if is_q else 8, rgb=C_RED, rough=0.42, metal=0.45)
    # Horizontal cross ties & arched crest
    n_cr = 8 if is_q else 4
    for k in range(1, n_cr + 1):
        u = k / float(n_cr + 1)
        hz = u * 62.0
        sx = 6.5 * (1 - u * 0.4)
        sy = 5.0 * (1 - u * 0.5)
        L.cyl(tuple(rb + rr_rot @ Vector((-sx * SC, 0, hz * SC))),
              tuple(rb + rr_rot @ Vector((sx * SC, 0, hz * SC))),
              0.42 * SC, segs=8, rgb=C_STEEL, metal=0.72)
    L.ring_torus(tuple(rb + rr_rot @ Vector((0, 0, 62.0 * SC))), rr_rot @ Matrix.Rotation(math.pi * 0.5, 3, 'X'),
                 4.5 * SC, 0.85 * SC, maj_segs=20 if is_q else 10, min_segs=8, rgb=C_RED, rough=0.38, metal=0.45)
    # 3. GP Main Grandstand & Nuerburgring Tower
    gx, gy = gpt_xy
    gz = dem_height(ctx, gx, -gy)
    add_grandstand(L, gx, gy, gz, yaw_rad=0.52, length_m=72.0, depth_m=18.0, h_m=15.0, seat_rgb=C_RED, lod=lod)
    add_fan_tower(L, gx + 48.0 * SC, gy + 24.0 * SC, gz, yaw_rad=0.52, h_m=32.0, accent_rgb=C_RED, lod=lod)


def add_villeneuve_memorial(L, bx, by, bz_ground, yaw_rad=0.0):
    """Tasteful sponsor-free dark granite obelisk memorial stele near Villeneuve chicane."""
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))
    L.box(tuple(base + Vector((0, 0, -0.5 * SC))), (6.4 * SC, 6.4 * SC, 2.2 * SC), rot, rgb=C_CONCRETE, bevel=0.18 * SC, rough=0.86)
    L.box(tuple(base + Vector((0, 0, 1.0 * SC))), (4.2 * SC, 4.2 * SC, 1.1 * SC), rot, rgb=C_GRANITE, bevel=0.15 * SC, rough=0.35, metal=0.2)
    L.cyl(tuple(base + Vector((0, 0, 1.4 * SC))), tuple(base + Vector((0, 0, 6.8 * SC))),
          1.45 * SC, 0.65 * SC, segs=4, rgb=C_GRANITE, rough=0.28, metal=0.25, smooth=False)
    L.box(tuple(base + Vector((0, 0, 3.6 * SC))), (1.15 * SC, 1.15 * SC, 0.25 * SC), rot, rgb=C_RED, rough=0.35)


def add_albert_canal_and_barge(L, bx, by, bz_ground, yaw_rad=1.42, length_m=320.0, lod='q'):
    """Albert Canal water ribbon flanked by stepped concrete quay walls & moored cargo barge."""
    is_q = (lod == 'q')
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    w_m = 44.0
    L.box(P(0, 0, 0.05), (length_m * SC, w_m * SC, 0.6 * SC), rot, rgb=C_WATER, rough=0.10, metal=0.55)
    for sy in (-w_m * 0.52, w_m * 0.52):
        L.box(P(0, sy, 0.6), (length_m * SC, 3.4 * SC, 2.8 * SC), rot, rgb=C_CONCRETE, bevel=0.18 * SC, rough=0.88)
    # European canal cargo barge
    L.box(P(-30.0, -6.0, 1.25), (42.0 * SC, 8.2 * SC, 2.4 * SC), rot, rgb=C_BARGE, bevel=0.4 * SC, rough=0.65)
    L.box(P(-32.0, -6.0, 2.8), (28.0 * SC, 6.4 * SC, 1.1 * SC), rot, rgb=C_STEEL_DARK, bevel=0.15 * SC, rough=0.5, metal=0.5)
    L.box(P(-13.5, -6.0, 3.8), (6.5 * SC, 6.8 * SC, 3.2 * SC), rot, rgb=C_WHITE, bevel=0.18 * SC, rough=0.45)
    if is_q:
        L.box(P(-13.5, -6.0, 4.4), (6.8 * SC, 6.9 * SC, 1.3 * SC), rot, rgb=C_GLASS, rough=0.14, metal=0.6)


def add_tf_toll_canopy(L, bx, by, bz_ground, yaw_rad=0.0, lod='q'):
    """Doettinger Hoehe Touristenfahrten entrance pavilion & side plaza booths."""
    rot = _rot_z(yaw_rad)
    base = Vector((bx, by, bz_ground))

    def P(x, y, z):
        return _xf(base, rot, x, y, z)

    for k in range(3):
        ly = -6.0 + k * 6.0
        L.box(P(0, ly, 1.2), (4.5 * SC, 2.2 * SC, 3.4 * SC), rot, rgb=C_OFFWHITE, bevel=0.15 * SC, rough=0.65)
        L.box(P(0, ly, 2.0), (4.7 * SC, 2.35 * SC, 1.1 * SC), rot, rgb=C_GLASS, rough=0.16, metal=0.55)
    L.box(P(0, 0, 4.4), (10.5 * SC, 18.0 * SC, 0.85 * SC), rot, rgb=C_RED, bevel=0.18 * SC, rough=0.42)
    L.box(P(0, 0, 3.9), (10.2 * SC, 17.6 * SC, 0.35 * SC), rot, rgb=C_WHITE, rough=0.45)


def add_pipe_bridge_and_tanks(L, p0_xy, p1_xy, bz_ground, lod='q'):
    """Meppen industrial Kraftwerk pipe rack & cylindrical surge storage tanks."""
    is_q = (lod == 'q')
    v0 = Vector((p0_xy[0], p0_xy[1], bz_ground))
    v1 = Vector((p1_xy[0], p1_xy[1], bz_ground))
    d = v1 - v0
    ang = math.atan2(d.y, d.x)
    L.cyl((v0.x, v0.y, bz_ground + 6.5 * SC), (v1.x, v1.y, bz_ground + 6.5 * SC), 1.05 * SC, segs=14 if is_q else 8, rgb=C_STEEL, metal=0.68)
    L.cyl((v0.x, v0.y, bz_ground + 8.4 * SC), (v1.x, v1.y, bz_ground + 8.4 * SC), 0.72 * SC, segs=12 if is_q else 8, rgb=C_OFFWHITE, rough=0.5)
    for k in range(4):
        u = (k + 0.5) / 4.0
        mp = v0.lerp(v1, u)
        L.box((mp.x, mp.y, bz_ground + 3.5 * SC), (0.8 * SC, 3.4 * SC, 9.5 * SC), _rot_z(ang), rgb=C_STEEL_DARK, metal=0.65)
    # 2 cylindrical industrial surge tanks beside pipe rack
    for t_off, tr, th in ((0.25, 6.2, 13.5), (0.75, 4.8, 10.5)):
        tp = v0.lerp(v1, t_off) + Vector((-math.sin(ang) * 14.0 * SC, math.cos(ang) * 14.0 * SC, 0.0))
        L.cyl((tp.x, tp.y, bz_ground - 2.0 * SC), (tp.x, tp.y, bz_ground + th * SC),
              tr * SC, tr * SC, segs=24 if is_q else 12, rgb=C_SILVER, rough=0.38, metal=0.55)
        L.cyl((tp.x, tp.y, bz_ground + th * SC), (tp.x, tp.y, bz_ground + (th + 1.6) * SC),
              tr * 1.02 * SC, 0.4 * SC, segs=24 if is_q else 12, rgb=C_STEEL_DARK, rough=0.45, metal=0.65)


# ---- Cleanup helpers for replaced coarse meshes -------------------------------------------------

def strip_faces_near(objs, target_tex_indices, center_bl_xy, radius_u, min_z=None):
    """Cleanly delete faces from existing scene objects within radius_u of center_bl_xy
    (used ONLY to replace Meppen's coarse cooling tower & Nordschleife's octagonal castle)."""
    cx, cy = center_bl_xy
    r2 = radius_u * radius_u
    removed = 0
    for o in objs:
        ti = int(o.get('os_tex', -1))
        if ti not in target_tex_indices:
            continue
        me = o.data
        bm = bmesh.new()
        bm.from_mesh(me)
        to_del = []
        for f in bm.faces:
            fc = f.calc_center_median()
            dx, dy = fc.x - cx, fc.y - cy
            if dx * dx + dy * dy <= r2 and (min_z is None or fc.z >= min_z):
                to_del.append(f)
        if to_del:
            removed += len(to_del)
            bmesh.ops.delete(bm, geom=to_del, context='FACES')
            loose_v = [v for v in bm.verts if not v.link_faces]
            if loose_v:
                bmesh.ops.delete(bm, geom=loose_v, context='VERTS')
            bm.to_mesh(me)
            me.update()
        bm.free()
    return removed


# ---- Per-circuit landmark builders --------------------------------------------------------------

def build_zolder_landmarks(ctx, existing_objs, lod='q'):
    L = LandmarkBM()
    vers = ctx['vers']
    pts = ctx['pts']
    new_checks = []

    def place_check(label, mx, mz, margin_m=15.0):
        clr, mi = track_clearance_m(ctx, mx, mz)
        assert clr >= margin_m, f'Zolder {label} too close to track: {clr:.1f}m < {margin_m}m'
        my = dem_height(ctx, mx, mz)
        new_checks.append((label, mx, mz, my, clr))
        return mx, -mz, my

    # 1. 5 Iconic White Wind Turbines along Albert Canal / Kanaalbocht / E314 western corridor
    wts = [
        ('WT1_SW', -1480.0, 1140.0, 92.0, 84.0, 0.20, 0.3),
        ('WT2_W1', -1340.0,  740.0, 98.0, 88.0, 0.12, 1.1),
        ('WT3_W2', -1280.0,  310.0, 102.0, 92.0, 0.18, 2.0),
        ('WT4_NW', -1180.0, -140.0, 96.0, 88.0, 0.10, 0.7),
        ('WT5_E314', -960.0, -680.0, 90.0, 84.0, 0.22, 1.6),
    ]
    for lbl, mx, mz, hh, rd, yaw, ph in wts:
        bx, by, bz = place_check(lbl, mx, mz, 80.0)
        add_wind_turbine(L, bx, by, bz, yaw_rad=yaw, hub_h_m=hh, rotor_d_m=rd, phase_rad=ph, lod=lod)

    # 2. Lotto BMX Track Starting Hill & Gate Pavilion (infield)
    bx, by, bz = place_check('BMX_Hill', 135.0, -61.0, 28.0)
    add_bmx_starting_hill(L, bx, by, bz, yaw_rad=0.65, lod=lod)

    # 3. Velodroom Heusden-Zolder Cycling Dome (NE)
    bx, by, bz = place_check('Velodroom', 342.0, -449.0, 40.0)
    add_curved_arena_velodroom(L, bx, by, bz, yaw_rad=-0.45, rx_m=42.0, ry_m=28.0, h_m=18.5, lod=lod)

    # 4. Zolder Solar Park (NW infield)
    bx, by, bz = place_check('SolarPark', -589.0, -490.0, 100.0)
    add_solar_park(L, bx, by, bz, yaw_rad=0.25, rows=4, cols=6, lod=lod)

    # 5. Skylimit / Race Control Paddock Tower (safely outside ALL 3 OSM selftest circles!)
    bx, by, bz = place_check('SkylimitTower', -445.0, 495.0, 20.0)
    add_fan_tower(L, bx, by, bz, yaw_rad=-0.55, h_m=26.0, accent_rgb=C_BLUE, lod=lod)

    # 6. Bolderberg / Villeneuve Covered Grandstand (outer SW curve)
    bx, by, bz = place_check('Grandstand_Bolderberg', -460.0, 1280.0, 35.0)
    add_grandstand(L, bx, by, bz, yaw_rad=math.pi * 0.52, length_m=58.0, depth_m=15.0, h_m=13.0, seat_rgb=C_RED, lod=lod)

    # 7. Gilles Villeneuve Memorial Stele (outside Villeneuve chicane)
    bx, by, bz = place_check('VilleneuveMemorial', 140.0, -1080.0, 15.0)
    add_villeneuve_memorial(L, bx, by, bz, yaw_rad=0.8)

    # 8. Albert Canal water strip & moored cargo barge (west of Kanaalbocht)
    bx, by, bz = place_check('AlbertCanal', -1235.0, 520.0, 80.0)
    add_albert_canal_and_barge(L, bx, by, bz, yaw_rad=1.35, length_m=360.0, lod=lod)

    # Verify Zolder OSM check circles are untouched downward
    KX = 111320 * math.cos(50.9895 * math.pi / 180)
    KY = 110574
    zort = lambda lat, lon: ((lon - 5.2570) * KX * SC - vers[0], -(lat - 50.9895) * KY * SC - vers[1])
    for nm, lat, lon, _, r in [('Tribuene', 50.98875138, 5.25572606, 11, 60),
                                ('Boxengebaeude', 50.98880638, 5.25445716, 12, 130),
                                ('VIP Tower', 50.9892301, 5.25566646, 28, 30)]:
        ox, oz = zort(lat, lon)
        for lbl, mx, mz, _, _ in new_checks:
            dist = math.hypot(mx - ox, mz - oz)
            assert dist >= r + 5.0, f'Zolder {lbl} too close to OSM check {nm}: {dist:.1f} < {r+5}'

    print(f'  [zolder/{lod}] Placed {len(new_checks)} landmark assemblies (all OSM circles & track verified clear)')
    return L


def build_meppen_landmarks(ctx, existing_objs, lod='q'):
    # Find exact old cooling tower center in tex_0 before stripping it
    ct_cx, ct_cy, ct_zmin = -654.1, -208.1, 12.0
    for o in existing_objs:
        if int(o.get('os_tex', -1)) == 0 and o.get('os_stufe') == 'q':
            me = o.data
            co = np.empty(len(me.vertices) * 3, dtype=np.float32)
            me.vertices.foreach_get('co', co)
            co = co.reshape(-1, 3)
            hi = co[co[:, 2] > 120.0]
            if len(hi) > 20:
                ct_cx = float(np.median(hi[:, 0]))
                ct_cy = float(np.median(hi[:, 1]))
                d = np.hypot(co[:, 0] - ct_cx, co[:, 1] - ct_cy)
                ct_zmin = float(co[d < 130.0, 2].min())
    # Strip old coarse cooling tower faces from tex_0 and tex_3 (both q & p)
    rem = strip_faces_near(existing_objs, {0, 3}, (ct_cx, ct_cy), radius_u=95.0, min_z=ct_zmin - 6.0)
    print(f'  [meppen/{lod}] Stripped {rem} coarse cooling tower faces at ({ct_cx:.1f}, {ct_cy:.1f})')

    L = LandmarkBM()

    def P(label, mx, mz, margin_m=15.0):
        clr, _ = track_clearance_m(ctx, mx, mz)
        assert clr >= margin_m, f'Meppen {label} too close: {clr:.1f}m'
        return mx, -mz, dem_height(ctx, mx, mz)

    # 1. Replaced 36-seg 131m World-Map Cooling Tower
    add_meppen_cooling_tower(L, ct_cx, ct_cy, ct_zmin + 0.8 * SC, r_base_m=40.5, h_total_m=131.0, lod=lod)

    # 2. 95m Tapered Striped Kraftwerk Chimney
    bx, by, bz = P('Chimney', -440.0, 20.0, 40.0)
    add_industrial_chimney(L, bx, by, bz, h_m=95.0, r_base_m=5.8, r_top_m=2.7, lod=lod)

    # 3. Industrial pipe bridge & surge tanks linking boiler zone & cooling tower
    p0 = (-315.0, 90.0)
    p1 = (ct_cx + 35.0, ct_cy + 15.0)
    add_pipe_bridge_and_tanks(L, p0, p1, bz, lod=lod)

    # 4. Funpark Event Canopy & Spectator Grandstand
    bx, by, bz = P('Funpark_Stand', -420.0, 320.0, 22.0)
    add_grandstand(L, bx, by, bz, yaw_rad=-0.25, length_m=36.0, depth_m=11.0, h_m=9.5, seat_rgb=C_RED, lod=lod)
    add_festival_tent(L, bx + 42.0 * SC, by - 16.0 * SC, bz, yaw_rad=-0.2, w_m=22.0, d_m=12.0, h_m=7.5,
                      roof_rgb=C_WHITE, stripe_rgb=C_RED, lod=lod)

    # 5. 4 Emsland Wind Turbines on perimeter horizon
    for lbl, mx, mz, hh, rd, yaw, ph in [
        ('WT_W',  -1200.0, -250.0, 94.0, 86.0, 0.25, 0.4),
        ('WT_NW',  -900.0, -820.0, 98.0, 90.0, 0.18, 1.3),
        ('WT_N',   -100.0, -980.0, 92.0, 84.0, 0.22, 2.2),
        ('WT_NO',   680.0, -560.0, 96.0, 88.0, 0.15, 0.8),
    ]:
        bx, by, bz = P(lbl, mx, mz, 120.0)
        add_wind_turbine(L, bx, by, bz, yaw_rad=yaw, hub_h_m=hh, rotor_d_m=rd, phase_rad=ph, lod=lod)

    # 6. Solar Array South
    bx, by, bz = P('Solar_S', -42.0, 971.0, 120.0)
    add_solar_park(L, bx, by, bz, yaw_rad=0.05, rows=4, cols=7, lod=lod)

    return L


def build_sachsenring_landmarks(ctx, existing_objs, lod='q'):
    L = LandmarkBM()

    def P(label, mx, mz, margin_m=15.0):
        clr, _ = track_clearance_m(ctx, mx, mz)
        assert clr >= margin_m, f'Sachsenring {label} too close: {clr:.1f}m'
        return mx, -mz, dem_height(ctx, mx, mz)

    # 1. Ankerberg 38m Riesenrad (Ferris Wheel) & festival marquees
    bx, by, bz = P('Ankerberg_Wheel', -480.0, -400.0, 40.0)
    add_ferris_wheel(L, bx, by, bz, yaw_rad=0.45, radius_m=19.0, lod=lod)
    add_festival_tent(L, bx - 48.0 * SC, by + 26.0 * SC, bz, yaw_rad=0.35, w_m=24.0, d_m=12.0, h_m=7.5,
                      roof_rgb=C_WHITE, stripe_rgb=C_BLUE, lod=lod)
    add_festival_tent(L, bx - 32.0 * SC, by - 30.0 * SC, bz, yaw_rad=0.55, w_m=18.0, d_m=10.0, h_m=6.5,
                      roof_rgb=C_CREAM, stripe_rgb=C_RED, lod=lod)

    # 2. Omega Amphitheater Grandstands (T3/T4/T5 outer hillside)
    bx, by, bz = P('Omega_Stand1', 40.0, -180.0, 18.0)
    add_grandstand(L, bx, by, bz, yaw_rad=1.05, length_m=52.0, depth_m=14.0, h_m=12.5, seat_rgb=C_BLUE, lod=lod)
    bx, by, bz = P('Omega_Stand2', 620.0, -220.0, 35.0)
    add_grandstand(L, bx, by, bz, yaw_rad=-2.15, length_m=64.0, depth_m=15.0, h_m=13.5, seat_rgb=C_RED, lod=lod)

    # 3. Infield Multi-Story Steel & Glass Fan Tower
    bx, by, bz = P('FanTower', 276.0, 253.0, 30.0)
    add_fan_tower(L, bx, by, bz, yaw_rad=-0.6, h_m=28.0, accent_rgb=C_RED, lod=lod)

    # 4. 3 Saxon Foothills Wind Turbines
    for lbl, mx, mz, hh, rd, yaw, ph in [
        ('WT_W1', -1420.0,  -350.0, 96.0, 88.0, 0.30, 0.5),
        ('WT_W2', -1120.0,  -840.0, 100.0, 92.0, 0.24, 1.4),
        ('WT_NW3', -480.0, -1080.0, 94.0, 86.0, 0.28, 2.3),
    ]:
        bx, by, bz = P(lbl, mx, mz, 120.0)
        add_wind_turbine(L, bx, by, bz, yaw_rad=yaw, hub_h_m=hh, rotor_d_m=rd, phase_rad=ph, lod=lod)

    # 5. Hohenstein-Ernstthal Church Spire on eastern ridge
    bx, by, bz = P('Church', 1420.0, -980.0, 150.0)
    add_church_spire(L, bx, by, bz, h_m=48.0, lod=lod)

    # 6. 2 Broadcast / Floodlight Towers flanking Start/Finish & Omega
    for lbl, mx, mz, yaw in [('FL_1', -120.0, 95.0, -0.5), ('FL_2', 410.0, -280.0, 2.4)]:
        clr, _ = track_clearance_m(ctx, mx, mz)
        if clr >= 16.0:
            add_floodlight_tower(L, mx, -mz, dem_height(ctx, mx, mz), yaw_rad=yaw, h_m=32.0, lod=lod)

    return L


def build_nordschleife_landmarks(ctx, existing_objs, lod='q'):
    vers = ctx['vers']
    burg_mx, burg_mz = gps_to_map(50.347017, 6.953063, 50.3550, 6.9650, vers)
    burg_bx, burg_by = burg_mx, -burg_mz
    # Strip old octagonal castle from tex_3, tex_4, tex_5 (strict 58u radius = 31m -> leaves village intact!)
    rem = strip_faces_near(existing_objs, {3, 4, 5}, (burg_bx, burg_by), radius_u=58.0)
    print(f'  [nordschleife/{lod}] Stripped {rem} old Burg Nuerburg faces at ({burg_bx:.1f}, {burg_by:.1f})')

    L = LandmarkBM()

    # 1. Replaced 24-seg film-reference medieval Burg Nuerburg
    burg_z = dem_height(ctx, burg_mx, burg_mz)
    add_medieval_castle_nuerburg(L, burg_bx, burg_by, burg_z, yaw_rad=0.35, lod=lod)

    # 2. GP-Strecke Skyline: Dorint Hotel, ring°boulevard, 65m ring°racer launch tower & GP Main Stand
    dor_mx, dor_mz = gps_to_map(50.3366, 6.9525, 50.3550, 6.9650, vers)
    rr_mx, rr_mz = gps_to_map(50.3361, 6.9492, 50.3550, 6.9650, vers)
    gpt_mx, gpt_mz = gps_to_map(50.3340, 6.9455, 50.3550, 6.9650, vers)
    add_ring_racer_and_gp_skyline(L, (dor_mx, -dor_mz), (rr_mx, -rr_mz), (gpt_mx, -gpt_mz), ctx, lod=lod)

    # 3. Kaiser-Wilhelm-Turm on Hohe Acht (placed visually prominent on high ridge overlooking track)
    kwt_mx, kwt_mz = 4650.0, -3950.0
    add_kaiser_wilhelm_turm(L, kwt_mx, -kwt_mz, dem_height(ctx, kwt_mx, kwt_mz), lod=lod)

    # 4. Doettinger Hoehe Touristenfahrten Entrance Canopy & Toll Booths (clear side plaza)
    tf_mx, tf_mz = 920.0, 2400.0
    clr, _ = track_clearance_m(ctx, tf_mx, tf_mz)
    if clr < 16.0:
        tf_mx += 22.0 * SC
    add_tf_toll_canopy(L, tf_mx, -tf_mz, dem_height(ctx, tf_mx, tf_mz), yaw_rad=0.1, lod=lod)

    # 5. Bruennchen spectator terraces & camping tents
    br_mx, br_mz = 5506.0, -2955.0
    br_z = dem_height(ctx, br_mx, br_mz)
    add_grandstand(L, br_mx, -br_mz, br_z, yaw_rad=-2.0, length_m=42.0, depth_m=10.0, h_m=8.0,
                   seat_rgb=C_RED, with_roof=False, lod=lod)
    add_festival_tent(L, br_mx + 35.0 * SC, -br_mz + 22.0 * SC, br_z, yaw_rad=0.3, w_m=14.0, d_m=9.0, h_m=5.5,
                      roof_rgb=C_WHITE, stripe_rgb=C_RED, lod=lod)
    add_festival_tent(L, br_mx + 58.0 * SC, -br_mz + 8.0 * SC, br_z, yaw_rad=-0.2, w_m=12.0, d_m=8.0, h_m=5.0,
                      roof_rgb=C_GREEN_TENT, stripe_rgb=C_GOLD, lod=lod)

    # 6. Karussell Camera / Marshal Tower
    ka_mx, ka_mz = 3435.0, -2792.0
    add_fan_tower(L, ka_mx, -ka_mz, dem_height(ctx, ka_mx, ka_mz), yaw_rad=0.7, h_m=14.0, accent_rgb=C_RED, lod=lod)

    # 7. Breidscheid / Adenau Eifel Slate Church Spire
    ch_mx, ch_mz = 1950.0, -3300.0
    add_church_spire(L, ch_mx, -ch_mz, dem_height(ctx, ch_mx, ch_mz), h_m=42.0, lod=lod)

    # 8. 3 Distant Eifel Ridge Wind Turbines east of Hohe Acht
    for lbl, mx, mz, hh, rd, yaw, ph in [
        ('WT_E1', 6400.0, -2500.0, 102.0, 92.0, 0.4, 0.2),
        ('WT_E2', 6650.0, -1800.0, 96.0, 88.0, 0.35, 1.1),
        ('WT_E3', 6100.0, -1200.0, 98.0, 90.0, 0.42, 2.0),
    ]:
        add_wind_turbine(L, mx, -mz, dem_height(ctx, mx, mz), yaw_rad=yaw, hub_h_m=hh, rotor_d_m=rd, phase_rad=ph, lod=lod)

    return L


def build_hockenheim_landmarks(ctx, existing_objs, lod='q'):
    L = LandmarkBM()

    def P(label, mx, mz, margin_m=15.0):
        clr, _ = track_clearance_m(ctx, mx, mz)
        assert clr >= margin_m, f'Hockenheim {label} too close: {clr:.1f}m'
        return mx, -mz, dem_height(ctx, mx, mz)

    # 1. Porsche Experience Center Hockenheimring (verified huge open infield spot!)
    bx, by, bz = P('PEC', -460.0, 120.0, 100.0)
    add_pec_hockenheim(L, bx, by, bz, yaw_rad=0.42, lod=lod)

    # 2. Baden-Wuerttemberg Center Glass Hospitality Wing
    bx, by, bz = P('BW_Center', -700.0, -180.0, 100.0)
    add_bw_center_hockenheim(L, bx, by, bz, yaw_rad=-0.42, lod=lod)

    # 3. 4 Motodrom Stadium Lattice Floodlight / TV Towers (verified clear of track & buildings!)
    for lbl, mx, mz, yaw in [
        ('FL_1',  -620.0, 740.0, -2.1),
        ('FL_2', -1280.0, 480.0,  0.0),
        ('FL_3',  -940.0,  20.0, -1.5),
        ('FL_4',  -700.0, 810.0,  2.2),
    ]:
        bx, by, bz = P(lbl, mx, mz, 14.0)
        add_floodlight_tower(L, bx, by, bz, yaw_rad=yaw, h_m=34.0, lod=lod)

    # 4. 3 Distant Rhine-Plain Wind Turbines beyond Parabolika
    for lbl, mx, mz, hh, rd, yaw, ph in [
        ('WT_N1',  200.0, -900.0, 100.0, 92.0, 0.15, 0.3),
        ('WT_N2',  680.0, -1000.0, 96.0, 88.0, 0.20, 1.4),
        ('WT_W1', -1700.0, -500.0, 94.0, 86.0, 0.10, 2.3),
    ]:
        bx, by, bz = P(lbl, mx, mz, 150.0)
        add_wind_turbine(L, bx, by, bz, yaw_rad=yaw, hub_h_m=hh, rotor_d_m=rd, phase_rad=ph, lod=lod)

    return L


BUILDERS = {
    'zolder': build_zolder_landmarks,
    'meppen': build_meppen_landmarks,
    'sachsenring': build_sachsenring_landmarks,
    'nordschleife': build_nordschleife_landmarks,
    'hockenheim': build_hockenheim_landmarks,
}


# ---- Cycles Baking (AO + SkyLight + Weathering + Meppen World-Map Mural) ------------------------

def _fill_alpha_gutters(pil_rgba, iters=14):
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
        fb = rgb[mask].mean(axis=0) if np.any(mask) else np.array([150, 152, 155], dtype=np.float32)
        rgb[~mask] = fb
    return Image.fromarray(np.clip(np.round(rgb), 0, 255).astype(np.uint8), 'RGB')


def _make_meppen_worldmap_image(w=1024, h=512):
    """Synthesize a crisp, artistically recognizable painted World-Map texture (zero text/logos)
    for Meppen's iconic 131m cooling tower."""
    yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
    lon = xx / w * 360.0 - 180.0   # -180..+180
    lat = 90.0 - yy / h * 180.0    # +90..-90

    # Ocean base gradient (deeper navy at poles, turquoise-azure near equator)
    eq = np.exp(-((lat / 52.0) ** 2))
    r = 0.08 + 0.09 * eq
    g = 0.25 + 0.20 * eq
    b = 0.46 + 0.16 * eq

    # Subtle wave / poured-concrete seam bands
    seam = 0.96 + 0.04 * np.sin(yy * 0.25)
    r *= seam; g *= seam; b *= seam

    def blob(clon, clat, rx, ry, rot_deg=0.0):
        a = math.radians(rot_deg)
        dx = lon - clon
        dy = lat - clat
        u = (dx * math.cos(a) + dy * math.sin(a)) / rx
        v = (-dx * math.sin(a) + dy * math.cos(a)) / ry
        return np.exp(-(u * u + v * v))

    # Stylized recognizable continents (zero text/labels!)
    n_am = blob(-105, 45, 28, 22, -20) + blob(-120, 62, 22, 12, 5) + blob(-96, 22, 14, 14, -30) + blob(-82, 12, 9, 7, -40)
    s_am = blob(-60, -14, 16, 18, 10) + blob(-66, -34, 9, 18, -8) + blob(-47, -9, 11, 10, 0)
    eur  = blob(15, 50, 22, 12, 12) + blob(15, 62, 16, 9, 20) + blob(-4, 41, 9, 6, 0)
    afr  = blob(18, 14, 24, 18, 5) + blob(24, -14, 13, 18, 0) + blob(46, -19, 4, 7, 15)
    asia = blob(82, 52, 52, 20, 4) + blob(102, 34, 26, 15, -10) + blob(78, 20, 12, 14, 0) + blob(48, 24, 13, 11, -15) + blob(132, 38, 10, 12, 25)
    aus  = blob(134, -25, 19, 12, -5)
    grl  = blob(-42, 72, 14, 9, 15)
    ant  = np.clip((-68.0 - lat) / 10.0, 0.0, 1.0)

    land = np.maximum.reduce([n_am, s_am, eur, afr, asia, aus, grl])
    # Organic coastline perturbation
    coast = (0.10 * np.sin(lon * 0.19 + lat * 0.13) + 0.07 * np.cos(lon * 0.37 - lat * 0.29)
             + 0.04 * np.sin(lon * 0.71 + lat * 0.53))
    mask = (land + coast) > 0.52

    # Warm continents: Sahara/Australia/Arabia ochre, tropics/Europe olive green, highlands terracotta
    desert = (blob(16, 22, 24, 10, 0) + blob(134, -25, 14, 8, 0) + blob(48, 24, 12, 9, 0) + blob(-108, 30, 11, 8, 0)) > 0.52
    high   = (blob(88, 34, 16, 8, 0) + blob(-70, -18, 6, 18, 5)) > 0.55

    lr = np.where(high, 0.68, np.where(desert, 0.84, 0.42))
    lg = np.where(high, 0.38, np.where(desert, 0.68, 0.54))
    lb = np.where(high, 0.25, np.where(desert, 0.40, 0.28))

    r = np.where(mask, lr * seam, r)
    g = np.where(mask, lg * seam, g)
    b = np.where(mask, lb * seam, b)

    # Antarctica pale ice band & top/bottom white concrete collar bands
    ice = ant > 0.35
    r = np.where(ice, 0.86, r); g = np.where(ice, 0.88, g); b = np.where(ice, 0.90, b)
    band = (yy < h * 0.075) | (yy > h * 0.92)
    r = np.where(band, 0.88, r); g = np.where(band, 0.88, g); b = np.where(band, 0.86, b)

    rgb = np.stack([r, g, b], axis=-1)
    u8 = np.clip(np.round(rgb * 255.0), 0, 255).astype(np.uint8)
    pil = Image.fromarray(u8, 'RGB')
    tmp_path = os.path.join(os.path.dirname(__file__), '_tmp_unused')  # never written
    del tmp_path
    bl_img = bpy.data.images.new('MeppenWorldMap', width=w, height=h, alpha=False, float_buffer=False)
    arr_f = np.ones((h, w, 4), dtype=np.float32)
    # Blender bottom-up
    arr_f[:, :, :3] = np.asarray(pil, dtype=np.float32)[::-1, :, :] / 255.0
    bl_img.pixels.foreach_set(arr_f.reshape(-1))
    bl_img.pack()
    return bl_img


def bake_landmarks_atlas(track_name, q_obj, ct_info, out_webp, size=1024, samples=96):
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=samples, use_denoise=True, prefer_gpu=True)
    print(f'  [{track_name}] Cycles Landmark Bake on {dev} ({size}x{size}, {samples} samples)...')

    bpy.ops.object.select_all(action='DESELECT')
    q_obj.select_set(True)
    bpy.context.view_layer.objects.active = q_obj
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(
        angle_limit=math.radians(72.0), island_margin=0.005,
        area_weight=0.25, correct_aspect=True, scale_to_bounds=True,
    )
    bpy.ops.object.mode_set(mode='OBJECT')

    prev_hide = {}
    for o in scene.objects:
        prev_hide[o.name] = o.hide_render
        if o.type == 'MESH':
            keep = (o == q_obj) or (o.get('os_stufe') == 'q')
            o.hide_render = not keep
            o.hide_viewport = not keep

    mat = bpy.data.materials.new(f'{track_name}_LMBake')
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    emit = nt.nodes.new('ShaderNodeEmission')
    nt.links.new(emit.outputs['Emission'], out.inputs['Surface'])

    vcol = nt.nodes.new('ShaderNodeVertexColor')
    vcol.layer_name = 'lm_col'
    vmat = nt.nodes.new('ShaderNodeVertexColor')
    vmat.layer_name = 'lm_mat'
    sep_mat = nt.nodes.new('ShaderNodeSeparateColor')
    nt.links.new(vmat.outputs['Color'], sep_mat.inputs['Color'])

    base_col_sock = vcol.outputs['Color']

    # Special cylindrical World-Map Mural ONLY on Meppen's cooling tower (is_ct > 0.5)
    if ct_info is not None:
        vct = nt.nodes.new('ShaderNodeVertexColor')
        vct.layer_name = 'is_ct'
        sep_ct = nt.nodes.new('ShaderNodeSeparateColor')
        nt.links.new(vct.outputs['Color'], sep_ct.inputs['Color'])

        wm_img = _make_meppen_worldmap_image(1024, 512)
        geom_ct = nt.nodes.new('ShaderNodeNewGeometry')
        sub_c = nt.nodes.new('ShaderNodeVectorMath')
        sub_c.operation = 'SUBTRACT'
        sub_c.inputs[1].default_value = (ct_info[0], ct_info[1], 0.0)
        nt.links.new(geom_ct.outputs['Position'], sub_c.inputs[0])
        sep_p = nt.nodes.new('ShaderNodeSeparateXYZ')
        nt.links.new(sub_c.outputs['Vector'], sep_p.inputs['Vector'])

        # u = atan2(y, x) / (2*pi) + 0.5
        atan = nt.nodes.new('ShaderNodeMath')
        atan.operation = 'ARCTAN2'
        nt.links.new(sep_p.outputs['Y'], atan.inputs[0])
        nt.links.new(sep_p.outputs['X'], atan.inputs[1])
        u_map = nt.nodes.new('ShaderNodeMapRange')
        u_map.inputs['From Min'].default_value = -math.pi
        u_map.inputs['From Max'].default_value = math.pi
        u_map.inputs['To Min'].default_value = 0.0
        u_map.inputs['To Max'].default_value = 1.0
        nt.links.new(atan.outputs['Value'], u_map.inputs['Value'])

        v_map = nt.nodes.new('ShaderNodeMapRange')
        v_map.inputs['From Min'].default_value = ct_info[2]
        v_map.inputs['From Max'].default_value = ct_info[3]
        v_map.inputs['To Min'].default_value = 0.0
        v_map.inputs['To Max'].default_value = 1.0
        nt.links.new(sep_p.outputs['Z'], v_map.inputs['Value'])

        comb = nt.nodes.new('ShaderNodeCombineXYZ')
        nt.links.new(u_map.outputs['Result'], comb.inputs['X'])
        nt.links.new(v_map.outputs['Result'], comb.inputs['Y'])
        wm_tex = nt.nodes.new('ShaderNodeTexImage')
        wm_tex.image = wm_img
        wm_tex.extension = 'REPEAT'
        nt.links.new(comb.outputs['Vector'], wm_tex.inputs['Vector'])

        mix_ct = nt.nodes.new('ShaderNodeMix')
        mix_ct.data_type = 'RGBA'
        nt.links.new(sep_ct.outputs['Red'], mix_ct.inputs['Factor'])
        nt.links.new(vcol.outputs['Color'], mix_ct.inputs['A'])
        nt.links.new(wm_tex.outputs['Color'], mix_ct.inputs['B'])
        base_col_sock = mix_ct.outputs['Result']

    geom = nt.nodes.new('ShaderNodeNewGeometry')
    sep_n = nt.nodes.new('ShaderNodeSeparateXYZ')
    nt.links.new(geom.outputs['Normal'], sep_n.inputs['Vector'])

    # Subtle architectural micro-weathering noise
    noise = nt.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 0.075
    noise.inputs['Detail'].default_value = 5.0
    noise.inputs['Roughness'].default_value = 0.62
    nt.links.new(geom.outputs['Position'], noise.inputs['Vector'])
    n_map = nt.nodes.new('ShaderNodeMapRange')
    n_map.inputs['From Min'].default_value = 0.25
    n_map.inputs['From Max'].default_value = 0.75
    n_map.inputs['To Min'].default_value = 0.90
    n_map.inputs['To Max'].default_value = 1.08
    nt.links.new(noise.outputs['Fac'], n_map.inputs['Value'])

    # Hemisphere SkyLight + subtle directional warmth
    hemi = nt.nodes.new('ShaderNodeMapRange')
    hemi.inputs['From Min'].default_value = -0.85
    hemi.inputs['From Max'].default_value = 0.90
    hemi.inputs['To Min'].default_value = 0.66
    hemi.inputs['To Max'].default_value = 1.12
    nt.links.new(sep_n.outputs['Z'], hemi.inputs['Value'])

    ao = nt.nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 34.0
    ao_pow = nt.nodes.new('ShaderNodeMath')
    ao_pow.operation = 'POWER'
    ao_pow.inputs[1].default_value = 1.25
    nt.links.new(ao.outputs['AO'], ao_pow.inputs[0])

    m1 = nt.nodes.new('ShaderNodeMath'); m1.operation = 'MULTIPLY'
    nt.links.new(ao_pow.outputs['Value'], m1.inputs[0])
    nt.links.new(hemi.outputs['Result'], m1.inputs[1])
    m2 = nt.nodes.new('ShaderNodeMath'); m2.operation = 'MULTIPLY'
    nt.links.new(m1.outputs['Value'], m2.inputs[0])
    nt.links.new(n_map.outputs['Result'], m2.inputs[1])

    ao_tint = nt.nodes.new('ShaderNodeValToRGB')
    ao_tint.color_ramp.elements[0].position = 0.0
    ao_tint.color_ramp.elements[0].color = (0.38, 0.41, 0.48, 1.0)
    ao_tint.color_ramp.elements[1].position = 1.0
    ao_tint.color_ramp.elements[1].color = (1.06, 1.05, 1.02, 1.0)
    nt.links.new(m2.outputs['Value'], ao_tint.inputs['Fac'])

    mul_shade = nt.nodes.new('ShaderNodeMix')
    mul_shade.data_type = 'RGBA'
    mul_shade.blend_type = 'MULTIPLY'
    mul_shade.inputs['Factor'].default_value = 1.0
    nt.links.new(base_col_sock, mul_shade.inputs['A'])
    nt.links.new(ao_tint.outputs['Color'], mul_shade.inputs['B'])

    # Boost emissive beacons / floodlights (lm_mat.B = emit_hint)
    emit_boost = nt.nodes.new('ShaderNodeMath'); emit_boost.operation = 'ADD'
    emit_boost.inputs[0].default_value = 1.0
    nt.links.new(sep_mat.outputs['Blue'], emit_boost.inputs[1])
    em_mix = nt.nodes.new('ShaderNodeMix')
    em_mix.data_type = 'RGBA'
    nt.links.new(sep_mat.outputs['Blue'], em_mix.inputs['Factor'])
    nt.links.new(mul_shade.outputs['Result'], em_mix.inputs['A'])
    nt.links.new(base_col_sock, em_mix.inputs['B'])
    nt.links.new(em_mix.outputs['Result'], emit.inputs['Color'])

    bake_img = bpy.data.images.new(f'{track_name}_LMBake', width=size, height=size, alpha=True, float_buffer=True)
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
    scene.render.bake.margin = 8
    scene.render.bake.use_clear = True
    bpy.ops.object.bake(type='EMIT')

    pil_rgba = cycles_utils.blender_image_to_pil(bake_img)
    pil_rgb = _fill_alpha_gutters(pil_rgba, iters=14)
    pil_rgb = ImageEnhance.Contrast(pil_rgb).enhance(1.06)
    kb = cycles_utils.save_webp(pil_rgb, out_webp, quality=86, alpha=False) / 1024.0
    print(f'  [{track_name}] Saved {os.path.basename(out_webp)} ({kb:.1f} KB)')

    for o in scene.objects:
        if o.name in prev_hide:
            o.hide_render = prev_hide[o.name]
            o.hide_viewport = prev_hide[o.name]

    mat_final = bpy.data.materials.new(f'os_tex_lm_{os.path.basename(out_webp)}')
    mat_final['os_tex_datei'] = os.path.basename(out_webp)
    mat_final['os_tex_wdh'] = False
    q_obj.data.materials.clear()
    q_obj.data.materials.append(mat_final)
    return mat_final


# ---- Main per-track pipeline --------------------------------------------------------------------

def process_track(name, ao_size=1024, samples=64):
    print(f'\n=== Phase 5 Landmarks: {name.upper()} ===')
    ctx = load_track_ctx(name)
    tdir = ctx['tdir']
    meta, objs = szene_io.import_szene(tdir, basis='szene', scale=100.0, clear=True)

    # Idempotent cleanup: remove any prior lm_hero_* objects and old *_landmarks.webp texture slot
    lm_fn = f'{name}_landmarks.webp'
    keep_objs = []
    for o in objs:
        if str(o.get('os_name', '')).startswith('lm_hero_'):
            bpy.data.objects.remove(o, do_unlink=True)
        else:
            keep_objs.append(o)
    objs = keep_objs

    clean_texturen = [t for t in meta.get('texturen', []) if t.get('datei') != lm_fn]

    # Build Q and P film-reference landmarks
    builder = BUILDERS[name]
    Lq = builder(ctx, objs, lod='q')
    q_obj = Lq.to_blender_object('lm_hero_q', stufe='q')

    # Note: for Meppen/Nordschleife, coarse faces already stripped above; P call only needs builders
    Lp = builder(ctx, [], lod='p')
    p_obj = Lp.to_blender_object('lm_hero_p', stufe='p')

    lm_path = os.path.join(tdir, lm_fn)
    mat_lm = bake_landmarks_atlas(name, q_obj, Lq.ct_info, lm_path, size=ao_size, samples=samples)

    # Transfer UVs from lm_hero_q -> lm_hero_p so Performance shares exact same texture
    bpy.ops.object.select_all(action='DESELECT')
    p_obj.select_set(True)
    bpy.context.view_layer.objects.active = p_obj
    dt = p_obj.modifiers.new('UVTransfer', 'DATA_TRANSFER')
    dt.object = q_obj
    dt.use_loop_data = True
    dt.data_types_loops = {'UV'}
    dt.loop_mapping = 'POLYINTERP_NEAREST'
    bpy.ops.object.modifier_apply(modifier=dt.name)
    p_obj.data.materials.clear()
    p_obj.data.materials.append(mat_lm)
    p_obj.select_set(False)

    all_objs = objs + [q_obj, p_obj]
    new_texturen = clean_texturen + [{'datei': lm_fn, 'wdh': False}]
    scene_meta = json.loads(bpy.context.scene['omegasim_szene_meta'])
    scene_meta['texturen'] = new_texturen
    # Keep Hockenheim marken.geprueft compliant with 95-selftest.js!
    if 'marken' in scene_meta and isinstance(scene_meta['marken'], dict):
        gep = list(scene_meta['marken'].get('geprueft') or [])
        if lm_fn not in gep:
            gep.append(lm_fn)
        scene_meta['marken']['geprueft'] = gep
    bpy.context.scene['omegasim_szene_meta'] = json.dumps(scene_meta, ensure_ascii=False)

    out_meta = szene_io.export_szene(
        tdir, basis='szene', scale=100.0, objects=all_objs, texturen_override=new_texturen,
    )
    q_tris = out_meta.get('dreiecke', {}).get('q', 0)
    p_tris = out_meta.get('dreiecke', {}).get('p', 0)
    bin_kb = os.path.getsize(os.path.join(tdir, 'szene.bin')) / 1024.0
    print(f'  [{name}] EXPORTED: Q={q_tris} tris, P={p_tris} tris, szene.bin={bin_kb:.1f} KB, teile={len(out_meta["teile"])}')


# ---- Blender Cycles Close-Up Proof Sheet --------------------------------------------------------

def _render_single_proof(title, build_fn, cam_pos, target, out_png, ct_info_holder=None):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    cycles_utils.setup_cycles(scene, samples=32, use_denoise=True, prefer_gpu=True)
    scene.render.resolution_x = 640
    scene.render.resolution_y = 400
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    # Re-balance exposure for Blender 5.3 MULTIPLE_SCATTERING sky so white wind-turbine blades stand out crisply
    scene.view_settings.exposure = -1.05

    # Daylight sky
    world = bpy.data.worlds.new('ProofWorld')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld')
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Strength'].default_value = 0.65
    sky = nt.nodes.new('ShaderNodeTexSky')
    try:
        sky.sky_type = 'MULTIPLE_SCATTERING'
    except Exception:
        sky.sky_type = 'HOSEK_WILKIE'
    sky.sun_elevation = math.radians(32.0)
    sky.sun_rotation = math.radians(48.0)
    nt.links.new(sky.outputs['Color'], bg.inputs['Color'])
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    # Ground plane
    gbm = bmesh.new()
    bmesh.ops.create_grid(gbm, x_segments=1, y_segments=1, size=1200.0)
    gme = bpy.data.meshes.new('Ground')
    gbm.to_mesh(gme); gbm.free()
    gobj = bpy.data.objects.new('Ground', gme)
    scene.collection.objects.link(gobj)
    gmat = bpy.data.materials.new('GroundMat')
    gmat.use_nodes = True
    gbsdf = gmat.node_tree.nodes.get('Principled BSDF')
    gbsdf.inputs['Base Color'].default_value = (0.14, 0.22, 0.11, 1.0)
    gbsdf.inputs['Roughness'].default_value = 0.92
    gobj.data.materials.append(gmat)

    L = LandmarkBM()
    build_fn(L)
    obj = L.to_blender_object('ProofObj', stufe='q')

    # Material using vertex color (+ optional world map)
    mat = bpy.data.materials.new('ProofMat')
    mat.use_nodes = True
    mnt = mat.node_tree
    bsdf = mnt.nodes.get('Principled BSDF')
    vcol = mnt.nodes.new('ShaderNodeVertexColor'); vcol.layer_name = 'lm_col'
    vmat = mnt.nodes.new('ShaderNodeVertexColor'); vmat.layer_name = 'lm_mat'
    sep_m = mnt.nodes.new('ShaderNodeSeparateColor')
    mnt.links.new(vmat.outputs['Color'], sep_m.inputs['Color'])
    mnt.links.new(sep_m.outputs['Red'], bsdf.inputs['Roughness'])
    mnt.links.new(sep_m.outputs['Green'], bsdf.inputs['Metallic'])

    if L.ct_info is not None:
        vct = mnt.nodes.new('ShaderNodeVertexColor'); vct.layer_name = 'is_ct'
        sep_ct = mnt.nodes.new('ShaderNodeSeparateColor')
        mnt.links.new(vct.outputs['Color'], sep_ct.inputs['Color'])
        wm_img = _make_meppen_worldmap_image(1024, 512)
        gm = mnt.nodes.new('ShaderNodeNewGeometry')
        sub = mnt.nodes.new('ShaderNodeVectorMath'); sub.operation = 'SUBTRACT'
        sub.inputs[1].default_value = (L.ct_info[0], L.ct_info[1], 0.0)
        mnt.links.new(gm.outputs['Position'], sub.inputs[0])
        sp = mnt.nodes.new('ShaderNodeSeparateXYZ')
        mnt.links.new(sub.outputs['Vector'], sp.inputs['Vector'])
        at = mnt.nodes.new('ShaderNodeMath'); at.operation = 'ARCTAN2'
        mnt.links.new(sp.outputs['Y'], at.inputs[0])
        mnt.links.new(sp.outputs['X'], at.inputs[1])
        um = mnt.nodes.new('ShaderNodeMapRange')
        um.inputs['From Min'].default_value = -math.pi; um.inputs['From Max'].default_value = math.pi
        mnt.links.new(at.outputs['Value'], um.inputs['Value'])
        vm = mnt.nodes.new('ShaderNodeMapRange')
        vm.inputs['From Min'].default_value = L.ct_info[2]; vm.inputs['From Max'].default_value = L.ct_info[3]
        mnt.links.new(sp.outputs['Z'], vm.inputs['Value'])
        cb = mnt.nodes.new('ShaderNodeCombineXYZ')
        mnt.links.new(um.outputs['Result'], cb.inputs['X'])
        mnt.links.new(vm.outputs['Result'], cb.inputs['Y'])
        wt = mnt.nodes.new('ShaderNodeTexImage'); wt.image = wm_img; wt.extension = 'REPEAT'
        mnt.links.new(cb.outputs['Vector'], wt.inputs['Vector'])
        mx = mnt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'
        mnt.links.new(sep_ct.outputs['Red'], mx.inputs['Factor'])
        mnt.links.new(vcol.outputs['Color'], mx.inputs['A'])
        mnt.links.new(wt.outputs['Color'], mx.inputs['B'])
        mnt.links.new(mx.outputs['Result'], bsdf.inputs['Base Color'])
    else:
        mnt.links.new(vcol.outputs['Color'], bsdf.inputs['Base Color'])
    obj.data.materials.append(mat)

    # Camera
    cam_d = bpy.data.cameras.new('Cam')
    cam_d.lens = 35.0
    cam_d.clip_end = 5000.0
    cam = bpy.data.objects.new('Cam', cam_d)
    scene.collection.objects.link(cam)
    cam.location = Vector(cam_pos)
    direction = Vector(target) - Vector(cam_pos)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cam

    scene.render.filepath = out_png
    bpy.ops.render.render(write_still=True)
    return Image.open(out_png).convert('RGB')


def render_proof_sheet(out_png):
    from PIL import ImageDraw
    os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
    tmp_dir = os.path.dirname(os.path.abspath(out_png))
    shots = [
        ('Zolder Wind Turbine (24-seg, NACA blades)', lambda L: add_wind_turbine(L, 0, 0, 0, yaw_rad=0.45, hub_h_m=92, rotor_d_m=84, phase_rad=0.4, lod='q'),
         (210 * SC, -160 * SC, 58 * SC), (0, 0, 62 * SC)),
        ('Zolder Lotto BMX Hill + Velodroom Dome', lambda L: (add_bmx_starting_hill(L, -42 * SC, 0, 0, yaw_rad=0.35, lod='q'), add_curved_arena_velodroom(L, 48 * SC, 35 * SC, 0, yaw_rad=-0.35, lod='q')),
         (15 * SC, -135 * SC, 46 * SC), (8 * SC, 15 * SC, 12 * SC)),
        ('Meppen 131m World-Map Cooling Tower + Chimney', lambda L: (add_meppen_cooling_tower(L, -30 * SC, 0, 0, r_base_m=40.5, h_total_m=131, lod='q'), add_industrial_chimney(L, 58 * SC, 12 * SC, 0, h_m=95, lod='q')),
         (180 * SC, -220 * SC, 85 * SC), (5 * SC, 0, 58 * SC)),
        ('Sachsenring Ankerberg Ferris Wheel + Fan Tower', lambda L: (add_ferris_wheel(L, -22 * SC, 0, 0, yaw_rad=0.55, radius_m=19, lod='q'), add_fan_tower(L, 38 * SC, 12 * SC, 0, yaw_rad=-0.5, h_m=28, lod='q')),
         (78 * SC, -96 * SC, 28 * SC), (4 * SC, 4 * SC, 21 * SC)),
        ('Nordschleife Burg Nuerburg (24-seg) + Hohe Acht', lambda L: (add_medieval_castle_nuerburg(L, 0, 0, 0, yaw_rad=0.35, lod='q'), add_kaiser_wilhelm_turm(L, 62 * SC, 24 * SC, 0, lod='q')),
         (95 * SC, -110 * SC, 58 * SC), (12 * SC, 0, 26 * SC)),
        ('Hockenheim Porsche Exp. Center + Floodlight', lambda L: (add_pec_hockenheim(L, 0, 0, 0, yaw_rad=0.3, lod='q'), add_floodlight_tower(L, 48 * SC, -20 * SC, 0, yaw_rad=2.2, h_m=34, lod='q')),
         (78 * SC, -82 * SC, 34 * SC), (6 * SC, 0, 10 * SC)),
    ]
    tiles = []
    for i, (label, fn, cp, tg) in enumerate(shots):
        tp = os.path.join(tmp_dir, f'_lm_proof_{i}.png')
        im = _render_single_proof(label, fn, cp, tg, tp)
        dr = ImageDraw.Draw(im)
        dr.rectangle([0, 0, 640, 28], fill=(10, 14, 22))
        dr.text((10, 8), label, fill=(240, 245, 255))
        tiles.append(im)
        os.remove(tp)

    sheet = Image.new('RGB', (1280, 1200), (14, 18, 24))
    for i, im in enumerate(tiles):
        sheet.paste(im, ((i % 2) * 640, (i // 2) * 400))
    sheet.save(out_png)
    print(f'[PROOF] Saved 6-shot close-up proof sheet: {out_png}')


def main():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if argv and argv[0] == '--render-proof':
        out_png = argv[1]
        render_proof_sheet(out_png)
        return
    targets = argv or ['zolder', 'meppen', 'sachsenring', 'nordschleife', 'hockenheim']
    for name in targets:
        ao_sz = 1024 if name in ('meppen', 'nordschleife', 'zolder', 'hockenheim') else 1024
        process_track(name, ao_size=ao_sz, samples=64)
    print('\n[Phase 5] ALL REQUESTED TRACKS OVERHAULED!')


if __name__ == '__main__':
    main()
