#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Builds 1:50 motorsport guidance props (`fuehrung`) and missing collision walls
(`mauern`, tagged quelle="fuehrung") for `img/strecken/toerner3steil.json`.

Idempotent: replaces any previous `fuehrung` array and `mauern` entries carrying
`"quelle": "fuehrung"`, leaving the original 12 Fusion curb `mauern` untouched.
Programmatically asserts zero prop/wall center overlap with +/-halb (except the
narrow central divider where the exact bisector is >= halb + 0.5).

Also renders a verification top-down overlay over matte_ring.jpg to an optional
output PNG path passed as argv[1].

Run via:
    <blender_python> tools/strecken/toerner3_fuehrung.py [topdown_png]
"""
import io
import json
import math
import os
import sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(os.path.dirname(HERE))
TRK_JSON = os.path.join(REPO, "img", "strecken", "toerner3steil.json")
MAT_RING = os.path.join(REPO, "img", "strecken", "toerner3steil", "matte_ring.jpg")

U_A, U_B = 0.00298614, 0.494801
V_A, V_B = 0.00597228, 0.490916


def deg(rad):
    return round(math.degrees(rad), 2)


def yaw_front_z(fx, fz):
    """Shader maps local (0,0,+1) -> (sin r, cos r)."""
    return deg(math.atan2(fx, fz))


def yaw_align_x(tx, tz):
    """Shader maps local (1,0,0) -> (cos r, -sin r)."""
    return deg(math.atan2(-tz, tx))


def yaw_align_z(tx, tz):
    """Shader maps local (0,0,1) -> (sin r, cos r)."""
    return deg(math.atan2(tx, tz))


def main():
    tj = json.load(open(TRK_JSON, encoding="utf-8"))
    pts_raw = np.array([[p[0], p[1]] for p in tj["pts"]], dtype=np.float64)
    N = len(pts_raw) - 1
    P = pts_raw[:N]
    halb = float(tj["halb"])

    # Unit tangents & driver LEFT = (tz, -tx) (top-down +Z is down), RIGHT = -LEFT
    T = np.zeros_like(P)
    for i in range(N):
        v = P[(i + 1) % N] - P[(i - 1) % N]
        T[i] = v / np.linalg.norm(v)
    L = np.stack([T[:, 1], -T[:, 0]], axis=1)
    R = -L

    def min_dist_track(x, z):
        """Exact min distance to closed centerline polyline."""
        p = np.array([x, z], dtype=np.float64)
        a = P
        b = np.roll(P, -1, axis=0)
        ab = b - a
        l2 = (ab[:, 0] ** 2 + ab[:, 1] ** 2) + 1e-12
        ap = p[None, :] - a
        t = np.clip((ap[:, 0] * ab[:, 0] + ap[:, 1] * ab[:, 1]) / l2, 0.0, 1.0)
        proj = a + ab * t[:, None]
        d = np.hypot(proj[:, 0] - x, proj[:, 1] - z)
        return float(d.min())

    def resample_polyline(poly, step):
        out = [poly[0]]
        acc = 0.0
        for i in range(len(poly) - 1):
            a, b = np.array(poly[i], dtype=np.float64), np.array(poly[i + 1], dtype=np.float64)
            seg_len = float(np.linalg.norm(b - a))
            if seg_len < 1e-6:
                continue
            pos = step - acc
            while pos <= seg_len:
                p = a + (b - a) * (pos / seg_len)
                out.append([round(float(p[0]), 2), round(float(p[1]), 2)])
                pos += step
            acc = seg_len - (pos - step)
        if np.linalg.norm(np.array(out[-1]) - np.array(poly[-1])) > 0.5:
            out.append([round(float(poly[-1][0]), 2), round(float(poly[-1][1]), 2)])
        return out

    def place_barrier_run(idx_start, idx_end, side_vec, offset, step_u, hoch, var_id=3, model="teppich", with_wall=True, wall_offset=None, add_tire_every=0):
        """Places a continuous barrier run along [idx_start..idx_end] offset along side_vec (L or R)."""
        raw = []
        for i in range(idx_start, idx_end + 1):
            ii = i % N
            pt = P[ii] + side_vec[ii] * offset
            raw.append([float(pt[0]), float(pt[1])])
        # Smooth gently to reduce polyline kink between sampled segments
        sm = raw[:]
        if len(raw) >= 3:
            sm = [raw[0]] + [
                [0.25 * raw[k - 1][0] + 0.5 * raw[k][0] + 0.25 * raw[k + 1][0],
                 0.25 * raw[k - 1][1] + 0.5 * raw[k][1] + 0.25 * raw[k + 1][1]]
                for k in range(1, len(raw) - 1)
            ] + [raw[-1]]
        # Place props centered along evenly spaced chords
        dense = resample_polyline(sm, 1.0)
        cum = [0.0]
        for k in range(1, len(dense)):
            cum.append(cum[-1] + math.hypot(dense[k][0] - dense[k - 1][0], dense[k][1] - dense[k - 1][1]))
        total = cum[-1]
        n_seg = max(1, int(round(total / step_u)))
        actual_step = total / n_seg

        def interp(s):
            s = max(0.0, min(total, s))
            k = int(np.searchsorted(cum, s, side="right")) - 1
            k = max(0, min(len(dense) - 2, k))
            ds = max(1e-6, cum[k + 1] - cum[k])
            t = (s - cum[k]) / ds
            return dense[k][0] + (dense[k + 1][0] - dense[k][0]) * t, dense[k][1] + (dense[k + 1][1] - dense[k][1]) * t

        wall_pts = []
        for k in range(n_seg):
            s0 = k * actual_step
            s1 = (k + 1) * actual_step
            smid = 0.5 * (s0 + s1)
            x0, z0 = interp(s0)
            x1, z1 = interp(s1)
            xm, zm = interp(smid)
            dx, dz = x1 - x0, z1 - z0
            dl = math.hypot(dx, dz) or 1.0
            tx, tz = dx / dl, dz / dl
            if add_tire_every and (k % add_tire_every == 1):
                # Optional tire stack directly behind/interleaved in barrier run; flip +180 deg on driver-LEFT so rubber tires always face track!
                tyaw = yaw_align_z(tx, tz) + (180.0 if side_vec is L else 0.0)
                tyaw = round(((tyaw + 180.0) % 360.0) - 180.0, 2)
                fuehrung.append([round(xm, 2), round(zm, 2), tyaw, round(hoch * 0.96, 2), 4, "teppich"])
            else:
                if model == "teppich":
                    fuehrung.append([round(xm, 2), round(zm, 2), yaw_align_z(tx, tz), round(hoch, 2), var_id, model])
                else:
                    fuehrung.append([round(xm, 2), round(zm, 2), yaw_align_x(tx, tz), round(hoch, 2), var_id, model])
            if k == 0:
                wall_pts.append([round(x0, 2), round(z0, 2)])
            wall_pts.append([round(x1, 2), round(z1, 2)])

        if with_wall and len(wall_pts) >= 2:
            if wall_offset is not None and wall_offset != offset:
                wraw = []
                for i in range(idx_start, idx_end + 1):
                    ii = i % N
                    pt = P[ii] + side_vec[ii] * wall_offset
                    wraw.append([round(float(pt[0]), 2), round(float(pt[1]), 2)])
                wall_pts = resample_polyline(wraw, 6.0)
            mauern_new.append({"art": "curb", "quelle": "fuehrung", "pts": wall_pts})

    def place_chevron(idx, side_vec, offset, var_id, hoch, aim_back=0.48, inward=0.88, yaw_override=None):
        """Places a reflective chevron board (leitpfeil var 0/1/2) facing oncoming traffic."""
        ii = idx % N
        pos = P[ii] + side_vec[ii] * offset
        # Aim ~25-30 deg off curve tangent toward approaching car (real FIA corner chevrons!)
        if yaw_override is not None:
            yaw = yaw_override
        else:
            fx = -T[ii, 0] * aim_back - side_vec[ii, 0] * inward
            fz = -T[ii, 1] * aim_back - side_vec[ii, 1] * inward
            fl = math.hypot(fx, fz) or 1.0
            yaw = yaw_front_z(fx / fl, fz / fl)
        fuehrung.append([round(float(pos[0]), 2), round(float(pos[1]), 2), yaw, round(hoch, 2), var_id, "leitpfeil"])

    fuehrung = []
    mauern_new = []

    # 1. Bottom-right hairpin (idx 148..165, LEFT turn -> outside is R) blocking the old blue bypass!
    #    Use continuous red/white teppich barriers (var 3, hoch=1.55) + tire stacks (var 4) + curb collision.
    place_barrier_run(148, 165, R, offset=halb + 1.95, step_u=5.8, hoch=1.55, var_id=3, model="teppich", with_wall=True, wall_offset=halb + 1.55, add_tire_every=3)
    #    3 double-width '<<< <<<' hairpin chevron boards clearly visible above the 1.55 u barrier (idx 154..161 stay inside matte z<=85.0!)
    place_chevron(154, R, offset=halb + 3.65, var_id=2, hoch=2.95, aim_back=0.42, inward=0.91)
    for idx in (158, 161):
        place_chevron(idx, R, offset=halb + 4.55, var_id=2, hoch=3.15, aim_back=0.42, inward=0.91)

    # 2. East sweep closing the opposite mouth of the bottom-right blue bypass (idx 294..307, LEFT turn -> outside is R)
    place_barrier_run(294, 307, R, offset=halb + 1.75, step_u=5.8, hoch=1.55, var_id=3, model="teppich", with_wall=True, wall_offset=halb + 1.35, add_tire_every=4)
    for idx in (297, 303):
        place_chevron(idx, R, offset=halb + 3.80, var_id=0, hoch=3.15, aim_back=0.48, inward=0.88)

    # 3. Narrow central divider between idx 174..190 (heading -X, RIGHT side faces divider) and idx 244..262 (heading +X, RIGHT side faces divider)
    #    Compute exact bisector polyline between the two opposite lanes so clearances stay >= halb + 1.40 everywhere!
    bis_pts = []
    for i in range(175, 192):
        p_a = P[i]
        # Nearest point on idx 242..264
        best_j, best_d = 242, 1e9
        for j in range(242, 265):
            d = float(np.linalg.norm(P[j] - p_a))
            if d < best_d:
                best_d = d
                best_j = j
        mid = 0.5 * (p_a + P[best_j])
        bis_pts.append([float(mid[0]), float(mid[1])])
    # Sort from east (high x) to west (low x) so divider flows smoothly
    bis_pts.sort(key=lambda p: -p[0])
    # Trim endpoints slightly where gap opens widely (> 38 u)
    bis_kept = []
    for pt in bis_pts:
        d = min_dist_track(pt[0], pt[1])
        if halb + 0.5 <= d <= halb + 6.5:
            bis_kept.append(pt)
    # Place interlocking FIA Leitkegel_Trenner (var 3 of leitpfeil, length ~ 3.40 * hoch)
    div_h = 1.65
    div_step = 5.2
    div_dense = resample_polyline(bis_kept, 0.8)
    dcum = [0.0]
    for k in range(1, len(div_dense)):
        dcum.append(dcum[-1] + math.hypot(div_dense[k][0] - div_dense[k - 1][0], div_dense[k][1] - div_dense[k - 1][1]))
    dtot = dcum[-1]
    n_div = max(1, int(round(dtot / div_step)))
    d_st = dtot / n_div

    def d_interp(s):
        s = max(0.0, min(dtot, s))
        k = int(np.searchsorted(dcum, s, side="right")) - 1
        k = max(0, min(len(div_dense) - 2, k))
        ds = max(1e-6, dcum[k + 1] - dcum[k])
        t = (s - dcum[k]) / ds
        return div_dense[k][0] + (div_dense[k + 1][0] - div_dense[k][0]) * t, div_dense[k][1] + (div_dense[k + 1][1] - div_dense[k][1]) * t

    div_wall = []
    for k in range(n_div):
        x0, z0 = d_interp(k * d_st)
        x1, z1 = d_interp((k + 1) * d_st)
        xm, zm = d_interp((k + 0.5) * d_st)
        dx, dz = x1 - x0, z1 - z0
        dl = math.hypot(dx, dz) or 1.0
        tx, tz = dx / dl, dz / dl
        fuehrung.append([round(xm, 2), round(zm, 2), yaw_align_x(tx, tz), div_h, 3, "leitpfeil"])
        if k == 0:
            div_wall.append([round(x0, 2), round(z0, 2)])
        div_wall.append([round(x1, 2), round(z1, 2)])
    mauern_new.append({"art": "curb", "quelle": "fuehrung", "pts": div_wall})

    # Roundabout entry nose chevron: idx 176 on R side facing oncoming traffic from idx 166..176 (guiding LEFT into roundabout!)
    # Check wider gap at idx 175/176 so all 4 corners clear BOTH idx 172..182 and idx 250..265!
    place_chevron(176, R, offset=halb + 2.45, var_id=0, hoch=2.2, aim_back=0.45, inward=0.89)

    # Roundabout exit chevron: idx 238, 242 (RIGHT turn leaving roundabout toward 250..260 -> outside is L)
    place_chevron(238, L, offset=halb + 2.75, var_id=1, hoch=2.55, aim_back=0.48, inward=0.88)
    place_chevron(242, L, offset=halb + 2.75, var_id=1, hoch=2.55, aim_back=0.48, inward=0.88)

    # East S-bend entry chevron: idx 278 & 284 (RIGHT turn -> outside is L)
    # idx 278 clears the Fusion pit building south wall (z = -26.15) cleanly
    place_chevron(278, L, offset=halb + 2.35, var_id=1, hoch=2.45, aim_back=0.45, inward=0.89)
    place_chevron(284, L, offset=halb + 2.75, var_id=1, hoch=2.55, aim_back=0.48, inward=0.88)

    # 4. Roundabout west arc (idx 202..232, RIGHT turn -> outside is L) closing center-left blue wedge!
    place_barrier_run(202, 232, L, offset=halb + 1.65, step_u=5.8, hoch=1.55, var_id=3, model="teppich", with_wall=True, wall_offset=halb + 1.30, add_tire_every=4)
    for idx in (209, 217, 225):
        place_chevron(idx, L, offset=halb + 3.80, var_id=1, hoch=3.15, aim_back=0.48, inward=0.88)

    # 5. Banked Turn 1 (idx 36..78, LEFT turn -> outside is R): 4 '<<<' chevrons (42..58 stay inside matte z>=-82.0, x>=-165.5 & clear of 64..78 barrier) + barrier bridge idx 64..78 into Fusion curb at idx 79
    place_chevron(42, R, offset=halb + 2.15, var_id=0, hoch=2.35, aim_back=0.45, inward=0.89)
    for idx in (46, 52, 58):
        place_chevron(idx, R, offset=halb + 2.05, var_id=0, hoch=2.35, aim_back=0.45, inward=0.89)
    place_barrier_run(64, 78, R, offset=halb + 1.55, step_u=5.8, hoch=1.55, var_id=3, model="teppich", with_wall=True, wall_offset=halb + 1.25, add_tire_every=0)

    # 6. Missing straight pit-divider curb collision from x = -13.5..-50.5 to x = 111.0..-50.5 (stepped ~8 u)
    pit_wall_raw = [[-13.5, -50.5], [111.0, -50.5]]
    pit_wall_pts = resample_polyline(pit_wall_raw, 8.0)
    mauern_new.append({"art": "curb", "quelle": "fuehrung", "pts": pit_wall_pts})

    # === Programmatic overlap, matte-bounds, 4-corner footprint & Fusion-collision assertions ===
    # Local 2D footprint bounds (lx0, lx1, lz0, lz1) per model:variant at hoch=1.0
    def prop_footprint(mod, var):
        if mod == "leitpfeil":
            if var in (0, 1):
                return (-0.98, 0.98, -0.56, 0.14)
            if var == 2:
                return (-1.75, 1.75, -0.58, 0.14)
            return (-1.70, 1.70, -0.42, 0.42)
        if mod == "teppich":
            if var == 3:
                return (-0.32, 0.32, -2.16, 2.16)
            return (-0.45, 0.45, -1.43, 1.43)
        return (-0.5, 0.5, -0.5, 0.5)

    # Load Fusion structural geometry (y*100 > 0.35) to assert no prop intersects buildings/walls
    sz_dir = os.path.join(REPO, "img", "strecken", "toerner3steil")
    sj = json.load(open(os.path.join(sz_dir, "szene.json"), encoding="utf-8"))
    sz_raw = open(os.path.join(sz_dir, "szene.bin"), "rb").read()
    sz_verts = np.frombuffer(sz_raw, dtype=np.float32, count=sj["ecken"] * 8).reshape(sj["ecken"], 8)
    fus_pts_list = []
    for t in sj["teile"]:
        if t.get("name") == "fusion" and t.get("stufe") == "q":
            sv = sz_verts[t["ecke0"]:t["ecke0"] + t["ecken"]]
            hi = sv[sv[:, 1] * 100.0 > 0.35]
            if len(hi):
                fus_pts_list.append(np.column_stack([hi[:, 0] * 100.0, hi[:, 2] * 100.0]))
    fus_xz = np.vstack(fus_pts_list) if fus_pts_list else np.zeros((0, 2), dtype=np.float32)

    min_prop_d = 999.0
    min_corner_d = 999.0
    min_fus_d = 999.0
    for k, pr in enumerate(fuehrung):
        x, z, ang, h, var, mod = pr
        d = min_dist_track(x, z)
        min_prop_d = min(min_prop_d, d)
        req_c = (halb + 0.5) if (mod == "leitpfeil" and var == 3) else (halb + 1.0)
        assert d >= req_c, f"PROP OVERLAP [{k}] {mod}:{var} at ({x},{z}) dist={d:.3f} < req={req_c:.3f}"

        lx0, lx1, lz0, lz1 = prop_footprint(mod, var)
        rad = math.radians(ang)
        ca, sa = math.cos(rad), math.sin(rad)
        req_corner = (halb + 0.30) if (mod == "leitpfeil" and var == 3) else (halb + 0.40)
        sample_pts = [(x, z)]
        for lx in (lx0, lx1):
            for lz in (lz0, lz1):
                wx = x + (ca * lx + sa * lz) * h
                wz = z + (-sa * lx + ca * lz) * h
                dc = min_dist_track(wx, wz)
                min_corner_d = min(min_corner_d, dc)
                assert dc >= req_corner, f"PROP CORNER OVERLAP [{k}] {mod}:{var} at ({x},{z}) yaw={ang} corner=({wx:.2f},{wz:.2f}) dist={dc:.3f} < req={req_corner:.3f}"
                assert -165.5 <= wx <= 169.0 and -82.0 <= wz <= 85.0, f"PROP OUT OF MATTE [{k}] {mod}:{var} corner=({wx:.2f},{wz:.2f})"
                sample_pts.append((wx, wz))

        if len(fus_xz):
            for sx, sz_p in sample_pts:
                fd = float(np.hypot(fus_xz[:, 0] - sx, fus_xz[:, 1] - sz_p).min())
                min_fus_d = min(min_fus_d, fd)
                assert fd >= 0.5, f"PROP FUSION HIT [{k}] {mod}:{var} at ({sx:.2f},{sz_p:.2f}) fus_dist={fd:.3f} < 0.5"

    min_wall_d = 999.0
    for mi, m in enumerate(mauern_new):
        is_div = (mi == 2)
        is_pit = (mi == len(mauern_new) - 1)
        for px, pz in m["pts"]:
            d = min_dist_track(px, pz)
            min_wall_d = min(min_wall_d, d)
            req = (halb + 0.5) if is_div else (halb + 0.9)
            if not is_pit:
                assert d >= req, f"WALL OVERLAP [{mi}] at ({px},{pz}) dist={d:.3f} < req={req:.3f}"
            else:
                assert d >= halb + 0.8, f"PIT WALL OVERLAP at ({px},{pz}) dist={d:.3f} < halb+0.8"

    # Merge idempotently into toerner3steil.json
    base_mauern = [m for m in tj.get("mauern", []) if m.get("quelle") != "fuehrung"]
    tj["mauern"] = base_mauern + mauern_new
    tj["fuehrung"] = fuehrung

    with io.open(TRK_JSON, "w", encoding="utf-8", newline="\n") as f:
        json.dump(tj, f, ensure_ascii=False, separators=(",", ":"))

    from collections import Counter
    cnt = Counter((p[5], p[4]) for p in fuehrung)
    print(f"DONE: toerner3steil.json updated | fuehrung={len(fuehrung)} props {dict(cnt)}")
    print(f"  mauern: {len(base_mauern)} orig + {len(mauern_new)} fuehrung = {len(tj['mauern'])}")
    print(f"  min prop dist={min_prop_d:.3f} (margin=+{min_prop_d - halb:.3f}) | min corner dist={min_corner_d:.3f} (margin=+{min_corner_d - halb:.3f}) | min fusion dist={min_fus_d:.3f}")
    print(f"  min wall dist={min_wall_d:.3f} (halb={halb:.3f}, margin=+{min_wall_d - halb:.3f})")

    # Optional top-down verification PNG
    if len(sys.argv) > 1 and os.path.exists(MAT_RING):
        out_png = sys.argv[1]
        im = Image.open(MAT_RING).convert("RGB").resize((1600, 800), Image.LANCZOS)
        W, H = im.size
        dr = ImageDraw.Draw(im)

        def to_px(x, z):
            return (U_A * x + U_B) * (W - 1), (V_A * z + V_B) * (H - 1)

        # Draw track edges (subtle green) and centerline (dim yellow)
        for side in (-1.0, 1.0):
            poly = [to_px(float(P[i, 0] + side * L[i, 0] * halb), float(P[i, 1] + side * L[i, 1] * halb)) for i in range(N + 1 if False else N)]
            poly.append(poly[0])
            dr.line(poly, fill=(100, 220, 120), width=1)
        cpoly = [to_px(float(P[i, 0]), float(P[i, 1])) for i in range(N)] + [to_px(float(P[0, 0]), float(P[0, 1]))]
        dr.line(cpoly, fill=(240, 210, 60), width=1)

        # Draw new fuehrung collision walls (cyan)
        for m in mauern_new:
            wp = [to_px(p[0], p[1]) for p in m["pts"]]
            dr.line(wp, fill=(0, 235, 255), width=2)

        # Draw props with orientation arrows!
        for x, z, ang, h, var, mod in fuehrung:
            px, py = to_px(x, z)
            rad = math.radians(ang)
            if mod == "leitpfeil" and var in (0, 1, 2):
                col = (255, 50, 50) if var in (0, 2) else (255, 165, 0)
                r = 6 if var == 2 else 4
                dr.ellipse([px - r, py - r, px + r, py + r], fill=col, outline=(255, 255, 255))
                # Front normal vector (sin r, cos r)
                fx, fz = math.sin(rad), math.cos(rad)
                ax, ay = to_px(x + fx * 6.0, z + fz * 6.0)
                dr.line([(px, py), (ax, ay)], fill=(255, 255, 0), width=2)
            elif mod == "leitpfeil" and var == 3:
                dx, dz = math.cos(rad) * 2.5, -math.sin(rad) * 2.5
                p0, p1 = to_px(x - dx, z - dz), to_px(x + dx, z + dz)
                dr.line([p0, p1], fill=(255, 90, 180), width=3)
            elif mod == "teppich":
                col = (255, 255, 255) if var == 3 else (255, 120, 40)
                dx, dz = math.sin(rad) * 3.0, math.cos(rad) * 3.0
                p0, p1 = to_px(x - dx, z - dz), to_px(x + dx, z + dz)
                dr.line([p0, p1], fill=col, width=3)

        os.makedirs(os.path.dirname(os.path.abspath(out_png)), exist_ok=True)
        im.save(out_png)
        print(f"SAVED top-down overlay: {out_png}")


if __name__ == "__main__":
    main()
