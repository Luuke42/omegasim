#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Fixes toerner3steil scene assets WITHOUT touching the shared `matte.jpg`:
  1. Points `szene.json` tex 0 ("datei") to `"matte_ring.jpg"`.
  2. Lifts every `schotter` vertex in `szene.bin` to max(y, matte_y(x, z) + 0.00045)
     using bilinear interpolation over the `matte` grid (168x85), eliminating
     white Z-seams where flattened gravel dipped below the mat.
  3. Replaces pure black (0, 0, 0) in `palette.png` with dark slate charcoal
     (52, 56, 64) so the west pit-building wall shows real shading instead of a void.

Idempotent: safe to re-run.
Run via:
    <blender_python> tools/strecken/toerner3_szene_fix.py
"""
import io
import json
import os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
SCENE_DIR = os.path.join(REPO, "img", "strecken", "toerner3steil")
SZ_JSON = os.path.join(SCENE_DIR, "szene.json")
SZ_BIN = os.path.join(SCENE_DIR, "szene.bin")
PAL_PNG = os.path.join(SCENE_DIR, "palette.png")

SCHOTTER_MIN_CLEAR = 0.00045  # 0.045 track units above matte


def main():
    sj = json.load(open(SZ_JSON, encoding="utf-8"))

    # 1. Point tex 0 -> matte_ring.jpg
    old_tex0 = sj["texturen"][0]["datei"]
    sj["texturen"][0]["datei"] = "matte_ring.jpg"
    with io.open(SZ_JSON, "w", encoding="utf-8", newline="\n") as f:
        json.dump(sj, f, ensure_ascii=False)
    print(f"szene.json tex[0]: {old_tex0} -> {sj['texturen'][0]['datei']}")

    # 2. Lift schotter verts >= matte_y(x, z) + 0.00045
    raw = bytearray(open(SZ_BIN, "rb").read())
    n_v = sj["ecken"]
    verts = np.frombuffer(raw, dtype=np.float32, count=n_v * 8, offset=0).reshape(n_v, 8)

    matte_t = [t for t in sj["teile"] if t["name"] == "matte" and t["stufe"] == "q"][0]
    mv = verts[matte_t["ecke0"]:matte_t["ecke0"] + matte_t["ecken"]]

    ux = np.unique(np.round(mv[:, 0], 5))
    uz = np.unique(np.round(mv[:, 2], 5))
    nx, nz = len(ux), len(uz)
    assert nx * nz == len(mv), f"matte is not regular grid: {nx}x{nz} != {len(mv)}"
    grid_y = np.zeros((nz, nx), dtype=np.float32)
    ix = np.searchsorted(ux, np.round(mv[:, 0], 5))
    iz = np.searchsorted(uz, np.round(mv[:, 2], 5))
    grid_y[iz, ix] = mv[:, 1]

    def sample_matte_y(xs, zs):
        fx = np.clip((xs - ux[0]) / (ux[-1] - ux[0]) * (nx - 1), 0.0, nx - 1.0001)
        fz = np.clip((zs - uz[0]) / (uz[-1] - uz[0]) * (nz - 1), 0.0, nz - 1.0001)
        i0 = np.floor(fx).astype(np.int32)
        j0 = np.floor(fz).astype(np.int32)
        tx = fx - i0
        tz = fz - j0
        y00 = grid_y[j0, i0]
        y10 = grid_y[j0, i0 + 1]
        y01 = grid_y[j0 + 1, i0]
        y11 = grid_y[j0 + 1, i0 + 1]
        a = y00 * (1.0 - tx) + y10 * tx
        b = y01 * (1.0 - tx) + y11 * tx
        return a * (1.0 - tz) + b * tz

    sch_t = [t for t in sj["teile"] if t["name"] == "schotter" and t["stufe"] == "q"][0]
    s0, s1 = sch_t["ecke0"], sch_t["ecke0"] + sch_t["ecken"]
    sv = verts[s0:s1]
    my = sample_matte_y(sv[:, 0], sv[:, 2])
    target = my + SCHOTTER_MIN_CLEAR
    below = sv[:, 1] < target
    n_lifted = int(below.sum())
    old_min_diff = float((sv[:, 1] - my).min() * 100.0)
    if n_lifted > 0:
        sv[below, 1] = target[below]
        with open(SZ_BIN, "wb") as f:
            f.write(raw)
    new_min_diff = float((sv[:, 1] - my).min() * 100.0)
    print(f"szene.bin schotter: lifted {n_lifted}/{len(sv)} verts | min(schotter-matte) {old_min_diff:+.4f} u -> {new_min_diff:+.4f} u")

    # 3. Replace pure black (0,0,0) in palette.png with dark slate charcoal (52,56,64)
    pal_im = Image.open(PAL_PNG).convert("RGB")
    pal = np.array(pal_im, dtype=np.uint8)
    black = (pal[:, :, 0] == 0) & (pal[:, :, 1] == 0) & (pal[:, :, 2] == 0)
    n_blk = int(black.sum())
    if n_blk > 0:
        pal[black] = (52, 56, 64)
        Image.fromarray(pal, mode="RGB").save(PAL_PNG, "PNG")
    print(f"palette.png: replaced {n_blk} pure-black pixels -> (52, 56, 64)")


if __name__ == "__main__":
    main()
