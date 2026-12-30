#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Inspect downloaded MX GLB models inside Blender 5.3:
prints every mesh object, parent hierarchy, world AABB, tri count, material names,
and exports embedded images into scratch/mx_build/inspect/<bike>/ for visual audit!
"""
import io
import json
import os
import struct
import sys
import numpy as np
from PIL import Image
import bpy

SCRATCH = (
    r"C:\Users\roese\.t3\userdata\providers\antigravity"
    r"\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32"
    r"\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e"
    r"\scratch\mx_build"
)
RAW_DIR = os.path.join(SCRATCH, "raw")
INSPECT_DIR = os.path.join(SCRATCH, "inspect")


def extract_glb_images(glb_path, out_dir):
    os.makedirs(out_dir, exist_ok=True)
    with open(glb_path, "rb") as f:
        magic, _ver, _length = struct.unpack("<4sII", f.read(12))
        if magic != b"glTF":
            return []
        j_len, _ = struct.unpack("<II", f.read(8))
        gltf = json.loads(f.read(j_len).decode("utf-8"))
        b_len, _ = struct.unpack("<II", f.read(8))
        bin_buf = f.read(b_len)
    bvs = gltf.get("bufferViews", [])
    info = []
    for idx, img_def in enumerate(gltf.get("images", [])):
        bv_idx = img_def.get("bufferView")
        if bv_idx is None:
            continue
        bv = bvs[bv_idx]
        off = bv.get("byteOffset", 0)
        raw = bin_buf[off : off + bv["byteLength"]]
        im = Image.open(io.BytesIO(raw))
        nm = img_def.get("name") or f"img_{idx:02d}"
        safe = "".join(c if c.isalnum() or c in "._-" else "_" for c in nm)[:48]
        out_p = os.path.join(out_dir, f"{idx:02d}_{safe}.png")
        im.save(out_p)
        info.append({"idx": idx, "name": nm, "size": list(im.size), "mode": im.mode, "file": out_p})
    # Also map materials -> image indices
    mats_info = []
    texs = gltf.get("textures", [])
    for mi, m in enumerate(gltf.get("materials", [])):
        pbr = m.get("pbrMetallicRoughness") or {}
        bc = pbr.get("baseColorTexture")
        bc_img = texs[bc["index"]].get("source") if bc and bc["index"] < len(texs) else None
        bc_fac = pbr.get("baseColorFactor")
        mats_info.append({
            "idx": mi,
            "name": m.get("name", f"mat_{mi}"),
            "baseColorImage": bc_img,
            "baseColorFactor": bc_fac,
            "metallicFactor": pbr.get("metallicFactor"),
            "roughnessFactor": pbr.get("roughnessFactor"),
        })
    return info, mats_info


def inspect_bike(key):
    summary = json.load(open(os.path.join(RAW_DIR, "download_summary.json"), encoding="utf-8"))
    model_path = summary[key]["model_path"]
    out_dir = os.path.join(INSPECT_DIR, key)
    os.makedirs(out_dir, exist_ok=True)

    imgs_info, mats_info = ([], [])
    if model_path.lower().endswith(".glb"):
        imgs_info, mats_info = extract_glb_images(model_path, os.path.join(out_dir, "images"))

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=model_path)
    bpy.context.view_layer.update()

    objs_info = []
    all_min = np.array([1e9, 1e9, 1e9])
    all_max = np.array([-1e9, -1e9, -1e9])
    tot_tris = 0

    for o in bpy.data.objects:
        if o.type != "MESH":
            continue
        mw = o.matrix_world
        me = o.data
        pts = np.array([list(mw @ v.co) for v in me.vertices], dtype=np.float64)
        if len(pts) == 0:
            continue
        bmin = pts.min(axis=0)
        bmax = pts.max(axis=0)
        all_min = np.minimum(all_min, bmin)
        all_max = np.maximum(all_max, bmax)
        ntris = sum(max(1, len(p.vertices) - 2) for p in me.polygons)
        tot_tris += ntris
        mats = [m.name if m else "" for m in me.materials]
        # Build parent chain
        chain = []
        p = o.parent
        while p is not None:
            chain.append(p.name)
            p = p.parent
        objs_info.append({
            "name": o.name,
            "parents": chain,
            "verts": len(me.vertices),
            "tris": ntris,
            "mats": mats,
            "min": [round(float(x), 4) for x in bmin],
            "max": [round(float(x), 4) for x in bmax],
            "center": [round(float(x), 4) for x in 0.5 * (bmin + bmax)],
            "size": [round(float(x), 4) for x in (bmax - bmin)],
        })

    objs_info.sort(key=lambda d: -d["tris"])
    report = {
        "key": key,
        "model_path": model_path,
        "total_mesh_objs": len(objs_info),
        "total_tris": tot_tris,
        "bbox_min": [round(float(x), 4) for x in all_min],
        "bbox_max": [round(float(x), 4) for x in all_max],
        "bbox_size": [round(float(x), 4) for x in (all_max - all_min)],
        "images": imgs_info,
        "materials": mats_info,
        "objects": objs_info,
    }
    rep_path = os.path.join(out_dir, "report.json")
    with open(rep_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print(
        f"[{key}] {len(objs_info)} mesh objs, {tot_tris} tris, "
        f"size={report['bbox_size']}, images={len(imgs_info)}, mats={len(mats_info)} -> {rep_path}"
    )


def main():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else ["mx450f", "mx450sx", "mx125_2t"]
    for k in argv:
        inspect_bike(k)


if __name__ == "__main__":
    main()
