#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Audits, calibrates, and 3D-raycast-verifies WebGL bonnet camera views (haube)
for ALL 45 drivable cars in OmegaSim (excluding rcflug).

Preserves the 4 intentional custom cameras untouched:
  - caravelle, fusca, kaefer (onboard interior cameras with seite/fovH)
  - formel26 (F1 T-cam above airbox)

Usage:
    python tools/kamera_audit.py --apply   # Calibrate auto.json haube
    python tools/kamera_audit.py --check   # Strict 3D raycast verification (exit 1 on any issue)
"""
import argparse
import io
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS_DIR = os.path.join(REPO, "img", "autos")

SKIP = {"rcflug", "rcflug_p51", "rcflug_jet", "rcflug_stunt", "rcheli_ec135"}
# Intentional custom onboard / T-cam haube entries that must NOT be overwritten
PRESERVE_HAUBE = {"caravelle", "fusca", "kaefer", "formel26"}


def load_car_tris(car_dir, include_glass=False):
    meta = json.load(open(os.path.join(car_dir, "auto.json"), encoding="utf-8"))
    raw = open(os.path.join(car_dir, "auto.bin"), "rb").read()
    idx_off = int(meta.get("indexAb", 0))
    tris = []
    for t in meta.get("teile", []):
        r = str(t.get("rolle", ""))
        g = str(t.get("gruppe", ""))
        if r == "rad" or g == "rad":
            continue
        if not include_glass and r in ("glas", "scheibe", "scheinwerferglas"):
            continue
        e0, ec = int(t.get("ecke0", 0)), int(t.get("ecken", 0))
        i0, ic = int(t.get("index0", 0)), int(t.get("indizes", 0))
        if ec <= 0 or ic < 3:
            continue
        v = np.frombuffer(raw, dtype="<f4", count=ec * 8, offset=e0 * 32).reshape(ec, 8)[:, :3]
        idx = np.frombuffer(raw, dtype="<u2", count=ic, offset=idx_off + i0 * 2).reshape(-1, 3)
        pt = v[idx]
        if len(pt):
            tris.append(pt)
    if not tris:
        return meta, np.zeros((0, 3, 3), dtype=np.float32)
    return meta, np.vstack(tris).astype(np.float32)


def raycast_tris(orig, direction, tris, max_t=5.0, min_t=0.03):
    """Möller-Trumbore ray-triangle intersection (double-sided). Returns closest hit distance or None."""
    if len(tris) == 0:
        return None
    o = np.asarray(orig, dtype=np.float32)
    d = np.asarray(direction, dtype=np.float32)
    d = d / (np.linalg.norm(d) + 1e-12)
    v0 = tris[:, 0, :]
    v1 = tris[:, 1, :]
    v2 = tris[:, 2, :]
    e1 = v1 - v0
    e2 = v2 - v0
    h = np.cross(d[None, :], e2)
    a = np.einsum("ij,ij->i", e1, h)
    ok = np.abs(a) > 1e-7
    if not ok.any():
        return None
    f = np.zeros_like(a)
    f[ok] = 1.0 / a[ok]
    s = o[None, :] - v0
    u = f * np.einsum("ij,ij->i", s, h)
    ok &= (u >= 0.0) & (u <= 1.0)
    if not ok.any():
        return None
    q = np.cross(s, e1)
    v = f * np.einsum("j,ij->i", d, q)
    ok &= (v >= 0.0) & (u + v <= 1.0)
    if not ok.any():
        return None
    t = f * np.einsum("ij,ij->i", e2, q)
    ok &= (t >= min_t) & (t <= max_t)
    if not ok.any():
        return None
    return float(t[ok].min())


def surf_y_xz(qx, qz, tris):
    """Exact barycentric max Y surface height at (qx, qz) over tris."""
    if len(tris) == 0:
        return -1.0
    p0, p1, p2 = tris[:, 0, :], tris[:, 1, :], tris[:, 2, :]
    txmin = np.minimum(np.minimum(p0[:, 0], p1[:, 0]), p2[:, 0])
    txmax = np.maximum(np.maximum(p0[:, 0], p1[:, 0]), p2[:, 0])
    tzmin = np.minimum(np.minimum(p0[:, 2], p1[:, 2]), p2[:, 2])
    tzmax = np.maximum(np.maximum(p0[:, 2], p1[:, 2]), p2[:, 2])
    m = (txmin <= qx) & (txmax >= qx) & (tzmin <= qz) & (tzmax >= qz)
    if not m.any():
        return -1.0
    a, b, c = p0[m], p1[m], p2[m]
    v0x, v0z = c[:, 0] - a[:, 0], c[:, 2] - a[:, 2]
    v1x, v1z = b[:, 0] - a[:, 0], b[:, 2] - a[:, 2]
    v2x, v2z = qx - a[:, 0], qz - a[:, 2]
    dot00 = v0x * v0x + v0z * v0z
    dot01 = v0x * v1x + v0z * v1z
    dot02 = v0x * v2x + v0z * v2z
    dot11 = v1x * v1x + v1z * v1z
    dot12 = v1x * v2x + v1z * v2z
    denom = dot00 * dot11 - dot01 * dot01
    ok = np.abs(denom) > 1e-10
    if not ok.any():
        return -1.0
    inv = np.where(ok, 1.0 / np.where(ok, denom, 1.0), 0.0)
    u = (dot11 * dot02 - dot01 * dot12) * inv
    vv = (dot00 * dot12 - dot01 * dot02) * inv
    hit = ok & (u >= -1e-4) & (vv >= -1e-4) & (u + vv <= 1.0001)
    if not hit.any():
        return -1.0
    ys = a[hit, 1] + u[hit] * (c[hit, 1] - a[hit, 1]) + vv[hit] * (b[hit, 1] - a[hit, 1])
    return float(ys.max())


def profile_car(tris_all):
    verts = tris_all.reshape(-1, 3)
    by_min, by_max = float(verts[:, 1].min()), float(verts[:, 1].max())
    bz_min, bz_max = float(verts[:, 2].min()), float(verts[:, 2].max())
    L = bz_max - bz_min
    z_mid = 0.5 * (bz_min + bz_max)
    cx_m = (
        (np.minimum(np.minimum(tris_all[:, 0, 0], tris_all[:, 1, 0]), tris_all[:, 2, 0]) <= 0.22)
        & (np.maximum(np.maximum(tris_all[:, 0, 0], tris_all[:, 1, 0]), tris_all[:, 2, 0]) >= -0.22)
    )
    ctris = tris_all[cx_m]
    zs = np.linspace(bz_min + 0.05 * L, bz_max - 0.05 * L, 60)
    ys = np.array([max(surf_y_xz(-0.15, z, ctris), surf_y_xz(0.0, z, ctris), surf_y_xz(0.15, z, ctris)) for z in zs])
    cab_m = (zs >= z_mid - 0.25 * L) & (zs <= z_mid + 0.18 * L)
    y_roof = float(ys[cab_m].max()) if cab_m.any() else by_max
    hood_m = (zs >= bz_max - 0.30 * L) & (zs <= bz_max - 0.10 * L) & (ys > 0.2)
    y_hood = float(np.median(ys[hood_m])) if hood_m.any() else y_roof * 0.65
    thresh = y_hood + 0.22 * (y_roof - y_hood)
    peak_i = int(np.argmax(np.where(cab_m, ys, -1.0)))
    z_ws = float(zs[peak_i] + 0.18 * L)
    for i in range(peak_i, len(zs)):
        if ys[i] > 0.1 and ys[i] <= thresh:
            z_ws = float(zs[i])
            break
    return {
        "by_min": by_min, "by_max": by_max,
        "bz_min": bz_min, "bz_max": bz_max,
        "L": L, "z_mid": z_mid,
        "y_roof": y_roof, "y_hood": y_hood, "z_ws": z_ws,
        "zs": zs, "ys": ys, "ctris": ctris,
    }


def compute_bonnet_haube(car_id, prof, tris_opaque):
    zs, ys, ctris = prof["zs"], prof["ys"], prof["ctris"]
    L, z_mid, bz_max, z_ws, y_hood = prof["L"], prof["z_mid"], prof["bz_max"], prof["z_ws"], prof["y_hood"]

    prop_vor = min(bz_max - 0.22 * L, max(z_ws + 0.14, z_mid + 0.14 * L))
    if car_id == "spider":
        prop_vor = 1.24

    def eval_clear(vy, vz):
        for dx in (-0.10, 0.0, 0.10):
            for pitch_deg in (0.0, -2.0):
                pr = math.radians(pitch_deg)
                if raycast_tris((dx, vy, vz), (0.0, math.sin(pr), math.cos(pr)), tris_opaque, max_t=bz_max - vz + 0.5, min_t=0.03) is not None:
                    return False
        return True

    for _ in range(10):
        y_at_vor = max(surf_y_xz(-0.15, prop_vor, ctris), surf_y_xz(0.0, prop_vor, ctris), surf_y_xz(0.15, prop_vor, ctris))
        if y_at_vor < 0.2:
            y_at_vor = y_hood
        ahead_m = (zs >= prop_vor - 0.06) & (zs <= bz_max)
        max_ahead = float(ys[ahead_m].max()) if ahead_m.any() else y_hood
        prop_hoch = max(y_at_vor + 0.16, max_ahead + 0.12)
        if eval_clear(prop_hoch, prop_vor):
            break
        prop_vor = min(bz_max - 0.18 * L, prop_vor + 0.08)
        prop_hoch += 0.03

    for _ in range(8):
        if eval_clear(prop_hoch, prop_vor):
            break
        prop_hoch += 0.03

    return {"vor": round(prop_vor, 2), "hoch": round(prop_hoch, 2)}


def verify_haube_rays(haube, bz_max, tris_opaque, is_onboard=False):
    if is_onboard:
        return True, ""
    vor = float(haube["vor"])
    hoch = float(haube["hoch"])
    for dx in (-0.10, 0.0, 0.10):
        for pitch_deg in (0.0, -2.0):
            pr = math.radians(pitch_deg)
            hit = raycast_tris((dx, hoch, vor), (0.0, math.sin(pr), math.cos(pr)), tris_opaque, max_t=max(0.5, bz_max - vor + 0.5), min_t=0.03)
            if hit is not None:
                return False, f"ray({dx:+.2f},{hoch:.2f},{vor:+.2f} p={pitch_deg:.0f}) hit@{hit:.2f}m"
    return True, ""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--apply", action="store_true", help="Write calibrated haube to auto.json")
    ap.add_argument("--check", action="store_true", help="Strictly verify all 45 cars")
    args = ap.parse_args()
    if not args.apply and not args.check:
        args.check = True

    cars = sorted(
        d for d in os.listdir(AUTOS_DIR)
        if os.path.isdir(os.path.join(AUTOS_DIR, d))
        and d not in SKIP
        and os.path.isfile(os.path.join(AUTOS_DIR, d, "auto.json"))
    )

    updated = 0
    issues = []

    for cid in cars:
        cdir = os.path.join(AUTOS_DIR, cid)
        meta, tris_all = load_car_tris(cdir, include_glass=True)
        _, tris_opaque = load_car_tris(cdir, include_glass=False)
        prof = profile_car(tris_all)

        pf_path = os.path.join(cdir, "auto_perf.json")
        if os.path.isfile(pf_path):
            pj = json.load(open(pf_path, encoding="utf-8"))
            if "haube" in pj and pj["haube"] is not None:
                issues.append((cid, "auto_perf.json", "unexpected haube override"))

        changed = False
        hb = meta.get("haube")
        is_onboard = isinstance(hb, dict) and ("seite" in hb)

        if args.apply and cid not in PRESERVE_HAUBE:
            new_hb = compute_bonnet_haube(cid, prof, tris_opaque)
            keep_old = False
            if isinstance(hb, dict) and "vor" in hb and "hoch" in hb and cid in {"amggt", "audirs5", "gt3", "mustanggt3", "p992gt3r"}:
                surf_cur = max(surf_y_xz(-0.15, float(hb["vor"]), prof["ctris"]), surf_y_xz(0.0, float(hb["vor"]), prof["ctris"]), surf_y_xz(0.15, float(hb["vor"]), prof["ctris"]))
                gap = float(hb["hoch"]) - surf_cur
                ok_rays, _ = verify_haube_rays(hb, prof["bz_max"], tris_opaque, False)
                if 0.12 <= gap <= 0.30 and ok_rays:
                    keep_old = True
            if not keep_old and hb != new_hb:
                meta["haube"] = new_hb
                hb = new_hb
                changed = True

        if changed:
            with io.open(os.path.join(cdir, "auto.json"), "w", encoding="utf-8", newline="\n") as f:
                json.dump(meta, f, ensure_ascii=False, indent=1)
            updated += 1

        if not isinstance(hb, dict) or "vor" not in hb or "hoch" not in hb:
            issues.append((cid, "haube", "missing haube"))
        else:
            ok_h, msg_h = verify_haube_rays(hb, prof["bz_max"], tris_opaque, is_onboard)
            if not ok_h:
                issues.append((cid, "haube", msg_h))

        tag = "ONB" if is_onboard else ("TCAM" if cid == "formel26" else "BON")
        hb_s = f"({hb['vor']:+.2f},{hb['hoch']:.2f})" if isinstance(hb, dict) else "NONE"
        print(f"  {cid:18s} [{tag:4s}] haube={hb_s:13s} | roof={prof['y_roof']:.2f} hood={prof['y_hood']:.2f} z_ws={prof['z_ws']:+.2f}")

    print(f"\nSummary: {len(cars)} cars checked | updated={updated} | issues={len(issues)}")
    for cid, fld, msg in issues:
        print(f"  FAIL {cid:18s} {fld:10s}: {msg}")
    if args.check and issues:
        sys.exit(1)


if __name__ == "__main__":
    main()
