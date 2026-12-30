#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""OmegaSim v2.1.32 — Universal 3D Wheel Truing (Eliminates Axial & Radial Wheel Wobble).

Root cause fixed across all affected cars (porsche917k, audirs5, mc12gt1, ferrari499p,
ferrarisf26, ferrari296gt3, vantagegte, kaefer, countach89, formel26, amggt, caravelle,
fusca, gt3, spider, bmwm4gt3, mustanggt3, p992gt3r):
1. Many imported 3D race cars have baked static camber (1.0 - 4.0 deg) and/or toe baked directly
   into their wheel meshes, plus off-center rim/tyre centroids (2 - 15 mm) and oval distortion
   from bounding-box normalization of tilted wheels. Because OmegaSim spins wheels purely around
   the local X axis (vfRx(raddreh)), any baked tilt produces violent side-to-side axial wobble
   (up to 45 mm peak-to-peak!) and any YZ offset produces radial up-and-down hopping ("Eiern").
2. Using a 36-sector outer-envelope sinusoid & circle fit (100% immune to spoke count or vertex
   density!), this tool:
   - Computes exact true spin axis (camber, toe) in physical meters and rigidly rotates wheel
     positions & normals so spin axis === (1, 0, 0).
   - Centers (y, z) onto exact (0, 0) while moving small asymmetric sub-parts (e.g. valve stems)
     rigidly with their parent wheel.
   - Equalizes any oval dy != dz distortion on tilted tyres back to a true circle.
   - Fixes porsche917k's stationary front center-lock nuts (silver011/silver10) and front/rear
     rotors/calipers/hubs that sat 4-8 cm above the wheel centers due to bodenfreiheit=0.04 and
     model rake: moves silver011 onto the rotating front wheel (dead-center!) and lowers hubs/
     rotors/calipers to exact wheel centers.
3. Updates BOTH auto.bin (float32) AND auto_perf.bin (k16) identically for every fixed car.
"""
import json
import math
import os
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bin_kompakt

AUTOS_DIR = os.path.join(REPO, "img", "autos")

TARGET_CARS = [
    "porsche917k",
    "audirs5",
    "mc12gt1",
    "ferrari499p",
    "ferrarisf26",
    "ferrari296gt3",
    "vantagegte",
    "kaefer",
    "countach89",
    "formel26",
    "amggt",
    "caravelle",
    "fusca",
    "gt3",
    "spider",
    "bmwm4gt3",
    "mustanggt3",
    "p992gt3r",
]


def _rot_vec_to_x(axis):
    """Minimal 3x3 rotation matrix mapping unit vector `axis` (with axis[0] > 0) to (1, 0, 0)."""
    ax = np.asarray(axis, dtype=np.float64)
    ax = ax / max(1e-12, float(np.linalg.norm(ax)))
    if ax[0] < 0:
        ax = -ax
    tgt = np.array([1.0, 0.0, 0.0])
    v = np.cross(ax, tgt)
    s = float(np.linalg.norm(v))
    c = float(np.dot(ax, tgt))
    if s < 1e-9:
        return np.eye(3)
    vx = np.array([[0.0, -v[2], v[1]], [v[2], 0.0, -v[0]], [-v[1], v[0], 0.0]])
    return np.eye(3) + vx + (vx @ vx) * ((1.0 - c) / (s * s))


def _fit_envelope(Pm):
    """36-sector outer-envelope circle & lip plane fit in physical meters."""
    rs = np.hypot(Pm[:, 1], Pm[:, 2])
    rmax = float(rs.max())
    if rmax < 0.05:
        return None
    ang = np.arctan2(Pm[:, 1], Pm[:, 2])

    sec_r = []
    for s in range(36):
        a0 = -np.pi + s * (2.0 * np.pi / 36.0)
        a1 = a0 + (2.0 * np.pi / 36.0)
        m = (ang >= a0) & (ang < a1) & (rs > 0.65 * rmax)
        if m.any():
            sec_r.append(Pm[m][np.argmax(rs[m])])
    if len(sec_r) < 30:
        return None

    SP = np.array(sec_r)
    A = np.column_stack([2.0 * SP[:, 1], 2.0 * SP[:, 2], np.ones(len(SP))])
    sol, *_ = np.linalg.lstsq(A, SP[:, 1] ** 2 + SP[:, 2] ** 2, rcond=None)
    cy, cz = float(sol[0]), float(sol[1])
    R_c = float(np.sqrt(max(0.0, sol[2] + cy ** 2 + cz ** 2)))
    r_std = float(np.std(np.hypot(SP[:, 1] - cy, SP[:, 2] - cz) - R_c) * 1000.0)

    ys_c = Pm[:, 1] - cy
    zs_c = Pm[:, 2] - cz
    rs_c = np.hypot(ys_c, zs_c)
    ang_c = np.arctan2(ys_c, zs_c)

    def fit_lip(use_max):
        pts = []
        for s in range(36):
            a0 = -np.pi + s * (2.0 * np.pi / 36.0)
            a1 = a0 + (2.0 * np.pi / 36.0)
            m = (ang_c >= a0) & (ang_c < a1) & (rs_c > 0.72 * R_c)
            if m.any():
                sub = Pm[m]
                idx = np.argmax(sub[:, 0]) if use_max else np.argmin(sub[:, 0])
                pts.append(sub[idx])
        if len(pts) < 30:
            return None
        LP = np.array(pts)
        Ap = np.column_stack([np.ones(len(LP)), LP[:, 1] - cy, LP[:, 2] - cz])
        ps, *_ = np.linalg.lstsq(Ap, LP[:, 0], rcond=None)
        pred = Ap @ ps
        rms_mm = float(np.sqrt(((LP[:, 0] - pred) ** 2).mean()) * 1000.0)
        ky, kz = float(ps[1]), float(ps[2])
        p2p = 2.0 * R_c * math.hypot(ky, kz) * 1000.0
        return {"ky": ky, "kz": kz, "p2p": p2p, "rms": rms_mm}

    fits = [f for f in (fit_lip(True), fit_lip(False)) if f is not None]
    if not fits:
        return None
    best = min(fits, key=lambda f: f["rms"])
    if len(fits) == 2 and fits[0]["rms"] < 4.0 and fits[1]["rms"] < 4.0:
        if abs(fits[0]["ky"] - fits[1]["ky"]) < 0.025 and abs(fits[0]["kz"] - fits[1]["kz"]) < 0.025:
            best = {
                "ky": 0.5 * (fits[0]["ky"] + fits[1]["ky"]),
                "kz": 0.5 * (fits[0]["kz"] + fits[1]["kz"]),
                "p2p": 0.5 * (fits[0]["p2p"] + fits[1]["p2p"]),
                "rms": min(fits[0]["rms"], fits[1]["rms"]),
            }
    return {
        "R": R_c, "cy": cy, "cz": cz, "rad_p2p": 2.0 * math.hypot(cy, cz) * 1000.0,
        "r_std": r_std, "ky": best["ky"], "kz": best["kz"],
        "ax_p2p": best["p2p"], "rms": best["rms"],
    }


def _apply_rigid(Pm, N, R, dcy, dcz, pivot=None):
    if pivot is None:
        pivot = np.array([0.0, 0.0, 0.0])
    Pm2 = ((R @ (Pm - pivot).T).T) + pivot
    Pm2[:, 1] -= dcy
    Pm2[:, 2] -= dcz
    N2 = (R @ N.T).T
    nlen = np.maximum(1e-8, np.linalg.norm(N2, axis=1))
    N2 = N2 / nlen[:, None]
    return Pm2, N2


def _true_axle_parts(parts_data, bw, diam, cid, ax):
    """Trues all wheel parts belonging to one axle (`parts_data`: list of (t, E_p, I_p)).
    Returns updated list of (t, E_p_new, I_p) and number of parts changed."""
    # Convert every part to physical meters
    phys = []
    fits = []
    for t, E_p, I_p in parts_data:
        P = E_p[:, :3].astype(np.float64)
        N = E_p[:, 3:6].astype(np.float64)
        Pm = np.column_stack([P[:, 0] * bw, P[:, 1] * diam, P[:, 2] * diam])
        phys.append([Pm, N])
        fits.append(_fit_envelope(Pm))

    # Determine axle-wide primary tilt (from the cleanest large tyre/rim part!)
    # Used for companion sub-parts (valve stems, small nuts, partial rings) and rigid-assembly cars (audirs5, ferrarisf26)
    clean_large = [
        (i, f) for i, f in enumerate(fits)
        if f is not None and f["R"] > 0.16 and f["rms"] < 4.5
    ]
    axle_ky = axle_kz = 0.0
    if clean_large:
        # Weighted by R / (rms + 0.5)
        ws = [f["R"] / (f["rms"] + 0.5) for _, f in clean_large]
        wsum = sum(ws)
        axle_ky = sum(w * f["ky"] for w, (_, f) in zip(ws, clean_large)) / wsum
        axle_kz = sum(w * f["kz"] for w, (_, f) in zip(ws, clean_large)) / wsum

    # Decide if the entire axle shares ONE coherent rigid tilt (like audirs5, ferrarisf26, porsche917k, ferrari499p)
    # vs parts with individual sub-part tilts (like mc12gt1 generic_tread or ferrari296gt3 rim vs tyre)!
    changed = 0
    # Pass 1: Rigidly rotate each part (using own clean fit if valid, else axle fit)
    R_axle = _rot_vec_to_x([1.0, -axle_ky, -axle_kz]) if math.hypot(axle_ky, axle_kz) > 0.002 else np.eye(3)

    for idx, ((t, E_p, I_p), (Pm, N), f) in enumerate(zip(parts_data, phys, fits)):
        # Rotate around origin (0,0,0) in physical meters so x-offset of sidewall shifts (y,z) back to (0,0)!
        if f is not None and ((f["rms"] < 6.0 and f["ax_p2p"] > 1.2) or (f["rms"] < 9.0 and f["ax_p2p"] > 15.0)):
            R_p = _rot_vec_to_x([1.0, -f["ky"], -f["kz"]])
            Pm, N = _apply_rigid(Pm, N, R_p, 0.0, 0.0)
            changed += 1
        elif math.hypot(axle_ky, axle_kz) > 0.002 and (f is None or f["rms"] >= 6.0):
            # Asymmetric sub-part (ValveStem) OR spoke-perturbed rim: rotate rigidly WITH the clean tyre axle!
            Pm, N = _apply_rigid(Pm, N, R_axle, 0.0, 0.0)
            changed += 1
        phys[idx] = [Pm, N]

    # Iterative refinement (3 passes) for axial residual (e.g. vantagegte / mc12gt1 where initial large tilt distorted sector ring)
    for _it in range(3):
        for idx, ((t, E_p, I_p), (Pm, N)) in enumerate(zip(parts_data, phys)):
            f2 = _fit_envelope(Pm)
            if f2 is not None and f2["rms"] < 6.0 and f2["ax_p2p"] > 0.8:
                R2 = _rot_vec_to_x([1.0, -f2["ky"], -f2["kz"]])
                Pm, N = _apply_rigid(Pm, N, R2, 0.0, 0.0)
                phys[idx] = [Pm, N]
                changed += 1

    # Pass 2: Exact radial centering (y, z) -> (0, 0) + elliptical de-squash!
    # First compute primary rim/tyre radial shift so asymmetric sub-parts follow their parent rim rigidly
    parent_dcy = parent_dcz = 0.0
    for idx, (Pm, N) in enumerate(phys):
        f = _fit_envelope(Pm)
        if f is not None and f["R"] > 0.16 and f["r_std"] < 4.5:
            parent_dcy, parent_dcz = f["cy"], f["cz"]
            break

    for idx, ((t, E_p, I_p), (Pm, N)) in enumerate(zip(parts_data, phys)):
        f = _fit_envelope(Pm)
        if f is not None and f["r_std"] < 6.0 and f["rad_p2p"] > 0.5:
            Pm[:, 1] -= f["cy"]
            Pm[:, 2] -= f["cz"]
            changed += 1
            # Equalize elliptical squash (dy != dz) caused by tilted bounding-box normalization
            dy = float(Pm[:, 1].max() - Pm[:, 1].min())
            dz = float(Pm[:, 2].max() - Pm[:, 2].min())
            if dy > 0.15 and dz > 0.15 and abs(dy - dz) / max(dy, dz) > 0.004:
                dm = 0.5 * (dy + dz)
                Pm[:, 1] *= (dm / dy)
                Pm[:, 2] *= (dm / dz)
                changed += 1
        elif f is None and math.hypot(parent_dcy, parent_dcz) > 0.0005:
            Pm[:, 1] -= parent_dcy
            Pm[:, 2] -= parent_dcz
            changed += 1
        phys[idx] = [Pm, N]

    # Pass 3: Re-normalize outer wheel diameter to exact 1.000 ([-0.5, +0.5]) so tyres sit flush on asphalt!
    max_r_all = max(float(np.hypot(Pm[:, 1], Pm[:, 2]).max()) for Pm, _ in phys)
    target_r = 0.5 * diam
    r_scale = (target_r / max_r_all) if (max_r_all > 0.1 and abs(max_r_all - target_r) / target_r > 0.005) else 1.0

    # Also ensure axial width fits cleanly inside [-0.5, +0.5] (clamp extreme x shift only if oversized)
    all_x = np.concatenate([Pm[:, 0] for Pm, _ in phys])
    dx_all = float(all_x.max() - all_x.min())
    cx_all = 0.5 * float(all_x.max() + all_x.min())
    x_shift = cx_all if abs(cx_all) > 0.008 else 0.0
    x_scale = (bw / dx_all) if (dx_all > bw * 1.03) else 1.0

    out = []
    for (t, E_p, I_p), (Pm, N) in zip(parts_data, phys):
        E_new = E_p.copy()
        Pm_s = Pm.copy()
        Pm_s[:, 0] = (Pm_s[:, 0] - x_shift) * x_scale
        Pm_s[:, 1] *= r_scale
        Pm_s[:, 2] *= r_scale
        E_new[:, 0] = (Pm_s[:, 0] / max(1e-5, bw)).astype(np.float32)
        E_new[:, 1] = (Pm_s[:, 1] / max(1e-5, diam)).astype(np.float32)
        E_new[:, 2] = (Pm_s[:, 2] / max(1e-5, diam)).astype(np.float32)
        E_new[:, 3:6] = N.astype(np.float32)
        out.append((t, E_new, I_p))
    return out, changed


def _fix_porsche917k_hubs(parts_list, meta):
    """Idempotent hub/nut alignment on porsche917k."""
    # Already applied if silver011 is already in gruppe='rad'
    if any(t.get("name") == "silver011" and t.get("gruppe") == "rad" for t, _, _ in parts_list):
        return parts_list
    reifen = meta["physik"]["reifen"]
    rv = reifen["vorn"]
    rh = reifen["hinten"]
    boden = 0.5 * (float(rv.get("bodenfreiheit", 0.04)) + float(rh.get("bodenfreiheit", 0.04)))
    dy_front = float(rv["radius"]) - (0.331 + boden)   # ~ -0.0786 m
    dy_rear = float(rh["radius"]) - (0.3125 + boden)   # ~ -0.0400 m
    spur_v_half = 0.5 * float(rv["spur"])
    bw_v = float(rv["breite"])
    diam_v = 2.0 * float(rv["radius"])
    za_v = float(meta["physik"]["vorderachse"])

    front_names = {
        "black_m08", "black_m010",
        "por_17_962c_87_caliperlf_lod0_caliperLF_caliper_",
        "por_17_962c_87_caliperrf_lod0_caliperRF_caliper_",
        "por_17_962c_87_rotorlf_lod0_rotorLF_drum_",
        "por_17_962c_87_rotorlf_lod0_rotorLF_rotor_",
        "por_17_962c_87_rotorrf_lod0_rotorRF_drum_",
        "por_17_962c_87_rotorrf_lod0_rotorRF_rotor_",
    }
    rear_names = {
        "black_m09", "black_m011",
        "por_17_962c_87_caliperlr_lod0_caliperLR_caliper_",
        "por_17_962c_87_caliperrr_lod0_caliperRR_caliper_",
        "por_17_962c_87_rotorlr_lod0_rotorLR_drum_",
        "por_17_962c_87_rotorlr_lod0_rotorLR_rotor_",
        "por_17_962c_87_rotorrr_lod0_rotorRR_drum_",
        "por_17_962c_87_rotorrr_lod0_rotorRR_rotor_",
    }

    out = []
    for t, E_p, I_p in parts_list:
        nm = t.get("name", "")
        if nm == "silver10":
            # Drop right-side stationary duplicate of center-lock nut (left silver011 becomes mirrored rad!)
            continue
        if nm == "silver011":
            # Convert center-lock nut into centered front wheel part so it steers & spins with front rims!
            E_n = E_p.copy()
            cy = 0.5 * float(E_n[:, 1].min() + E_n[:, 1].max())
            cz = 0.5 * float(E_n[:, 2].min() + E_n[:, 2].max())
            E_n[:, 0] = (E_n[:, 0] - spur_v_half) / bw_v
            E_n[:, 1] = (E_n[:, 1] - cy) / diam_v
            E_n[:, 2] = (E_n[:, 2] - cz) / diam_v
            nt = dict(t)
            nt["gruppe"] = "rad"
            nt["rolle"] = "rad"
            nt["achse"] = "vorn"
            out.append((nt, E_n, I_p))
            continue
        if nm in front_names:
            E_n = E_p.copy()
            E_n[:, 1] += dy_front
            out.append((t, E_n, I_p))
            continue
        if nm in rear_names:
            E_n = E_p.copy()
            E_n[:, 1] += dy_rear
            out.append((t, E_n, I_p))
            continue
        out.append((t, E_p, I_p))
    return out


def process_file(cid, jf, bf, is_perf, reifen_meta, full_meta):
    meta, E_all, I_all = bin_kompakt.lesen(jf, bf)
    # Extract all parts cleanly
    parts_list = []
    for t in meta["teile"]:
        e0 = int(t.get("ecke0", 0))
        i0 = int(t.get("index0", 0))
        ni = int(t.get("indizes", 0))
        if ni < 3:
            continue
        loc = I_all[i0:i0 + ni].astype(np.uint32)
        vmax = int(loc.max()) + 1
        E_p = E_all[e0:e0 + vmax].copy()
        info = {k: v for k, v in t.items() if k not in ("ecke0", "ecken", "index0", "indizes")}
        parts_list.append((info, E_p, loc))

    if cid == "porsche917k":
        parts_list = _fix_porsche917k_hubs(parts_list, full_meta)

    # Group rad parts by achse
    rad_by_ax = {}
    for idx, (t, E_p, I_p) in enumerate(parts_list):
        if t.get("gruppe") == "rad":
            ax = t.get("achse") or "alle"
            rad_by_ax.setdefault(ax, []).append(idx)

    total_changed = 0
    for ax, idxs in rad_by_ax.items():
        r_info = reifen_meta.get(ax) or reifen_meta.get("vorn") or {"breite": 0.30, "radius": 0.32}
        bw = float(r_info.get("breite", 0.30))
        diam = 2.0 * float(r_info.get("radius", 0.32))
        sub = [parts_list[i] for i in idxs]
        sub_new, ch = _true_axle_parts(sub, bw, diam, cid, ax)
        total_changed += ch
        for i, item in zip(idxs, sub_new):
            parts_list[i] = item

    # Re-pack contiguous buffer with exact ecken
    e_chunks, i_chunks, teile_out = [], [], []
    e0 = i0 = 0
    for info, E_p, I_p in parts_list:
        nt = dict(info)
        nt["ecke0"] = int(e0)
        nt["ecken"] = int(len(E_p))
        nt["index0"] = int(i0)
        nt["indizes"] = int(len(I_p))
        teile_out.append(nt)
        e_chunks.append(E_p.astype(np.float32))
        i_chunks.append(I_p.astype(np.uint16))
        e0 += len(E_p)
        i0 += len(I_p)

    E_tot = np.concatenate(e_chunks, axis=0)
    I_tot = np.concatenate(i_chunks, axis=0)
    meta_out = {k: v for k, v in meta.items() if k not in ("format", "quant")}
    meta_out["ecken"] = int(len(E_tot))
    meta_out["indizes"] = int(len(I_tot))
    meta_out["teile"] = teile_out
    if is_perf and meta.get("format") == "k16":
        meta_out, raw = bin_kompakt.packen(meta_out, E_tot, I_tot)
    else:
        meta_out, raw = bin_kompakt.float_bytes(meta_out, E_tot, I_tot)

    with open(bf, "wb") as f:
        f.write(raw)
    with open(jf, "w", encoding="utf-8", newline="\n") as f:
        json.dump(meta_out, f, ensure_ascii=False, indent=1)
    return total_changed


def main():
    cars = sys.argv[1].split(",") if len(sys.argv) > 1 else TARGET_CARS
    print(f"=== Truing wheels across {len(cars)} cars (auto.bin + auto_perf.bin) ===", flush=True)
    for cid in cars:
        cdir = os.path.join(AUTOS_DIR, cid)
        aj = os.path.join(cdir, "auto.json")
        ab = os.path.join(cdir, "auto.bin")
        pj = os.path.join(cdir, "auto_perf.json")
        pb = os.path.join(cdir, "auto_perf.bin")
        full_meta = json.load(open(aj, encoding="utf-8"))
        reifen = (full_meta.get("physik") or {}).get("reifen") or full_meta.get("reifen") or {}
        ch_a = process_file(cid, aj, ab, False, reifen, full_meta)
        ch_p = process_file(cid, pj, pb, True, reifen, full_meta) if (os.path.isfile(pj) and os.path.isfile(pb)) else 0
        print(f"  [TRUED] {cid:16s}: auto_ops={ch_a:2d} | perf_ops={ch_p:2d}", flush=True)
    print("=== WHEEL TRUING COMPLETE ===", flush=True)


if __name__ == "__main__":
    main()
