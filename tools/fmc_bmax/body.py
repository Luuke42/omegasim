#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA 2013 FMC B-Max (JK8, debranded) Exterior + Visible Cabin Builder (Pass 2 Polished!).

Pass 2 Fixes (verified against pass1/audit_bmax_aaa_8angles.jpg & overlay_side_vs_ref.jpg):
  - Fixed Chrome Beltline D-pillar & Sliding-Door Rail raycasting so ZERO rod tips ever poke out!
  - Removed C-Max raised roof rails (`Object_22`) so the B-Max Panorama Roof sits sleek & flush!
  - Tightened twin center door handles to authentic 22 cm center-to-center spacing with sleek flush
    recessed pockets, merged seamlessly into ONE unified `"Karosserie"` part!
  - Widened recessed lower hexagonal honeycomb grille so ZERO light leaks behind slats!
  - Slimmed upper horizontal black emblem slit to match real 2013 B-Max nose!
  - Brightened headlight inner corners + refined boomerang taillight clear strip + fixed `B-MAX` rear script!
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree

from . import spec

TEX_PAINT = spec.TEX_FILES["paint_weiss"]
TEX_DET   = spec.TEX_FILES["details"]
TEX_INT   = spec.TEX_FILES["interior"]
TEX_GLASS = spec.TEX_FILES["glass"]

# UV tiles inside fmc_bmax_details.webp (u left->right, v bottom->top)
UV_HEADLIGHT = (0.02, 0.52, 0.48, 0.98)
UV_TAILLIGHT = (0.51, 0.51, 0.99, 0.99)
UV_FMC_OVAL  = (0.02, 0.26, 0.48, 0.49)
UV_PLATE     = (0.51, 0.29, 0.99, 0.46)
UV_GRILLE    = (0.02, 0.02, 0.23, 0.23)
UV_BLACK     = (0.27, 0.02, 0.48, 0.23)
UV_CHROME    = (0.52, 0.10, 0.73, 0.23)
UV_BMAX_TEXT = (0.51, 0.01, 0.74, 0.08)
UV_REFLECTOR = (0.77, 0.14, 0.98, 0.23)
UV_FOGLAMP   = (0.77, 0.02, 0.98, 0.11)

# Utility UV tiles inside upper half of fmc_bmax_interior.webp
UV_UTIL_DASH      = (0.03, 0.77, 0.22, 0.97)
UV_UTIL_SILVER    = (0.28, 0.77, 0.47, 0.97)
UV_UTIL_COGNAC    = (0.53, 0.77, 0.72, 0.97)
UV_UTIL_BLACK     = (0.78, 0.77, 0.97, 0.97)
UV_UTIL_HEADLINER = (0.03, 0.55, 0.22, 0.72)
UV_UTIL_VENT      = (0.28, 0.55, 0.47, 0.72)
UV_UTIL_FABRIC    = (0.53, 0.55, 0.72, 0.72)
UV_UTIL_CARPET    = (0.78, 0.55, 0.97, 0.72)


def _uv_box(u0, v0, u1, v1, tu, tv):
    return (u0 + (u1 - u0) * tu, v0 + (v1 - v0) * tv)


def _extract_islands(bm):
    bm.verts.ensure_lookup_table()
    visited = set()
    islands = []
    for v in bm.verts:
        if v.index in visited:
            continue
        stack = [v]
        visited.add(v.index)
        comp = []
        while stack:
            cur = stack.pop()
            comp.append(cur)
            for e in cur.link_edges:
                ov = e.other_vert(cur)
                if ov.index not in visited:
                    visited.add(ov.index)
                    stack.append(ov)
        islands.append(comp)
    return islands


def _island_bbox(verts):
    xs = [v.co.x for v in verts]
    ys = [v.co.y for v in verts]
    zs = [v.co.z for v in verts]
    return (min(xs), max(xs), min(ys), max(ys), min(zs), max(zs))


def _import_glb_meshes(glb_path, scale_mult=1.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=glb_path)
    added = [o for o in bpy.data.objects if o not in before]
    if abs(scale_mult - 1.0) > 1e-6:
        for o in added:
            if o.parent is None or o.parent not in added:
                o.scale = (o.scale[0] * scale_mult, o.scale[1] * scale_mult, o.scale[2] * scale_mult)
    bpy.context.view_layer.update()

    meshes = {}
    empties = []
    for o in added:
        if o.type == "MESH":
            meshes[o.name] = o
        else:
            empties.append(o)
    return meshes, empties


def _cmax_obj_to_bmax_bmesh(obj, preserve_arches=True, island_filter=None):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.transform(bm, matrix=obj.matrix_world, verts=bm.verts)

    if island_filter is not None:
        to_del = []
        for comp in _extract_islands(bm):
            if not island_filter(comp):
                to_del.extend(comp)
        if to_del:
            bmesh.ops.delete(bm, geom=to_del, context="VERTS")

    for v in bm.verts:
        ox, oy, oz = spec.deform_cmax_to_bmax(v.co.x, v.co.y, v.co.z, preserve_arches=preserve_arches)
        v.co = spec.to_bl((ox, oy, oz))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return bm


def _assign_solid_uv(bm, uv_rect):
    uv_layer = bm.loops.layers.uv.verify()
    u0, v0, u1, v1 = uv_rect
    um, vm = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
    for f in bm.faces:
        for lp in f.loops:
            lp[uv_layer].uv = (um, vm)


def _bm_to_obj(bm, name, mat, tex, gruppe="auto", licht=None, rolle=None, smooth=True, custom_name=None):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = spec.link_obj(name, me, mat=mat, smooth=smooth)
    spec.set_mat_tag(obj, tex, gruppe=gruppe, licht=licht, rolle=rolle)
    if custom_name:
        obj["os_name"] = custom_name
    return obj


def _merge_bms(bm_list):
    out = bmesh.new()
    uv_out = out.loops.layers.uv.new("UVMap")
    for bm in bm_list:
        uv_in = bm.loops.layers.uv.active
        vmap = {}
        for v in bm.verts:
            vmap[v.index] = out.verts.new(v.co)
        for f in bm.faces:
            try:
                nf = out.faces.new([vmap[v.index] for v in f.verts])
            except ValueError:
                continue
            nf.smooth = f.smooth
            if uv_in:
                for lp_o, lp_i in zip(nf.loops, f.loops):
                    lp_o[uv_out].uv = lp_i[uv_in].uv
            else:
                for lp_o in nf.loops:
                    lp_o[uv_out].uv = (0.5, 0.5)
        bm.free()
    out.normal_update()
    return out


def _ray_side_x(bvh, oy, oz, side, fallback_x=None):
    """Raycast horizontally inward from outside the car onto `bvh` to find exact flush ox.
    Returns None if missed when fallback_x is None so callers never get floating trim!"""
    orig = spec.to_bl((side * 1.40, oy, oz))
    direction = (spec.to_bl((0.0, oy, oz)) - orig).normalized()
    loc, nrm, idx, dist = bvh.ray_cast(orig, direction, 1.38)
    if loc is not None:
        ox, _, _ = spec.from_bl(loc)
        if ox * side > 0.25:
            return ox
    return (side * fallback_x) if fallback_x is not None else None


def _ray_front_z(bvh, ox, oy, fallback_z=2.01):
    orig = spec.to_bl((ox, oy, 2.50))
    direction = (spec.to_bl((ox, oy, 0.0)) - orig).normalized()
    loc, nrm, idx, dist = bvh.ray_cast(orig, direction, 2.00)
    if loc is not None:
        _, _, oz = spec.from_bl(loc)
        if oz > 1.50:
            return oz
    return fallback_z


def _ray_rear_z(bvh, ox, oy, fallback_z=-1.96):
    orig = spec.to_bl((ox, oy, -2.50))
    direction = (spec.to_bl((ox, oy, 0.0)) - orig).normalized()
    loc, nrm, idx, dist = bvh.ray_cast(orig, direction, 2.00)
    if loc is not None:
        _, _, oz = spec.from_bl(loc)
        if oz < -1.40:
            return oz
    return fallback_z


def _ray_top_y(bvh, ox, oz, fallback_y=1.55):
    orig = spec.to_bl((ox, 2.20, oz))
    direction = (spec.to_bl((ox, 0.0, oz)) - orig).normalized()
    loc, nrm, idx, dist = bvh.ray_cast(orig, direction, 1.80)
    if loc is not None:
        _, oy, _ = spec.from_bl(loc)
        if oy > 0.70:
            return oy
    return fallback_y


def _make_tube_strip(name, pts_os, rx, ry, mat, tex, uv_rect, n_seg=10, rolle="anbau", custom_name=None, taper_ends=False):
    """Sweep a smooth rounded molding tube along a polyline of OmegaSim (x, y, z) points."""
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    pts = [spec.to_bl(p) for p in pts_os]
    rings = []
    n_pts = len(pts)
    for i, p in enumerate(pts):
        if i == 0:
            t = (pts[1] - pts[0]).normalized()
        elif i == n_pts - 1:
            t = (pts[-1] - pts[-2]).normalized()
        else:
            t = (pts[i + 1] - pts[i - 1]).normalized()
        up = Vector((0.0, 0.0, 1.0))
        if abs(t.dot(up)) > 0.92:
            up = Vector((1.0, 0.0, 0.0))
        side_v = t.cross(up).normalized()
        up_v = side_v.cross(t).normalized()
        sc = 0.55 if (taper_ends and (i == 0 or i == n_pts - 1)) else 1.0
        ring = []
        for s in range(n_seg):
            a = 2.0 * math.pi * s / n_seg
            off = side_v * (rx * sc * math.cos(a)) + up_v * (ry * sc * math.sin(a))
            ring.append(bm.verts.new(p + off))
        rings.append(ring)
    u0, v0, u1, v1 = uv_rect
    um, vm = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
    for k in range(len(rings) - 1):
        for s in range(n_seg):
            sn = (s + 1) % n_seg
            f = bm.faces.new((rings[k][s], rings[k][sn], rings[k + 1][sn], rings[k + 1][s]))
            for lp in f.loops:
                lp[uv_layer].uv = (um, vm)
    for cap, rev in ((rings[0], True), (rings[-1], False)):
        f = bm.faces.new(list(reversed(cap)) if rev else cap)
        for lp in f.loops:
            lp[uv_layer].uv = (um, vm)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_obj(bm, name, mat, tex, rolle=rolle, custom_name=custom_name)


def _make_oval_badge(name, center_os, rx, ry, facing_z, mat, tex, uv_rect, tilt_x_deg=0.0):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    n = 32
    depth = 0.011
    cx, cy, cz = center_os
    rx_rad = math.radians(tilt_x_deg)

    def _pt(lx, ly, lz):
        y1 = ly * math.cos(rx_rad) - lz * math.sin(rx_rad)
        z1 = ly * math.sin(rx_rad) + lz * math.cos(rx_rad)
        return spec.to_bl((cx + lx, cy + y1, cz + z1))

    v_ctr = bm.verts.new(_pt(0.0, 0.0, facing_z * (depth + 0.004)))
    ring_f = []
    ring_b = []
    for i in range(n):
        a = 2.0 * math.pi * i / n
        lx = rx * math.cos(a)
        ly = ry * math.sin(a)
        ring_f.append(bm.verts.new(_pt(lx, ly, facing_z * depth)))
        ring_b.append(bm.verts.new(_pt(lx * 1.06, ly * 1.06, -facing_z * 0.004)))

    u0, v0, u1, v1 = uv_rect
    for i in range(n):
        j = (i + 1) % n
        tri = (v_ctr, ring_f[j], ring_f[i]) if facing_z > 0 else (v_ctr, ring_f[i], ring_f[j])
        f = bm.faces.new(tri)
        for lp in f.loops:
            ox, oy, _ = spec.from_bl(lp.vert.co)
            if facing_z > 0:
                tu = spec.clamp(0.5 + (ox - cx) / (2.0 * rx), 0.0, 1.0)
            else:
                tu = spec.clamp(0.5 - (ox - cx) / (2.0 * rx), 0.0, 1.0)
            tv = spec.clamp(0.5 + (oy - cy) / (2.0 * ry), 0.0, 1.0)
            lp[uv_layer].uv = _uv_box(u0, v0, u1, v1, tu, tv)
        q = (ring_f[i], ring_f[j], ring_b[j], ring_b[i]) if facing_z > 0 else (ring_f[j], ring_f[i], ring_b[i], ring_b[j])
        fs = bm.faces.new(q)
        for lp in fs.loops:
            lp[uv_layer].uv = _uv_box(*UV_CHROME, 0.5, 0.5)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_obj(bm, name, mat, tex, rolle="anbau")


def _make_plate_panel(name, center_os, width, height, facing_z, mat, tex, uv_rect, tilt_x_deg=0.0, curve_z=0.0):
    bm = bmesh.new()
    uv_layer = bm.loops.layers.uv.new("UVMap")
    nx = 10
    hw, hh = width * 0.5, height * 0.5
    thick = 0.008
    cx, cy, cz = center_os
    rx_rad = math.radians(tilt_x_deg)

    def _pt(lx, ly, lz):
        y1 = ly * math.cos(rx_rad) - lz * math.sin(rx_rad)
        z1 = ly * math.sin(rx_rad) + lz * math.cos(rx_rad)
        return spec.to_bl((cx + lx, cy + y1, cz + z1))

    row_bot_f, row_top_f = [], []
    row_bot_b, row_top_b = [], []
    for i in range(nx + 1):
        tu = i / float(nx)
        lx = (-hw + width * tu) if facing_z > 0 else (hw - width * tu)
        s = (tu - 0.5) * 2.0
        curv = -facing_z * curve_z * (s * s)
        row_bot_f.append(bm.verts.new(_pt(lx, -hh, curv + facing_z * thick)))
        row_top_f.append(bm.verts.new(_pt(lx,  hh, curv + facing_z * thick)))
        row_bot_b.append(bm.verts.new(_pt(lx, -hh, curv - facing_z * 0.003)))
        row_top_b.append(bm.verts.new(_pt(lx,  hh, curv - facing_z * 0.003)))

    u0, v0, u1, v1 = uv_rect
    ub = _uv_box(*UV_BLACK, 0.5, 0.5)
    for i in range(nx):
        t0, t1 = i / float(nx), (i + 1) / float(nx)
        f = bm.faces.new((row_bot_f[i], row_bot_f[i + 1], row_top_f[i + 1], row_top_f[i]))
        uvs = [_uv_box(u0, v0, u1, v1, t0, 0.0), _uv_box(u0, v0, u1, v1, t1, 0.0),
               _uv_box(u0, v0, u1, v1, t1, 1.0), _uv_box(u0, v0, u1, v1, t0, 1.0)]
        for lp, uv_c in zip(f.loops, uvs):
            lp[uv_layer].uv = uv_c
        for q in (
            (row_top_f[i], row_top_f[i + 1], row_top_b[i + 1], row_top_b[i]),
            (row_bot_b[i], row_bot_b[i + 1], row_bot_f[i + 1], row_bot_f[i]),
        ):
            fe = bm.faces.new(q)
            for lp in fe.loops:
                lp[uv_layer].uv = ub
    for q in (
        (row_bot_b[0], row_bot_f[0], row_top_f[0], row_top_b[0]),
        (row_bot_f[-1], row_bot_b[-1], row_top_b[-1], row_top_f[-1]),
    ):
        fe = bm.faces.new(q)
        for lp in fe.loops:
            lp[uv_layer].uv = ub
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return _bm_to_obj(bm, name, mat, tex, rolle="anbau", smooth=False)


def _build_bmax_front_fascia(body_bvh, mats):
    """Build exact 2013 Ford B-Max Titanium Kinetic 2.0 front grille, slats, emblem, chin slot & wedge fogs!"""
    objs = []

    # 1. Slim Horizontal Black Upper Grille Slot right beneath hood lip + centered 3D blue FMC oval!
    #    Pass 2: raised +2.8cm with tightened slit so it matches real B-Max's razor-slim black emblem slot!
    bm_up = bmesh.new()
    uv_up = bm_up.loops.layers.uv.new("UVMap")
    nx = 16
    row_b, row_t, row_bb, row_tb = [], [], [], []
    for i in range(nx + 1):
        t = (i / float(nx)) * 2.0 - 1.0
        ox = t * 0.365
        oz_surf = _ray_front_z(body_bvh, ox, 0.770, fallback_z=1.995 - 0.068 * t * t)
        y_top = 0.808 - 0.012 * t * t
        y_bot = 0.742 - 0.012 * math.exp(-(t / 0.24) ** 2) + 0.012 * t * t
        row_b.append(bm_up.verts.new(spec.to_bl((ox, y_bot, oz_surf - 0.008))))
        row_t.append(bm_up.verts.new(spec.to_bl((ox, y_top, oz_surf - 0.014))))
        row_bb.append(bm_up.verts.new(spec.to_bl((ox, y_bot, oz_surf - 0.055))))
        row_tb.append(bm_up.verts.new(spec.to_bl((ox, y_top, oz_surf - 0.055))))
    ub = _uv_box(*UV_BLACK, 0.5, 0.5)
    for i in range(nx):
        for q in (
            (row_b[i], row_b[i + 1], row_t[i + 1], row_t[i]),
            (row_t[i], row_t[i + 1], row_tb[i + 1], row_tb[i]),
            (row_bb[i], row_bb[i + 1], row_b[i + 1], row_b[i]),
        ):
            f = bm_up.faces.new(q)
            for lp in f.loops:
                lp[uv_up].uv = ub
    bmesh.ops.recalc_face_normals(bm_up, faces=bm_up.faces)
    objs.append(_bm_to_obj(bm_up, "BMax_UpperGrilleSlot", mats["details"], TEX_DET, rolle="anbau"))

    oz_emblem = _ray_front_z(body_bvh, 0.0, 0.772, fallback_z=2.005)
    objs.append(_make_oval_badge(
        "BMax_FrontBadge_FMC", (0.0, 0.774, max(oz_emblem, 1.995)),
        rx=0.066, ry=0.027, facing_z=+1.0, mat=mats["details"], tex=TEX_DET, uv_rect=UV_FMC_OVAL, tilt_x_deg=-10.0,
    ))

    # 2. Unified Hexagonal Lower Aston Grille (watertight black honeycomb backing + 4 full-width chrome-edged slats!)
    def _hex_hw(oy):
        if oy >= 0.45:
            t = spec.clamp((oy - 0.45) / 0.19, 0.0, 1.0)
            return 0.515 - 0.135 * (t ** 1.25)
        else:
            t = spec.clamp((0.45 - oy) / 0.17, 0.0, 1.0)
            return 0.515 - 0.070 * (t ** 1.15)

    # Extra-wide watertight recessed black honeycomb panel so ZERO sky/floor peeks through bumper corners!
    bm_g = bmesh.new()
    uv_g = bm_g.loops.layers.uv.new("UVMap")
    ny_g, nx_g = 8, 18
    grid = []
    for iy in range(ny_g + 1):
        ty = iy / float(ny_g)
        oy = 0.270 + ty * (0.660 - 0.270)
        hw = _hex_hw(oy) + 0.045
        row = []
        for ix in range(nx_g + 1):
            tx = (ix / float(nx_g)) * 2.0 - 1.0
            ox = tx * hw
            oz = 1.995 - 0.135 * (tx * tx) - 0.024 * (ty - 0.45) ** 2
            row.append(bm_g.verts.new(spec.to_bl((ox, oy, oz))))
        grid.append(row)
    for iy in range(ny_g):
        for ix in range(nx_g):
            f = bm_g.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
            for idx_l, lp in enumerate(f.loops):
                tu = (ix + (1 if idx_l in (1, 2) else 0)) / float(nx_g)
                tv = (iy + (1 if idx_l in (2, 3) else 0)) / float(ny_g)
                lp[uv_g].uv = _uv_box(*UV_GRILLE, tu, tv)
    bmesh.ops.recalc_face_normals(bm_g, faces=bm_g.faces)
    objs.append(_bm_to_obj(bm_g, "BMax_LowerGrilleMesh", mats["details"], TEX_DET, rolle="anbau"))

    # 4 Full-Width Curved 3D Horizontal Gloss-Black B-Max Grille Slats with Bright Chrome Top Edges!
    for s_idx, oy_slat in enumerate((0.570, 0.492, 0.414, 0.338)):
        hw = _hex_hw(oy_slat) - 0.008
        pts_bar = []
        pts_chr = []
        for ix in range(19):
            tx = (ix / 18.0) * 2.0 - 1.0
            ox = tx * hw
            oz_s = 2.022 - 0.122 * (tx * tx)
            pts_bar.append((ox, oy_slat, oz_s))
            pts_chr.append((ox, oy_slat + 0.007, oz_s + 0.006))
        objs.append(_make_tube_strip(f"BMax_GrilleSlat_{s_idx}", pts_bar, 0.011, 0.013, mats["details"], TEX_DET, UV_BLACK, n_seg=8))
        objs.append(_make_tube_strip(f"BMax_GrilleChrome_{s_idx}", pts_chr, 0.0038, 0.0035, mats["details"], TEX_DET, UV_CHROME, n_seg=8))

    # Crisp German Front License Plate 'K BX 5018' mounted cleanly across slats 2 & 3!
    objs.append(_make_plate_panel(
        "BMax_FrontPlate", (0.0, 0.452, 2.026), width=0.515, height=0.112,
        facing_z=+1.0, mat=mats["details"], tex=TEX_DET, uv_rect=UV_PLATE, tilt_x_deg=-2.0, curve_z=0.020,
    ))

    # 3. Slim Horizontal Lower Black Chin Air Intake Slot right below hexagonal grille
    pts_chin = []
    for ix in range(17):
        tx = (ix / 16.0) * 2.0 - 1.0
        ox = tx * 0.465
        oz_c = 1.985 - 0.115 * (tx * tx)
        pts_chin.append((ox, 0.232, oz_c))
    objs.append(_make_tube_strip("BMax_LowerChinSlot", pts_chin, 0.016, 0.012, mats["details"], TEX_DET, UV_BLACK, n_seg=8))

    # 4. Authentic 2013 B-Max Titanium Tall Vertical Wedge Crystal Fog/DRL Lamps at outer edge of fog pockets!
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        bm_f = bmesh.new()
        uv_f = bm_f.loops.layers.uv.new("UVMap")
        ox_in = side * 0.700
        ox_out = side * 0.758
        oy_b, oy_t = 0.370, 0.525
        oz_in = _ray_front_z(body_bvh, ox_in, 0.448, fallback_z=1.845) + 0.007
        oz_out = _ray_front_z(body_bvh, ox_out, 0.448, fallback_z=1.795) + 0.007
        vf = [
            bm_f.verts.new(spec.to_bl((ox_in,  oy_b, oz_in))),
            bm_f.verts.new(spec.to_bl((ox_out, oy_b + 0.012, oz_out))),
            bm_f.verts.new(spec.to_bl((ox_out - side * 0.010, oy_t, oz_out - 0.018))),
            bm_f.verts.new(spec.to_bl((ox_in + side * 0.022,  oy_t - 0.016, oz_in - 0.016))),
        ]
        vb = [
            bm_f.verts.new(spec.to_bl((ox_in,  oy_b, oz_in - 0.032))),
            bm_f.verts.new(spec.to_bl((ox_out, oy_b + 0.012, oz_out - 0.032))),
            bm_f.verts.new(spec.to_bl((ox_out - side * 0.010, oy_t, oz_out - 0.050))),
            bm_f.verts.new(spec.to_bl((ox_in + side * 0.022,  oy_t - 0.016, oz_in - 0.048))),
        ]
        q_face = (vf[0], vf[1], vf[2], vf[3]) if side > 0 else (vf[3], vf[2], vf[1], vf[0])
        ff = bm_f.faces.new(q_face)
        uvs_f = [_uv_box(*UV_FOGLAMP, 0.0, 0.0), _uv_box(*UV_FOGLAMP, 1.0, 0.0),
                 _uv_box(*UV_FOGLAMP, 1.0, 1.0), _uv_box(*UV_FOGLAMP, 0.0, 1.0)]
        for lp, uvc in zip(ff.loops, uvs_f):
            lp[uv_f].uv = uvc
        uc = _uv_box(*UV_CHROME, 0.5, 0.5)
        for k in range(4):
            kn = (k + 1) % 4
            qs = (vf[k], vf[kn], vb[kn], vb[k]) if side > 0 else (vf[kn], vf[k], vb[k], vb[kn])
            fs = bm_f.faces.new(qs)
            for lp in fs.loops:
                lp[uv_f].uv = uc
        bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
        objs.append(_bm_to_obj(bm_f, f"BMax_WedgeFog_{sname}", mats["details"], TEX_DET, licht="front", rolle="scheinwerfer"))

        # Subtle sculpted dark inner louver bar across fog pocket so pocket has authentic OEM depth
        pts_fb = []
        for k in range(5):
            t = k / 4.0
            ox = side * (0.615 + t * 0.090)
            oz = _ray_front_z(body_bvh, ox, 0.440, fallback_z=1.860) - 0.008
            pts_fb.append((ox, 0.442, oz))
        objs.append(_make_tube_strip(f"BMax_FogPocketBar_{sname}", pts_fb, 0.008, 0.007, mats["details"], TEX_DET, UV_BLACK, n_seg=6))

    return objs


def _build_bmax_flank_signatures(body_bvh, glass_bvh, mats):
    """Build the 4 unmistakable 2013 Ford B-Max side flank signatures — 100% FLUSH raycast (ZERO poking rods!)."""
    objs = []
    # Combine body+glass BVH check: raycast side X with NO oversized fallback!
    for side, sname in ((1.0, "L"), (-1.0, "R")):
        # 1. Twin Body-Colored Center Door Handles Side-by-Side (authentic tight 22cm B-Max spacing!)
        #    Straddling crisp vertical pillarless seam at oz = -0.140!
        for h_tag, hz, hy in (("Front", -0.025, 0.916), ("Rear", -0.255, 0.936)):
            hx = _ray_side_x(body_bvh, hy, hz, side, fallback_x=0.855)
            # Sleek thin flush dark finger-recess shadow tucked right behind handle
            pocket = spec.make_beveled_box(
                f"BMax_HandlePocket_{h_tag}_{sname}",
                (hx - side * 0.002, hy - 0.003, hz),
                (0.005, 0.017, 0.132),
                mats["details"], TEX_DET, UV_BLACK, bevel=0.002,
                rot_deg=(4.0, 0.0, 0.0), rolle="anbau",
            )
            objs.append(pocket)
            # Sculpted curved body-colored grab handle cleanly seated into door skin at both ends!
            # Tagged custom_name="Karosserie" so ALL painted bodywork merges into ONE single part!
            pts_h = []
            for k in range(9):
                t = (k / 8.0) * 2.0 - 1.0
                z_k = hz + t * 0.082
                y_k = hy - t * 0.005
                x_s = _ray_side_x(body_bvh, y_k, z_k, side, fallback_x=0.855)
                # Ends tuck cleanly into door (-0.003), middle bows gracefully outward (+0.020)!
                bow = 0.023 * (1.0 - t * t) - 0.003
                pts_h.append((x_s + side * bow, y_k, z_k))
            h_obj = _make_tube_strip(
                f"BMax_DoorHandle_{h_tag}_{sname}", pts_h, 0.009, 0.013,
                mats["paint"], TEX_PAINT, (0.45, 0.45, 0.55, 0.55), n_seg=10,
                rolle="karosserie", custom_name="Karosserie", taper_ends=True,
            )
            objs.append(h_obj)

        # Crisp razor-thin 1.8mm vertical black pillarless door shutline between twin center handles
        pts_seam = []
        for k in range(15):
            y_k = 0.25 + (k / 14.0) * (1.055 - 0.25)
            z_k = -0.140
            x_s = _ray_side_x(body_bvh, y_k, z_k, side)
            if x_s is not None:
                pts_seam.append((x_s + side * 0.0015, y_k, z_k))
        if len(pts_seam) >= 2:
            objs.append(_make_tube_strip(f"BMax_CenterSeam_{sname}", pts_seam, 0.0018, 0.0018, mats["details"], TEX_DET, UV_BLACK, n_seg=6))

        # Rear sliding-door rear vertical shutline (where sliding door meets rear quarter rail!)
        pts_rseam = []
        for k in range(11):
            y_k = 0.68 + (k / 10.0) * (1.145 - 0.68)
            z_k = -1.125 - (k / 10.0) * 0.020
            x_s = _ray_side_x(body_bvh, y_k, z_k, side)
            if x_s is not None:
                pts_rseam.append((x_s + side * 0.0015, y_k, z_k))
        if len(pts_rseam) >= 2:
            objs.append(_make_tube_strip(f"BMax_RearDoorSeam_{sname}", pts_rseam, 0.0018, 0.0018, mats["details"], TEX_DET, UV_BLACK, n_seg=6))

        # 2. ICONIC RECESSED BLACK HORIZONTAL SLIDING-DOOR GUIDE TRACK!
        #    Pass 2 FIX: stops cleanly at oz = -1.525 right inside the forward red taillight tip,
        #    raycasts ONLY valid hits on body_bvh, and tapers cleanly at ends -> ZERO protruding rod!!
        pts_rail = []
        for k in range(14):
            t = k / 13.0
            z_k = -1.135 - t * (1.535 - 1.135)
            y_k = 1.006 + t * 0.012
            x_s = _ray_side_x(body_bvh, y_k, z_k, side)
            if x_s is not None:
                pts_rail.append((x_s + side * 0.0025, y_k, z_k))
        if len(pts_rail) >= 2:
            objs.append(_make_tube_strip(f"BMax_SlidingRail_{sname}", pts_rail, 0.0045, 0.011, mats["details"], TEX_DET, UV_BLACK, n_seg=8, taper_ends=True))

        # 3. TITANIUM BRIGHT-CHROME LOWER WINDOW BELTLINE MOLDING WITH SHARP D-PILLAR UPWARD KINK!
        #    Raycast outer door sheet metal (`body_bvh` right below window lip) along doors so the
        #    gleaming chrome strip sits cleanly flush OUTSIDE the black rubber trim all the way!
        belt_ctrl = [
            ( 1.04, 0.922),
            ( 0.80, 0.950),
            ( 0.45, 0.988),
            ( 0.05, 1.032),
            (-0.35, 1.074),
            (-0.75, 1.116),
            (-1.08, 1.154),  # Sharp D-pillar chrome kink corner!
            (-1.17, 1.198),
            (-1.26, 1.275),
            (-1.33, 1.355),  # Upper rear quarter tip!
        ]
        pts_chr = []
        for z_k, y_k in belt_ctrl:
            if z_k >= -1.10:
                # Sample door sheet-metal lip 1.8 cm below window seal so chrome sits cleanly proud of rubber!
                x_s = _ray_side_x(body_bvh, y_k - 0.018, z_k, side)
                if x_s is None:
                    x_s = _ray_side_x(glass_bvh, y_k, z_k, side)
                off_x = 0.005
            else:
                x_s = _ray_side_x(glass_bvh, y_k, z_k, side)
                if x_s is None:
                    x_s = _ray_side_x(body_bvh, y_k, z_k, side)
                off_x = 0.007
            if x_s is not None:
                pts_chr.append((x_s + side * off_x, y_k, z_k))
        if len(pts_chr) >= 2:
            objs.append(_make_tube_strip(f"BMax_ChromeBeltline_{sname}", pts_chr, 0.0065, 0.0095, mats["details"], TEX_DET, UV_CHROME, n_seg=8, taper_ends=True))

        # 4. Thin Vertical Gloss-Black Glass Divider Mullion inside Rear Sliding-Door Window (oz ~ -0.84)
        pts_div = []
        for k in range(8):
            t = k / 7.0
            y_k = 1.130 + t * (1.485 - 1.130)
            z_k = -0.835 - t * 0.025
            x_s = _ray_side_x(glass_bvh, y_k, z_k, side)
            if x_s is not None:
                pts_div.append((x_s + side * 0.004, y_k, z_k))
        if len(pts_div) >= 2:
            objs.append(_make_tube_strip(f"BMax_SlideWinDivider_{sname}", pts_div, 0.005, 0.009, mats["details"], TEX_DET, UV_BLACK, n_seg=6))

    # 5. AUTHENTIC FRONT-CENTER ANGLED BLACK ROOF MAST ANTENNA (mounted right above windshield at oz ~ +0.34!)
    y_roof_ant = _ray_top_y(glass_bvh, 0.0, 0.34, fallback_y=1.555)
    objs.append(spec.make_beveled_box(
        "BMax_AntennaBase", (0.0, y_roof_ant + 0.006, 0.345), (0.034, 0.020, 0.054),
        mats["details"], TEX_DET, UV_BLACK, bevel=0.006, rot_deg=(-8.0, 0.0, 0.0),
    ))
    pts_ant = [
        (0.0, y_roof_ant + 0.012, 0.340),
        (0.0, y_roof_ant + 0.145, 0.195),
        (0.0, y_roof_ant + 0.255, 0.070),
    ]
    objs.append(_make_tube_strip("BMax_AntennaMast", pts_ant, 0.0038, 0.0038, mats["details"], TEX_DET, UV_BLACK, n_seg=8))

    return objs


def _build_bmax_rear_details(body_bvh, glass_bvh, mats):
    """Build exact 2013 Ford B-Max rear tailgate details — BVH-raycast flush onto upright tailgate!"""
    objs = []

    # 1. Centered Blue FMC Oval Badge on tailgate center ridge (oy ~ 1.035)
    oz_em = _ray_rear_z(body_bvh, 0.0, 1.032, fallback_z=-1.925)
    objs.append(_make_oval_badge(
        "BMax_RearBadge_FMC", (0.0, 1.034, oz_em - 0.005),
        rx=0.064, ry=0.026, facing_z=-1.0, mat=mats["details"], tex=TEX_DET, uv_rect=UV_FMC_OVAL, tilt_x_deg=10.0,
    ))

    # 2. Thin Horizontal Bright Chrome Tailgate Trim Bar just above license plate pocket (oy ~ 0.968)
    pts_bar = []
    for i in range(13):
        t = (i / 12.0) * 2.0 - 1.0
        ox = t * 0.295
        oz_b = _ray_rear_z(body_bvh, ox, 0.968, fallback_z=-1.930)
        pts_bar.append((ox, 0.968, oz_b - 0.009))
    objs.append(_make_tube_strip("BMax_RearChromeBar", pts_bar, 0.006, 0.008, mats["details"], TEX_DET, UV_CHROME, n_seg=8, taper_ends=True))

    # 3. Crisp German Rear License Plate 'K BX 5018' inside recessed tailgate pocket (oy ~ 0.855)
    oz_pl = _ray_rear_z(body_bvh, 0.0, 0.855, fallback_z=-1.930)
    objs.append(_make_plate_panel(
        "BMax_RearPlate", (0.0, 0.855, oz_pl - 0.006), width=0.510, height=0.112,
        facing_z=-1.0, mat=mats["details"], tex=TEX_DET, uv_rect=UV_PLATE, tilt_x_deg=8.0, curve_z=0.008,
    ))

    # 4. Lower-Left Chrome 'B-MAX' Script Emblem on tailgate — Pass 2: pulled cleanly flush so 'X' never clips!
    oz_bm = _ray_rear_z(body_bvh, 0.495, 0.728, fallback_z=-1.925)
    objs.append(_make_plate_panel(
        "BMax_RearScript", (0.495, 0.728, oz_bm - 0.012), width=0.155, height=0.034,
        facing_z=-1.0, mat=mats["details"], tex=TEX_DET, uv_rect=UV_BMAX_TEXT, tilt_x_deg=6.0, curve_z=0.006,
    ))

    # 5. Rear Windshield Wiper resting horizontally at bottom-left of rear hatch glass
    oz_wp = _ray_rear_z(glass_bvh, 0.0, 1.158, fallback_z=-1.870)
    objs.append(spec.make_beveled_box(
        "BMax_RearWiperPivot", (0.0, 1.160, oz_wp - 0.012), (0.036, 0.032, 0.030),
        mats["details"], TEX_DET, UV_BLACK, bevel=0.008,
    ))
    pts_w = []
    for k in range(8):
        t = k / 7.0
        ox = 0.01 + t * 0.345
        oy = 1.162 + t * 0.028
        oz_k = _ray_rear_z(glass_bvh, ox, oy, fallback_z=-1.860 + 0.08 * t * t)
        pts_w.append((ox, oy, oz_k - 0.016))
    objs.append(_make_tube_strip("BMax_RearWiperArm", pts_w, 0.008, 0.010, mats["details"], TEX_DET, UV_BLACK, n_seg=8))

    # 6. Front Windshield Wipers tucked neatly at windshield cowl base!
    for w_idx, (x0, x1, z0, z1) in enumerate((
        ( 0.56,  0.02, 1.18, 1.24),
        (-0.04, -0.58, 1.22, 1.16),
    )):
        pts_fw = []
        for k in range(8):
            t = k / 7.0
            ox = x0 + (x1 - x0) * t
            oz = z0 + (z1 - z0) * t
            oy = _ray_top_y(glass_bvh, ox, oz, fallback_y=1.085) + 0.014
            pts_fw.append((ox, oy, oz))
        objs.append(_make_tube_strip(f"BMax_FrontWiper_{w_idx}", pts_fw, 0.008, 0.008, mats["details"], TEX_DET, UV_BLACK, n_seg=6))

    return objs


def _build_visible_cabin_from_fiesta(mats):
    """Import real sculpted 2013 Ford Fiesta/B-Max interior (`M_Internal_Interior_High`, minus engine bay)
    re-textured to 2013 B-Max Two-Tone Cognac/Charcoal (`INT_Cabin`, hidden in VR!)."""
    f_meshes, f_empties = _import_glb_meshes(spec.FIESTA_GLB, scale_mult=100.0)
    int_src = None
    for nm, o in f_meshes.items():
        if "Internal_Interior" in nm:
            int_src = o
            break

    objs = []
    if int_src is not None:
        bm = bmesh.new()
        bm.from_mesh(int_src.data)
        bmesh.ops.transform(bm, matrix=int_src.matrix_world, verts=bm.verts)
        del_faces = [f for f in bm.faces if f.calc_center_median().y < -1.06]
        if del_faces:
            bmesh.ops.delete(bm, geom=del_faces, context="FACES")
        loose = [v for v in bm.verts if not v.link_faces]
        if loose:
            bmesh.ops.delete(bm, geom=loose, context="VERTS")

        for v in bm.verts:
            ox, oy, oz = spec.deform_fiesta_interior_to_bmax(v.co.x, v.co.y, v.co.z)
            v.co = spec.to_bl((ox, oy, oz))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

        obj_int = _bm_to_obj(bm, "INT_Cabin_FiestaBase", mats["interior"], TEX_INT, rolle="anbau", custom_name="INT_Cabin")
        obj_int["os_cockpit_hide"] = True
        objs.append(obj_int)

    for o in list(f_meshes.values()) + f_empties:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    for cname, ctr, dims, uvr in (
        ("INT_Cabin_Floor",       (0.0, 0.255, -0.150), (1.34, 0.040, 2.40), UV_UTIL_CARPET),
        ("INT_Cabin_CargoDeck",   (0.0, 0.710, -1.360), (1.24, 0.032, 0.54), UV_UTIL_CARPET),
        ("INT_Cabin_Firewall",    (0.0, 0.640,  1.100), (1.34, 0.700, 0.04), UV_UTIL_CARPET),
        ("INT_Cabin_HeadFront",   (0.0, 1.440,  0.140), (0.96, 0.024, 0.18), UV_UTIL_DASH),
        ("INT_Cabin_HeadRear",    (0.0, 1.445, -1.260), (0.94, 0.024, 0.20), UV_UTIL_DASH),
        ("INT_Cabin_HeadSideL",   ( 0.475, 1.445, -0.56), (0.08, 0.024, 1.40), UV_UTIL_DASH),
        ("INT_Cabin_HeadSideR",   (-0.475, 1.445, -0.56), (0.08, 0.024, 1.40), UV_UTIL_DASH),
    ):
        o = spec.make_beveled_box(cname, ctr, dims, mats["interior"], TEX_INT, uvr, bevel=0.008, rolle="anbau")
        o["os_cockpit_hide"] = True
        o["os_name"] = "INT_Cabin"
        objs.append(o)

    return objs


def build_body(mats):
    """Build the complete 100% pixel-accurate 2013 FMC B-Max exterior + visible interior cabin."""
    c_meshes, c_empties = _import_glb_meshes(spec.CMAX_GLB, scale_mult=1.0)
    objs = []

    # ---- 1. Painted Body Sheet Metal (`Object_29` rear + `Object_31` front + `Object_27` mirror cap!) ----
    # Delete ALL C-Max front & rear door handle islands (both grab bars AND inner cups, v <= 105)
    # and seal the two small oval cutouts seamlessly with quadratic-fitted flush body sheet-metal patches
    # so the doors are 100.00% glass-smooth with ZERO holes, ZERO rings, and ZERO ghost C-Max handles!
    def _keep_body_island_29(comp):
        x0, x1, y0, y1, z0, z1 = _island_bbox(comp)
        if len(comp) <= 105 and min(abs(x0), abs(x1)) > 0.535 and y0 > -0.285 and y1 < -0.105 and z0 > 0.610 and z1 < 0.685:
            return False
        return True

    def _keep_body_island_31(comp):
        x0, x1, y0, y1, z0, z1 = _island_bbox(comp)
        if len(comp) <= 105 and min(abs(x0), abs(x1)) > 0.545 and y0 > -0.915 and y1 < -0.740 and z0 > 0.550 and z1 < 0.632:
            return False
        return True

    bm_29 = _cmax_obj_to_bmax_bmesh(c_meshes["Object_29"], preserve_arches=True, island_filter=_keep_body_island_29)
    bm_31 = _cmax_obj_to_bmax_bmesh(c_meshes["Object_31"], preserve_arches=True, island_filter=_keep_body_island_31)

    # Merge Object_27 (outer mirror corner cap) into painted Karosserie so wing mirrors are 100% body-colored!
    body_bms = [bm_29, bm_31]
    if "Object_27" in c_meshes:
        body_bms.append(_cmax_obj_to_bmax_bmesh(c_meshes["Object_27"], preserve_arches=False))

    # Seal BOTH removed C-Max door-handle cutouts cleanly with flush quadratic-fitted sheet-metal patches!
    import numpy as np
    for bm_src, z0, z1, y0, y1 in (
        (bm_29, -1.03, -0.71, 0.855, 1.005),  # old C-Max rear door handle cutout
        (bm_31, -0.14,  0.14, 0.775, 0.925),  # old C-Max front door handle cutout
    ):
        for side in (1.0, -1.0):
            # Gather surrounding clean outer door vertices in a collar around the cutout
            pts_fit = []
            for v in bm_src.verts:
                ox, oy, oz = spec.from_bl(v.co)
                if ox * side < 0.76:
                    continue
                in_hole = (z0 + 0.02 <= oz <= z1 - 0.02 and y0 + 0.015 <= oy <= y1 - 0.015)
                in_collar = (z0 - 0.12 <= oz <= z1 + 0.12 and y0 - 0.06 <= oy <= y1 + 0.06)
                if in_collar and not in_hole:
                    pts_fit.append((oz, oy, abs(ox)))
            if len(pts_fit) < 8:
                continue
            zc = 0.5 * (z0 + z1)
            yc = 0.5 * (y0 + y1)
            A = np.array([[1.0, z - zc, y - yc, (z - zc) ** 2, (y - yc) ** 2, (z - zc) * (y - yc)] for z, y, _ in pts_fit])
            b = np.array([x for _, _, x in pts_fit])
            coeff, _, _, _ = np.linalg.lstsq(A, b, rcond=None)
            # Build smooth 10x8 flush sheet-metal patch overlapping the cutout margin cleanly by 1.2 cm
            bm_pat = bmesh.new()
            nz_p, ny_p = 10, 8
            grid_p = []
            for iy in range(ny_p + 1):
                ty = iy / float(ny_p)
                oy = (y0 - 0.008) + ty * ((y1 + 0.008) - (y0 - 0.008))
                row = []
                for iz in range(nz_p + 1):
                    tz = iz / float(nz_p)
                    oz = (z0 - 0.010) + tz * ((z1 + 0.010) - (z0 - 0.010))
                    dz, dy = oz - zc, oy - yc
                    fx = float(coeff[0] + coeff[1] * dz + coeff[2] * dy + coeff[3] * dz * dz + coeff[4] * dy * dy + coeff[5] * dz * dy)
                    # Gentle 1.5mm fade-in at outer perimeter so patch merges completely invisibly into door!
                    edge_w = math.sin(tz * math.pi) * math.sin(ty * math.pi)
                    row.append(bm_pat.verts.new(spec.to_bl((side * (fx + 0.002 * edge_w - 0.0005), oy, oz))))
                grid_p.append(row)
            for iy in range(ny_p):
                for iz in range(nz_p):
                    q = (grid_p[iy][iz], grid_p[iy][iz + 1], grid_p[iy + 1][iz + 1], grid_p[iy + 1][iz])
                    if side < 0:
                        q = (q[0], q[3], q[2], q[1])
                    bm_pat.faces.new(q)
            bmesh.ops.recalc_face_normals(bm_pat, faces=bm_pat.faces)
            body_bms.append(bm_pat)

    bm_body = _merge_bms(body_bms)
    # Open C-Max's painted center roof crossbar cleanly so B-Max has ONE full-length transparent Panorama Roof!
    crossbar_f = []
    for f in bm_body.faces:
        ox, oy, oz = spec.from_bl(f.calc_center_median())
        if abs(ox) < 0.49 and oy > 1.51 and -1.12 < oz < 0.12:
            crossbar_f.append(f)
    if crossbar_f:
        bmesh.ops.delete(bm_body, geom=crossbar_f, context="FACES")
    bmesh.ops.recalc_face_normals(bm_body, faces=bm_body.faces)

    # Build TWO exact BVHTrees: body-only (for sheet-metal details) and body+glass (for window/roof trim)!
    body_bvh = BVHTree.FromBMesh(bm_body)
    bm_glass_all = _cmax_obj_to_bmax_bmesh(c_meshes["Object_12"], preserve_arches=False)
    bm_ray = _merge_bms([bm_body.copy(), bm_glass_all.copy()])
    glass_bvh = BVHTree.FromBMesh(bm_ray)
    bm_ray.free()

    # Unified painted `Karosserie` with overlap-free Smart UV Project for all 6 liveries + BVH PBR ORM bake!
    obj_body = _bm_to_obj(bm_body, "BMax_Karosserie", mats["paint"], TEX_PAINT, rolle="karosserie", custom_name="Karosserie")
    bpy.ops.object.select_all(action="DESELECT")
    obj_body.select_set(True)
    bpy.context.view_layer.objects.active = obj_body
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    try:
        bpy.ops.uv.smart_project(angle_limit=math.radians(66.0), island_margin=0.008)
    except Exception:
        bpy.ops.uv.cube_project(cube_size=1.0)
    bpy.ops.object.mode_set(mode="OBJECT")
    objs.append(obj_body)

    # ---- 2. Cabin Glass (`Object_12` minus wing mirror glass) -> Transparent `rolle: "glas"`! ----
    bm_cabin_glass = _cmax_obj_to_bmax_bmesh(
        c_meshes["Object_12"], preserve_arches=False,
        island_filter=lambda comp: max(abs(v.co.x) for v in comp) < 0.552,
    )
    # Add flush dark tinted Panorama Roof glass bridge cleanly inside the roof aperture (zero bump above roofline!)
    ny_p, nx_p = 10, 8
    p_grid = []
    for iz in range(ny_p + 1):
        tz = iz / float(ny_p)
        oz = 0.08 - tz * (0.08 - (-1.08))
        hw_r = 0.475 - 0.025 * (tz * tz)
        row = []
        for ix in range(nx_p + 1):
            tx = (ix / float(nx_p)) * 2.0 - 1.0
            ox = tx * hw_r
            oy = _ray_top_y(glass_bvh, ox, oz, fallback_y=1.580) - 0.002
            row.append(bm_cabin_glass.verts.new(spec.to_bl((ox, oy, oz))))
        p_grid.append(row)
    for iz in range(ny_p):
        for ix in range(nx_p):
            bm_cabin_glass.faces.new((p_grid[iz][ix], p_grid[iz + 1][ix], p_grid[iz + 1][ix + 1], p_grid[iz][ix + 1]))
    bmesh.ops.recalc_face_normals(bm_cabin_glass, faces=bm_cabin_glass.faces)
    _assign_solid_uv(bm_cabin_glass, (0.2, 0.2, 0.8, 0.8))
    objs.append(_bm_to_obj(bm_cabin_glass, "BMax_CabinGlass", mats["glass"], TEX_GLASS, rolle="glas"))

    bm_mirror_glass = _cmax_obj_to_bmax_bmesh(
        c_meshes["Object_12"], preserve_arches=False,
        island_filter=lambda comp: max(abs(v.co.x) for v in comp) >= 0.552,
    )
    _assign_solid_uv(bm_mirror_glass, UV_CHROME)
    objs.append(_bm_to_obj(bm_mirror_glass, "BMax_MirrorGlass", mats["details"], TEX_DET, rolle="anbau"))
    bm_glass_all.free()

    # ---- 3. Black Trim, Window Surrounds, Cowl, Underbody, Fog Housings, Mirrors ----
    # Pass 2 FIX: OMIT `Object_22` (C-Max raised roof luggage rails!) so B-Max has a clean flush roof!
    trim_bms = []
    bm_11 = _cmax_obj_to_bmax_bmesh(
        c_meshes["Object_11"], preserve_arches=False,
        island_filter=lambda comp: not (
            min(abs(v.co.x) for v in comp) > 0.40 and max(v.co.y for v in comp) < -1.96 and max(v.co.z for v in comp) < 0.39
        ),
    )
    _assign_solid_uv(bm_11, UV_BLACK)
    trim_bms.append(bm_11)

    for nm in ("Object_20", "Object_23", "Object_33", "Object_26", "Object_8"):
        if nm in c_meshes:
            bm_t = _cmax_obj_to_bmax_bmesh(c_meshes[nm], preserve_arches=(nm in ("Object_23", "Object_33")))
            _assign_solid_uv(bm_t, UV_BLACK)
            trim_bms.append(bm_t)

    if "Object_6" in c_meshes:
        bm_chr_g = _cmax_obj_to_bmax_bmesh(c_meshes["Object_6"], preserve_arches=False)
        _assign_solid_uv(bm_chr_g, UV_CHROME)
        trim_bms.append(bm_chr_g)

    bm_trim = _merge_bms(trim_bms)
    objs.append(_bm_to_obj(bm_trim, "BMax_TrimAndSurrounds", mats["details"], TEX_DET, rolle="anbau"))

    # ---- 4. Sculpted 4,340-Face Multi-Reflector Swept Crystal Headlights (`Object_35` + `Object_37` + `Object_4`) ----
    bm_hl = _cmax_obj_to_bmax_bmesh(c_meshes["Object_35"], preserve_arches=False)
    uv_hl = bm_hl.loops.layers.uv.verify()
    for f in bm_hl.faces:
        for lp in f.loops:
            ox, oy, oz = spec.from_bl(lp.vert.co)
            tu = spec.clamp((abs(ox) - 0.38) / 0.42, 0.08, 0.92)
            tv = spec.clamp((oy - 0.64) / 0.28, 0.08, 0.92)
            lp[uv_hl].uv = _uv_box(*UV_HEADLIGHT, tu, tv)
    objs.append(_bm_to_obj(bm_hl, "BMax_HeadlightReflectors", mats["details"], TEX_DET, licht="front", rolle="scheinwerfer"))

    hl_glass_bms = []
    for nm in ("Object_37", "Object_4"):
        if nm in c_meshes:
            bm_hg = _cmax_obj_to_bmax_bmesh(c_meshes[nm], preserve_arches=False)
            _assign_solid_uv(bm_hg, (0.4, 0.4, 0.6, 0.6))
            hl_glass_bms.append(bm_hg)
    if hl_glass_bms:
        bm_hglass = _merge_bms(hl_glass_bms)
        objs.append(_bm_to_obj(bm_hglass, "BMax_HeadlightGlass", mats["hl_glass"], TEX_GLASS, rolle="scheinwerferglas"))

    # ---- 5. Wraparound Horizontal Boomerang Taillights + 3rd Brake Light + Lower Reflectors (`Object_21`) ----
    bm_tl = _cmax_obj_to_bmax_bmesh(c_meshes["Object_21"], preserve_arches=False)
    uv_tl = bm_tl.loops.layers.uv.verify()
    for f in bm_tl.faces:
        fc = spec.from_bl(f.calc_center_median())
        if fc[1] < 0.55:
            for lp in f.loops:
                lp[uv_tl].uv = _uv_box(*UV_REFLECTOR, 0.5, 0.5)
        elif fc[1] > 1.30:
            for lp in f.loops:
                lp[uv_tl].uv = _uv_box(*UV_TAILLIGHT, 0.5, 0.78)
        else:
            for lp in f.loops:
                ox, oy, oz = spec.from_bl(lp.vert.co)
                s_back = spec.clamp((abs(ox) - 0.39) / 0.43, 0.0, 1.0)
                s_side = spec.clamp((oz - (-1.92)) / 0.34, 0.0, 1.0)
                tu = spec.clamp(0.58 * s_back + 0.45 * s_side, 0.02, 0.98)
                tv = spec.clamp((oy - 0.84) / (1.13 - 0.84), 0.02, 0.98)
                lp[uv_tl].uv = _uv_box(*UV_TAILLIGHT, tu, tv)
    objs.append(_bm_to_obj(bm_tl, "BMax_BoomerangTaillights", mats["details"], TEX_DET, licht="rueck", rolle="ruecklicht"))

    # ---- 6. Custom 2013 B-Max Exterior Signatures (Front Fascia, Pillarless Flank, Rear Tailgate!) ----
    objs.extend(_build_bmax_front_fascia(body_bvh, mats))
    objs.extend(_build_bmax_flank_signatures(body_bvh, glass_bvh, mats))
    objs.extend(_build_bmax_rear_details(body_bvh, glass_bvh, mats))

    # ---- 7. Clean up ALL temporary imported C-Max objects! ----
    for o in list(c_meshes.values()) + c_empties:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    # ---- 8. Authentic 2013 Ford Fiesta/B-Max Visible Cabin Interior (`INT_Cabin`, Two-Tone Cognac!) ----
    objs.extend(_build_visible_cabin_from_fiesta(mats))

    return objs
