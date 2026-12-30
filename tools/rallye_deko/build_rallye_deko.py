#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Builds 6 film-reference AAA Blender 5.3 GLB landmarks for OmegaSim Infinite Rallye:
  1. alpenhaus.glb     - Alpine stone/timber chalet with balcony, shutters, pitched slate roof & chimney
  2. scheune.glb       - Weathered timber barn with sliding cross-braced doors, hayloft & log lean-to
  3. mittelmeer.glb    - Mediterranean plaster/stone village house with barrel tiles & Juliette balcony
  4. bruecke_holz.glb  - Timber & stone arch bridge parapet / king-post truss side module
  5. bogen_sektor.glb  - Full-span aluminum space-frame rally Sector / Time-Control gantry arch
  6. zelt_service.glb  - Rally team service paddock canopy with workbench, tool chest & spare wheels

Outputs compact PBR-textured GLBs into:
    C:\\Users\\roese\\Documents\\OmegaSim\\img\\deko\\rallye\\<id>.glb
And renders close-up EEVEE verification screenshots into an optional preview directory.

Run:
    "C:\\Program Files\\Blender Foundation\\Blender 5.3\\blender.exe" --background --python tools/rallye_deko/build_rallye_deko.py -- --preview-dir <dir>
"""
import math
import os
import sys
import tempfile

import bpy
import bmesh
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(REPO, "img", "deko", "rallye")
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import textures as texgen

# ---- Atlas UV helpers (2x2 atlas, with inner bleed padding) ----
T00 = (0, 0)
T10 = (1, 0)
T01 = (0, 1)
T11 = (1, 1)


def _clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def _make_pbr_material(name, tex_paths):
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

    # Albedo (sRGB)
    img_a = bpy.data.images.load(tex_paths["alb"])
    img_a.colorspace_settings.name = "sRGB"
    img_a.pack()
    n_alb = nt.nodes.new("ShaderNodeTexImage")
    n_alb.image = img_a
    nt.links.new(n_alb.outputs["Color"], bsdf.inputs["Base Color"])

    # Normal (Non-Color)
    img_n = bpy.data.images.load(tex_paths["nrm"])
    img_n.colorspace_settings.name = "Non-Color"
    img_n.pack()
    n_nrm = nt.nodes.new("ShaderNodeTexImage")
    n_nrm.image = img_n
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nmap.inputs["Strength"].default_value = 0.85
    nt.links.new(n_nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])

    # ORM (R=AO, G=Roughness, B=Metallic)
    img_o = bpy.data.images.load(tex_paths["orm"])
    img_o.colorspace_settings.name = "Non-Color"
    img_o.pack()
    n_orm = nt.nodes.new("ShaderNodeTexImage")
    n_orm.image = img_o
    sep = nt.nodes.new("ShaderNodeSeparateColor")
    nt.links.new(n_orm.outputs["Color"], sep.inputs["Color"])
    nt.links.new(sep.outputs["Green"], bsdf.inputs["Roughness"])
    nt.links.new(sep.outputs["Blue"], bsdf.inputs["Metallic"])

    # Emissive (optional)
    if tex_paths.get("emi"):
        img_e = bpy.data.images.load(tex_paths["emi"])
        img_e.colorspace_settings.name = "sRGB"
        img_e.pack()
        n_emi = nt.nodes.new("ShaderNodeTexImage")
        n_emi.image = img_e
        nt.links.new(n_emi.outputs["Color"], bsdf.inputs["Emission Color"])
        bsdf.inputs["Emission Strength"].default_value = 1.15

    return mat


class MeshKit:
    """High-craft beveled BMesh builder with Z-up Blender coordinates (glTF exporter converts to Y-up)."""

    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.uv = self.bm.loops.layers.uv.new("UVMap")

    def _apply_uv(self, faces, tile, u_scale=0.5, v_scale=0.5, sub_rect=None, full_fit=False):
        """Maps faces into a 2x2 atlas quadrant. Blender UV v=1 is top of image, v=0 is bottom!"""
        col, row = tile
        pad = 0.014
        u0 = col * 0.5 + pad
        u1 = (col + 1) * 0.5 - pad
        # row 0 is top half of image -> Blender V in [0.5, 1.0]; row 1 is bottom half -> V in [0.0, 0.5]
        v_top = (1.0 - row * 0.5) - pad
        v_bot = (0.5 - row * 0.5) + pad
        if sub_rect is not None:
            su0, sv0, su1, sv1 = sub_rect  # 0..1 within quadrant (sv0=top, sv1=bottom)
            du_q, dv_q = u1 - u0, v_top - v_bot
            nu0 = u0 + su0 * du_q
            nu1 = u0 + su1 * du_q
            nv_top = v_top - sv0 * dv_q
            nv_bot = v_top - sv1 * dv_q
            u0, u1, v_top, v_bot = nu0, nu1, nv_top, nv_bot
        du = u1 - u0
        dv = v_top - v_bot

        if full_fit and faces:
            xs = [v.co.x for f in faces for v in f.verts]
            ys = [v.co.y for f in faces for v in f.verts]
            zs = [v.co.z for f in faces for v in f.verts]
            xr, yr, zr = max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)
            x0, y0, z0 = min(xs), min(ys), min(zs)
            for f in faces:
                n = f.normal
                for lp in f.loops:
                    co = lp.vert.co
                    if abs(n.z) >= abs(n.x) and abs(n.z) >= abs(n.y):
                        lu = (co.x - x0) / max(1e-5, xr)
                        lv = (co.y - y0) / max(1e-5, yr)
                    elif abs(n.x) >= abs(n.y):
                        lu = (co.y - y0) / max(1e-5, yr)
                        lv = (co.z - z0) / max(1e-5, zr)
                    else:
                        lu = (co.x - x0) / max(1e-5, xr)
                        lv = (co.z - z0) / max(1e-5, zr)
                    lp[self.uv].uv = (u0 + max(0.0, min(1.0, lu)) * du, v_bot + max(0.0, min(1.0, lv)) * dv)
            return

        for f in faces:
            n = f.normal
            ax, ay, az = abs(n.x), abs(n.y), abs(n.z)
            for lp in f.loops:
                co = lp.vert.co
                if az >= ax and az >= ay:
                    su, sv = co.x * u_scale, co.y * v_scale
                elif ax >= ay:
                    su, sv = co.y * u_scale, co.z * v_scale
                else:
                    su, sv = co.x * u_scale, co.z * v_scale
                # Triangle-wave / sawtooth wrap strictly inside quadrant
                fu = su - math.floor(su)
                fv = sv - math.floor(sv)
                lp[self.uv].uv = (u0 + fu * du, v_bot + fv * dv)

    def add_box(self, center, size, tile, rot=(0.0, 0.0, 0.0), bevel=0.025, segs=1, u_scale=0.35, v_scale=0.35, sub_rect=None, full_fit=False):
        mat = (
            Matrix.Translation(Vector(center))
            @ Euler(rot, "XYZ").to_matrix().to_4x4()
            @ Matrix.Diagonal((size[0], size[1], size[2], 1.0))
        )
        before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        if bevel > 0.0:
            max_b = min(size[0], size[1], size[2]) * 0.22
            b_eff = min(bevel, max_b)
            if b_eff > 1e-4:
                edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
                bmesh.ops.bevel(self.bm, geom=edges, offset=b_eff, offset_type="OFFSET", segments=segs, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        new_f = [f for f in self.bm.faces if f not in before]
        self._apply_uv(new_f, tile, u_scale=u_scale, v_scale=v_scale, sub_rect=sub_rect, full_fit=full_fit)
        return new_f

    def add_cylinder(self, center, radius, depth, tile, segs=24, rot=(0.0, 0.0, 0.0), bevel=0.012, u_scale=0.6, v_scale=0.6, sub_rect=None, r_top=None):
        mat = Matrix.Translation(Vector(center)) @ Euler(rot, "XYZ").to_matrix().to_4x4()
        before = set(self.bm.faces)
        res = bmesh.ops.create_cone(
            self.bm,
            cap_ends=True,
            cap_tris=False,
            segments=segs,
            radius1=radius,
            radius2=radius if r_top is None else r_top,
            depth=depth,
            matrix=mat,
        )
        vset = set(res["verts"])
        if bevel > 0.0:
            cap_edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset and len(e.link_faces) == 2 and abs(e.link_faces[0].normal.dot(e.link_faces[1].normal)) < 0.3]
            if cap_edges:
                bmesh.ops.bevel(self.bm, geom=cap_edges, offset=min(bevel, radius * 0.25, depth * 0.25), offset_type="OFFSET", segments=1, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        new_f = [f for f in self.bm.faces if f not in before]
        self._apply_uv(new_f, tile, u_scale=u_scale, v_scale=v_scale, sub_rect=sub_rect)
        return new_f

    def add_gable_prism(self, center_xy, z_base, width_x, depth_y, peak_h, tile, u_scale=0.35, v_scale=0.35):
        """Triangular gable end fill along Y (ridge runs along Y)."""
        cx, cy = center_xy
        hw, hd = width_x * 0.5, depth_y * 0.5
        before = set(self.bm.faces)
        v = [
            self.bm.verts.new((cx - hw, cy - hd, z_base)),
            self.bm.verts.new((cx + hw, cy - hd, z_base)),
            self.bm.verts.new((cx, cy - hd, z_base + peak_h)),
            self.bm.verts.new((cx - hw, cy + hd, z_base)),
            self.bm.verts.new((cx + hw, cy + hd, z_base)),
            self.bm.verts.new((cx, cy + hd, z_base + peak_h)),
        ]
        self.bm.faces.new((v[0], v[1], v[2]))
        self.bm.faces.new((v[5], v[4], v[3]))
        self.bm.faces.new((v[0], v[3], v[4], v[1]))
        self.bm.faces.new((v[1], v[4], v[5], v[2]))
        self.bm.faces.new((v[2], v[5], v[3], v[0]))
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        new_f = [f for f in self.bm.faces if f not in before]
        self._apply_uv(new_f, tile, u_scale=u_scale, v_scale=v_scale)
        return new_f

    def add_beam(self, p0, p1, thickness, tile, bevel=0.012, u_scale=0.5, v_scale=0.5, sub_rect=None):
        """Beveled structural beam connecting 3D points p0 -> p1."""
        a, b = Vector(p0), Vector(p1)
        d = b - a
        L = d.length
        if L < 1e-4:
            return []
        mid = (a + b) * 0.5
        quat = d.normalized().to_track_quat("Z", "Y")
        mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4() @ Matrix.Diagonal((thickness, thickness, L, 1.0))
        before = set(self.bm.faces)
        res = bmesh.ops.create_cube(self.bm, size=1.0, matrix=mat)
        vset = set(res["verts"])
        if bevel > 0:
            edges = [e for e in self.bm.edges if e.verts[0] in vset and e.verts[1] in vset]
            bmesh.ops.bevel(self.bm, geom=edges, offset=min(bevel, thickness * 0.22), offset_type="OFFSET", segments=1, affect="EDGES", clamp_overlap=True)
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        new_f = [f for f in self.bm.faces if f not in before]
        self._apply_uv(new_f, tile, u_scale=u_scale, v_scale=v_scale, sub_rect=sub_rect)
        return new_f

    def add_tube(self, p0, p1, radius, tile, segs=12, u_scale=0.6, v_scale=0.6, sub_rect=None):
        """Round structural truss tube connecting p0 -> p1."""
        a, b = Vector(p0), Vector(p1)
        d = b - a
        L = d.length
        if L < 1e-4:
            return []
        mid = (a + b) * 0.5
        quat = d.normalized().to_track_quat("Z", "Y")
        mat = Matrix.Translation(mid) @ quat.to_matrix().to_4x4()
        before = set(self.bm.faces)
        bmesh.ops.create_cone(self.bm, cap_ends=True, cap_tris=False, segments=segs, radius1=radius, radius2=radius, depth=L, matrix=mat)
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        new_f = [f for f in self.bm.faces if f not in before]
        self._apply_uv(new_f, tile, u_scale=u_scale, v_scale=v_scale, sub_rect=sub_rect)
        return new_f

    def finish(self, mat, kollision):
        bmesh.ops.triangulate(self.bm, faces=list(self.bm.faces))
        bmesh.ops.recalc_face_normals(self.bm, faces=list(self.bm.faces))
        mesh = bpy.data.meshes.new(self.name + "_Mesh")
        self.bm.to_mesh(mesh)
        self.bm.free()
        # Smooth shading for curved faces (auto-split sharp edges via EdgeSplit modifier so hard architectural edges stay crisp!)
        for poly in mesh.polygons:
            poly.use_smooth = True
        mesh.materials.append(mat)
        obj = bpy.data.objects.new(self.name, mesh)
        bpy.context.collection.objects.link(obj)
        mod = obj.modifiers.new("SharpEdges", "EDGE_SPLIT")
        mod.split_angle = math.radians(62.0)
        mod.use_edge_angle = True
        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)
        bpy.ops.object.modifier_apply(modifier="SharpEdges")
        obj["einheit"] = "m"
        obj["kollision"] = kollision
        return obj


# =====================================================================
# 1. ALPENHAUS (Alpine Stone & Timber Chalet)
# =====================================================================
def build_alpenhaus(mat):
    k = MeshKit("alpenhaus")
    W, D = 6.8, 5.4
    # Stone plinth + ground floor
    k.add_box((0, 0, 0.22), (W + 0.28, D + 0.28, 0.44), T00, bevel=0.04, u_scale=0.4)
    k.add_box((0, 0, 1.48), (W, D, 2.15), T00, bevel=0.03, u_scale=0.42)
    # Corner stone quoins (architectural layering, clean crisp edges)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for iz in range(5):
                ql = 0.56 if iz % 2 == 0 else 0.36
                qw = 0.36 if iz % 2 == 0 else 0.56
                k.add_box((sx * (W * 0.5 - ql * 0.5 + 0.04), sy * (D * 0.5 - qw * 0.5 + 0.04), 0.64 + iz * 0.38), (ql, qw, 0.32), T00, bevel=0.0)

    # Upper overhanging timber floor + corbel brackets
    W2, D2 = W + 0.36, D + 0.36
    k.add_box((0, 0, 2.66), (W2 + 0.12, D2 + 0.12, 0.22), T10, bevel=0.02)
    k.add_box((0, 0, 3.68), (W2, D2, 1.88), T10, bevel=0.03, u_scale=0.38)
    k.add_gable_prism((0, 0), 4.62, W2, D2, 2.25, T10, u_scale=0.38)
    # Support corbels under upper overhang
    for x in (-2.9, -1.5, 0.0, 1.5, 2.9):
        for sy in (-1, 1):
            k.add_box((x, sy * (D * 0.5 + 0.08), 2.48), (0.20, 0.36, 0.28), T10, bevel=0.0)

    # Cantilevered front timber balcony (facing -Y)
    by = -(D2 * 0.5 + 0.62)
    k.add_box((0, by, 2.64), (W2 + 0.20, 1.24, 0.16), T10, bevel=0.02)
    for x in (-3.2, -1.6, 0.0, 1.6, 3.2):
        k.add_beam((x, -D * 0.5, 1.98), (x, by - 0.45, 2.60), 0.16, T10, bevel=0.0)
    # Balcony posts, handrail & vertical carved balusters
    for x in (-3.55, -1.78, 0.0, 1.78, 3.55):
        k.add_box((x, by - 0.54, 3.16), (0.13, 0.13, 0.96), T10, bevel=0.0)
    k.add_box((0, by - 0.54, 3.64), (W2 + 0.14, 0.15, 0.10), T10, bevel=0.015)
    k.add_box((0, by - 0.54, 2.80), (W2 + 0.10, 0.09, 0.08), T10, bevel=0.0)
    for i in range(15):
        bx = -3.30 + i * (6.60 / 14.0)
        k.add_box((bx, by - 0.54, 3.22), (0.09, 0.045, 0.78), T10, bevel=0.0)
    for sx in (-1, 1):
        k.add_box((sx * (W2 * 0.5 + 0.04), by + 0.04, 3.64), (0.14, 1.18, 0.10), T10, bevel=0.015)
        for iy in range(4):
            k.add_box((sx * (W2 * 0.5 + 0.04), by - 0.40 + iy * 0.28, 3.22), (0.045, 0.09, 0.78), T10, bevel=0.0)

    # Recessed front oak door + stone doorstep + stone surround (4-piece frame around exposed door!)
    k.add_box((-1.55, -(D * 0.5 + 0.24), 0.12), (1.38, 0.54, 0.24), T00, bevel=0.02)
    k.add_box((-1.55 - 0.56, -(D * 0.5 + 0.06), 1.24), (0.16, 0.18, 2.12), T00, bevel=0.015)
    k.add_box((-1.55 + 0.56, -(D * 0.5 + 0.06), 1.24), (0.16, 0.18, 2.12), T00, bevel=0.015)
    k.add_box((-1.55, -(D * 0.5 + 0.07), 2.28), (1.32, 0.20, 0.20), T00, bevel=0.015)
    k.add_box((-1.55, -(D * 0.5 + 0.04), 1.22), (0.98, 0.08, 1.94), T10, bevel=0.015)

    # Windows with 4-piece recessed surround framing the EXPOSED glowing glass pane + louvered shutters!
    def add_window(cx, cy, cz, yaw, w=0.96, h=1.08, shutters=True):
        mat_r = Euler((0, 0, yaw), "XYZ").to_matrix()
        fwd = mat_r @ Vector((0, -1, 0))
        right = mat_r @ Vector((1, 0, 0))
        # Exposed recessed glass pane (front face at fwd * 0.09)
        k.add_box(Vector((cx, cy, cz)) + fwd * 0.06, (w, 0.06, h), T11, rot=(0, 0, yaw), bevel=0.0, sub_rect=(0.02, 0.02, 0.48, 0.98), full_fit=True)
        # 4 separate perimeter frame jambs + head + projecting stone sill
        for side in (-1, 1):
            k.add_box(Vector((cx, cy, cz)) + right * (side * (w * 0.5 + 0.05)) + fwd * 0.07, (0.10, 0.14, h + 0.14), T10, rot=(0, 0, yaw), bevel=0.0)
        k.add_box(Vector((cx, cy, cz + h * 0.5 + 0.05)) + fwd * 0.08, (w + 0.22, 0.16, 0.11), T10, rot=(0, 0, yaw), bevel=0.0)
        k.add_box(Vector((cx, cy, cz - h * 0.5 - 0.06)) + fwd * 0.11, (w + 0.28, 0.22, 0.09), T00, rot=(0, 0, yaw), bevel=0.01)
        if shutters:
            for side in (-1, 1):
                sp = Vector((cx, cy, cz)) + right * (side * (w * 0.5 + 0.28)) + fwd * 0.13
                k.add_box(sp, (0.40, 0.045, h + 0.02), T11, rot=(0, 0, yaw + side * 0.18), bevel=0.0, sub_rect=(0.52, 0.02, 0.98, 0.98), full_fit=True)

    # Front (-Y)
    add_window(1.35, -D * 0.5, 1.48, 0.0)
    add_window(-1.65, -D2 * 0.5, 3.74, 0.0)
    add_window(1.65, -D2 * 0.5, 3.74, 0.0)
    add_window(0.0, -D2 * 0.5, 5.45, 0.0, w=0.84, h=0.86, shutters=True)
    # Back (+Y)
    add_window(-1.55, D * 0.5, 1.48, math.pi)
    add_window(1.55, D * 0.5, 1.48, math.pi)
    add_window(0.0, D2 * 0.5, 3.74, math.pi)
    # Sides (-X and +X)
    add_window(-W * 0.5, 0.0, 1.48, -math.pi * 0.5)
    add_window(-W2 * 0.5, -1.1, 3.74, -math.pi * 0.5)
    add_window(-W2 * 0.5, 1.1, 3.74, -math.pi * 0.5)
    add_window(W * 0.5, 0.0, 1.48, math.pi * 0.5)
    add_window(W2 * 0.5, -1.1, 3.74, math.pi * 0.5)
    add_window(W2 * 0.5, 1.1, 3.74, math.pi * 0.5)

    # Steep pitched alpine slate roof with wide overhanging eaves & exposed purlins
    pitch = math.atan2(2.25, W2 * 0.5)
    slope_len = math.hypot(W2 * 0.5, 2.25) + 1.05
    roof_depth = D2 + 1.95
    for sg in (-1, 1):
        cx = sg * (slope_len * 0.5 * math.cos(pitch) - 0.06)
        cz = 4.62 + 2.25 + 0.14 - slope_len * 0.5 * math.sin(pitch)
        k.add_box((cx, 0, cz), (slope_len, roof_depth, 0.22), T01, rot=(0, sg * pitch, 0), bevel=0.03, u_scale=0.45, v_scale=0.45)
        # Bargeboard timber trim along front & back eaves
        for fy in (-1, 1):
            k.add_box((cx, fy * (roof_depth * 0.5 - 0.06), cz - 0.12), (slope_len + 0.05, 0.10, 0.22), T10, rot=(0, sg * pitch, 0), bevel=0.015)
    # Ridge cap & projecting purlins
    k.add_box((0, 0, 7.02), (0.34, roof_depth + 0.08, 0.20), T01, bevel=0.03)
    for px, pz in ((0.0, 6.72), (-1.95, 5.52), (1.95, 5.52), (-3.55, 4.55), (3.55, 4.55)):
        k.add_box((px, 0, pz), (0.20, roof_depth + 0.16, 0.22), T10, bevel=0.02)

    # Stone chimney + overhanging rain cap
    k.add_box((1.45, 0.95, 6.55), (0.76, 0.76, 2.15), T00, bevel=0.025, u_scale=0.65, v_scale=0.65)
    k.add_box((1.45, 0.95, 7.68), (0.94, 0.94, 0.14), T01, bevel=0.02)

    # Stacked firewood pile along +X stone base (12-seg compact logs)
    for row in range(3):
        for il in range(5):
            k.add_cylinder((W * 0.5 + 0.34, -0.90 + il * 0.26 + (row % 2) * 0.12, 0.22 + row * 0.21), 0.11, 0.62, T10, segs=10, rot=(0, math.pi * 0.5, 0), bevel=0.0)

    return k.finish(mat, [{"x": 0.0, "z": 0.0, "y0": 0.0, "sx": 7.6, "sy": 7.2, "sz": 7.2}])


# =====================================================================
# 2. SCHEUNE (Weathered Timber Barn)
# =====================================================================
def build_scheune(mat):
    k = MeshKit("scheune")
    W, D, H = 8.0, 5.8, 3.65
    STONE_SUB = (0.02, 0.02, 0.98, 0.46)
    TIMB_SUB = (0.02, 0.54, 0.98, 0.98)
    DOOR_SUB = (0.02, 0.02, 0.47, 0.98)
    DARK_SUB = (0.55, 0.05, 0.95, 0.95)
    # Stone foundation skirt
    k.add_box((0, 0, 0.32), (W + 0.24, D + 0.24, 0.64), T10, bevel=0.035, u_scale=0.45, sub_rect=STONE_SUB)
    # Main weathered vertical plank body + gable ends (sharp vertical planks!)
    k.add_box((0, 0, 0.64 + H * 0.5), (W, D, H), T00, bevel=0.025, u_scale=0.42, v_scale=0.42)
    k.add_gable_prism((0, 0), 0.64 + H, W, D, 2.15, T00, u_scale=0.42, v_scale=0.42)

    # Exterior dark oak structural posts & horizontal timber girt band
    for sx in (-1, 1):
        for sy in (-1, 1):
            k.add_box((sx * (W * 0.5 + 0.03), sy * (D * 0.5 + 0.03), 0.64 + H * 0.5), (0.24, 0.24, H + 0.06), T10, bevel=0.015, sub_rect=TIMB_SUB)
    for x in (-1.9, 1.9):
        for sy in (-1, 1):
            k.add_box((x, sy * (D * 0.5 + 0.02), 0.64 + H * 0.5), (0.18, 0.14, H), T10, bevel=0.0, sub_rect=TIMB_SUB)
    k.add_box((0, 0, 0.64 + H - 0.12), (W + 0.18, D + 0.18, 0.20), T10, bevel=0.015, sub_rect=TIMB_SUB)

    # Recessed dark barn interior backing behind sliding doors
    k.add_box((0, -(D * 0.5 + 0.02), 1.80), (2.55, 0.06, 2.68), T11, bevel=0.0, sub_rect=DARK_SUB)
    # Large double sliding cross-braced red barn doors (front -Y)
    k.add_box((0, -(D * 0.5 + 0.09), 3.36), (5.2, 0.14, 0.12), T10, bevel=0.0, sub_rect=TIMB_SUB)
    for side in (-1, 1):
        dx = side * 1.18 + (0.28 if side == 1 else 0.0)
        k.add_box((dx, -(D * 0.5 + 0.08), 1.80), (1.42, 0.10, 2.75), T11, bevel=0.015, u_scale=0.5, sub_rect=DOOR_SUB)
        for bz in (3.10, 0.52, 1.80):
            k.add_box((dx, -(D * 0.5 + 0.14), bz), (1.44, 0.06, 0.15), T10, bevel=0.0, sub_rect=TIMB_SUB)
        k.add_beam((dx - 0.62, -(D * 0.5 + 0.15), 0.58), (dx + 0.62, -(D * 0.5 + 0.15), 3.04), 0.11, T10, bevel=0.0, sub_rect=TIMB_SUB)
        k.add_beam((dx + 0.62, -(D * 0.5 + 0.15), 0.58), (dx - 0.62, -(D * 0.5 + 0.15), 3.04), 0.11, T10, bevel=0.0, sub_rect=TIMB_SUB)

    # Upper hayloft dark opening + open shutter doors + projecting hoist beam + 24-seg pulley wheel
    k.add_box((0, -(D * 0.5 + 0.02), 4.78), (1.16, 0.06, 1.02), T11, bevel=0.0, sub_rect=DARK_SUB)
    for side in (-1, 1):
        k.add_box((side * 0.84, -(D * 0.5 + 0.09), 4.78), (0.62, 0.07, 1.05), T11, rot=(0, 0, side * 0.35), bevel=0.0, sub_rect=DOOR_SUB)
    k.add_box((0, -(D * 0.5 + 0.55), 5.88), (0.20, 1.35, 0.22), T10, bevel=0.015, sub_rect=TIMB_SUB)
    k.add_cylinder((0, -(D * 0.5 + 1.02), 5.56), 0.20, 0.09, T01, segs=24, rot=(0, math.pi * 0.5, 0), bevel=0.01)

    # Corrugated pitched roof with generous eaves & exposed rafter tails
    pitch = math.atan2(2.15, W * 0.5)
    slope_len = math.hypot(W * 0.5, 2.15) + 0.92
    r_depth = D + 1.45
    for sg in (-1, 1):
        cx = sg * (slope_len * 0.5 * math.cos(pitch) - 0.05)
        cz = 0.64 + H + 2.15 + 0.14 - slope_len * 0.5 * math.sin(pitch)
        k.add_box((cx, 0, cz), (slope_len, r_depth, 0.16), T01, rot=(0, sg * pitch, 0), bevel=0.02, u_scale=0.55, v_scale=0.55)
        for ir in range(7):
            ry = -D * 0.5 - 0.40 + ir * ((D + 0.80) / 6.0)
            k.add_box((sg * (W * 0.5 + 0.35), ry, 0.64 + H - 0.16), (0.85, 0.13, 0.16), T10, rot=(0, sg * pitch, 0), bevel=0.0, sub_rect=TIMB_SUB)
    k.add_box((0, 0, 0.64 + H + 2.30), (0.34, r_depth + 0.06, 0.18), T01, bevel=0.02)

    # Side covered log lean-to on +X wall
    lx = W * 0.5 + 0.85
    k.add_box((lx, 0, 2.38), (1.85, 3.8, 0.12), T01, rot=(0, 0.34, 0), bevel=0.015)
    for py in (-1.65, 1.65):
        k.add_box((W * 0.5 + 1.58, py, 1.04), (0.16, 0.16, 2.08), T10, bevel=0.0, sub_rect=TIMB_SUB)
    for row in range(4):
        for il in range(7):
            k.add_cylinder((W * 0.5 + 0.68, -1.25 + il * 0.40 + (row % 2) * 0.16, 0.22 + row * 0.26), 0.14, 1.15, T00, segs=10, rot=(0, math.pi * 0.5, 0), bevel=0.0)

    return k.finish(mat, [{"x": 0.4, "z": 0.0, "y0": 0.0, "sx": 9.8, "sy": 6.6, "sz": 6.4}])


# =====================================================================
# 3. MITTELMEER (Mediterranean Plaster & Terracotta Village House)
# =====================================================================
def build_mittelmeer(mat):
    k = MeshKit("mittelmeer")
    W, D, H = 6.4, 5.2, 5.65
    # Limestone plinth + ochre stucco body + mid-story stone belt cornice
    k.add_box((0, 0, 0.45), (W + 0.20, D + 0.20, 0.90), T10, bevel=0.035, u_scale=0.45)
    k.add_box((0, 0, 0.90 + (H - 0.90) * 0.5), (W, D, H - 0.90), T00, bevel=0.035, u_scale=0.35)
    k.add_box((0, 0, 2.98), (W + 0.22, D + 0.22, 0.18), T10, bevel=0.025)
    k.add_box((0, 0, H + 0.02), (W + 0.34, D + 0.34, 0.20), T10, bevel=0.03)
    k.add_gable_prism((0, 0), H + 0.08, W, D, 1.48, T00, u_scale=0.35)

    # Sandstone corner quoins (clean un-beveled accents to keep GLB compact!)
    for sx in (-1, 1):
        for sy in (-1, 1):
            for iz in range(8):
                ql = 0.50 if iz % 2 == 0 else 0.32
                qw = 0.32 if iz % 2 == 0 else 0.50
                k.add_box((sx * (W * 0.5 - ql * 0.5 + 0.035), sy * (D * 0.5 - qw * 0.5 + 0.035), 1.15 + iz * 0.55), (ql, qw, 0.44), T10, bevel=0.0)

    # Arched limestone doorway + stone steps (4-piece frame exposing paneled oak door!)
    k.add_box((-1.35, -(D * 0.5 + 0.32), 0.11), (1.52, 0.64, 0.22), T10, bevel=0.02)
    k.add_box((-1.35, -(D * 0.5 + 0.18), 0.28), (1.32, 0.36, 0.16), T10, bevel=0.015)
    k.add_box((-1.35 - 0.56, -(D * 0.5 + 0.06), 1.38), (0.16, 0.18, 2.24), T10, bevel=0.0)
    k.add_box((-1.35 + 0.56, -(D * 0.5 + 0.06), 1.38), (0.16, 0.18, 2.24), T10, bevel=0.0)
    k.add_box((-1.35, -(D * 0.5 + 0.07), 2.46), (1.32, 0.20, 0.20), T10, bevel=0.015)
    k.add_box((-1.35, -(D * 0.5 + 0.04), 1.35), (0.98, 0.08, 2.02), T01, bevel=0.015)

    # Juliette balcony on 2nd floor front (stone slab + wrought-iron railing)
    k.add_box((0.0, -(D * 0.5 + 0.36), 3.06), (2.25, 0.72, 0.18), T10, bevel=0.02)
    for cx in (-0.85, 0.0, 0.85):
        k.add_box((cx, -(D * 0.5 + 0.24), 2.86), (0.18, 0.46, 0.24), T10, bevel=0.0)
    k.add_box((0.0, -(D * 0.5 + 0.66), 4.02), (2.18, 0.06, 0.06), T11, bevel=0.0, sub_rect=(0.52, 0.02, 0.98, 0.98))
    k.add_box((0.0, -(D * 0.5 + 0.66), 3.22), (2.18, 0.05, 0.05), T11, bevel=0.0, sub_rect=(0.52, 0.02, 0.98, 0.98))
    for i in range(11):
        bx = -1.04 + i * (2.08 / 10.0)
        k.add_box((bx, -(D * 0.5 + 0.66), 3.62), (0.04, 0.04, 0.82), T11, bevel=0.0, sub_rect=(0.52, 0.02, 0.98, 0.98))

    # Recessed Mediterranean windows (4-piece stone surround exposing glowing glass pane + shutters!)
    def add_med_win(cx, cy, cz, yaw, w=0.92, h=1.24, angle=0.22):
        mr = Euler((0, 0, yaw), "XYZ").to_matrix()
        fwd = mr @ Vector((0, -1, 0))
        right = mr @ Vector((1, 0, 0))
        k.add_box(Vector((cx, cy, cz)) + fwd * 0.06, (w, 0.06, h), T11, rot=(0, 0, yaw), bevel=0.0, sub_rect=(0.02, 0.02, 0.48, 0.98), full_fit=True)
        for side in (-1, 1):
            k.add_box(Vector((cx, cy, cz)) + right * (side * (w * 0.5 + 0.05)) + fwd * 0.07, (0.10, 0.14, h + 0.14), T10, rot=(0, 0, yaw), bevel=0.0)
        k.add_box(Vector((cx, cy, cz + h * 0.5 + 0.06)) + fwd * 0.08, (w + 0.24, 0.16, 0.12), T10, rot=(0, 0, yaw), bevel=0.0)
        k.add_box(Vector((cx, cy, cz - h * 0.5 - 0.07)) + fwd * 0.11, (w + 0.28, 0.22, 0.10), T10, rot=(0, 0, yaw), bevel=0.01)
        for side in (-1, 1):
            sp = Vector((cx, cy, cz)) + right * (side * (w * 0.5 + 0.28)) + fwd * 0.13
            k.add_box(sp, (0.42, 0.045, h), T11, rot=(0, 0, yaw + side * angle), bevel=0.0, sub_rect=(0.52, 0.02, 0.98, 0.98), full_fit=True)

    add_med_win(1.35, -D * 0.5, 1.72, 0.0)
    add_med_win(0.0, -D * 0.5, 4.18, 0.0, w=1.18, h=1.82, angle=0.30)  # French doors to Juliette balcony
    add_med_win(-1.85, -D * 0.5, 4.30, 0.0, w=0.84, h=1.15)
    add_med_win(1.85, -D * 0.5, 4.30, 0.0, w=0.84, h=1.15)
    add_med_win(-1.45, D * 0.5, 4.30, math.pi)
    add_med_win(1.45, D * 0.5, 4.30, math.pi)
    add_med_win(-W * 0.5, 0.0, 4.30, -math.pi * 0.5)
    add_med_win(W * 0.5, 0.0, 4.30, math.pi * 0.5)

    # Shallow terracotta barrel-tile pitched roof + 3D barrel ridges
    pitch = math.atan2(1.48, W * 0.5)
    slope_len = math.hypot(W * 0.5, 1.48) + 0.72
    r_depth = D + 1.12
    for sg in (-1, 1):
        cx = sg * (slope_len * 0.5 * math.cos(pitch) - 0.04)
        cz = H + 0.08 + 1.48 + 0.12 - slope_len * 0.5 * math.sin(pitch)
        k.add_box((cx, 0, cz), (slope_len, r_depth, 0.16), T01, rot=(0, sg * pitch, 0), bevel=0.025, u_scale=0.55, v_scale=0.55)
        # Physical 3D curved barrel tile ridges along the roof slope (gives real scalloped silhouette!)
        for ir in range(11):
            ry = -r_depth * 0.46 + ir * (r_depth * 0.92 / 10.0)
            k.add_cylinder((cx, ry, cz + 0.08), 0.095, slope_len, T01, segs=8, rot=(0, math.pi * 0.5 + sg * pitch, 0), bevel=0.0)
    k.add_cylinder((0, 0, H + 1.72), 0.16, r_depth + 0.08, T01, segs=12, rot=(math.pi * 0.5, 0, 0), bevel=0.015)

    # Stucco chimney + terracotta twin chimney pots (24-seg cylinders)
    k.add_box((1.55, 1.15, H + 1.35), (0.72, 0.72, 1.75), T00, bevel=0.03)
    k.add_box((1.55, 1.15, H + 2.26), (0.86, 0.86, 0.12), T10, bevel=0.02)
    for ox in (-0.16, 0.16):
        k.add_cylinder((1.55 + ox, 1.15, H + 2.52), 0.11, 0.44, T01, segs=24, bevel=0.01, r_top=0.095)

    return k.finish(mat, [{"x": 0.0, "z": 0.0, "y0": 0.0, "sx": 7.0, "sy": 7.4, "sz": 6.0}])


# =====================================================================
# 4. BRUECKE_HOLZ (Timber & Stone Bridge Side Truss / Parapet Module)
# =====================================================================
def build_bruecke_holz(mat):
    """Single-side modular 12m bridge parapet + stone abutment piers (along Y axis; deck at Z=0)."""
    k = MeshKit("bruecke_holz")
    L = 12.0
    # Heavy stone abutment piers at both ends extending -4.2m down into ravine + stone coping caps at Z=+0.25
    for sy in (-1, 1):
        py = sy * (L * 0.5 - 0.65)
        k.add_box((0.0, py, -1.95), (1.18, 1.48, 4.35), T00, bevel=0.05, u_scale=0.45)
        k.add_box((0.0, py, 0.36), (1.32, 1.62, 0.24), T00, bevel=0.035, u_scale=0.45)
        # Decorative stone bollard cap + red/white end hazard reflector plate
        k.add_box((0.0, py, 0.92), (0.96, 1.16, 0.92), T00, bevel=0.04, u_scale=0.48)
        k.add_box((0.0, py, 1.44), (1.08, 1.28, 0.16), T00, bevel=0.03)
        k.add_box((0.0, py + sy * 0.60, 0.96), (0.38, 0.06, 0.54), T11, bevel=0.008, sub_rect=(0.54, 0.05, 0.96, 0.95), full_fit=True)

    # Under-deck stone arch haunches & heavy laminated timber stringer beam
    k.add_box((0.0, 0.0, -0.34), (0.62, L - 1.4, 0.58), T10, bevel=0.03, u_scale=0.35)
    # Chamfered wheel-guard curb beam at deck edge
    k.add_box((-0.18, 0.0, 0.14), (0.38, L - 1.5, 0.28), T01, bevel=0.03, u_scale=0.4)

    # King-Post / Howe Timber Truss Parapet (Z = 0.25 .. 1.48)
    k.add_box((0.0, 0.0, 1.42), (0.34, L - 1.3, 0.24), T10, bevel=0.03, u_scale=0.35)  # heavy top chord rail
    k.add_box((0.0, 0.0, 0.78), (0.20, L - 1.5, 0.16), T01, bevel=0.02, u_scale=0.35)  # mid guard rail
    post_ys = (-3.7, -1.85, 0.0, 1.85, 3.7)
    for py in post_ys:
        k.add_box((0.0, py, 0.84), (0.28, 0.28, 1.22), T10, bevel=0.025)
        # Forged steel bolted gusset brackets at top & bottom joints
        for gz in (0.32, 1.36):
            k.add_box((0.0, py, gz), (0.34, 0.36, 0.22), T11, bevel=0.012, sub_rect=(0.04, 0.04, 0.46, 0.96), full_fit=True)
    # Diagonal compression struts in truss bays
    for y0, y1 in ((-4.9, -3.7), (-3.7, -1.85), (-1.85, 0.0), (0.0, 1.85), (1.85, 3.7), (3.7, 4.9)):
        if y0 < 0:
            k.add_beam((0.0, y0, 0.28), (0.0, y1, 1.36), 0.19, T10, bevel=0.02)
        else:
            k.add_beam((0.0, y0, 1.36), (0.0, y1, 0.28), 0.19, T10, bevel=0.02)

    # Under-deck arched timber/stone knee braces reaching down to abutments
    for sy in (-1, 1):
        k.add_beam((0.0, sy * 4.75, -1.85), (0.0, sy * 2.1, -0.45), 0.34, T10, bevel=0.03)
        k.add_beam((0.0, sy * 4.75, -1.10), (0.0, sy * 3.1, -0.45), 0.28, T10, bevel=0.025)

    return k.finish(mat, [{"x": 0.0, "z": 0.0, "y0": 0.0, "sx": 1.1, "sy": 1.6, "sz": 12.0}])


# =====================================================================
# 5. BOGEN_SEKTOR (Rally Time-Control / Sector Timing Arch Gantry)
# =====================================================================
def build_bogen_sektor(mat):
    """Full-span 18.6m aluminum space-frame truss rally timing arch spanning X axis."""
    k = MeshKit("bogen_sektor")
    SPAN = 18.4
    HX = SPAN * 0.5
    H_CLEAR = 6.2
    H_TOP = 7.45

    # 1. Left & right concrete ballast blocks + aluminum lattice box-truss towers
    for sg in (-1, 1):
        tx = sg * HX
        # Beveled concrete base block
        k.add_box((tx, 0, 0.45), (1.45, 1.75, 0.90), T10, bevel=0.045, full_fit=True)
        # 4 vertical aluminum tubular chords per tower
        tw_x, tw_y = 0.34, 0.34
        for ox in (-tw_x, tw_x):
            for oy in (-tw_y, tw_y):
                k.add_tube((tx + ox, oy, 0.88), (tx + ox, oy, H_TOP + 0.15), 0.052, T00, segs=8)
        # Diagonal space-frame lacing up all 4 faces of each tower
        n_bays = 7
        z0, z1 = 0.95, H_TOP
        dz = (z1 - z0) / n_bays
        for b in range(n_bays):
            za, zb = z0 + b * dz, z0 + (b + 1) * dz
            flip = 1 if (b % 2 == 0) else -1
            for oy in (-tw_y, tw_y):
                k.add_tube((tx - tw_x, oy, za), (tx + tw_x, oy, za), 0.032, T00, segs=6)
                k.add_tube((tx - tw_x * flip, oy, za), (tx + tw_x * flip, oy, zb), 0.028, T00, segs=6)
            for ox in (-tw_x, tw_x):
                k.add_tube((tx + ox, -tw_y, za), (tx + ox, tw_y, za), 0.032, T00, segs=6)
                k.add_tube((tx + ox, -tw_y * flip, za), (tx + ox, tw_y * flip, zb), 0.028, T00, segs=6)

        # Tall motorsport feather flags mounted outside each tower
        fx = sg * (HX + 1.05)
        k.add_cylinder((fx, 0, 0.06), 0.36, 0.12, T10, segs=16, bevel=0.015)
        k.add_tube((fx, 0, 0.10), (fx, 0, 4.65), 0.035, T00, segs=8)
        k.add_box((fx + sg * 0.42, 0, 3.05), (0.76, 0.04, 2.75), T11, rot=(0, 0, sg * 0.08), bevel=0.0, sub_rect=(0.04, 0.54, 0.96, 0.96), full_fit=True)

    # 2. Full-span overhead space-frame truss bridge (X = -HX .. +HX, Z = H_CLEAR .. H_TOP)
    hy = 0.42
    for oy in (-hy, hy):
        for oz in (H_CLEAR, H_TOP):
            k.add_tube((-HX - 0.35, oy, oz), (HX + 0.35, oy, oz), 0.055, T00, segs=8)
    n_span = 14
    dx = (SPAN) / n_span
    for i in range(n_span):
        xa, xb = -HX + i * dx, -HX + (i + 1) * dx
        flip = 1 if (i % 2 == 0) else -1
        for oy in (-hy, hy):
            k.add_tube((xa, oy, H_CLEAR), (xa, oy, H_TOP), 0.032, T00, segs=6)
            k.add_tube((xa, oy, H_CLEAR if flip > 0 else H_TOP), (xb, oy, H_TOP if flip > 0 else H_CLEAR), 0.030, T00, segs=6)
        k.add_tube((xa, -hy, H_CLEAR), (xa, hy, H_CLEAR), 0.030, T00, segs=6)
        k.add_tube((xa, -hy, H_TOP), (xa, hy, H_TOP), 0.030, T00, segs=6)

    # 3. Sculpted beveled Rally Sector Timing Header Panels (front & back of truss)
    z_mid = (H_CLEAR + H_TOP) * 0.5
    for sy in (-1, 1):
        # Left & right graphics wings
        for sx in (-1, 1):
            k.add_box((sx * 4.85, sy * 0.52, z_mid), (6.4, 0.14, 1.38), T01, bevel=0.03, full_fit=True)
        # Central beveled LED Digital Timing Clock Box (emissive!)
        k.add_box((0.0, sy * 0.58, z_mid + 0.06), (3.15, 0.24, 1.54), T00, bevel=0.04)
        k.add_box((0.0, sy * 0.70, z_mid + 0.06), (2.78, 0.06, 1.18), T11, bevel=0.01, sub_rect=(0.03, 0.03, 0.97, 0.45), full_fit=True)

    # 4. 4 Overhead angled floodlight housings with emissive lenses
    for lx in (-5.6, -2.6, 2.6, 5.6):
        k.add_box((lx, -0.78, H_TOP + 0.18), (0.58, 0.34, 0.24), T00, rot=(0.45, 0, 0), bevel=0.025)
        k.add_box((lx, -0.84, H_TOP + 0.10), (0.48, 0.08, 0.16), T11, rot=(0.45, 0, 0), bevel=0.005, sub_rect=(0.10, 0.40, 0.90, 0.45), full_fit=True)

    # Collision ONLY on left & right towers so cars drive cleanly underneath!
    return k.finish(mat, [
        {"x": -HX, "z": 0.0, "y0": 0.0, "sx": 1.6, "sy": 7.5, "sz": 1.9},
        {"x": HX, "z": 0.0, "y0": 0.0, "sx": 1.6, "sy": 7.5, "sz": 1.9},
    ])


# =====================================================================
# 6. ZELT_SERVICE (Rally Team Service Canopy Tent + Workbench + Spare Wheels)
# =====================================================================
def build_zelt_service(mat):
    k = MeshKit("zelt_service")
    S = 4.2
    HS = S * 0.5
    H_EAVE = 2.42
    H_PEAK = 3.48

    # 1. Four beveled aluminum legs + cast-iron square foot weight plates (tucked neatly under canopy corner!)
    for sx in (-1, 1):
        for sy in (-1, 1):
            lx, ly = sx * HS, sy * HS
            k.add_box((lx, ly, 0.06), (0.38, 0.38, 0.12), T10, bevel=0.02, sub_rect=(0.05, 0.78, 0.95, 0.98))
            k.add_cylinder((lx, ly, (H_EAVE - 0.08) * 0.5 + 0.06), 0.046, H_EAVE - 0.12, T10, segs=8, bevel=0.0, sub_rect=(0.05, 0.05, 0.95, 0.70))

    # 2. Visible aluminum folding scissor-truss frame around upper eaves
    for side in range(4):
        if side == 0:
            p_a, p_b = (-HS, -HS), (HS, -HS)
        elif side == 1:
            p_a, p_b = (HS, -HS), (HS, HS)
        elif side == 2:
            p_a, p_b = (HS, HS), (-HS, HS)
        else:
            p_a, p_b = (-HS, HS), (-HS, -HS)
        for j in range(4):
            t0, t1 = j / 4.0, (j + 1) / 4.0
            x0, y0 = p_a[0] + (p_b[0] - p_a[0]) * t0, p_a[1] + (p_b[1] - p_a[1]) * t0
            x1, y1 = p_a[0] + (p_b[0] - p_a[0]) * t1, p_a[1] + (p_b[1] - p_a[1]) * t1
            k.add_tube((x0, y0, H_EAVE - 0.38), (x1, y1, H_EAVE - 0.04), 0.020, T10, segs=6, sub_rect=(0.05, 0.05, 0.95, 0.70))
            k.add_tube((x0, y0, H_EAVE - 0.04), (x1, y1, H_EAVE - 0.38), 0.020, T10, segs=6, sub_rect=(0.05, 0.05, 0.95, 0.70))

    # 3. Tensioned Catenary-Curved Peaked Pyramid Canopy Roof (subdivided mesh with natural fabric sag!)
    before = set(k.bm.faces)
    NR = 6
    rings = []
    for ir in range(NR + 1):
        f = ir / float(NR)  # 0 at eave -> 1 at peak
        r = HS + 0.08
        sc = 1.0 - f
        # Natural catenary dip between eaves and peak
        z = H_EAVE + (H_PEAK - H_EAVE) * (f ** 1.28)
        pts = []
        NS = 4
        for side in range(4):
            corners = [(-r, -r), (r, -r), (r, r), (-r, r)]
            c0, c1 = corners[side], corners[(side + 1) % 4]
            for s in range(NS):
                t = s / float(NS)
                px = (c0[0] + (c1[0] - c0[0]) * t) * sc
                py = (c0[1] + (c1[1] - c0[1]) * t) * sc
                # Slight mid-span droop on outer edges
                mid_sag = math.sin(t * math.pi) * (1.0 - f) * 0.06
                pts.append(k.bm.verts.new((px, py, z - mid_sag)))
        rings.append(pts)
    peak_v = k.bm.verts.new((0, 0, H_PEAK + 0.05))
    n_ring = len(rings[0])
    for ir in range(NR - 1):
        ra, rb = rings[ir], rings[ir + 1]
        for j in range(n_ring):
            jn = (j + 1) % n_ring
            k.bm.faces.new((ra[j], ra[jn], rb[jn], rb[j]))
    for j in range(n_ring):
        jn = (j + 1) % n_ring
        k.bm.faces.new((rings[NR - 1][j], rings[NR - 1][jn], peak_v))
    # Give canopy roof subtle double-sided thickness via solidify
    roof_f = [f for f in k.bm.faces if f not in before]
    bmesh.ops.solidify(k.bm, geom=roof_f, thickness=0.035)
    bmesh.ops.recalc_face_normals(k.bm, faces=list(k.bm.faces))
    all_roof = [f for f in k.bm.faces if f not in before]
    k._apply_uv(all_roof, T00, u_scale=0.25, v_scale=0.25, sub_rect=(0.04, 0.04, 0.96, 0.68))

    # Overhanging racing valance skirts on all 4 sides
    k.add_box((0, -(HS + 0.06), H_EAVE - 0.16), (S + 0.16, 0.04, 0.34), T00, bevel=0.008, sub_rect=(0.02, 0.68, 0.98, 0.98), full_fit=True)
    k.add_box((0, (HS + 0.06), H_EAVE - 0.16), (S + 0.16, 0.04, 0.34), T00, bevel=0.008, sub_rect=(0.02, 0.68, 0.98, 0.98), full_fit=True)
    k.add_box((-(HS + 0.06), 0, H_EAVE - 0.16), (0.04, S + 0.16, 0.34), T00, bevel=0.008, sub_rect=(0.02, 0.68, 0.98, 0.98), full_fit=True)
    k.add_box(((HS + 0.06), 0, H_EAVE - 0.16), (0.04, S + 0.16, 0.34), T00, bevel=0.008, sub_rect=(0.02, 0.68, 0.98, 0.98), full_fit=True)

    # Back & left team sponsor half-wall banners ("SERVICE")
    k.add_box((0, HS - 0.02, 0.62), (S - 0.12, 0.04, 1.12), T01, bevel=0.008, sub_rect=(0.02, 0.02, 0.98, 0.48), full_fit=True)
    k.add_box((-(HS - 0.02), 0, 0.62), (0.04, S - 0.12, 1.12), T01, bevel=0.008, sub_rect=(0.02, 0.02, 0.98, 0.48), full_fit=True)

    # 4. Paddock Service Equipment inside tent:
    # Folding aluminum mechanic workbench along back wall
    k.add_box((-0.55, 1.38, 0.86), (1.85, 0.68, 0.07), T10, bevel=0.015, sub_rect=(0.05, 0.05, 0.95, 0.70))
    for ox in (-0.82, 0.82):
        for oy in (-0.28, 0.28):
            k.add_tube((-0.55 + ox, 1.38 + oy, 0.0), (-0.55 + ox, 1.38 + oy, 0.85), 0.024, T10, segs=8)
    # Red rolling mechanic tool chest beside bench
    k.add_box((1.02, 1.34, 0.56), (0.86, 0.54, 0.96), T01, bevel=0.025, sub_rect=(0.02, 0.52, 0.98, 0.98), full_fit=True)
    k.add_box((1.02, 1.34, 1.08), (0.90, 0.58, 0.07), T10, bevel=0.015, sub_rect=(0.05, 0.78, 0.95, 0.98))
    # Stack of 3 spare 24-segment rally gravel tires with gold alloy centers!
    for it in range(3):
        tz = 0.13 + it * 0.25
        ox = 0.02 * (it % 2)
        k.add_cylinder((-1.32 + ox, -0.35, tz), 0.34, 0.23, T11, segs=24, bevel=0.045, sub_rect=(0.03, 0.03, 0.47, 0.97))
        k.add_cylinder((-1.32 + ox, -0.35, tz), 0.20, 0.245, T11, segs=24, bevel=0.018, sub_rect=(0.54, 0.05, 0.96, 0.95))

    return k.finish(mat, [{"x": 0.0, "z": 0.0, "y0": 0.0, "sx": 4.4, "sy": 3.5, "sz": 4.4}])


# =====================================================================
# EXPORT + STUDIO PREVIEW RENDERER
# =====================================================================
def _export_glb(obj, out_path):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format="GLB",
        use_selection=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials="EXPORT",
        export_image_format="JPEG",
        export_image_quality=82,
        export_extras=True,
        export_yup=True,
    )


def _render_preview(obj, png_path):
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = 900
    scene.render.resolution_y = 600
    scene.render.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"

    # Soft sky studio backdrop
    world = bpy.data.worlds.new("PreviewWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.48, 0.62, 0.78, 1.0)
        bg.inputs["Strength"].default_value = 0.75

    # Ground plane
    bpy.ops.mesh.primitive_plane_add(size=60.0, location=(0, 0, -0.005))
    ground = bpy.context.active_object
    gm = bpy.data.materials.new("GroundMat")
    gm.use_nodes = True
    gm.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.24, 0.27, 0.20, 1.0)
    gm.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.92
    ground.data.materials.append(gm)

    # Sun + soft fill light
    bpy.ops.object.light_add(type="SUN", location=(8, -10, 14))
    sun = bpy.context.active_object
    sun.data.energy = 3.6
    sun.rotation_euler = Euler((math.radians(48), math.radians(12), math.radians(32)), "XYZ")

    bpy.ops.object.light_add(type="AREA", location=(-10, -8, 6))
    fill = bpy.context.active_object
    fill.data.energy = 260.0
    fill.data.size = 6.0
    fill.rotation_euler = Euler((math.radians(65), 0, math.radians(-48)), "XYZ")

    # Auto-frame bounding box (for bridge module, only frame above-ground Z >= -1.2)
    bb = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    xs = [p.x for p in bb]
    ys = [p.y for p in bb]
    zs = [max(p.z, -1.2) for p in bb]
    center = Vector(((min(xs) + max(xs)) * 0.5, (min(ys) + max(ys)) * 0.5, (min(zs) + max(zs)) * 0.5))
    radius = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs)) * 0.65

    bpy.ops.object.camera_add()
    cam = bpy.context.active_object
    scene.camera = cam
    cam.data.lens = 42.0
    if obj.name == "bogen_sektor":
        eye = center + Vector((radius * 0.85, -radius * 1.95, radius * 0.35))
    elif obj.name == "bruecke_holz":
        eye = center + Vector((-radius * 1.55, -radius * 1.20, radius * 0.45))
    else:
        eye = center + Vector((radius * 1.85, -radius * 2.15, radius * 0.72))
    cam.location = eye
    direction = center - eye
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()

    os.makedirs(os.path.dirname(png_path), exist_ok=True)
    scene.render.filepath = png_path
    bpy.ops.render.render(write_still=True)


def main():
    preview_dir = None
    if "--" in sys.argv:
        args = sys.argv[sys.argv.index("--") + 1:]
        if "--preview-dir" in args:
            preview_dir = args[args.index("--preview-dir") + 1]

    with tempfile.TemporaryDirectory(prefix="rallye_tex_") as tex_tmp:
        tex_map = texgen.build_all_textures(tex_tmp)
        builders = [
            ("alpenhaus", build_alpenhaus),
            ("scheune", build_scheune),
            ("mittelmeer", build_mittelmeer),
            ("bruecke_holz", build_bruecke_holz),
            ("bogen_sektor", build_bogen_sektor),
            ("zelt_service", build_zelt_service),
        ]
        os.makedirs(OUT_DIR, exist_ok=True)
        for asset_id, fn in builders:
            _clear_scene()
            mat = _make_pbr_material(asset_id + "_PBR", tex_map[asset_id])
            obj = fn(mat)
            tris = len(obj.data.polygons)
            glb_path = os.path.join(OUT_DIR, asset_id + ".glb")
            _export_glb(obj, glb_path)
            sz_kb = os.path.getsize(glb_path) / 1024.0
            print(f"[OK] {asset_id}.glb -> {tris} tris, {sz_kb:.1f} KB")
            if preview_dir:
                _render_preview(obj, os.path.join(preview_dir, asset_id + ".png"))


if __name__ == "__main__":
    main()
