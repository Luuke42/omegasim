#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Imports Downloads vehicle models (Porsche 917K LM, Ferrari 512 BB LM, Ferrari SF-26 F1)
into OmegaSim's img/autos/<id>/ format with unit wheels, auto_perf LODs, PBR WebP/JPG
textures (<=1024 px), shadow.png, Cycles studio vorschau.webp, and proof renders.

Run via Blender 5.3:
  blender.exe --background --python tools/import_downloads_autos.py -- \
    --work <unpacked_dir> --proof-dir <scratch_dir> [--only p917k,f512bb,sf26]
"""
import argparse
import io
import json
import math
import os
import re
import sys
import tempfile
import xml.etree.ElementTree as ET

import bpy
import bmesh
import numpy as np
from mathutils import Matrix, Vector
from PIL import Image, ImageDraw, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if os.path.join(HERE, "blender") not in sys.path:
    sys.path.insert(0, os.path.join(HERE, "blender"))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import cycles_utils
import vorschau_bilder

MAX_TEX = 1024
MAX_VERTS_PER_PART = 60000
BODEN = 0.04


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    ap = argparse.ArgumentParser()
    ap.add_argument("--work", default=r"C:\Users\roese\AppData\Local\Temp\om_dl")
    ap.add_argument("--proof-dir", default="")
    ap.add_argument("--only", default="p917k,f512bb,sf26")
    return ap.parse_args(argv)


# ---------------- Pure-Python COLLADA 1.4.1 Importer (Blender 5.3 safe) ----------------

def _parse_mat4(el):
    vals = [float(x) for x in el.text.split()]
    return Matrix((vals[0:4], vals[4:8], vals[8:12], vals[12:16]))


def _node_local_matrix(node, ns):
    M = Matrix.Identity(4)
    for ch in node:
        tag = ch.tag.split("}")[-1]
        if tag == "matrix":
            M = M @ _parse_mat4(ch)
        elif tag == "translate":
            v = [float(x) for x in ch.text.split()]
            M = M @ Matrix.Translation(v)
        elif tag == "rotate":
            v = [float(x) for x in ch.text.split()]
            M = M @ Matrix.Rotation(math.radians(v[3]), 4, Vector(v[:3]))
        elif tag == "scale":
            v = [float(x) for x in ch.text.split()]
            M = M @ Matrix.Diagonal((v[0], v[1], v[2], 1.0))
    return M


def load_collada_into_blender(dae_path):
    base_dir = os.path.dirname(dae_path)
    tree = ET.parse(dae_path)
    root = tree.getroot()
    ns_uri = root.tag.split("}")[0].strip("{") if "}" in root.tag else ""
    ns = {"c": ns_uri} if ns_uri else {}
    def q(t):
        return f"c:{t}" if ns else t

    # Images
    images = {}
    for im in root.findall(f".//{q('library_images')}/{q('image')}", ns):
        iid = im.get("id")
        init = im.find(q("init_from"), ns)
        if init is not None and init.text:
            fname = os.path.basename(init.text.strip().replace("\\", "/"))
            fpath = os.path.join(base_dir, fname)
            if os.path.isfile(fpath):
                images[iid] = fpath

    # Effects -> diffuse image / color
    eff_info = {}
    for eff in root.findall(f".//{q('library_effects')}/{q('effect')}", ns):
        eid = eff.get("id")
        params = {}
        for np_el in eff.findall(f".//{q('newparam')}", ns):
            sid = np_el.get("sid")
            surf = np_el.find(f"{q('surface')}/{q('init_from')}", ns)
            if surf is not None and surf.text:
                params[sid] = ("image", surf.text.strip())
            samp = np_el.find(f"{q('sampler2D')}/{q('source')}", ns)
            if samp is not None and samp.text:
                params[sid] = ("sampler", samp.text.strip())
        # Resolve texture inside diffuse
        diff_tex = None
        diff_col = (0.72, 0.72, 0.72, 1.0)
        for tech_name in ("phong", "blinn", "lambert", "constant"):
            tech = eff.find(f".//{q(tech_name)}", ns)
            if tech is None:
                continue
            d_el = tech.find(q("diffuse"), ns)
            if d_el is not None:
                tex_el = d_el.find(q("texture"), ns)
                col_el = d_el.find(q("color"), ns)
                if tex_el is not None:
                    ref = tex_el.get("texture")
                    seen = set()
                    while ref in params and ref not in seen:
                        seen.add(ref)
                        kind, target = params[ref]
                        if kind == "image":
                            diff_tex = images.get(target)
                            break
                        ref = target
                    if diff_tex is None and ref in images:
                        diff_tex = images[ref]
                elif col_el is not None and col_el.text:
                    cs = [float(x) for x in col_el.text.split()]
                    if len(cs) >= 3:
                        diff_col = (cs[0], cs[1], cs[2], cs[3] if len(cs) > 3 else 1.0)
            break
        eff_info[eid] = (diff_tex, diff_col)

    # Materials
    mats = {}
    img_cache = {}
    for mat_el in root.findall(f".//{q('library_materials')}/{q('material')}", ns):
        mid = mat_el.get("id")
        mname = mat_el.get("name") or mid
        ie = mat_el.find(q("instance_effect"), ns)
        eurl = ie.get("url").lstrip("#") if ie is not None else ""
        diff_tex, diff_col = eff_info.get(eurl, (None, (0.72, 0.72, 0.72, 1.0)))
        bm = bpy.data.materials.new(mname)
        bm.use_nodes = True
        nt = bm.node_tree
        bsdf = nt.nodes.get("Principled BSDF")
        bsdf.inputs["Base Color"].default_value = diff_col
        lname = mname.lower()
        if "glass" in lname or "wind" in lname:
            bsdf.inputs["Roughness"].default_value = 0.08
            bsdf.inputs["Alpha"].default_value = 0.35
        elif "body" in lname or "paint" in lname:
            bsdf.inputs["Roughness"].default_value = 0.22
            if "Coat Weight" in bsdf.inputs:
                bsdf.inputs["Coat Weight"].default_value = 0.85
        elif "chrome" in lname or "metal" in lname or "rotor" in lname:
            bsdf.inputs["Metallic"].default_value = 0.90
            bsdf.inputs["Roughness"].default_value = 0.24
        elif "tyre" in lname or "tire" in lname or "gum" in lname:
            bsdf.inputs["Roughness"].default_value = 0.78
        if diff_tex and os.path.isfile(diff_tex):
            if diff_tex not in img_cache:
                img_cache[diff_tex] = bpy.data.images.load(diff_tex, check_existing=True)
            tn = nt.nodes.new("ShaderNodeTexImage")
            tn.image = img_cache[diff_tex]
            nt.links.new(tn.outputs["Color"], bsdf.inputs["Base Color"])
        mats[mid] = bm

    # Geometries (raw arrays)
    geos = {}
    for g in root.findall(f".//{q('library_geometries')}/{q('geometry')}", ns):
        gid = g.get("id")
        mesh_el = g.find(q("mesh"), ns)
        if mesh_el is None:
            continue
        sources = {}
        for src in mesh_el.findall(q("source"), ns):
            sid = src.get("id")
            fa = src.find(q("float_array"), ns)
            acc = src.find(f"{q('technique_common')}/{q('accessor')}", ns)
            if fa is not None and fa.text and acc is not None:
                stride = int(acc.get("stride", "1"))
                arr = np.fromstring(fa.text, dtype=np.float32, sep=" ").reshape(-1, stride)
                sources[sid] = arr
        vert_src_id = None
        verts_el = mesh_el.find(q("vertices"), ns)
        if verts_el is not None:
            inp = verts_el.find(q("input[@semantic='POSITION']"), ns)
            if inp is not None:
                vert_src_id = inp.get("source").lstrip("#")
        tris_list = []
        for tr in mesh_el.findall(q("triangles"), ns):
            cnt = int(tr.get("count", "0"))
            if cnt <= 0:
                continue
            mat_sym = tr.get("material", "")
            inps = tr.findall(q("input"), ns)
            max_off = max(int(i.get("offset", "0")) for i in inps) + 1
            pos_off = uv_off = nrm_off = None
            uv_src = nrm_src = None
            for i in inps:
                sem = i.get("semantic")
                off = int(i.get("offset", "0"))
                src_id = i.get("source", "").lstrip("#")
                if sem == "VERTEX":
                    pos_off = off
                elif sem == "NORMAL" and nrm_off is None:
                    nrm_off = off
                    nrm_src = src_id
                elif sem == "TEXCOORD" and uv_off is None:
                    uv_off = off
                    uv_src = src_id
            p_el = tr.find(q("p"), ns)
            if p_el is None or not p_el.text or pos_off is None or vert_src_id not in sources:
                continue
            idx_arr = np.fromstring(p_el.text, dtype=np.int32, sep=" ").reshape(-1, max_off)
            if len(idx_arr) < 3:
                continue
            pos = sources[vert_src_id][idx_arr[:, pos_off], :3]
            uv = sources[uv_src][idx_arr[:, uv_off], :2] if (uv_off is not None and uv_src in sources) else None
            nrm = sources[nrm_src][idx_arr[:, nrm_off], :3] if (nrm_off is not None and nrm_src in sources) else None
            tris_list.append((mat_sym, pos, uv, nrm))
        geos[gid] = tris_list

    # Instantiate nodes recursively
    created = 0
    vs = root.find(f".//{q('library_visual_scenes')}/{q('visual_scene')}", ns)

    def walk(node, parent_m):
        nonlocal created
        M = parent_m @ _node_local_matrix(node, ns)
        nname = node.get("name") or node.get("id") or "part"
        for ig in node.findall(q("instance_geometry"), ns):
            gid = ig.get("url", "").lstrip("#")
            if gid not in geos:
                continue
            # Resolve bound material symbols -> Blender material
            sym_map = {}
            for imat in ig.findall(f".//{q('instance_material')}", ns):
                sym = imat.get("symbol", "")
                tgt = imat.get("target", "").lstrip("#")
                if tgt in mats:
                    sym_map[sym] = mats[tgt]
            for pi, (msym, pos, uv, nrm) in enumerate(geos[gid]):
                ntris = len(pos) // 3
                if ntris <= 0:
                    continue
                # Create Blender mesh from triangle soup (preserving split normals & UVs!)
                bm = bmesh.new()
                uv_layer = bm.loops.layers.uv.new("UVMap")
                for t in range(ntris):
                    b0 = t * 3
                    p0, p1, p2 = pos[b0], pos[b0 + 1], pos[b0 + 2]
                    try:
                        v0 = bm.verts.new((float(p0[0]), float(p0[1]), float(p0[2])))
                        v1 = bm.verts.new((float(p1[0]), float(p1[1]), float(p1[2])))
                        v2 = bm.verts.new((float(p2[0]), float(p2[1]), float(p2[2])))
                        f = bm.faces.new((v0, v1, v2))
                        f.smooth = True
                        if uv is not None:
                            for k, lp in enumerate(f.loops):
                                lp[uv_layer].uv = (float(uv[b0 + k, 0]), float(uv[b0 + k, 1]))
                    except ValueError:
                        continue
                if len(bm.faces) == 0:
                    bm.free()
                    continue
                bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.00015)
                bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
                for f in bm.faces:
                    f.smooth = True
                me = bpy.data.meshes.new(f"{nname}_{pi}")
                bm.to_mesh(me)
                bm.free()
                obj = bpy.data.objects.new(f"{nname}_{pi}" if pi > 0 else nname, me)
                obj.matrix_world = M
                bpy.context.collection.objects.link(obj)
                mod = obj.modifiers.new("EdgeSplit", "EDGE_SPLIT")
                mod.split_angle = math.radians(48.0)
                mat = sym_map.get(msym)
                if mat:
                    obj.data.materials.append(mat)
                created += 1
        for ch in node.findall(q("node"), ns):
            walk(ch, M)

    for top in vs.findall(q("node"), ns):
        walk(top, Matrix.Identity(4))
    bpy.context.view_layer.update()
    print(f"COLLADA loaded {created} mesh objects, {len(mats)} materials, {len(img_cache)} images")


# ---------------- Shared Texture, Normalization & Export Helpers ----------------

def _save_solid_tex(out_dir, fname, rgba, sz=64):
    p = os.path.join(out_dir, fname)
    if not os.path.isfile(p):
        Image.new("RGBA", (sz, sz), tuple(int(max(0, min(255, round(c * 255)))) for c in rgba)).save(p, "WEBP", quality=85)
    return fname


def export_material_texture(mat, out_dir, tex_cache):
    """Exports a clean <=1024px WebP/JPG texture for a Blender material."""
    if mat is None:
        return _save_solid_tex(out_dir, "solid_default.webp", (0.6, 0.6, 0.6, 1.0))
    if mat.name in tex_cache:
        return tex_cache[mat.name]
    safe = re.sub(r"[^a-z0-9_]+", "_", mat.name.lower()).strip("_")[:40] or "mat"
    base_col = (0.72, 0.72, 0.72, 1.0)
    src_img = None
    if mat.use_nodes and mat.node_tree:
        bsdf = None
        for n in mat.node_tree.nodes:
            if n.type == "BSDF_PRINCIPLED":
                bsdf = n
                break
        if bsdf is not None:
            bc = bsdf.inputs["Base Color"]
            base_col = tuple(bc.default_value)
            if bc.is_linked:
                src_node = bc.links[0].from_node
                # Walk one hop back through Mix/Mapping if needed
                for _ in range(3):
                    if src_node.type == "TEX_IMAGE" and src_node.image is not None:
                        src_img = src_node.image
                        break
                    if src_node.inputs:
                        nxt = next((inp.links[0].from_node for inp in src_node.inputs if inp.is_linked and inp.links[0].from_node.type in ("TEX_IMAGE", "MIX", "VALTORGB")), None)
                        if nxt is None:
                            break
                        src_node = nxt
                    else:
                        break
    fname = f"tx_{safe}.webp"
    if src_img is not None:
        try:
            pil = None
            if src_img.packed_file and src_img.packed_file.data:
                pil = Image.open(io.BytesIO(bytes(src_img.packed_file.data)))
            elif src_img.filepath:
                fp = bpy.path.abspath(src_img.filepath)
                if os.path.isfile(fp):
                    pil = Image.open(fp)
            if pil is None:
                # Fallback from Blender float pixels
                w, h = src_img.size[0], src_img.size[1]
                if w > 0 and h > 0:
                    arr = np.array(src_img.pixels[:], dtype=np.float32).reshape(h, w, 4)
                    arr = np.flipud(arr)
                    pil = Image.fromarray(np.clip(arr * 255.0, 0, 255).astype(np.uint8), "RGBA")
            if pil is not None:
                has_a = pil.mode in ("RGBA", "LA") and pil.convert("RGBA").getextrema()[3][0] < 250
                pil = pil.convert("RGBA" if has_a else "RGB")
                if max(pil.size) > MAX_TEX:
                    pil.thumbnail((MAX_TEX, MAX_TEX), Image.Resampling.LANCZOS)
                out_p = os.path.join(out_dir, fname)
                if has_a:
                    pil.save(out_p, "WEBP", quality=82, alpha_quality=86, method=5)
                else:
                    pil.save(out_p, "WEBP", quality=82, method=5)
                tex_cache[mat.name] = fname
                return fname
        except Exception as exc:
            print(f"  WARN tex export {mat.name}: {exc}")
    # Solid fallback colored from Principled BSDF Base Color (linear -> sRGB)
    def lin2s(c):
        c = max(0.0, min(1.0, float(c)))
        return 12.92 * c if c <= 0.0031308 else 1.055 * (c ** (1.0 / 2.4)) - 0.055
    srgb = (lin2s(base_col[0]), lin2s(base_col[1]), lin2s(base_col[2]), 1.0)
    fn = _save_solid_tex(out_dir, fname, srgb)
    tex_cache[mat.name] = fn
    return fn


def mesh_world_bounds(objs):
    lo = Vector((1e9, 1e9, 1e9))
    hi = Vector((-1e9, -1e9, -1e9))
    for o in objs:
        for c in o.bound_box:
            p = o.matrix_world @ Vector(c)
            lo.x = min(lo.x, p.x); lo.y = min(lo.y, p.y); lo.z = min(lo.z, p.z)
            hi.x = max(hi.x, p.x); hi.y = max(hi.y, p.y); hi.z = max(hi.z, p.z)
    return lo, hi


def _extract_mesh_triangles_app(obj, xform_extra=None):
    """Returns (E float32 [N,8], I uint32 [M]) in OmegaSim app coords (+x left, +y up, +z front).
    Blender Z-up with nose at -Y -> app (x, y, z) = (bx, bz, -by) (proper +90 deg X rot, det=+1).
    """
    me = obj.data
    me.calc_loop_triangles()
    if len(me.loop_triangles) == 0:
        return None, None
    M = (xform_extra @ obj.matrix_world) if xform_extra is not None else obj.matrix_world
    Nmat = M.to_3x3().inverted_safe().transposed()
    uv_layer = me.uv_layers.active
    uv_data = uv_layer.data if uv_layer is not None else None

    # Build welded-by-(vidx, quantized norm, quantized uv) or per-loop soup for crisp edges
    n_tris = len(me.loop_triangles)
    verts_raw = np.empty((n_tris * 3, 8), dtype=np.float32)
    idx_raw = np.arange(n_tris * 3, dtype=np.uint32)
    ptr = 0
    for lt in me.loop_triangles:
        for li in lt.loops:
            vidx = me.loops[li].vertex_index
            bp = M @ me.vertices[vidx].co
            bn = (Nmat @ me.loops[li].normal) if hasattr(me.loops[li], "normal") else (Nmat @ me.vertices[vidx].normal)
            if bn.length > 1e-6:
                bn.normalize()
            else:
                bn = Vector((0.0, 0.0, 1.0))
            u, v = (uv_data[li].uv.x, uv_data[li].uv.y) if uv_data is not None else (0.0, 0.0)
            # Blender Z-up (nose -Y) -> OmegaSim (+x left, +y up, +z front)
            verts_raw[ptr, 0] = bp.x
            verts_raw[ptr, 1] = bp.z
            verts_raw[ptr, 2] = -bp.y
            verts_raw[ptr, 3] = bn.x
            verts_raw[ptr, 4] = bn.z
            verts_raw[ptr, 5] = -bn.y
            verts_raw[ptr, 6] = u
            verts_raw[ptr, 7] = 1.0 - v
            ptr += 1
    # Deduplicate identical vertices to keep auto.bin compact!
    keys = np.round(verts_raw * 10000.0).astype(np.int32)
    _, first_idx, inv_idx = np.unique(
        np.ascontiguousarray(keys).view(np.dtype((np.void, keys.dtype.itemsize * 8))),
        return_index=True, return_inverse=True,
    )
    order = np.argsort(first_idx)
    remap = np.empty_like(order)
    remap[order] = np.arange(len(order))
    E = verts_raw[first_idx[order]]
    I = remap[inv_idx.ravel()].astype(np.uint32)
    return E, I


def _split_part_chunks(E, I, max_verts=MAX_VERTS_PER_PART):
    """Splits a large part into uint16-safe chunks of <= max_verts unique vertices."""
    I_flat = np.asarray(I, dtype=np.uint32).ravel()
    if len(E) <= max_verts:
        return [(E, I_flat.astype(np.uint16))]
    out = []
    tris = I_flat.reshape(-1, 3)
    start = 0
    step = max(1000, max_verts // 4)
    while start < len(tris):
        end = min(len(tris), start + step)
        while end > start + 256:
            sub = tris[start:end]
            uniq = np.unique(sub)
            if len(uniq) <= max_verts:
                break
            end = start + max(256, (end - start) // 2)
        sub = tris[start:end]
        uniq, inv = np.unique(sub, return_inverse=True)
        out.append((E[uniq], inv.ravel().astype(np.uint16)))
        start = end
    return out


def _make_shadow_png(out_dir, breite, laenge):
    w, h = 128, 256
    img = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([14, 16, w - 14, h - 16], radius=28, fill=(0, 0, 0, 175))
    img = img.filter(ImageFilter.GaussianBlur(10))
    img.save(os.path.join(out_dir, "shadow.png"))


def _classify_role(name, mat_name):
    s = (name + " " + mat_name).lower()
    if any(k in s for k in ("rim_blur", "blur", "worldgrid", "ground_ao", "shadow_plane", "internal_ground")):
        return None
    if any(k in s for k in ("tailglass", "taillight", "rear_light", "headlight", "head_lamp", "lamp", "bulb", "light1", "light2", "clearled", "clared", "kers_", "rain_light")):
        if "chrome" in s or "frame" in s or "mount" in s or "housing" in s or "headlightglass" in s:
            return "glas" if "glass" in s else "anbau"
        return "licht"
    if any(k in s for k in ("glass", "window", "windscreen", "o_glass", "r_glass")):
        if "sticker" in s or "banner" in s or "frame" in s or "trim" in s:
            return "anbau"
        return "glas"
    if any(k in s for k in ("body", "car_paint", "paint", "hood", "door", "sidepod", "rearwing", "frontwing", "nose", "monocoque", "engine_cover", "safetycell")):
        return "karosserie"
    return "anbau"


def _write_bin_and_json(out_dir, name_bin, name_json, parts_ei, meta_base, is_perf=False):
    ecken_all = []
    idx_all = []
    teile = []
    e0 = 0
    i0 = 0
    for info, E, I in parts_ei:
        for ch_i, (Ec, Ic) in enumerate(_split_part_chunks(E, I)):
            ecken_all.append(Ec)
            idx_all.append(Ic)
            t = dict(info)
            if ch_i > 0:
                t["name"] = f"{info['name']}_{ch_i}"
            t["ecke0"] = int(e0)
            t["ecken"] = int(len(Ec))
            t["index0"] = int(i0)
            t["indizes"] = int(len(Ic))
            teile.append(t)
            e0 += len(Ec)
            i0 += len(Ic)
    E_tot = np.concatenate(ecken_all, axis=0).astype(np.float32)
    I_tot = np.concatenate(idx_all, axis=0).astype(np.uint16)
    with open(os.path.join(out_dir, name_bin), "wb") as f:
        f.write(E_tot.tobytes())
        f.write(I_tot.tobytes())
    if is_perf:
        meta = {
            "ecken": int(len(E_tot)),
            "indizes": int(len(I_tot)),
            "indexAb": int(E_tot.nbytes),
            "teile": teile,
        }
    else:
        meta = dict(meta_base)
        meta["ecken"] = int(len(E_tot))
        meta["indizes"] = int(len(I_tot))
        meta["indexAb"] = int(E_tot.nbytes)
        meta["schritt"] = 32
        meta["teile"] = teile
        meta["perf"] = "auto_perf"
    with open(os.path.join(out_dir, name_json), "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    return len(E_tot), len(I_tot) // 3, len(teile)


def _decimate_copy(obj, ratio):
    me_copy = obj.data.copy()
    tmp = bpy.data.objects.new(obj.name + "_tmp", me_copy)
    tmp.matrix_world = obj.matrix_world.copy()
    bpy.context.collection.objects.link(tmp)
    mod = tmp.modifiers.new("Dec", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = max(0.08, min(1.0, ratio))
    mod.use_collapse_triangulate = True
    bpy.context.view_layer.objects.active = tmp
    bpy.ops.object.modifier_apply(modifier=mod.name)
    return tmp


def _look_at(cam, target):
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def render_car_studio(objs, out_dir, proof_path, lo_b, hi_b, flip_y=False):
    """Renders 640x360 studio vorschau.webp + 1280x720 hero & 2x2 close-up proof sheet."""
    scene = bpy.context.scene
    dev = cycles_utils.setup_cycles(scene, samples=36, use_denoise=True, prefer_gpu=True)
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.1
    world = bpy.data.worlds.new("CarStudioWorld")
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    rmp = nt.nodes.new("ShaderNodeValToRGB")
    rmp.color_ramp.elements[0].position = 0.0
    rmp.color_ramp.elements[0].color = (0.14, 0.17, 0.22, 1.0)
    rmp.color_ramp.elements[1].position = 0.55
    rmp.color_ramp.elements[1].color = (0.78, 0.82, 0.88, 1.0)
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(tc.outputs["Generated"], sep.inputs["Vector"])
    nt.links.new(sep.outputs["Z"], rmp.inputs["Fac"])
    nt.links.new(rmp.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = 1.2
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])

    c = (lo_b + hi_b) * 0.5
    sz = hi_b - lo_b
    span = max(sz.x, sz.y)

    def add_area(name, loc, energy, size, col):
        ld = bpy.data.lights.new(name, type="AREA")
        ld.energy = energy; ld.size = size; ld.color = col
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        _look_at(lo, c)

    sy = -1.0 if flip_y else 1.0
    add_area("Key", (c.x - 4.2, c.y - sy * 4.5, c.z + 4.2), 1400, 4.0, (1.0, 0.96, 0.90))
    add_area("Fill", (c.x + 5.0, c.y - sy * 1.5, c.z + 2.8), 650, 5.0, (0.78, 0.88, 1.0))
    add_area("Rim", (c.x + 1.5, c.y + sy * 5.2, c.z + 3.2), 950, 4.5, (0.95, 0.98, 1.0))

    cam_d = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_d)
    scene.collection.objects.link(cam)
    scene.camera = cam

    bpy.ops.mesh.primitive_plane_add(size=40.0, location=(c.x, c.y, max(0.0, lo_b.z)))
    floor = bpy.context.active_object
    fm = bpy.data.materials.new("CarStudioFloor")
    fm.use_nodes = True
    fb = fm.node_tree.nodes.get("Principled BSDF")
    fb.inputs["Base Color"].default_value = (0.24, 0.26, 0.29, 1.0)
    fb.inputs["Roughness"].default_value = 0.52
    floor.data.materials.append(fm)

    def shoot(path, loc, tgt, lens, w, h, transp=False):
        cam_d.lens = lens
        cam.location = loc
        _look_at(cam, tgt)
        scene.render.resolution_x = w
        scene.render.resolution_y = h
        scene.render.film_transparent = transp
        scene.render.image_settings.file_format = "PNG"
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    # Garage vorschau.webp (640x360 transparent -> studio gradient)
    floor.hide_render = True
    ptmp = os.path.join(tempfile.gettempdir(), "car_prev_rgba.png")
    shoot(ptmp, (c.x + span * 1.18, c.y - sy * span * 0.90, c.z + sz.z * 0.72), (c.x, c.y, c.z - sz.z * 0.02), 48.0, 640, 360, transp=True)
    rgba = Image.open(ptmp).convert("RGBA")
    sh = Image.new("RGBA", rgba.size, (0, 0, 0, 0))
    arr = np.asarray(rgba.getchannel("A"), dtype=np.float32)
    ys, xs = np.nonzero(arr > 25)
    if len(xs):
        m = Image.new("L", rgba.size, 0)
        ImageDraw.Draw(m).ellipse([int(xs.min()) + 20, int(ys.max()) - 24, int(xs.max()) - 20, int(ys.max()) + 4], fill=125)
        sh.putalpha(m.filter(ImageFilter.GaussianBlur(10)))
    sh.alpha_composite(rgba)
    vorschau_bilder.auf_hintergrund(sh).save(os.path.join(out_dir, "vorschau.webp"), "WEBP", quality=88, method=6)
    try: os.remove(ptmp)
    except OSError: pass

    if proof_path:
        floor.hide_render = False
        # 2x2 proof sheet: Hero 3/4 front-left, Side profile, Rear 3/4, Front wheel & nose close-up
        tiles = [
            ((c.x + span * 1.02, c.y - sy * span * 0.85, c.z + sz.z * 0.70), (c.x, c.y, c.z), 46.0),
            ((c.x + span * 1.38, c.y, c.z + sz.z * 0.20), (c.x, c.y, c.z), 50.0),
            ((c.x - span * 0.96, c.y + sy * span * 0.82, c.z + sz.z * 0.70), (c.x, c.y, c.z), 46.0),
            ((c.x + sz.x * 1.24, c.y - sy * sz.y * 0.44, lo_b.z + sz.z * 0.36), (c.x + sz.x * 0.22, c.y - sy * sz.y * 0.26, lo_b.z + sz.z * 0.28), 52.0),
        ]
        imgs = []
        for idx, (cl, ct, ln) in enumerate(tiles):
            tp = os.path.join(tempfile.gettempdir(), f"car_tile_{idx}.png")
            shoot(tp, cl, ct, ln, 640, 360, transp=False)
            imgs.append(Image.open(tp).convert("RGB"))
            try: os.remove(tp)
            except OSError: pass
        sheet = Image.new("RGB", (1280, 720), (18, 20, 24))
        sheet.paste(imgs[0], (0, 0))
        sheet.paste(imgs[1], (640, 0))
        sheet.paste(imgs[2], (0, 360))
        sheet.paste(imgs[3], (640, 360))
        os.makedirs(os.path.dirname(os.path.abspath(proof_path)), exist_ok=True)
        sheet.save(proof_path)
    print(f"  Studio renders done on {dev}")


# ---------------- Per-Car Specs & Converters ----------------

def process_car(cfg, proof_dir):
    cid = cfg["id"]
    out_dir = os.path.join(REPO, "img", "autos", cid)
    os.makedirs(out_dir, exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)
    print(f"\n=== IMPORTING {cid} ({cfg['name']}) ===")
    if cfg["kind"] == "dae":
        load_collada_into_blender(cfg["src"])
    else:
        bpy.ops.import_scene.gltf(filepath=cfg["src"])
    bpy.context.view_layer.update()

    # Keep only valid non-ground mesh objects
    all_meshes = [o for o in bpy.data.objects if o.type == "MESH" and len(o.data.polygons) > 0]
    keep = []
    for o in all_meshes:
        mn = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
        if cfg["id"] == "porsche917k" and o.name in ("Cube_086_002", "Cube_086"):
            o.hide_render = True
            continue
        if _classify_role(o.name, mn) is None:
            o.hide_render = True
            continue
        # Drop huge flat ground shadow planes
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        sx = max(p.x for p in bb) - min(p.x for p in bb)
        sy = max(p.y for p in bb) - min(p.y for p in bb)
        sz = max(p.z for p in bb) - min(p.z for p in bb)
        if sz < 0.02 and (sx > 6.0 or sy > 6.0):
            o.hide_render = True
            continue
        keep.append(o)

    lo0, hi0 = mesh_world_bounds(keep)
    # Determine rotation around Z if front is +Y vs -Y (cfg['rotate_z180'])
    len_raw = hi0.y - lo0.y
    scale_f = cfg["target_len"] / max(0.1, len_raw)
    center_xy = Vector(((lo0.x + hi0.x) * 0.5, (lo0.y + hi0.y) * 0.5, lo0.z))

    # Build centering + scaling matrix in Blender Z-up space
    rot_m = Matrix.Rotation(math.pi, 4, "Z") if cfg.get("rotate_z180") else Matrix.Identity(4)
    norm_m = rot_m @ Matrix.Diagonal((scale_f, scale_f, scale_f, 1.0)) @ Matrix.Translation(-center_xy)

    # Apply norm_m directly to objects' matrix_world (clean hierarchy bake)
    for o in keep:
        o.parent = None
        o.matrix_world = norm_m @ o.matrix_world
    bpy.context.view_layer.update()

    lo, hi = mesh_world_bounds(keep)
    # Shift Z so bottom rests at exactly Z=0.0
    dz = Matrix.Translation((0.0, 0.0, -lo.z))
    for o in keep:
        o.matrix_world = dz @ o.matrix_world
    bpy.context.view_layer.update()
    lo, hi = mesh_world_bounds(keep)
    print(f"  Normalized bounds (Blender Z-up): lo={[round(x,3) for x in lo]} hi={[round(x,3) for x in hi]} ({len(keep)} objs)")

    # Identify rotating wheel meshes (front/rear left/right) via predicate
    wheel_groups = {"fl": [], "fr": [], "rl": [], "rr": []}
    body_objs = []
    for o in keep:
        bb = [o.matrix_world @ Vector(c) for c in o.bound_box]
        c = sum(bb, Vector()) / 8.0
        sz = Vector((max(p.x for p in bb) - min(p.x for p in bb),
                     max(p.y for p in bb) - min(p.y for p in bb),
                     max(p.z for p in bb) - min(p.z for p in bb)))
        mn = o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""
        wside = cfg["wheel_match"](o.name, mn, c, sz)
        if wside in wheel_groups:
            wheel_groups[wside].append(o)
        else:
            body_objs.append(o)

    print("  Wheel counts:", {k: len(v) for k, v in wheel_groups.items()})
    assert len(wheel_groups["fl"]) > 0 and len(wheel_groups["rl"]) > 0, f"Missing left wheels on {cid}: {wheel_groups}"

    # Measure unit wheel dimensions in Blender Z-up space (nose -Y, left +X, up +Z)
    def wheel_spec(objs_w):
        wlo, whi = mesh_world_bounds(objs_w)
        ctr = (wlo + whi) * 0.5
        diam = max(whi.y - wlo.y, whi.z - wlo.z)
        wid = max(0.08, whi.x - wlo.x)
        return ctr, diam, wid

    fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
    rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
    # Diagnostics: lowest objects and wheel bottoms
    lows = []
    for o in keep:
        wlo, _ = mesh_world_bounds([o])
        lows.append((wlo.z, o.name, o.data.materials[0].name if o.data.materials and o.data.materials[0] else ""))
    lows.sort(key=lambda t: t[0])
    print("  Lowest objs:", [(round(z, 3), n, m) for z, n, m in lows[:6]])
    print(f"  FL wheel ctr={[round(x,3) for x in fl_c]} D={fl_d:.3f} W={fl_w:.3f} bot={fl_c.z - fl_d*0.5:.3f}")
    print(f"  RL wheel ctr={[round(x,3) for x in rl_c]} D={rl_d:.3f} W={rl_w:.3f} bot={rl_c.z - rl_d*0.5:.3f}")
    print("  FL objs:", [o.name for o in wheel_groups["fl"]])
    print("  RL objs:", [o.name for o in wheel_groups["rl"]])
    # Seat car on the lowest wheel bottom (if stray mesh dips below tires)
    min_wbot = min(fl_c.z - fl_d * 0.5, rl_c.z - rl_d * 0.5)
    if abs(min_wbot) > 0.015 and abs(min_wbot) < 0.25:
        dz_w = Matrix.Translation((0.0, 0.0, -min_wbot))
        for o in keep:
            o.matrix_world = dz_w @ o.matrix_world
        bpy.context.view_layer.update()
        lo, hi = mesh_world_bounds(keep)
        fl_c, fl_d, fl_w = wheel_spec(wheel_groups["fl"])
        rl_c, rl_d, rl_w = wheel_spec(wheel_groups["rl"])
        print(f"  Re-seated on tire bottom (dz={-min_wbot:+.3f}m): FL bot={fl_c.z - fl_d*0.5:.3f} RL bot={rl_c.z - rl_d*0.5:.3f}")

    # Export textures & pack auto.bin + auto_perf.bin
    tex_cache = {}
    full_parts = []
    perf_parts = []
    total_tris = 0
    for o in body_objs:
        total_tris += len(o.data.polygons)
    perf_ratio = min(0.85, max(0.14, 34000.0 / max(1.0, total_tris)))

    def append_obj_part(o, grp, role, tex_fn, extra_info, xform_extra=None, make_perf=True):
        E, I = _extract_mesh_triangles_app(o, xform_extra=xform_extra)
        if E is None or len(I) < 3:
            return
        info = {"name": o.name[:48], "rolle": role, "gruppe": grp, "tex": tex_fn}
        info.update(extra_info)
        full_parts.append((info, E, I))
        if make_perf:
            if role in ("glas", "licht") or len(o.data.polygons) < 400 or grp == "rad":
                perf_parts.append((info, E, I))
            else:
                dec = _decimate_copy(o, perf_ratio)
                Ed, Id = _extract_mesh_triangles_app(dec, xform_extra=xform_extra)
                bpy.data.objects.remove(dec, do_unlink=True)
                if Ed is not None and len(Id) >= 3:
                    perf_parts.append((info, Ed, Id))
                else:
                    perf_parts.append((info, E, I))

    for o in body_objs:
        mat = o.data.materials[0] if o.data.materials else None
        mn = mat.name if mat else ""
        role = _classify_role(o.name, mn)
        if role is None:
            continue
        tex_fn = export_material_texture(mat, out_dir, tex_cache)
        append_obj_part(o, "auto", role, tex_fn, {})

    # Left wheels normalized to unit cylinder (width 1.0 along x, diameter 1.0 in y/z, centered at origin, outer +x)
    for achse, wlist, ctr, diam, wid in (("vorn", wheel_groups["fl"], fl_c, fl_d, fl_w), ("hinten", wheel_groups["rl"], rl_c, rl_d, rl_w)):
        ux = Matrix.Diagonal((1.0 / wid, 1.0 / diam, 1.0 / diam, 1.0)) @ Matrix.Translation(-ctr)
        for o in wlist:
            mat = o.data.materials[0] if o.data.materials else None
            tex_fn = export_material_texture(mat, out_dir, tex_cache)
            append_obj_part(o, "rad", "rad", tex_fn, {"achse": achse}, xform_extra=ux, make_perf=True)

    # Convert measured dimensions to app coordinates (+x left, +y up, +z front = -y_bl)
    v_achse = -fl_c.y
    h_achse = -rl_c.y
    laenge = float(hi.y - lo.y)
    breite = float(hi.x - lo.x)
    hoehe = float(hi.z - lo.z)
    radstand = float(v_achse - h_achse)

    phys = dict(cfg["physik"])
    phys["radstand"] = round(radstand, 4)
    phys["vorderachse"] = round(v_achse, 4)
    phys["hinterachse"] = round(h_achse, 4)
    phys["laenge"] = round(laenge, 4)
    phys["breite"] = round(breite, 4)
    phys["hoehe"] = round(hoehe, 4)
    phys["reifen"] = {
        "vorn": {"radius": round(fl_d * 0.5, 4), "breite": round(fl_w, 4), "spur": round(abs(fl_c.x) * 2.0, 4), "bodenfreiheit": BODEN, "mu": cfg["mu"]},
        "hinten": {"radius": round(rl_d * 0.5, 4), "breite": round(rl_w, 4), "spur": round(abs(rl_c.x) * 2.0, 4), "bodenfreiheit": BODEN, "mu": cfg["mu"]},
    }

    _make_shadow_png(out_dir, breite, laenge)
    meta_base = {
        "name": cfg["name"],
        "kennung": cid,
        "quelle": cfg["quelle"],
        "lizenz": cfg["lizenz"],
        "koordinaten": "m; +x links, +y oben, +z vorn",
        "schatten": "shadow.png",
        "lichter": cfg["lichter"],
        "haube": cfg["haube"],
        "physik": phys,
        "steckbrief": cfg["steckbrief"],
    }
    nv, nt, np_cnt = _write_bin_and_json(out_dir, "auto.bin", "auto.json", full_parts, meta_base, is_perf=False)
    pv, pt, pp_cnt = _write_bin_and_json(out_dir, "auto_perf.bin", "auto_perf.json", perf_parts, meta_base, is_perf=True)
    with open(os.path.join(out_dir, "LIZENZ.txt"), "w", encoding="utf-8", newline="\n") as f:
        f.write(f"{cfg['name']} ({cid})\nQuelle: {cfg['quelle']}\nLizenz: {cfg['lizenz']}\nKonvertiert mit tools/import_downloads_autos.py\n")

    print(f"  EXPORTED {cid}: full={nv}v/{nt}t/{np_cnt}p | perf={pv}v/{pt}t/{pp_cnt}p | radstand={radstand:.3f}m")
    proof_p = os.path.join(proof_dir, f"auto_{cid}_proof.png") if proof_dir else ""
    render_car_studio(keep, out_dir, proof_p, lo, hi)


def make_configs(work_dir):
    return {
        "p917k": {
            "id": "porsche917k",
            "name": "Porsche 917K LM (1970, vecarz)",
            "quelle": "Downloads-Archiv (Porsche 917, vecarz / Salzburg-Livery)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "kind": "dae",
            "src": os.path.join(work_dir, "p917", "Porsche 917", "untitled.dae"),
            "target_len": 4.12,
            "rotate_z180": False,
            "mu": 1.24,
            "wheel_match": lambda n, m, c, sz: (
                None if any(x in n.lower() for x in ("caliper", "rotor", "drum", "susp", "lever", "hub", "blur")) else (
                    ("fl" if c.x > 0 else "fr") if (c.y < -0.5 and abs(c.x) > 0.45 and c.z < 0.65 and ("wheel" in n.lower() or "rim" in n.lower() or "tyre" in n.lower() or "tyre" in m.lower())) else
                    ("rl" if c.x > 0 else "rr") if (c.y > 0.5 and abs(c.x) > 0.45 and c.z < 0.65 and ("wheel" in n.lower() or "rim" in n.lower() or "tyre" in n.lower() or "tyre" in m.lower())) else None
                )
            ),
            "lichter": {
                "front": [[0.62, 0.50, 1.72, 0.14], [-0.62, 0.50, 1.72, 0.14]],
                "rueck": [[0.58, 0.56, -1.96, 0.11], [-0.58, 0.56, -1.96, 0.11]],
                "brems": [[0.58, 0.56, -1.96, 0.14], [-0.58, 0.56, -1.96, 0.14]],
            },
            "haube": {"vor": 0.65, "hoch": 0.90},
            "physik": {
                "masse": 800.0, "schwerpunktHoehe": 0.25, "a": 1.25, "b": 1.05,
                "massenVerteilung": 0.68, "lenkGrad": 38.0, "bremsVorn": 0.58,
                "cx": 0.44, "stirnflaeche": 1.48, "auftriebVorn": 0.26, "auftriebHinten": 0.40,
                "fluegelVorn": 0.14, "fluegelHinten": 0.28, "leerlauf": 1800.0, "begrenzer": 8600.0,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Legendärer Le-Mans-Sportprototyp von 1970 im roten Salzburg-Look mit luftgekühltem 12-Zylinder-Flachmotor.",
                    "en": "Legendary 1970 Le Mans sports prototype in red Salzburg livery with an air-cooled flat-12 engine.",
                    "es": "Legendario prototipo de Le Mans de 1970 con librea roja Salzburg y motor plano de 12 cilindros refrigerado por aire.",
                },
                "motor": {
                    "de": "4,5 l B12 Sauger (ca. 600 PS)",
                    "en": "4.5 L Flat-12 NA (~600 hp)",
                    "es": "4,5 L B12 atmosférico (~600 CV)",
                },
            },
        },
        "f512bb": {
            "id": "ferrari512bb",
            "name": "Ferrari 512 BB LM (1979, vecarz)",
            "quelle": "Downloads-Archiv / Sketchfab (1979 Ferrari 512 BB LM, vecarz)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "kind": "glb",
            "src": os.path.join(work_dir, "f512", "source", "Sketchfab_2026_11_04_10_34_31.glb"),
            "target_len": 4.78,
            "rotate_z180": False,
            "mu": 1.22,
            "wheel_match": lambda n, m, c, sz: (
                None if any(x in n.lower() for x in ("caliper", "rotor", "disc", "brake", "susp", "door")) else (
                    ("fl" if c.x > 0 else "fr") if (c.y < -0.6 and abs(c.x) > 0.50 and c.z < 0.65 and ("wheel" in n.lower() or "tyre" in m.lower() or "tire" in m.lower() or "rim" in m.lower())) else
                    ("rl" if c.x > 0 else "rr") if (c.y > 0.6 and abs(c.x) > 0.50 and c.z < 0.65 and ("wheel" in n.lower() or "tyre" in m.lower() or "tire" in m.lower() or "rim" in m.lower())) else None
                )
            ),
            "lichter": {
                "front": [[0.72, 0.56, 2.02, 0.14], [-0.72, 0.56, 2.02, 0.14]],
                "rueck": [[0.68, 0.64, -2.28, 0.12], [-0.68, 0.64, -2.28, 0.12]],
                "brems": [[0.68, 0.64, -2.28, 0.15], [-0.68, 0.64, -2.28, 0.15]],
            },
            "haube": {"vor": 0.85, "hoch": 0.96},
            "physik": {
                "masse": 1050.0, "schwerpunktHoehe": 0.27, "a": 1.38, "b": 1.12,
                "massenVerteilung": 0.70, "lenkGrad": 40.0, "bremsVorn": 0.56,
                "cx": 0.42, "stirnflaeche": 1.72, "auftriebVorn": 0.28, "auftriebHinten": 0.42,
                "fluegelVorn": 0.18, "fluegelHinten": 0.34, "leerlauf": 1400.0, "begrenzer": 7400.0,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Langstrecken-Silhouette-GT von 1979 mit flacher Keilnase, breiten Kotflügeln und charakteristischem 12-Zylinder-Boxermotor.",
                    "en": "1979 endurance silhouette GT with a low wedge nose, wide fenders and a signature flat-12 engine.",
                    "es": "GT de resistencia de 1979 con morro bajo en cuña, aletas anchas y motor plano de 12 cilindros.",
                },
                "motor": {
                    "de": "4,9 l B12 Sauger (ca. 470 PS)",
                    "en": "4.9 L Flat-12 NA (~470 hp)",
                    "es": "4,9 L B12 atmosférico (~470 CV)",
                },
            },
        },
        "sf26": {
            "id": "ferrarisf26",
            "name": "Ferrari SF-26 F1 (2026)",
            "quelle": "Downloads-Archiv / Sketchfab (Ferrari SF-26 F1)",
            "lizenz": "Quelle / Lizenz vor Veröffentlichung prüfen (siehe LIZENZ.txt)",
            "kind": "glb",
            "src": os.path.join(work_dir, "sf26", "source", "Sketchfab_2026_10_12_22_34_36.glb"),
            "target_len": 5.40,
            "rotate_z180": False,
            "mu": 1.48,
            "wheel_match": lambda n, m, c, sz: (
                None if any(x in n.lower() for x in ("caliper", "disc", "hub_caliper", "steering", "dial", "susp", "wishbone")) else (
                    ("fl" if c.x > 0 else "fr") if (c.y < -0.8 and abs(c.x) > 0.55 and max(sz.y, sz.z) > 0.35 and ("tyre" in n.lower() or "tyre" in m.lower() or "wheel_hub" in m.lower())) else
                    ("rl" if c.x > 0 else "rr") if (c.y > 0.8 and abs(c.x) > 0.55 and max(sz.y, sz.z) > 0.35 and ("tyre" in n.lower() or "tyre" in m.lower() or "wheel_hub" in m.lower())) else None
                )
            ),
            "lichter": {
                "front": [],
                "rueck": [[0.0, 0.58, -2.62, 0.10]],
                "brems": [[0.0, 0.58, -2.62, 0.13]],
            },
            "haube": {"vor": 0.40, "hoch": 1.12},
            "physik": {
                "masse": 768.0, "schwerpunktHoehe": 0.24, "a": 1.98, "b": 1.42,
                "massenVerteilung": 0.72, "lenkGrad": 34.0, "bremsVorn": 0.60,
                "cx": 0.68, "stirnflaeche": 1.46, "auftriebVorn": 1.35, "auftriebHinten": 1.75,
                "fluegelVorn": 1.10, "fluegelHinten": 1.50, "leerlauf": 3500.0, "begrenzer": 13000.0,
            },
            "steckbrief": {
                "charakter": {
                    "de": "Moderner Formel-1-Bolide der Saison 2026 mit aktiver Aerodynamik, extremem Abtrieb und messerscharfem Einlenken.",
                    "en": "Modern 2026 Formula 1 challenger with massive downforce and razor-sharp turn-in.",
                    "es": "Monoplaza de Fórmula 1 de 2026 con enorme carga aerodinámica y entrada en curva muy precisa.",
                },
                "motor": {
                    "de": "1,6 l V6 Turbo-Hybrid (ca. 1000 PS)",
                    "en": "1.6 L V6 Turbo-Hybrid (~1000 hp)",
                    "es": "1,6 L V6 Turbo Híbrido (~1000 CV)",
                },
            },
        },
    }


def main():
    args = parse_args()
    cfgs = make_configs(args.work)
    keys = [k.strip() for k in args.only.split(",") if k.strip()]
    for k in keys:
        if k not in cfgs:
            raise SystemExit(f"Unknown car key: {k}")
        process_car(cfgs[k], args.proof_dir)


if __name__ == "__main__":
    main()
