#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Blender 5.3 Cycles seamless PBR ground texture baker for Infinite Rallye.

Bakes 8 mathematically seamless 512x512 tileable PBR materials using 4D torus
procedural coordinates and 3x3 periodically wrapped 3D geometry:
  asphalt, schotter, erde, schnee, eis, matsch, wiese, fels

Outputs per material:
  - <raw_dir>/<name>_{albedo,ao,normal,rough,height}.png (intermediate bakes)
  - img/tex/rallye/<name>.webp    (RGBA: RGB = sRGB albedo+AO, A = roughness)
  - img/tex/rallye/<name>_n.webp  (RGBA: RGB = tangent normal OpenGL, A = height/AO)
  - <contact_sheet>               (4-column visual proof sheet if --sheet given)

Run via Blender:
  blender.exe --background --python tools/blender_rallye_tex.py -- \
    --raw-dir <dir> --out-dir img/tex/rallye --sheet <path.png> [--size 512] [--only a,b]
"""
import argparse
import math
import os
import random
import sys
import time

import bpy
import bmesh
import numpy as np
from mathutils import Euler, Matrix, Vector

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--raw-dir", default=os.path.join(HERE, "_rallye_raw"))
    ap.add_argument("--out-dir", default=os.path.join(REPO, "img", "tex", "rallye"))
    ap.add_argument("--sheet", default="")
    ap.add_argument("--size", type=int, default=512)
    ap.add_argument("--only", default="")
    ap.add_argument("--skip-pack", action="store_true")
    return ap.parse_args(argv)


# ---------------- Scene & Cycles Helpers ----------------

def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_cycles_bake(samples=24, prefer_gpu=True):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.samples = samples
    scene.cycles.use_adaptive_sampling = False
    scene.cycles.use_denoising = False
    scene.cycles.max_bounces = 2
    scene.cycles.diffuse_bounces = 1
    scene.cycles.glossy_bounces = 1
    scene.cycles.ao_bounces = 2
    scene.cycles.ao_bounces_render = 2
    scene.render.bake.use_clear = True
    scene.render.bake.margin = 0
    scene.render.bake.use_selected_to_active = True
    scene.render.bake.cage_extrusion = 0.25
    scene.render.bake.max_ray_distance = 0.45
    scene.view_settings.view_transform = "Standard"
    scene.view_settings.look = "None"
    scene.view_settings.exposure = 0.0
    scene.view_settings.gamma = 1.0
    scene.display_settings.display_device = "sRGB"

    dev_used = "CPU"
    if prefer_gpu:
        try:
            prefs = bpy.context.preferences.addons["cycles"].preferences
            prefs.refresh_devices()
            cuda_devs = [d for d in prefs.devices if d.type == "CUDA"]
            if cuda_devs:
                prefs.compute_device_type = "CUDA"
                for d in prefs.devices:
                    d.use = (d.type == "CUDA")
                scene.cycles.device = "GPU"
                dev_used = f"CUDA ({cuda_devs[0].name})"
        except Exception as exc:
            print("GPU setup fallback to CPU:", exc)
            scene.cycles.device = "CPU"
    else:
        scene.cycles.device = "CPU"
    return dev_used


def make_bake_target(size=512):
    bm = bmesh.new()
    v0 = bm.verts.new((0.0, 0.0, 0.0))
    v1 = bm.verts.new((1.0, 0.0, 0.0))
    v2 = bm.verts.new((1.0, 1.0, 0.0))
    v3 = bm.verts.new((0.0, 1.0, 0.0))
    f = bm.faces.new((v0, v1, v2, v3))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    uvs = [(0.0, 0.0), (1.0, 0.0), (1.0, 1.0), (0.0, 1.0)]
    for loop, uv in zip(f.loops, uvs):
        loop[uv_layer].uv = uv
    me = bpy.data.meshes.new("BakeTarget")
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new("BakeTarget", me)
    bpy.context.collection.objects.link(obj)
    mat = bpy.data.materials.new("BakeTargetMat")
    mat.use_nodes = True
    obj.data.materials.append(mat)
    return obj, mat


def make_img(name, size, is_data=False):
    if name in bpy.data.images:
        bpy.data.images.remove(bpy.data.images[name])
    img = bpy.data.images.new(name, width=size, height=size, alpha=False, float_buffer=False)
    img.colorspace_settings.name = "Non-Color" if is_data else "sRGB"
    return img


def attach_bake_node(mat, img):
    nt = mat.node_tree
    for n in list(nt.nodes):
        if n.type == "TEX_IMAGE" and n.name == "__BAKE_NODE__":
            nt.nodes.remove(n)
    node = nt.nodes.new("ShaderNodeTexImage")
    node.name = "__BAKE_NODE__"
    node.image = img
    for n in nt.nodes:
        n.select = False
    node.select = True
    nt.nodes.active = node
    return node


def periodic_fbm_2d(res, freqs_amps, seed=1):
    """Exact mathematically periodic 2D FBM via Fourier/upsampled periodic value noise."""
    rng = np.random.default_rng(seed)
    acc = np.zeros((res, res), dtype=np.float32)
    yy, xx = np.mgrid[0:res, 0:res].astype(np.float32) / float(res)
    for gh, amp in freqs_amps:
        grid = rng.random((gh, gh), dtype=np.float32)
        gy = yy * gh
        gx = xx * gh
        yi = np.floor(gy).astype(np.int32)
        xi = np.floor(gx).astype(np.int32)
        yf = gy - yi
        xf = gx - xi
        sy = yf * yf * yf * (yf * (yf * 6.0 - 15.0) + 10.0)
        sx = xf * xf * xf * (xf * (xf * 6.0 - 15.0) + 10.0)
        y0 = yi % gh
        y1 = (yi + 1) % gh
        x0 = xi % gh
        x1 = (xi + 1) % gh
        v00 = grid[np.ix_(y0[:, 0], x0[0, :])]
        v10 = grid[np.ix_(y0[:, 0], x1[0, :])]
        v01 = grid[np.ix_(y1[:, 0], x0[0, :])]
        v11 = grid[np.ix_(y1[:, 0], x1[0, :])]
        top = v00 + (v10 - v00) * sx
        bot = v01 + (v11 - v01) * sx
        acc += (top + (bot - top) * sy) * amp
    return acc


def build_periodic_bed(name, height_fn=None, res=96, span_min=-0.25, span_max=1.25, mat=None, smooth=True):
    """Builds a bed mesh covering [span_min, span_max]^2 with UV = world XY and exact 1.0 tiling."""
    bm = bmesh.new()
    # Grid covers [span_min, span_max] with cells exact divisors of 1.0 so period matches seamlessly
    span = span_max - span_min
    n = int(round(res * span))
    step = span / n
    # Precompute periodic height grid on [0, 1) of size res x res
    hgrid = None
    if height_fn is not None:
        hgrid = height_fn(res)
    verts = [[None] * (n + 1) for _ in range(n + 1)]
    for iy in range(n + 1):
        y = span_min + iy * step
        vy = int(round((y % 1.0) * res)) % res
        for ix in range(n + 1):
            x = span_min + ix * step
            vx = int(round((x % 1.0) * res)) % res
            z = float(hgrid[vy, vx]) if hgrid is not None else 0.0
            verts[iy][ix] = bm.verts.new((x, y, z))
    uv_layer = bm.loops.layers.uv.new("UVMap")
    for iy in range(n):
        for ix in range(n):
            v00 = verts[iy][ix]
            v10 = verts[iy][ix + 1]
            v11 = verts[iy + 1][ix + 1]
            v01 = verts[iy + 1][ix]
            f = bm.faces.new((v00, v10, v11, v01))
            f.smooth = smooth
            for loop in f.loops:
                loop[uv_layer].uv = (loop.vert.co.x, loop.vert.co.y)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    if mat is not None:
        obj.data.materials.append(mat)
    return obj


# ---------------- 4D Torus Mapping Shader Helper ----------------

def add_torus_4d_coords(nt, scale=1.0, use_object=True, uv_offset=(0.0, 0.0)):
    """Maps 2D tile coordinates (X, Y) in [0, 1) periodically onto a 4D torus (X, Y, Z, W).

    Returns (vec_socket_xy, vec_socket_zw) -> Actually Blender 4D Noise/Voronoi takes
    Vector (XYZ) + W scalar! We feed (cos(2pi u)*R, sin(2pi u)*R, cos(2pi v)*R) into Vector
    and sin(2pi v)*R into W. Guaranteed 100% mathematically seamless across [0, 1]^2!
    """
    nodes = nt.nodes
    links = nt.links
    tc = nodes.new("ShaderNodeTexCoord")
    src = tc.outputs["Object"] if use_object else tc.outputs["UV"]
    sep = nodes.new("ShaderNodeSeparateXYZ")
    links.new(src, sep.inputs["Vector"])

    R = scale / (2.0 * math.pi)
    tau = 2.0 * math.pi

    def periodic_pair(val_out, off):
        if off != 0.0:
            add_n = nodes.new("ShaderNodeMath")
            add_n.operation = "ADD"
            add_n.inputs[1].default_value = off
            links.new(val_out, add_n.inputs[0])
            val_out = add_n.outputs[0]
        mul = nodes.new("ShaderNodeMath")
        mul.operation = "MULTIPLY"
        mul.inputs[1].default_value = tau
        links.new(val_out, mul.inputs[0])
        c = nodes.new("ShaderNodeMath")
        c.operation = "COSINE"
        links.new(mul.outputs[0], c.inputs[0])
        s = nodes.new("ShaderNodeMath")
        s.operation = "SINE"
        links.new(mul.outputs[0], s.inputs[0])
        cm = nodes.new("ShaderNodeMath")
        cm.operation = "MULTIPLY"
        cm.inputs[1].default_value = R
        links.new(c.outputs[0], cm.inputs[0])
        sm = nodes.new("ShaderNodeMath")
        sm.operation = "MULTIPLY"
        sm.inputs[1].default_value = R
        links.new(s.outputs[0], sm.inputs[0])
        return cm.outputs[0], sm.outputs[0]

    cx, sx = periodic_pair(sep.outputs["X"], uv_offset[0])
    cy, sy = periodic_pair(sep.outputs["Y"], uv_offset[1])

    comb = nodes.new("ShaderNodeCombineXYZ")
    links.new(cx, comb.inputs["X"])
    links.new(sx, comb.inputs["Y"])
    links.new(cy, comb.inputs["Z"])
    return comb.outputs["Vector"], sy, sep.outputs["X"], sep.outputs["Y"]


def noise_4d(nt, vec, w, scale=4.0, detail=8.0, roughness=0.58, distortion=0.0, ntype="FBM"):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.noise_dimensions = "4D"
    n.noise_type = ntype
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    n.inputs["Roughness"].default_value = roughness
    n.inputs["Distortion"].default_value = distortion
    nt.links.new(vec, n.inputs["Vector"])
    nt.links.new(w, n.inputs["W"])
    return n


def voronoi_4d(nt, vec, w, scale=8.0, feature="F1", randomness=1.0):
    v = nt.nodes.new("ShaderNodeTexVoronoi")
    v.voronoi_dimensions = "4D"
    v.feature = feature
    v.inputs["Scale"].default_value = scale
    v.inputs["Randomness"].default_value = randomness
    nt.links.new(vec, v.inputs["Vector"])
    nt.links.new(w, v.inputs["W"])
    return v


def ramp(nt, fac, stops, interp="LINEAR"):
    r = nt.nodes.new("ShaderNodeValToRGB")
    r.color_ramp.interpolation = interp
    els = r.color_ramp.elements
    while len(els) > 2:
        els.remove(els[-1])
    els[0].position = stops[0][0]
    els[0].color = stops[0][1]
    els[1].position = stops[-1][0]
    els[1].color = stops[-1][1]
    for pos, col in stops[1:-1]:
        e = els.new(pos)
        e.color = col
    nt.links.new(fac, r.inputs["Fac"])
    return r


def map_range(nt, val, fmin, fmax, tmin, tmax, clamp=True):
    m = nt.nodes.new("ShaderNodeMapRange")
    m.clamp = clamp
    m.inputs["From Min"].default_value = fmin
    m.inputs["From Max"].default_value = fmax
    m.inputs["To Min"].default_value = tmin
    m.inputs["To Max"].default_value = tmax
    nt.links.new(val, m.inputs["Value"])
    return m


def mix_rgba(nt, fac, col_a, col_b, blend="MIX"):
    m = nt.nodes.new("ShaderNodeMix")
    m.data_type = "RGBA"
    m.blend_type = blend
    m.clamp_factor = True
    # Explicit indices for RGBA mode in Blender 4/5: 0=Factor, 6=A(RGBA), 7=B(RGBA), out 2=Result(RGBA)
    s_fac = m.inputs[0]
    s_a = m.inputs[6]
    s_b = m.inputs[7]
    if isinstance(fac, (int, float)):
        s_fac.default_value = float(fac)
    else:
        nt.links.new(fac, s_fac)
    if isinstance(col_a, tuple):
        s_a.default_value = col_a
    elif isinstance(col_a, (int, float)):
        s_a.default_value = (float(col_a), float(col_a), float(col_a), 1.0)
    else:
        nt.links.new(col_a, s_a)
    if isinstance(col_b, tuple):
        s_b.default_value = col_b
    elif isinstance(col_b, (int, float)):
        s_b.default_value = (float(col_b), float(col_b), float(col_b), 1.0)
    else:
        nt.links.new(col_b, s_b)
    return m.outputs[2]


def math_op(nt, op, a, b=None, clamp=False):
    m = nt.nodes.new("ShaderNodeMath")
    m.operation = op
    m.use_clamp = clamp
    if isinstance(a, (int, float)):
        m.inputs[0].default_value = a
    else:
        nt.links.new(a, m.inputs[0])
    if b is not None:
        if isinstance(b, (int, float)):
            m.inputs[1].default_value = b
        else:
            nt.links.new(b, m.inputs[1])
    return m


def new_pbr_mat(name):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    nt = mat.node_tree
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return mat, nt, bsdf


def srgb_to_lin(rgb):
    out = []
    for c in rgb:
        c = max(0.0, min(1.0, float(c)))
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (out[0], out[1], out[2], 1.0)


# ---------------- Periodic 3D Scatter Helpers ----------------

def periodic_offsets(x, y, pad=0.22):
    """Yields only the periodic copies within [-pad, 1+pad]^2."""
    xs = [0.0]
    ys = [0.0]
    if x < pad:
        xs.append(1.0)
    if x > 1.0 - pad:
        xs.append(-1.0)
    if y < pad:
        ys.append(1.0)
    if y > 1.0 - pad:
        ys.append(-1.0)
    for ox in xs:
        for oy in ys:
            yield x + ox, y + oy


def make_rock_mesh_variants(prefix, count, rng, flatten_z=0.52, sharpness=0.32, subdiv=2):
    """Creates several crisp angular crushed-stone / rock bmesh prototypes."""
    variants = []
    for vi in range(count):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
        # Random facet planes to give real crushed-stone flat faces
        planes = []
        for _ in range(7):
            pn = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-0.8, 1.0))).normalized()
            pd = rng.uniform(0.55, 0.90)
            planes.append((pn, pd))
        sx = rng.uniform(0.76, 1.28)
        sy = rng.uniform(0.76, 1.28)
        sz = flatten_z * rng.uniform(0.75, 1.25)
        for v in bm.verts:
            p = v.co.copy()
            for pn, pd in planes:
                d = p.dot(pn)
                if d > pd:
                    p -= pn * (d - pd) * (0.72 + sharpness * 0.6)
            jit = 1.0 + rng.uniform(-0.08, 0.08) * (1.0 + sharpness)
            v.co = Vector((p.x * sx * jit, p.y * sy * jit, p.z * sz * jit))
        for f in bm.faces:
            f.smooth = False  # crisp angular crushed facets!
        bm.verts.index_update()
        bm.verts.ensure_lookup_table()
        variants.append(bm)
    return variants


def stamp_bm(dst_bm, src_bm, matrix, color_idx_val, color_layer):
    vmap = {}
    for v in src_bm.verts:
        nv = dst_bm.verts.new(matrix @ v.co)
        vmap[v] = nv
    for f in src_bm.faces:
        nf = dst_bm.faces.new([vmap[v] for v in f.verts])
        nf.smooth = f.smooth
        for loop in nf.loops:
            loop[color_layer] = (color_idx_val, 0.0, 0.0, 1.0)


def finish_bm_obj(bm, name, mat):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def new_vertex_tone_mat(name, base_stops, rough_range=(0.72, 0.94), bump_strength=0.18, bump_scale=28.0, use_vcol=True):
    mat, nt, bsdf = new_pbr_mat(name)
    vec, w, _, _ = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n1 = noise_4d(nt, vec, w, scale=bump_scale, detail=7.0, roughness=0.65)
    n2 = noise_4d(nt, vec, w, scale=bump_scale * 2.8, detail=5.0, roughness=0.68)
    # Variation factor combining vertex color attribute (per-instance hue/value) + 4D noise
    if use_vcol:
        vc = nt.nodes.new("ShaderNodeAttribute")
        vc.attribute_name = "StoneTone"
        sep = nt.nodes.new("ShaderNodeSeparateColor")
        nt.links.new(vc.outputs["Color"], sep.inputs["Color"])
        fac = mix_rgba(nt, 0.25, sep.outputs["Red"], n1.outputs["Fac"])
        fac_out = nt.nodes.new("ShaderNodeRGBToBW")
        nt.links.new(fac, fac_out.inputs["Color"])
        col_r = ramp(nt, fac_out.outputs["Val"], base_stops)
    else:
        col_r = ramp(nt, n1.outputs["Fac"], base_stops)
    # Subtle micro-grain darkening
    grain = map_range(nt, n2.outputs["Fac"], 0.25, 0.75, 0.80, 1.14)
    col_mul = mix_rgba(nt, 1.0, col_r.outputs["Color"], grain.outputs["Result"], blend="MULTIPLY")
    nt.links.new(col_mul, bsdf.inputs["Base Color"])

    rm = map_range(nt, n1.outputs["Fac"], 0.2, 0.8, rough_range[0], rough_range[1])
    nt.links.new(rm.outputs["Result"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = bump_strength
    bump.inputs["Distance"].default_value = 0.008
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])
    return mat


def make_height_mat(z_min, z_max):
    """Shader emitting normalized world Z height into [0, 1]."""
    mat, nt, _ = new_pbr_mat("__HEIGHT_MAT__")
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    mr = map_range(nt, sep.outputs["Z"], z_min, z_max, 0.0, 1.0, clamp=True)
    nt.links.new(geo.outputs["Position"], sep.inputs["Vector"])
    nt.links.new(mr.outputs["Result"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_ao_mat(ao_dist=0.12):
    """Deterministic local-distance crevice AO emitted for Cycles EMIT bake."""
    mat, nt, _ = new_pbr_mat("__AO_MAT__")
    nt.nodes.clear()
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    emit = nt.nodes.new("ShaderNodeEmission")
    ao = nt.nodes.new("ShaderNodeAmbientOcclusion")
    ao.samples = 16
    ao.only_local = False
    ao.inputs["Distance"].default_value = ao_dist
    nt.links.new(ao.outputs["AO"], emit.inputs["Color"])
    nt.links.new(emit.outputs["Emission"], out.inputs["Surface"])
    return mat


def make_normal_plus_z_height(src_objs, target_obj, raw_dir, name, size, z_min, z_max, ao_dist=0.14):
    """Bakes all 5 raw PNG passes for the active material scene."""
    scene = bpy.context.scene
    t_mat = target_obj.data.materials[0]

    # Select src_objs + active target_obj
    bpy.ops.object.select_all(action="DESELECT")
    for o in src_objs:
        o.hide_render = False
        o.select_set(True)
    target_obj.select_set(True)
    bpy.context.view_layer.objects.active = target_obj

    def do_bake(pass_name, btype, is_data, samples, extra_fn=None):
        img = make_img(f"{name}_{pass_name}", size, is_data=is_data)
        attach_bake_node(t_mat, img)
        scene.cycles.samples = samples
        if extra_fn:
            extra_fn()
        bpy.ops.object.bake(type=btype)
        out_path = os.path.join(raw_dir, f"{name}_{pass_name}.png")
        img.filepath_raw = out_path
        img.file_format = "PNG"
        img.save()
        bpy.data.images.remove(img)
        return out_path

    def cfg_diffuse():
        scene.render.bake.use_pass_direct = False
        scene.render.bake.use_pass_indirect = False
        scene.render.bake.use_pass_color = True

    def cfg_normal():
        scene.render.bake.normal_space = "TANGENT"
        scene.render.bake.normal_r = "POS_X"
        scene.render.bake.normal_g = "POS_Y"
        scene.render.bake.normal_b = "POS_Z"

    p_alb = do_bake("albedo", "DIFFUSE", is_data=False, samples=12, extra_fn=cfg_diffuse)
    p_nrm = do_bake("normal", "NORMAL", is_data=True, samples=12, extra_fn=cfg_normal)
    p_rgh = do_bake("rough", "ROUGHNESS", is_data=True, samples=12)

    # Local-distance crevice AO pass via Emission shader (works cleanly in Blender 5.3)
    orig_mats = [o.data.materials[0] for o in src_objs]
    ao_mat = make_ao_mat(ao_dist)
    for o in src_objs:
        o.data.materials[0] = ao_mat
    p_ao = do_bake("ao", "EMIT", is_data=True, samples=16)

    # Height pass: swap materials temporarily to height emission shader
    h_mat = make_height_mat(z_min, z_max)
    for o in src_objs:
        o.data.materials[0] = h_mat
    p_hgt = do_bake("height", "EMIT", is_data=True, samples=8)
    for o, m in zip(src_objs, orig_mats):
        o.data.materials[0] = m
    return p_alb, p_nrm, p_rgh, p_ao, p_hgt


# ---------------- 8 AAA Rallye Material Builders ----------------

def build_asphalt():
    """Weathered mountain-pass rally tarmac: crisp mineral aggregate, fine tar cracks, oil/wear variation."""
    def hfn(res):
        n1 = periodic_fbm_2d(res, [(6, 0.45), (14, 0.30), (32, 0.15), (64, 0.10)], seed=101)
        return (n1 - 0.5) * 0.008

    mat, nt, bsdf = new_pbr_mat("AsphaltMat")
    vec, w, ux, uy = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    # Multi-scale aggregate grains
    v_fine = voronoi_4d(nt, vec, w, scale=46.0, feature="F1", randomness=0.95)
    v_med = voronoi_4d(nt, vec, w, scale=22.0, feature="F1", randomness=0.92)
    n_macro = noise_4d(nt, vec, w, scale=3.2, detail=6.0, roughness=0.58)
    n_micro = noise_4d(nt, vec, w, scale=65.0, detail=9.0, roughness=0.75)
    # Sealed tar cracks using warped 4D Voronoi Distance-To-Edge
    n_warp = noise_4d(nt, vec, w, scale=6.0, detail=5.0, roughness=0.60, distortion=0.55)
    mix_v = mix_rgba(nt, 0.14, vec, n_warp.outputs["Color"])
    v_crack = voronoi_4d(nt, mix_v, w, scale=3.4, feature="DISTANCE_TO_EDGE", randomness=0.88)
    crack_mask = map_range(nt, v_crack.outputs["Distance"], 0.0, 0.017, 1.0, 0.0, clamp=True)
    # Limit cracks to natural localized patches
    crack_gate = map_range(nt, n_macro.outputs["Fac"], 0.46, 0.62, 0.0, 1.0, clamp=True)
    crack_m = math_op(nt, "MULTIPLY", crack_mask.outputs["Result"], crack_gate.outputs["Result"], clamp=True)

    # Mineral aggregate albedo (cool charcoal bitumen + quartz/granite flecks)
    agg_fac = mix_rgba(nt, 0.45, v_fine.outputs["Color"], v_med.outputs["Color"])
    agg_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(agg_fac, agg_bw.inputs["Color"])
    # Occasional bright quartz speck
    speck = map_range(nt, v_fine.outputs["Distance"], 0.0, 0.34, 1.0, 0.0)
    base_ramp = ramp(nt, agg_bw.outputs["Val"], [
        (0.0, srgb_to_lin((0.14, 0.145, 0.155))),
        (0.45, srgb_to_lin((0.20, 0.205, 0.218))),
        (0.78, srgb_to_lin((0.26, 0.262, 0.270))),
        (0.95, srgb_to_lin((0.36, 0.355, 0.348))),
    ])
    # Macro bitumen patch variation (subtle weathered patches & faded dust)
    macro_mul = map_range(nt, n_macro.outputs["Fac"], 0.22, 0.78, 0.80, 1.18)
    col1 = mix_rgba(nt, 1.0, base_ramp.outputs["Color"], macro_mul.outputs["Result"], blend="MULTIPLY")
    # Tiny bright quartz mineral specks
    speck_q = map_range(nt, n_micro.outputs["Fac"], 0.68, 0.82, 0.0, 0.32)
    speck_m = math_op(nt, "MULTIPLY", speck.outputs["Result"], speck_q.outputs["Result"], clamp=True)
    col2 = mix_rgba(nt, speck_m.outputs["Value"], col1, srgb_to_lin((0.46, 0.45, 0.43)))
    # Tar seal cracks (dark glossy bitumen)
    col3 = mix_rgba(nt, crack_m.outputs["Value"], col2, srgb_to_lin((0.08, 0.085, 0.095)))
    nt.links.new(col3, bsdf.inputs["Base Color"])

    # Roughness: 0.48..0.82, smoother on worn patches & glossy tar seams
    r_base = map_range(nt, n_macro.outputs["Fac"], 0.2, 0.8, 0.50, 0.78)
    r_agg = map_range(nt, n_micro.outputs["Fac"], 0.2, 0.8, -0.07, 0.11)
    r_sum = math_op(nt, "ADD", r_base.outputs["Result"], r_agg.outputs["Result"], clamp=True)
    r_fin = mix_rgba(nt, crack_m.outputs["Value"], r_sum.outputs["Value"], (0.28, 0.28, 0.28, 1.0))
    r_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(r_fin, r_bw.inputs["Color"])
    nt.links.new(r_bw.outputs["Val"], bsdf.inputs["Roughness"])

    # Crisp stone-chip bump + crack trough
    b1 = math_op(nt, "MULTIPLY", v_fine.outputs["Distance"], -0.45)
    b2 = math_op(nt, "MULTIPLY", n_micro.outputs["Fac"], 0.60)
    bh1 = math_op(nt, "ADD", b1.outputs["Value"], b2.outputs["Value"])
    bh2 = math_op(nt, "MULTIPLY", crack_m.outputs["Value"], -0.65)
    bh = math_op(nt, "ADD", bh1.outputs["Value"], bh2.outputs["Value"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.72
    bump.inputs["Distance"].default_value = 0.015
    nt.links.new(bh.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("AsphaltBed", height_fn=hfn, res=64, span_min=-0.25, span_max=1.25, mat=mat)
    return [bed], -0.010, 0.012, 0.06


def build_schotter():
    """WRC loose crushed gravel: dense 3x3-wrapped angular stones on warm sandy-ochre bed."""
    rng = random.Random(2026)

    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.45), (5, 0.30), (12, 0.16), (24, 0.09)], seed=202)
        n2 = periodic_fbm_2d(res, [(10, 0.55), (28, 0.45)], seed=219)
        return (n1 - 0.5) * 0.022 + (n2 - 0.5) * 0.010

    # Warm compacted Nordic/Alpine sandy-gravel base bed
    bed_mat, nt, bsdf = new_pbr_mat("GravelBedMat")
    vec, w, _, _ = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n1 = noise_4d(nt, vec, w, scale=4.5, detail=7.0, roughness=0.66)
    n2 = noise_4d(nt, vec, w, scale=36.0, detail=9.0, roughness=0.72)
    v1 = voronoi_4d(nt, vec, w, scale=40.0, feature="F1", randomness=0.95)
    col_r = ramp(nt, n1.outputs["Fac"], [
        (0.0, srgb_to_lin((0.39, 0.34, 0.27))),
        (0.45, srgb_to_lin((0.49, 0.43, 0.34))),
        (0.85, srgb_to_lin((0.59, 0.52, 0.42))),
    ])
    grit = map_range(nt, v1.outputs["Distance"], 0.0, 0.85, 0.82, 1.16)
    col_m = mix_rgba(nt, 1.0, col_r.outputs["Color"], grit.outputs["Result"], blend="MULTIPLY")
    nt.links.new(col_m, bsdf.inputs["Base Color"])
    rm = map_range(nt, n2.outputs["Fac"], 0.2, 0.8, 0.78, 0.94)
    nt.links.new(rm.outputs["Result"], bsdf.inputs["Roughness"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.70
    bump.inputs["Distance"].default_value = 0.016
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("GravelBed", height_fn=hfn, res=64, span_min=-0.25, span_max=1.25, mat=bed_mat)

    # Dense real 3D angular crushed-stone pebbles (3 overlapping tiers)
    stone_mat = new_vertex_tone_mat("GravelStoneMat", [
        (0.0, srgb_to_lin((0.34, 0.31, 0.27))),   # dark grey basalt
        (0.28, srgb_to_lin((0.46, 0.40, 0.33))),  # warm taupe granite
        (0.55, srgb_to_lin((0.55, 0.49, 0.39))),  # ochre sandstone
        (0.80, srgb_to_lin((0.63, 0.58, 0.50))),  # pale limestone
        (1.0, srgb_to_lin((0.72, 0.68, 0.61))),   # quartz chip
    ], rough_range=(0.74, 0.94), bump_strength=0.28, bump_scale=28.0)

    variants = make_rock_mesh_variants("GravelPebble", 8, rng, flatten_z=0.48, sharpness=0.45, subdiv=2)
    bm = bmesh.new()
    color_layer = bm.loops.layers.color.new("StoneTone")

    tiers = [
        (210, 0.022, 0.038, 0.002),   # dense large crushed stones
        (460, 0.012, 0.023, 0.001),   # dense medium gravel
        (650, 0.006, 0.013, 0.000),   # fine sandy gravel chips
    ]
    for cnt, rmin, rmax, zoff in tiers:
        for _ in range(cnt):
            x = rng.random()
            y = rng.random()
            r = rng.uniform(rmin, rmax)
            rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)), "XYZ").to_matrix().to_4x4()
            sc = Matrix.Diagonal((r * rng.uniform(0.85, 1.35), r * rng.uniform(0.8, 1.25), r * rng.uniform(0.50, 0.85), 1.0))
            tone = rng.random()
            vb = rng.choice(variants)
            for px, py in periodic_offsets(x, y, pad=0.08):
                mat4 = Matrix.Translation((px, py, zoff)) @ rot @ sc
                stamp_bm(bm, vb, mat4, tone, color_layer)

    for vb in variants:
        vb.free()
    stones_obj = finish_bm_obj(bm, "GravelStones", stone_mat)
    return [bed, stones_obj], -0.022, 0.038, 0.06


def build_erde():
    """Packed & loose forest dirt/loam: organic soil mounds, varied clods, pebbles, pine needles."""
    rng = random.Random(3033)

    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.45), (5, 0.30), (12, 0.16), (28, 0.09)], seed=303)
        n2 = periodic_fbm_2d(res, [(14, 0.60), (32, 0.40)], seed=317)
        return (n1 - 0.5) * 0.030 + (n2 - 0.5) * 0.012

    bed_mat, nt, bsdf = new_pbr_mat("EarthBedMat")
    vec, w, _, _ = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n1 = noise_4d(nt, vec, w, scale=3.8, detail=8.0, roughness=0.68)
    n2 = noise_4d(nt, vec, w, scale=28.0, detail=9.0, roughness=0.72)
    damp = map_range(nt, n1.outputs["Fac"], 0.22, 0.70, 0.0, 1.0)
    col_r = ramp(nt, damp.outputs["Result"], [
        (0.0, srgb_to_lin((0.28, 0.195, 0.122))),   # damp dark clay pocket
        (0.42, srgb_to_lin((0.40, 0.275, 0.172))),  # rich forest loam
        (0.85, srgb_to_lin((0.52, 0.375, 0.240))),  # sunlit sandy clay
    ])
    grain = map_range(nt, n2.outputs["Fac"], 0.2, 0.8, 0.80, 1.16)
    col_m = mix_rgba(nt, 1.0, col_r.outputs["Color"], grain.outputs["Result"], blend="MULTIPLY")
    nt.links.new(col_m, bsdf.inputs["Base Color"])
    rm = map_range(nt, damp.outputs["Result"], 0.0, 1.0, 0.54, 0.90)
    nt.links.new(rm.outputs["Result"], bsdf.inputs["Roughness"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.75
    bump.inputs["Distance"].default_value = 0.022
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("EarthBed", height_fn=hfn, res=64, span_min=-0.25, span_max=1.25, mat=bed_mat)

    # Organic dirt clods & scattered small river/forest pebbles
    clod_mat = new_vertex_tone_mat("EarthClodMat", [
        (0.0, srgb_to_lin((0.29, 0.20, 0.13))),
        (0.46, srgb_to_lin((0.43, 0.30, 0.19))),
        (0.75, srgb_to_lin((0.53, 0.39, 0.26))),
        (1.0, srgb_to_lin((0.57, 0.52, 0.44))),  # pale pebble
    ], rough_range=(0.68, 0.94), bump_strength=0.35, bump_scale=24.0)

    variants = make_rock_mesh_variants("EarthClod", 6, rng, flatten_z=0.52, sharpness=0.25, subdiv=2)
    bm_c = bmesh.new()
    cl_c = bm_c.loops.layers.color.new("StoneTone")
    for _ in range(420):
        x, y = rng.random(), rng.random()
        is_pebble = rng.random() < 0.30
        r = rng.uniform(0.008, 0.025 if is_pebble else 0.036)
        rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)), "XYZ").to_matrix().to_4x4()
        sc = Matrix.Diagonal((r * rng.uniform(0.8, 1.35), r * rng.uniform(0.8, 1.3), r * 0.55, 1.0))
        tone = rng.uniform(0.84, 1.0) if is_pebble else rng.uniform(0.0, 0.72)
        vb = rng.choice(variants)
        for px, py in periodic_offsets(x, y, pad=0.08):
            stamp_bm(bm_c, vb, Matrix.Translation((px, py, 0.0)) @ rot @ sc, tone, cl_c)
    for vb in variants:
        vb.free()
    clods_obj = finish_bm_obj(bm_c, "EarthClods", clod_mat)

    # Subtle scattered fallen pine needles & twigs
    twig_mat = new_vertex_tone_mat("PineNeedleMat", [
        (0.0, srgb_to_lin((0.32, 0.19, 0.10))),
        (0.55, srgb_to_lin((0.50, 0.32, 0.15))),
        (1.0, srgb_to_lin((0.60, 0.42, 0.20))),
    ], rough_range=(0.74, 0.90), bump_strength=0.14, bump_scale=40.0)
    bm_t = bmesh.new()
    cl_t = bm_t.loops.layers.color.new("StoneTone")
    for _ in range(130):
        x, y = rng.random(), rng.random()
        ln = rng.uniform(0.022, 0.052)
        wd = rng.uniform(0.0018, 0.0034)
        ang = rng.uniform(0, math.tau)
        pitch = rng.uniform(-0.14, 0.14)
        tone = rng.random()
        tmp = bmesh.new()
        v0 = tmp.verts.new((-ln * 0.5, 0.0, 0.0))
        v1 = tmp.verts.new((0.0, wd, 0.0015))
        v2 = tmp.verts.new((ln * 0.5, 0.0, 0.0))
        v3 = tmp.verts.new((0.0, -wd, 0.0015))
        tmp.faces.new((v0, v1, v2, v3))
        rot = Euler((pitch, rng.uniform(-0.18, 0.18), ang), "XYZ").to_matrix().to_4x4()
        for px, py in periodic_offsets(x, y, pad=0.08):
            stamp_bm(bm_t, tmp, Matrix.Translation((px, py, 0.004)) @ rot, tone, cl_t)
        tmp.free()
    twigs_obj = finish_bm_obj(bm_t, "EarthNeedles", twig_mat)
    return [bed, clods_obj, twigs_obj], -0.026, 0.036, 0.07


def build_schnee():
    """Organic wind-sculpted winter rally snow: drifted pillows & crystalline sparkle (zero zebra stripes)."""
    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.42), (4, 0.30), (8, 0.18), (16, 0.10)], seed=404)
        n2 = periodic_fbm_2d(res, [(6, 0.45), (14, 0.35), (32, 0.20)], seed=409)
        n3 = periodic_fbm_2d(res, [(12, 0.55), (28, 0.45)], seed=421)
        # Domain-warped organic wind pillows (no regular sine waves!)
        pillows = np.power(np.clip(n1 * 0.72 + n2 * 0.28, 0.0, 1.0), 1.35)
        return (pillows - 0.45) * 0.044 + (n3 - 0.5) * 0.011

    mat, nt, bsdf = new_pbr_mat("SnowMat")
    vec, w, _, _ = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n1 = noise_4d(nt, vec, w, scale=4.5, detail=6.0, roughness=0.58)
    n_cryst = noise_4d(nt, vec, w, scale=85.0, detail=6.0, roughness=0.82)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Position"], sep.inputs["Vector"])
    h_fac = map_range(nt, sep.outputs["Z"], -0.022, 0.026, 0.0, 1.0)

    # Clean luminous alpine snow with cool slate-blue hollows (never flat blown-out 1.0)
    col_r = ramp(nt, h_fac.outputs["Result"], [
        (0.0, srgb_to_lin((0.76, 0.82, 0.89))),   # soft cool blue hollow
        (0.45, srgb_to_lin((0.85, 0.89, 0.94))),  # crisp winter snow
        (0.84, srgb_to_lin((0.91, 0.94, 0.97))),  # wind-packed crest
        (1.0, srgb_to_lin((0.94, 0.96, 0.98))),
    ])
    spark = map_range(nt, n_cryst.outputs["Fac"], 0.74, 0.90, 0.0, 1.0)
    col_f = mix_rgba(nt, math_op(nt, "MULTIPLY", spark.outputs["Result"], 0.28).outputs["Value"],
                     col_r.outputs["Color"], srgb_to_lin((0.99, 0.99, 1.0)))
    nt.links.new(col_f, bsdf.inputs["Base Color"])

    r_base = map_range(nt, h_fac.outputs["Result"], 0.0, 1.0, 0.44, 0.78)
    r_sp = math_op(nt, "MULTIPLY", spark.outputs["Result"], -0.32)
    r_sum = math_op(nt, "ADD", r_base.outputs["Result"], r_sp.outputs["Value"], clamp=True)
    nt.links.new(r_sum.outputs["Value"], bsdf.inputs["Roughness"])

    bh = math_op(nt, "ADD", math_op(nt, "MULTIPLY", n1.outputs["Fac"], 0.50).outputs["Value"],
                 math_op(nt, "MULTIPLY", n_cryst.outputs["Fac"], 0.50).outputs["Value"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.48
    bump.inputs["Distance"].default_value = 0.012
    nt.links.new(bh.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("SnowBed", height_fn=hfn, res=96, span_min=-0.25, span_max=1.25, mat=mat)
    return [bed], -0.028, 0.028, 0.10


def build_eis():
    """Frozen lake / glacier ice: steel-blue clear ice, Voronoi stress fractures, organic frosty scrapes."""
    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.50), (6, 0.32), (16, 0.18)], seed=505)
        return (n1 - 0.5) * 0.008

    mat, nt, bsdf = new_pbr_mat("IceMat")
    vec, w, ux, uy = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n_macro = noise_4d(nt, vec, w, scale=3.6, detail=6.0, roughness=0.58)
    n_frost = noise_4d(nt, vec, w, scale=12.0, detail=8.0, roughness=0.72, distortion=0.45)
    n_warp = noise_4d(nt, vec, w, scale=5.0, detail=5.0, roughness=0.55, distortion=0.40)

    # Multi-scale stress cracks
    vm = mix_rgba(nt, 0.17, vec, n_warp.outputs["Color"])
    v_big = voronoi_4d(nt, vm, w, scale=2.6, feature="DISTANCE_TO_EDGE", randomness=0.92)
    v_sub = voronoi_4d(nt, vm, w, scale=6.2, feature="DISTANCE_TO_EDGE", randomness=0.90)
    c1 = map_range(nt, v_big.outputs["Distance"], 0.0, 0.022, 1.0, 0.0)
    c2 = map_range(nt, v_sub.outputs["Distance"], 0.0, 0.015, 0.70, 0.0)
    cracks = math_op(nt, "MAXIMUM", c1.outputs["Result"], c2.outputs["Result"], clamp=True)

    # Organic broken frost-scuffed patches (anisotropic warped noise — zero straight ruler lines!)
    n_scuff = noise_4d(nt, vm, w, scale=18.0, detail=7.0, roughness=0.76, distortion=1.4)
    sc_mask = map_range(nt, n_scuff.outputs["Fac"], 0.56, 0.74, 0.0, 0.65)
    sc_gate = map_range(nt, n_frost.outputs["Fac"], 0.42, 0.72, 0.0, 0.85)
    scrapes = math_op(nt, "MULTIPLY", sc_mask.outputs["Result"], sc_gate.outputs["Result"], clamp=True)

    frost_m = map_range(nt, n_frost.outputs["Fac"], 0.50, 0.76, 0.0, 0.68)

    ice_col = ramp(nt, n_macro.outputs["Fac"], [
        (0.0, srgb_to_lin((0.40, 0.54, 0.67))),
        (0.50, srgb_to_lin((0.55, 0.68, 0.79))),
        (1.0, srgb_to_lin((0.68, 0.78, 0.87))),
    ])
    w1 = math_op(nt, "MAXIMUM", cracks.outputs["Value"], scrapes.outputs["Value"], clamp=True)
    w_all = math_op(nt, "MAXIMUM", w1.outputs["Value"], math_op(nt, "MULTIPLY", frost_m.outputs["Result"], 0.65).outputs["Value"], clamp=True)
    col_f = mix_rgba(nt, w_all.outputs["Value"], ice_col.outputs["Color"], srgb_to_lin((0.86, 0.92, 0.97)))
    nt.links.new(col_f, bsdf.inputs["Base Color"])

    r_clr = map_range(nt, n_macro.outputs["Fac"], 0.0, 1.0, 0.10, 0.22)
    r_mix = mix_rgba(nt, w_all.outputs["Value"], r_clr.outputs["Result"], (0.76, 0.76, 0.76, 1.0))
    r_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(r_mix, r_bw.inputs["Color"])
    nt.links.new(r_bw.outputs["Val"], bsdf.inputs["Roughness"])

    b_crk = math_op(nt, "MULTIPLY", cracks.outputs["Value"], -0.85)
    b_scr = math_op(nt, "MULTIPLY", scrapes.outputs["Value"], -0.32)
    b_frs = math_op(nt, "MULTIPLY", frost_m.outputs["Result"], 0.24)
    bh = math_op(nt, "ADD", math_op(nt, "ADD", b_crk.outputs["Value"], b_scr.outputs["Value"]).outputs["Value"], b_frs.outputs["Value"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.56
    bump.inputs["Distance"].default_value = 0.015
    nt.links.new(bh.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("IceBed", height_fn=hfn, res=64, span_min=-0.25, span_max=1.25, mat=mat)
    return [bed], -0.012, 0.012, 0.08


def build_matsch():
    """Deep wet churned forest mud: organic puddle pools & muddy clod banks (zero rigid vertical bars)."""
    rng = random.Random(6066)

    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.42), (5, 0.30), (11, 0.18), (24, 0.10)], seed=606)
        n2 = periodic_fbm_2d(res, [(8, 0.45), (18, 0.35), (40, 0.20)], seed=611)
        # Anisotropic stretched FBM creates organic churned wheel depressions & pools
        pool = np.roll(n1, 17, axis=0) * 0.45 + n1 * 0.55
        return (pool - 0.5) * 0.048 + (n2 - 0.5) * 0.016

    bed_mat, nt, bsdf = new_pbr_mat("MudBedMat")
    vec, w, _, _ = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n2 = noise_4d(nt, vec, w, scale=28.0, detail=9.0, roughness=0.72)
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Position"], sep.inputs["Vector"])
    h_fac = map_range(nt, sep.outputs["Z"], -0.020, 0.022, 0.0, 1.0)

    # Rich wet chocolate/umber mud (readable detail instead of crushed black)
    col_r = ramp(nt, h_fac.outputs["Result"], [
        (0.0, srgb_to_lin((0.14, 0.105, 0.072))),
        (0.35, srgb_to_lin((0.22, 0.160, 0.104))),
        (0.70, srgb_to_lin((0.32, 0.235, 0.150))),
        (1.0, srgb_to_lin((0.39, 0.292, 0.188))),
    ])
    grain = map_range(nt, n2.outputs["Fac"], 0.2, 0.8, 0.84, 1.15)
    col_m = mix_rgba(nt, 1.0, col_r.outputs["Color"], grain.outputs["Result"], blend="MULTIPLY")
    nt.links.new(col_m, bsdf.inputs["Base Color"])

    # Glossy water-saturated low puddles (0.08..0.20) vs damp matte mud crests (0.58..0.82)
    rm = ramp(nt, h_fac.outputs["Result"], [
        (0.0, (0.08, 0.08, 0.08, 1.0)),
        (0.36, (0.14, 0.14, 0.14, 1.0)),
        (0.54, (0.52, 0.52, 0.52, 1.0)),
        (1.0, (0.80, 0.80, 0.80, 1.0)),
    ])
    r_bw = nt.nodes.new("ShaderNodeRGBToBW")
    nt.links.new(rm.outputs["Color"], r_bw.inputs["Color"])
    nt.links.new(r_bw.outputs["Val"], bsdf.inputs["Roughness"])

    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.62
    bump.inputs["Distance"].default_value = 0.018
    nt.links.new(n2.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("MudBed", height_fn=hfn, res=96, span_min=-0.25, span_max=1.25, mat=bed_mat)

    # Half-submerged wet pebbles & churned clay clumps
    wet_stone_mat = new_vertex_tone_mat("WetMudStoneMat", [
        (0.0, srgb_to_lin((0.20, 0.15, 0.10))),
        (0.55, srgb_to_lin((0.33, 0.25, 0.17))),
        (1.0, srgb_to_lin((0.44, 0.36, 0.29))),
    ], rough_range=(0.24, 0.62), bump_strength=0.25, bump_scale=28.0)
    variants = make_rock_mesh_variants("MudClump", 6, rng, flatten_z=0.52, sharpness=0.25, subdiv=2)
    bm = bmesh.new()
    cl = bm.loops.layers.color.new("StoneTone")
    for _ in range(190):
        x, y = rng.random(), rng.random()
        r = rng.uniform(0.009, 0.028)
        rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)), "XYZ").to_matrix().to_4x4()
        sc = Matrix.Diagonal((r * rng.uniform(0.8, 1.3), r * rng.uniform(0.8, 1.3), r * 0.60, 1.0))
        vb = rng.choice(variants)
        tone = rng.random()
        for px, py in periodic_offsets(x, y, pad=0.08):
            stamp_bm(bm, vb, Matrix.Translation((px, py, 0.001)) @ rot @ sc, tone, cl)
    for vb in variants:
        vb.free()
    clumps_obj = finish_bm_obj(bm, "MudClumps", wet_stone_mat)
    return [bed, clumps_obj], -0.036, 0.036, 0.08


def build_wiese():
    """Lush alpine/forest meadow turf: fine multi-scale organic grass blades, moss, clover & warm straw."""
    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.42), (5, 0.30), (12, 0.18), (28, 0.10)], seed=707)
        n2 = periodic_fbm_2d(res, [(16, 0.50), (36, 0.32), (64, 0.18)], seed=719)
        return (n1 - 0.5) * 0.022 + (n2 - 0.5) * 0.012

    bed_mat, nt, bsdf = new_pbr_mat("MeadowBedMat")
    vec, w, _, _ = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    # Multi-scale organic patches (lush grass, mossy hollows, clover tufts, late-summer dry grass)
    n_macro = noise_4d(nt, vec, w, scale=3.2, detail=7.0, roughness=0.64)
    n_clump = noise_4d(nt, vec, w, scale=11.0, detail=9.0, roughness=0.72, distortion=0.55)
    n_blades = noise_4d(nt, vec, w, scale=46.0, detail=10.0, roughness=0.78, distortion=0.85)
    n_fine = noise_4d(nt, vec, w, scale=92.0, detail=8.0, roughness=0.82)
    v_tuft = voronoi_4d(nt, vec, w, scale=28.0, feature="F1", randomness=0.95)
    # Subtle humus/soil peeking between grass clumps
    soil_m = map_range(nt, n_clump.outputs["Fac"], 0.24, 0.38, 0.58, 0.0, clamp=True)
    col_r = ramp(nt, n_macro.outputs["Fac"], [
        (0.0, srgb_to_lin((0.18, 0.28, 0.11))),   # deep forest moss
        (0.36, srgb_to_lin((0.25, 0.37, 0.14))),  # lush alpine meadow
        (0.68, srgb_to_lin((0.33, 0.43, 0.17))),  # sunlit olive turf
        (0.90, srgb_to_lin((0.42, 0.45, 0.20))),  # warm sage grass
        (1.0, srgb_to_lin((0.49, 0.44, 0.23))),   # dry straw patch
    ])
    # Add fine blade-to-blade color variation & occasional pale clover/dry flecks
    blade_var = map_range(nt, n_blades.outputs["Fac"], 0.22, 0.78, 0.78, 1.24)
    col_b = mix_rgba(nt, 1.0, col_r.outputs["Color"], blade_var.outputs["Result"], blend="MULTIPLY")
    straw_m = map_range(nt, n_fine.outputs["Fac"], 0.68, 0.84, 0.0, 0.45)
    col_s = mix_rgba(nt, straw_m.outputs["Result"], col_b, srgb_to_lin((0.50, 0.47, 0.25)))
    col_fin = mix_rgba(nt, soil_m.outputs["Result"], col_s, srgb_to_lin((0.23, 0.19, 0.12)))
    nt.links.new(col_fin, bsdf.inputs["Base Color"])

    rm = map_range(nt, n_blades.outputs["Fac"], 0.2, 0.8, 0.78, 0.96)
    nt.links.new(rm.outputs["Result"], bsdf.inputs["Roughness"])

    # Layered organic turf bump (no giant flat triangles — reads photorealistic at every distance!)
    b1 = math_op(nt, "MULTIPLY", n_clump.outputs["Fac"], 0.32)
    b2 = math_op(nt, "MULTIPLY", n_blades.outputs["Fac"], 0.48)
    b3 = math_op(nt, "MULTIPLY", v_tuft.outputs["Distance"], -0.22)
    b4 = math_op(nt, "MULTIPLY", n_fine.outputs["Fac"], 0.35)
    bs1 = math_op(nt, "ADD", b1.outputs["Value"], b2.outputs["Value"])
    bs2 = math_op(nt, "ADD", b3.outputs["Value"], b4.outputs["Value"])
    bh = math_op(nt, "ADD", bs1.outputs["Value"], bs2.outputs["Value"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.78
    bump.inputs["Distance"].default_value = 0.022
    nt.links.new(bh.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("MeadowBed", height_fn=hfn, res=96, span_min=-0.25, span_max=1.25, mat=bed_mat)
    return [bed], -0.020, 0.020, 0.06


def build_fels():
    """Stratified alpine mountain cliff rock: fractured slate/granite ledges, scree & subtle lichen."""
    rng = random.Random(8088)

    def hfn(res):
        n1 = periodic_fbm_2d(res, [(2, 0.45), (5, 0.30), (12, 0.15), (28, 0.10)], seed=808)
        n2 = periodic_fbm_2d(res, [(10, 0.55), (24, 0.45)], seed=813)
        yy, xx = np.mgrid[0:res, 0:res].astype(np.float32) / float(res)
        # Stratified horizontal/diagonal rock ledges
        strata = np.sin((yy * 4.0 + (n1 - 0.5) * 1.15) * math.tau)
        ledge = np.tanh(strata * 2.8) * 0.022
        return ledge + (n1 - 0.5) * 0.032 + (n2 - 0.5) * 0.014

    bed_mat, nt, bsdf = new_pbr_mat("CliffBedMat")
    vec, w, ux, uy = add_torus_4d_coords(nt, scale=1.0, use_object=True)
    n1 = noise_4d(nt, vec, w, scale=4.5, detail=8.0, roughness=0.66)
    n2 = noise_4d(nt, vec, w, scale=22.0, detail=9.0, roughness=0.72)
    n_warp = noise_4d(nt, vec, w, scale=3.8, detail=5.0, roughness=0.55, distortion=0.45)
    vm = mix_rgba(nt, 0.18, vec, n_warp.outputs["Color"])
    v_crk = voronoi_4d(nt, vm, w, scale=4.5, feature="DISTANCE_TO_EDGE", randomness=0.88)
    crk_m = map_range(nt, v_crk.outputs["Distance"], 0.0, 0.045, 1.0, 0.0)

    # Stratified grey/slate/warm ochre mineral rock tones
    col_r = ramp(nt, n1.outputs["Fac"], [
        (0.0, srgb_to_lin((0.20, 0.21, 0.22))),   # deep slate shadow
        (0.38, srgb_to_lin((0.32, 0.32, 0.31))),  # cool alpine granite
        (0.68, srgb_to_lin((0.41, 0.38, 0.34))),  # warm iron-tinted stone
        (1.0, srgb_to_lin((0.49, 0.46, 0.41))),   # pale quartz seam
    ])
    # Subtle muted olive-grey alpine lichen in sheltered spots
    lichen = map_range(nt, n2.outputs["Fac"], 0.68, 0.85, 0.0, 0.42)
    col_l = mix_rgba(nt, lichen.outputs["Result"], col_r.outputs["Color"], srgb_to_lin((0.28, 0.32, 0.22)))
    # Dark deep rock fractures
    col_f = mix_rgba(nt, crk_m.outputs["Result"], col_l, srgb_to_lin((0.10, 0.10, 0.11)))
    nt.links.new(col_f, bsdf.inputs["Base Color"])

    rm = map_range(nt, n2.outputs["Fac"], 0.2, 0.8, 0.64, 0.94)
    nt.links.new(rm.outputs["Result"], bsdf.inputs["Roughness"])

    bh = math_op(nt, "ADD", math_op(nt, "MULTIPLY", n2.outputs["Fac"], 0.62).outputs["Value"],
                 math_op(nt, "MULTIPLY", crk_m.outputs["Result"], -0.85).outputs["Value"])
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = 0.82
    bump.inputs["Distance"].default_value = 0.025
    nt.links.new(bh.outputs["Value"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], bsdf.inputs["Normal"])

    bed = build_periodic_bed("CliffBed", height_fn=hfn, res=96, span_min=-0.25, span_max=1.25, mat=bed_mat)

    # Angular protruding cliff rock ledges / slate slabs
    slab_mat = new_vertex_tone_mat("CliffSlabMat", [
        (0.0, srgb_to_lin((0.21, 0.22, 0.23))),
        (0.42, srgb_to_lin((0.35, 0.34, 0.33))),
        (0.76, srgb_to_lin((0.43, 0.39, 0.34))),
        (1.0, srgb_to_lin((0.32, 0.35, 0.26))),  # mossy rock ledge
    ], rough_range=(0.66, 0.94), bump_strength=0.45, bump_scale=20.0)
    variants = make_rock_mesh_variants("CliffSlab", 6, rng, flatten_z=0.38, sharpness=0.62, subdiv=2)
    bm = bmesh.new()
    cl = bm.loops.layers.color.new("StoneTone")
    for _ in range(72):
        x, y = rng.random(), rng.random()
        rx = rng.uniform(0.06, 0.14)
        ry = rng.uniform(0.035, 0.085)
        rz = rng.uniform(0.018, 0.042)
        rot = Euler((rng.uniform(-0.24, 0.24), rng.uniform(-0.18, 0.18), rng.uniform(-0.35, 0.35)), "XYZ").to_matrix().to_4x4()
        sc = Matrix.Diagonal((rx, ry, rz, 1.0))
        zb = math.tanh(math.sin(y * 4.0 * math.tau) * 2.8) * 0.016 - 0.004
        vb = rng.choice(variants)
        tone = rng.random()
        for px, py in periodic_offsets(x, y, pad=0.18):
            stamp_bm(bm, vb, Matrix.Translation((px, py, zb)) @ rot @ sc, tone, cl)
    for vb in variants:
        vb.free()
    slabs_obj = finish_bm_obj(bm, "CliffSlabs", slab_mat)
    return [bed, slabs_obj], -0.045, 0.048, 0.16


BUILDERS = {
    "asphalt": build_asphalt,
    "schotter": build_schotter,
    "erde": build_erde,
    "schnee": build_schnee,
    "eis": build_eis,
    "matsch": build_matsch,
    "wiese": build_wiese,
    "fels": build_fels,
}


# ---------------- Packing, Seam Audit & Contact Sheet ----------------

def pack_and_audit(names, raw_dir, out_dir, sheet_path):
    from PIL import Image, ImageDraw
    os.makedirs(out_dir, exist_ok=True)
    rows = []
    print("\n=== PACKING & SEAM AUDIT ===")
    for name in names:
        alb = np.asarray(Image.open(os.path.join(raw_dir, f"{name}_albedo.png")).convert("RGB"), dtype=np.float32) / 255.0
        nrm = np.asarray(Image.open(os.path.join(raw_dir, f"{name}_normal.png")).convert("RGB"), dtype=np.float32) / 255.0
        rgh = np.asarray(Image.open(os.path.join(raw_dir, f"{name}_rough.png")).convert("L"), dtype=np.float32) / 255.0
        ao = np.asarray(Image.open(os.path.join(raw_dir, f"{name}_ao.png")).convert("L"), dtype=np.float32) / 255.0
        hgt = np.asarray(Image.open(os.path.join(raw_dir, f"{name}_height.png")).convert("L"), dtype=np.float32) / 255.0

        # Subtle crevice AO baked into albedo (keeps shadow detail crisp without pinhole dots)
        ao_mul = 0.76 + 0.27 * ao
        alb_baked = np.clip(alb * ao_mul[..., None], 0.0, 1.0)
        # Pack height + AO into normal alpha channel for crisp height-blended transitions
        h_pack = np.clip(0.62 * hgt + 0.38 * ao, 0.0, 1.0)

        alb_rgba = np.dstack([
            np.clip(alb_baked * 255.0, 0, 255).astype(np.uint8),
            np.clip(rgh * 255.0, 0, 255).astype(np.uint8),
        ])
        nrm_rgba = np.dstack([
            np.clip(nrm * 255.0, 0, 255).astype(np.uint8),
            np.clip(h_pack * 255.0, 0, 255).astype(np.uint8),
        ])

        p_alb = os.path.join(out_dir, f"{name}.webp")
        p_nrm = os.path.join(out_dir, f"{name}_n.webp")
        Image.fromarray(alb_rgba, "RGBA").save(p_alb, "WEBP", quality=80, alpha_quality=84, method=6)
        Image.fromarray(nrm_rgba, "RGBA").save(p_nrm, "WEBP", quality=80, alpha_quality=84, method=6)

        # Seam audit on albedo (mean absolute diff between wrap edge & typical interior step)
        edge_x = float(np.mean(np.abs(alb_baked[:, 0, :] - alb_baked[:, -1, :])))
        in_x = float(np.mean(np.abs(alb_baked[:, 1:, :] - alb_baked[:, :-1, :]))) + 1e-5
        edge_y = float(np.mean(np.abs(alb_baked[0, :, :] - alb_baked[-1, :, :])))
        in_y = float(np.mean(np.abs(alb_baked[1:, :, :] - alb_baked[:-1, :, :]))) + 1e-5
        sz_a = os.path.getsize(p_alb) // 1024
        sz_n = os.path.getsize(p_nrm) // 1024
        n_std = float(np.std(nrm[:, :, :2]))
        print(f"  {name:9s}: alb={sz_a:3d}KB nrm={sz_n:3d}KB | seamX={edge_x/in_x:.2f}x seamY={edge_y/in_y:.2f}x | nStd={n_std:.3f} | lum={float(alb_baked.mean()):.2f} rgh={float(rgh.mean()):.2f} ao={float(ao.mean()):.2f}")
        rows.append((name, alb_baked, nrm, rgh, h_pack))

    if sheet_path:
        os.makedirs(os.path.dirname(os.path.abspath(sheet_path)), exist_ok=True)
        tw = 256
        pad = 10
        hdr = 26
        W = 4 * tw + 5 * pad
        H = len(rows) * (tw + hdr + pad) + pad
        canvas = Image.new("RGB", (W, H), (22, 24, 28))
        draw = ImageDraw.Draw(canvas)

        # Raking sun light vector for live lit preview using exact packed maps
        lx, ly, lz = 0.68, 0.42, 0.60
        ll = math.sqrt(lx * lx + ly * ly + lz * lz)
        L = np.array([lx / ll, ly / ll, lz / ll], dtype=np.float32)
        V = np.array([0.0, 0.0, 1.0], dtype=np.float32)
        Hv = L + V
        Hv /= np.linalg.norm(Hv)

        for idx, (name, alb, nrm, rgh, hp) in enumerate(rows):
            y0 = pad + idx * (tw + hdr + pad)
            draw.text((pad, y0 + 4), f"{name.upper()}   [1: 2x2 Albedo+AO]   [2: Tangent Normal]   [3: Roughness]   [4: Raking-Light Lit Render]", fill=(230, 235, 242))
            y1 = y0 + hdr

            # 1: 2x2 tiled Albedo (reveals any seam immediately)
            tiled = np.tile(alb, (2, 2, 1))
            im1 = Image.fromarray(np.clip(tiled * 255.0, 0, 255).astype(np.uint8), "RGB").resize((tw, tw), Image.Resampling.BILINEAR)
            canvas.paste(im1, (pad, y1))

            # 2: Tangent Normal
            im2 = Image.fromarray(np.clip(nrm * 255.0, 0, 255).astype(np.uint8), "RGB").resize((tw, tw), Image.Resampling.BILINEAR)
            canvas.paste(im2, (pad * 2 + tw, y1))

            # 3: Roughness
            r3 = np.repeat(rgh[..., None], 3, axis=-1)
            im3 = Image.fromarray(np.clip(r3 * 255.0, 0, 255).astype(np.uint8), "RGB").resize((tw, tw), Image.Resampling.BILINEAR)
            canvas.paste(im3, (pad * 3 + tw * 2, y1))

            # 4: Raking-light PBR preview
            N = nrm * 2.0 - 1.0
            N /= np.maximum(np.linalg.norm(N, axis=-1, keepdims=True), 1e-5)
            ndotl = np.clip(np.sum(N * L[None, None, :], axis=-1), 0.0, 1.0)
            ndoth = np.clip(np.sum(N * Hv[None, None, :], axis=-1), 0.0, 1.0)
            shin = 4.0 + (1.0 - rgh) ** 2 * 96.0
            spec = (ndoth ** shin) * (0.04 + 0.42 * (1.0 - rgh) ** 1.8)
            lit = alb * (0.28 + 1.05 * ndotl)[..., None] + spec[..., None] * np.array([1.0, 0.97, 0.90], dtype=np.float32)
            im4 = Image.fromarray(np.clip(lit * 255.0, 0, 255).astype(np.uint8), "RGB").resize((tw, tw), Image.Resampling.BILINEAR)
            canvas.paste(im4, (pad * 4 + tw * 3, y1))

        canvas.save(sheet_path, "PNG")
        print(f"Saved contact sheet: {sheet_path} ({W}x{H})")


def main():
    args = parse_args()
    os.makedirs(args.raw_dir, exist_ok=True)
    os.makedirs(args.out_dir, exist_ok=True)
    names = [s.strip() for s in args.only.split(",") if s.strip()] if args.only else list(BUILDERS.keys())

    if not args.skip_pack:
        t0 = time.time()
        for name in names:
            ts = time.time()
            reset_scene()
            dev = setup_cycles_bake(samples=24, prefer_gpu=True)
            target_obj, _ = make_bake_target(size=args.size)
            src_objs, zmin, zmax, ao_dist = BUILDERS[name]()
            make_normal_plus_z_height(src_objs, target_obj, args.raw_dir, name, args.size, zmin, zmax, ao_dist=ao_dist)
            print(f"[{name}] baked on {dev} in {time.time() - ts:.1f}s")
        print(f"Total bake time: {time.time() - t0:.1f}s")

    pack_and_audit(names, args.raw_dir, args.out_dir, args.sheet)


if __name__ == "__main__":
    main()
