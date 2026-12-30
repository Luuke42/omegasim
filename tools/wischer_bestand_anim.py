"""
Original 3D Wiper Extractor & 3-DOF Kinematic Fitter (v2.1.34)
Animates the authentic existing 3D wiper meshes on all 29 Group-1 cars (without replacing
or duplicating them!), extracting embedded wiper clusters cleanly from merged parent parts
where needed, splitting dual wipers into independent L/R animated assemblies, fitting each
car's curved windshield polynomial glasY(x, z), and syncing both auto.json & auto_perf.json.
"""
import json, math, os, re, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bin_kompakt
from wischer_aaa_neu import (
    AUTOS_DIR, vnorm, vsub, vadd, vmul, vdot, vcross, vlen,
    glas_y, glas_norm, glas_gap, verify_unit_sweep,
)

# ---- Windshield Fitter for Group-1 Cars (uses glass parts first, dark/sloped body fallback) ----
def fit_ws_group1(cid, meta, verts, idx_all):
    y_max = float(verts[:, 1].max())
    z_max = float(verts[:, 2].max())
    x_max = float(np.abs(verts[:, 0]).max())
    vr = meta.get('vr_eye') or [0.35, y_max * 0.72, -0.15]
    hb = meta.get('haube') or {}
    z_eye = float(vr[2]); y_eye = float(vr[1])
    z_hood = float(hb.get('vor', z_eye + 0.95))
    z_lo = max(-0.25, z_eye - 0.15)
    z_hi = min(z_max - 0.12, max(z_hood + 0.55, z_eye + 1.40))
    y_lo = max(y_max * 0.44, y_eye - 0.36)
    y_hi = y_max * 0.995
    if cid == 'huracangt3':
        z_lo, z_hi, y_lo = 0.55, 1.35, 0.64

    def oversample(tris):
        if len(tris) == 0: return np.zeros((0, 3))
        if len(tris) > 150: return tris.reshape(-1, 3)
        out = [tris[:, 0], tris[:, 1], tris[:, 2]]
        for u in (0.15, 0.4, 0.65):
            for v in (0.15, 0.4, 0.65):
                if u + v <= 0.95:
                    out.append(tris[:, 0]*(1-u-v) + tris[:, 1]*u + tris[:, 2]*v)
        return np.concatenate(out, axis=0)

    def collect(only_glass):
        tris_all = []
        for t in meta.get('teile', []):
            name = t.get('name', ''); tex = str(t.get('tex', ''))
            is_g = bool(re.search(r'glas|glass|wind|scheib|window|canopy|^wi_', name + ' ' + tex, re.I)) and not re.search(
                r'scheinwerfer|headlight|ruecklicht|rearlight|taillight|foglight|mirror|spiegel|blinker|lamp|frame|border|emissive|rainlight|rearwindow|rear_glass|quarter', name, re.I)
            if only_glass and not is_g: continue
            if not only_glass and re.search(r'wheel|rad|rim|tyre|tire|int_|interior|seat|steer|cockpit|fahrer|driver|head|chassis|under|exhaust|engine|scheinwerfer|licht|light|mirror|spiegel|wiper|wisch|cleaner|spoiler|wing', name, re.I):
                continue
            e0 = t.get('ecke0', 0); i0 = t.get('index0', 0); ni = t.get('indizes', 0)
            if ni < 3: continue
            ind = (idx_all[i0:i0+ni] + e0).reshape(-1, 3)
            tri = verts[ind, :3]
            m = tri.mean(axis=1)
            n = np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0])
            nl = np.linalg.norm(n, axis=1, keepdims=True)
            ok = nl[:, 0] > 1e-6
            n = np.where(ok[:, None], n / np.maximum(nl, 1e-8), 0.0)
            n[n[:, 1] < 0] *= -1
            mask = (ok & (m[:, 2] >= z_lo) & (m[:, 2] <= z_hi) & (m[:, 1] >= y_lo) & (m[:, 1] <= y_hi)
                    & (np.abs(n[:, 0]) < 0.48) & (n[:, 1] > 0.18) & (n[:, 1] < 0.90) & (n[:, 2] > 0.25)
                    & (np.abs(m[:, 0]) < x_max * 0.85))
            if np.any(mask): tris_all.append(tri[mask])
        return oversample(np.concatenate(tris_all, axis=0)) if tris_all else np.zeros((0, 3))

    pts = collect(True)
    if len(pts) < 18: pts = collect(False)
    if len(pts) < 18: raise RuntimeError(f'{cid}: no windshield pts')

    rng = np.random.default_rng(7)
    mid_idx = np.where(np.abs(pts[:, 0]) < 0.48)[0]
    if len(mid_idx) < 12: mid_idx = np.arange(len(pts))
    best_inl = None; best_cnt = -1
    for _ in range(140):
        s = rng.choice(mid_idx, size=min(6, len(mid_idx)), replace=False)
        ps = pts[s]
        if np.ptp(ps[:, 2]) < 0.04: continue
        A0 = np.column_stack([np.ones(len(ps)), ps[:, 2], ps[:, 0]**2])
        try: c0, *_ = np.linalg.lstsq(A0, ps[:, 1], rcond=None)
        except Exception: continue
        if not (-4.5 < c0[1] < -0.18): continue
        pred = c0[0] + c0[1] * pts[:, 2] + c0[2] * (pts[:, 0]**2)
        inl = np.abs(pts[:, 1] - pred) < 0.028
        cnt = int(np.sum(inl))
        if cnt > best_cnt: best_cnt = cnt; best_inl = inl
    if best_inl is not None and best_cnt >= 15:
        pts = pts[best_inl]

    z0 = float(np.median(pts[:, 2]))
    d = pts[:, 2] - z0; x = pts[:, 0]; x2 = x * x
    A = np.column_stack([np.ones_like(d), d, d*d, x2, x2*d, x2*x2])
    coef, *_ = np.linalg.lstsq(A, pts[:, 1], rcond=None)
    resid = np.abs(pts[:, 1] - A @ coef)
    keep = resid < max(0.015, np.percentile(resid, 90) * 1.35)
    if np.sum(keep) >= 15:
        pts = pts[keep]
        z0 = float(np.median(pts[:, 2]))
        d = pts[:, 2] - z0; x = pts[:, 0]; x2 = x * x
        A = np.column_stack([np.ones_like(d), d, d*d, x2, x2*d, x2*x2])
        coef, *_ = np.linalg.lstsq(A, pts[:, 1], rcond=None)
    rmse = float(np.sqrt(np.mean((pts[:, 1] - A @ coef)**2)))
    mid = pts[np.abs(pts[:, 0]) < max(0.32, np.percentile(np.abs(pts[:, 0]), 55))]
    if len(mid) < 12: mid = pts
    yBot = float(np.percentile(mid[:, 1], 3)); yTop = float(np.percentile(mid[:, 1], 97))
    zBot = float(np.median(mid[mid[:, 1] <= yBot + (yTop - yBot)*0.16, 2]))
    zTop = float(np.median(mid[mid[:, 1] >= yTop - (yTop - yBot)*0.16, 2]))
    hw = float(np.percentile(np.abs(pts[:, 0]), 96))
    return {'z0': z0, 'coef': [float(v) for v in coef], 'yBot': yBot, 'yTop': yTop, 'zBot': zBot, 'zTop': zTop, 'halfW': hw, 'rmse': rmse}


# ---- Connected-Component Split Utility (splits selected triangles out of parent part into a new part) ----
def connected_tris(verts, ind_tri):
    pos = np.round(verts[ind_tri, :3] * 1600).astype(np.int64)
    keys = {}; tri_k = []
    for a, b, c in pos:
        ka, kb, kc = tuple(a), tuple(b), tuple(c)
        for k in (ka, kb, kc):
            if k not in keys: keys[k] = len(keys)
        tri_k.append((keys[ka], keys[kb], keys[kc]))
    parent = list(range(len(keys)))
    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x
    for a, b, c in tri_k:
        ra, rb, rc = find(a), find(b), find(c)
        if ra != rb: parent[rb] = ra
        if ra != rc: parent[rc] = ra
    groups = {}
    for ti, (a, _, _) in enumerate(tri_k):
        groups.setdefault(find(a), []).append(ti)
    return list(groups.values())


def extract_subparts(meta, verts, idx_all, src_part_name, buckets):
    """
    Splits triangles of `src_part_name` into new parts according to `buckets` = [(new_name, pred_fn(comp_verts)), ...].
    Remaining triangles stay in `src_part_name` (or `src_part_name` is dropped if empty).
    Idempotent: if any bucket's new_name already exists in meta['teile'], skips extraction!
    """
    existing = {t['name'] for t in meta['teile']}
    if any(bname in existing for bname, _ in buckets):
        return meta, verts, idx_all, False

    src_idx = next((i for i, t in enumerate(meta['teile']) if t['name'] == src_part_name), None)
    if src_idx is None:
        return meta, verts, idx_all, False
    t = meta['teile'][src_idx]
    e0 = t['ecke0']; i0 = t['index0']; ni = t['indizes']
    ind_tri = (idx_all[i0:i0+ni] + e0).reshape(-1, 3)
    comps = connected_tris(verts, ind_tri)

    bucket_tris = {bname: [] for bname, _ in buckets}
    keep_tris = []
    for g in comps:
        gv = verts[ind_tri[g].ravel(), :3]
        placed = False
        for bname, pred in buckets:
            if pred(gv):
                bucket_tris[bname].extend(g)
                placed = True
                break
        if not placed:
            keep_tris.extend(g)

    if all(len(v) == 0 for v in bucket_tris.values()):
        return meta, verts, idx_all, False

    # Rebuild compact, 100% DISJOINT vertex & index slices (v2.1.32 mobile-mesh invariant:
    # every part has exact ecken > 0 and ecke0 + ecken <= next.ecke0, ZERO overlapping ranges!)
    loc_all = idx_all[i0:i0+ni].reshape(-1, 3)
    new_teile = []
    new_vert_chunks = []
    new_idx_chunks = []
    cur_e0 = 0
    cur_i0 = 0

    def emit_part(pt_tpl, new_name, glob_idx_flat):
        nonlocal cur_e0, cur_i0
        uniq, inv = np.unique(glob_idx_flat, return_inverse=True)
        if len(uniq) > 65535:
            raise ValueError(f'{new_name}: {len(uniq)} vertices exceed uint16 limit')
        sub_v = verts[uniq]
        sub_i = inv.astype(np.int64)
        p_out = dict(pt_tpl)
        if new_name is not None:
            p_out['name'] = new_name
        if not p_out.get('gruppe') or p_out.get('gruppe') == 'aufbau':
            p_out['gruppe'] = 'auto'
        p_out['ecke0'] = int(cur_e0)
        p_out['ecken'] = int(len(sub_v))
        p_out['index0'] = int(cur_i0)
        p_out['indizes'] = int(len(sub_i))
        new_teile.append(p_out)
        new_vert_chunks.append(sub_v)
        new_idx_chunks.append(sub_i)
        cur_e0 += len(sub_v)
        cur_i0 += len(sub_i)

    for pi, pt in enumerate(meta['teile']):
        pe0 = pt['ecke0']; pi0 = pt['index0']; pni = pt['indizes']
        if pi != src_idx:
            if pni <= 0:
                continue
            # Keep exact existing vertex slice of untouched part (compactly packed)
            sub_i_loc = idx_all[pi0:pi0+pni]
            pec = int(pt.get('ecken') or (int(sub_i_loc.max()) + 1))
            sub_v = verts[pe0:pe0+pec]
            pt_copy = dict(pt)
            pt_copy['ecke0'] = int(cur_e0)
            pt_copy['ecken'] = int(len(sub_v))
            pt_copy['index0'] = int(cur_i0)
            pt_copy['indizes'] = int(pni)
            new_teile.append(pt_copy)
            new_vert_chunks.append(sub_v)
            new_idx_chunks.append(sub_i_loc.astype(np.int64))
            cur_e0 += len(sub_v)
            cur_i0 += pni
        else:
            if keep_tris:
                emit_part(pt, None, (loc_all[keep_tris] + e0).ravel())
            for bname, _ in buckets:
                bt = bucket_tris[bname]
                if not bt: continue
                emit_part(pt, bname, (loc_all[bt] + e0).ravel())

    meta['teile'] = new_teile
    verts_out = np.vstack(new_vert_chunks).astype(verts.dtype)
    idx_out = np.concatenate(new_idx_chunks).astype(np.int64)
    return meta, verts_out, idx_out, True


# ---- Automatic 3-DOF Kinematic Parameter Estimator from Real Original Wiper Vertices ----
def collect_part_verts(meta, verts, idx_all, names):
    out = []
    for t in meta['teile']:
        if t['name'] in names:
            e0 = t['ecke0']; i0 = t['index0']; ni = t['indizes']
            if ni > 0:
                out.append(verts[idx_all[i0:i0+ni] + e0, :3])
    return np.concatenate(out, axis=0) if out else np.zeros((0, 3))


def fit_unit_from_verts(ws, arm_v, blatt_v, mode, arm_names, blatt_names):
    """
    mode:
      'center'   -> vertical center-standing mono wiper (parks at 0, sweeps [-ang, +ang])
      'angled_L' -> parked angled toward +X (left), sweeps RIGHT (+phi) across glass
      'angled_R' -> parked angled toward -X (right), sweeps LEFT (-phi) across glass
      'tandem_R' -> parked pointing right (-X) on cowl, sweeps UP/LEFT (-phi)
      'tandem_L' -> parked pointing left (+X) on cowl, sweeps UP/RIGHT (+phi)
    """
    all_v = np.vstack([arm_v, blatt_v]) if (len(arm_v) and len(blatt_v)) else (arm_v if len(arm_v) else blatt_v)
    if len(all_v) < 3:
        raise RuntimeError('Empty wiper vertices')
    bv = blatt_v if len(blatt_v) >= 3 else all_v

    # Pivot P = lowest/most-forward (largest Z) cowl point of the arm (or whole wiper)
    av = arm_v if len(arm_v) >= 3 else all_v
    if mode == 'center':
        # Pivot at max Z of arm, centered in X
        z_hi = np.percentile(av[:, 2], 95)
        p_pts = av[av[:, 2] >= z_hi - 0.04]
        P = np.median(p_pts, axis=0)
        # Top/bottom of blade along Z
        b_bot = bv[np.argmax(bv[:, 2])]
        b_top = bv[np.argmin(bv[:, 2])]
        J0 = 0.5 * (b_bot + b_top)
        # Check span -> compute safe symmetric angle inside glass halfW
        r_top = math.hypot(b_top[0] - P[0], b_top[2] - P[2], b_top[1] - P[1])
        max_sin = min(0.84, (ws['halfW'] * 0.88) / max(0.25, r_top))
        ang = round(min(50.0, max(36.0, math.degrees(math.asin(max_sin)))), 1)
        phi_min, phi_max = -ang, ang
    elif mode in ('angled_L', 'tandem_L'):
        # Blade points toward +X (left); pivot is at the RIGHT-most (min X) / most-forward (+Z) end of arm!
        # Score = +z - 0.7*x (forward & right = min X, max Z)
        sc_p = av[:, 2] - 0.85 * av[:, 0]
        p_pts = av[sc_p >= np.percentile(sc_p, 92)]
        P = np.median(p_pts, axis=0)
        # Blade endpoints along primary axis from P
        d_b = bv - P
        dist_b = np.linalg.norm(d_b, axis=1)
        # Wait: for angled wiper, blade runs along PCA principal axis!
        ctr_b = bv.mean(axis=0)
        _, _, vt = np.linalg.svd(bv - ctr_b, full_matrices=False)
        ax_b = vt[0]
        # Orient ax_b pointing away from P (toward outer tip = higher Y / lower Z / higher +X)
        if np.dot(ax_b, ctr_b - P) < 0: ax_b = -ax_b
        proj = (bv - ctr_b) @ ax_b
        b_bot = ctr_b + ax_b * float(np.percentile(proj, 4))
        b_top = ctr_b + ax_b * float(np.percentile(proj, 96))
        J0 = 0.5 * (b_bot + b_top)
        # Rotate (+X) UPWARD toward (-Z): sAx × (+X) = (0, +0.7, -0.7) -> POSITIVE phi sweeps UP and RIGHT!
        phi_min, phi_max = 0.0, (78.0 if mode == 'tandem_L' else 102.0)
    else:  # 'angled_R' or 'tandem_R'
        # Blade points toward -X (right); pivot is at the LEFT-most (max X) / most-forward (+Z) end of arm!
        sc_p = av[:, 2] + 0.85 * av[:, 0]
        p_pts = av[sc_p >= np.percentile(sc_p, 92)]
        P = np.median(p_pts, axis=0)
        ctr_b = bv.mean(axis=0)
        _, _, vt = np.linalg.svd(bv - ctr_b, full_matrices=False)
        ax_b = vt[0]
        if np.dot(ax_b, ctr_b - P) < 0: ax_b = -ax_b
        proj = (bv - ctr_b) @ ax_b
        b_bot = ctr_b + ax_b * float(np.percentile(proj, 4))
        b_top = ctr_b + ax_b * float(np.percentile(proj, 96))
        J0 = 0.5 * (b_bot + b_top)
        # Rotate (-X) UPWARD toward (-Z): NEGATIVE phi sweeps UP and LEFT!
        phi_min, phi_max = (-(78.0 if mode == 'tandem_R' else 102.0), 0.0)

    # Ensure J0 is not degenerate with P
    if vlen(vsub(J0, P)) < 0.08:
        J0 = b_top * 0.6 + b_bot * 0.4
    # Build 5 lip sample points along actual blade bottom-to-top projected to lowest-gap blade vertices
    lippen = []
    for f in (0.04, 0.27, 0.50, 0.73, 0.96):
        pt = b_bot * (1.0 - f) + b_top * f
        # Find nearest real vertex in bv to capture exact glass resting clearance
        d2 = np.sum((bv - pt)**2, axis=1)
        near = bv[np.argsort(d2)[:min(12, len(bv))]]
        # Pick vertex with minimum glas_gap (the actual rubber edge!)
        best_v = min(near, key=lambda q: glas_gap(ws, q))
        lippen.append([round(float(x), 4) for x in best_v])

    nP = glas_norm(ws, float(P[0]), float(P[2]))
    nJ = glas_norm(ws, float(J0[0]), float(J0[2]))
    sAx = vnorm(vadd(vmul(nP, 0.45), vmul(nJ, 0.55)))

    unit = {
        'arm': arm_names[0],
        'pivot': [round(float(x), 4) for x in P],
        'gelenk': [round(float(x), 4) for x in J0],
        'unten': [round(float(x), 4) for x in b_bot],
        'oben': [round(float(x), 4) for x in b_top],
        'achse': [round(float(x), 4) for x in sAx],
        'winkel': [phi_min, phi_max],
        'park': 0.0,
        'lippen': lippen,
    }
    if len(arm_names) > 1:
        unit['armTeile'] = arm_names
    if blatt_names:
        unit['blatt'] = blatt_names[0]
        if len(blatt_names) > 1:
            unit['blattTeile'] = blatt_names
    else:
        unit['blatt'] = None

    # Auto-clamp sweep angle if tip overshoots roof yTop or windshield sides |x|!
    y_ceil = max(ws['yTop'], float(b_top[1])) + 0.035
    x_ceil = max(ws['halfW'] * 1.06, abs(float(b_top[0])) + 0.03)
    wmin, wmax, mx, my = verify_unit_sweep(ws, unit)
    if (my > y_ceil or mx > x_ceil) and abs(phi_max - phi_min) > 55.0:
        for shrink in (0.85, 0.74, 0.64):
            unit['winkel'] = [round(phi_min * shrink, 1), round(phi_max * shrink, 1)]
            wmin, wmax, mx, my = verify_unit_sweep(ws, unit)
            if my <= y_ceil and mx <= x_ceil:
                break
    return unit, (wmin*1000, wmax*1000, mx, my)


# ---- Per-Car Declarative Extraction & Animation Plan (All 29 Group-1 Cars!) ----
def plan_car(cid, meta, verts, idx_all, ws):
    """Returns (extractions, units_spec) where:
      extractions = [(src_part, [(new_name, pred_fn), ...]), ...]
      units_spec  = [(mode, arm_names, blatt_names), ...]
    """
    if cid in ('archerr9', 'boxer96', 'carson96', 'nsx'):
        return [], [('center', ['WIPER_s_1'], [])]
    if cid == 'mustanggt3':
        return [], [('center', ['MUS_Chassis_Wiper'], [])]
    if cid == 'ferrari499p':
        return [], [('center', ['EXT_Wiper_Tex_0185_0.dds_0', 'EXT_Wiperpin_Tex_0185_0.dds_0'], [])]
    if cid == 'ferrari296gt3':
        return [], [('center', ['Object_138'], [])]
    if cid == 'capri_gr5':
        return [], [('center', ['Object_98_MISC_SKIN'], [])]
    if cid == 'audir8lms':
        return [], [('angled_L', ['GEO_wiper_2_EXT_Wipers_0'], ['GEO_wiper_brush_2_EXT_Wipers_0'])]
    if cid == 'cavallo360':
        return [], [('angled_L', ['WIPER_s_1'], [])]
    if cid == 'ferrari512bb':
        return [], [('angled_L', ['wipers_a.001'], [])]
    if cid == 'spirit300':
        return [], [('angled_L', ['WIPER_s_2'], [])]
    if cid == 'kongei':
        return [], [('angled_L', ['CLEANER_s_2'], [])]
    if cid == 'corvettec7':
        return [], [('angled_R', ['wiper_sub0_ext_wiper_0'], ['wiper_sub1_ext_wiper_0'])]
    if cid == 'v5r':
        return [], [('angled_L', ['BDYWIPERARM_s_2'], ['BDYWIPERBRUSH_s_3'])]
    if cid == 'corvettec8r':
        return [], [('angled_R', ['Object_231'], ['Object_233', 'Object_235'])]
    if cid == 'porsche917k':
        # wiper_base & wiper_base2 stay fixed on cowl! wiper_c1+c2+c_b sweep!
        return [], [('angled_L', ['wiper_c1', 'wiper_c2'], ['wiper_c_b'])]

    # --- Embedded & Dual-Split Cars (clean connected-component separation!) ---
    if cid == 'fmccentre04':
        # Extract BOTH front tandem wipers (leaving rear antenna c3 at z < -1.0 untouched in WIPER1_s_33!)
        ex = [('WIPER1_s_33', [
            ('WISCHER_ORIG_0', lambda gv: float(gv[:,2].mean()) > 0.50 and float(gv[:,0].mean()) >= 0.0),
            ('WISCHER_ORIG_1', lambda gv: float(gv[:,2].mean()) > 0.50 and float(gv[:,0].mean()) <  0.0),
        ])]
        return ex, [('tandem_R', ['WISCHER_ORIG_0'], []), ('tandem_R', ['WISCHER_ORIG_1'], [])]

    if cid == 'saxxon':
        # 2 exact components: Right (x < -0.05) and Left (x >= -0.05)
        ex = [('WIPER_s_1', [
            ('WISCHER_ORIG_0', lambda gv: float(gv[:,0].mean()) >= 0.0),
            ('WISCHER_ORIG_1', lambda gv: float(gv[:,0].mean()) <  0.0),
        ])]
        return ex, [('tandem_R', ['WISCHER_ORIG_0'], []), ('tandem_R', ['WISCHER_ORIG_1'], [])]

    if cid == 'lynx220':
        # 4 components: Left (x_mean > 0.12) and Right (x_mean <= 0.12)
        ex = [('WIPERSS3_s_3', [
            ('WISCHER_ORIG_0', lambda gv: float(gv[:,0].mean()) >  0.12),
            ('WISCHER_ORIG_1', lambda gv: float(gv[:,0].mean()) <= 0.12),
        ])]
        return ex, [('tandem_R', ['WISCHER_ORIG_0'], []), ('tandem_R', ['WISCHER_ORIG_1'], [])]

    if cid == 'gtr_r34':
        # WIPER_Object_24 (arms) & WIPER_Object_26 (blades): split Left (x_mean > -0.10) vs Right (x_mean <= -0.10)!
        ex = [
            ('WIPER_Object_24', [
                ('WISCHER_ARM_L', lambda gv: float(gv[:,0].mean()) > -0.10),
                ('WISCHER_ARM_R', lambda gv: float(gv[:,0].mean()) <= -0.10),
            ]),
            ('WIPER_Object_26', [
                ('WISCHER_BLATT_L', lambda gv: float(gv[:,0].mean()) > -0.10),
                ('WISCHER_BLATT_R', lambda gv: float(gv[:,0].mean()) <= -0.10),
            ]),
        ]
        return ex, [('tandem_R', ['WISCHER_ARM_L'], ['WISCHER_BLATT_L']), ('tandem_R', ['WISCHER_ARM_R'], ['WISCHER_BLATT_R'])]

    if cid == 'amggt3evo':
        # Object_68 contains BOTH wipers: Left (x_mean > -0.15) & Right (x_mean <= -0.15)
        ex = [('Object_68', [
            ('WISCHER_ORIG_0', lambda gv: float(gv[:,0].mean()) > -0.15),
            ('WISCHER_ORIG_1', lambda gv: float(gv[:,0].mean()) <= -0.15),
        ])]
        return ex, [('tandem_R', ['WISCHER_ORIG_0'], []), ('tandem_R', ['WISCHER_ORIG_1'], [])]

    if cid == 'audirs5':
        ex = [('EXT_Misc', [('WISCHER_ORIG_0', lambda gv: abs(float(gv[:,0].mean())) < 0.08 and float(gv[:,1].min()) > 0.78 and float(gv[:,2].min()) > 0.34 and float(gv[:,2].max()) < 0.98)])]
        return ex, [('center', ['WISCHER_ORIG_0'], [])]

    if cid == 'countach89':
        ex = [('Object_9', [('WISCHER_ORIG_0', lambda gv: float(gv[:,0].min()) > -0.64 and float(gv[:,0].max()) < 0.12 and float(gv[:,1].min()) > 0.72 and float(gv[:,1].max()) < 0.88 and float(gv[:,2].min()) > 0.86 and float(gv[:,2].max()) < 1.12)])]
        return ex, [('angled_R', ['WISCHER_ORIG_0'], [])]

    if cid == 'fmcgt4':
        ex = [('SUNSHADE170_s_4', [('WISCHER_ORIG_0', lambda gv: float(gv[:,2].min()) > 0.60)])]
        return ex, [('angled_L', ['WISCHER_ORIG_0'], [])]

    if cid == 'huracangt3':
        ex = [('Huracan_Chassis', [('WISCHER_ORIG_0', lambda gv: float(gv[:,0].min()) > -0.74 and float(gv[:,0].max()) < 0.05 and float(gv[:,1].min()) > 0.65 and float(gv[:,1].max()) < 0.85 and float(gv[:,2].min()) > 0.96 and float(gv[:,2].max()) < 1.38 and float(gv[:,0].ptp() if hasattr(gv[:,0],'ptp') else np.ptp(gv[:,0])) < 0.75)])]
        return ex, [('angled_R', ['WISCHER_ORIG_0'], [])]

    if cid == 'mc12gt1':
        ex = [('matte_colors', [('WISCHER_ORIG_0', lambda gv: float(gv[:,0].min()) > -0.64 and float(gv[:,0].max()) < 0.04 and float(gv[:,1].min()) > 0.67 and float(gv[:,1].max()) < 0.88 and float(gv[:,2].min()) > 0.50 and float(gv[:,2].max()) < 1.09 and float(np.ptp(gv[:,0])) < 0.55)])]
        return ex, [('angled_R', ['WISCHER_ORIG_0'], [])]

    if cid == 'ferrari412p':
        pred_412 = lambda gv: (float(gv[:,0].min()) > -0.08 and float(gv[:,0].max()) < 0.45
                               and float(gv[:,1].min()) > 0.60 and float(gv[:,1].max()) < 0.70
                               and float(gv[:,2].min()) > 0.58 and float(gv[:,2].max()) < 0.93
                               and float(np.ptp(gv[:,0])) < 0.52)
        ex = [
            ('Details_Technik', [('WISCHER_ORIG_A', pred_412)]),
            ('CHROME_Teile',    [('WISCHER_ORIG_B', pred_412)]),
        ]
        return ex, [('angled_L', ['WISCHER_ORIG_A', 'WISCHER_ORIG_B'], [])]

    if cid == 'fmc_bmax':
        # Extract fmc_bmax's authentic built-in opposed butterfly wipers from BMax_auto_fmc_bmax_details_anbau!
        ex = [('BMax_auto_fmc_bmax_details_anbau', [
            ('WISCHER_ORIG_0', lambda gv: float(gv[:,0].min()) > -0.02 and float(gv[:,0].max()) < 0.62 and float(gv[:,1].min()) > 1.02 and float(gv[:,1].max()) < 1.09 and float(gv[:,2].min()) > 1.13 and float(gv[:,2].max()) < 1.27),
            ('WISCHER_ORIG_1', lambda gv: float(gv[:,0].min()) > -0.64 and float(gv[:,0].max()) < 0.02 and float(gv[:,1].min()) > 1.02 and float(gv[:,1].max()) < 1.09 and float(gv[:,2].min()) > 1.12 and float(gv[:,2].max()) < 1.26),
        ])]
        return ex, [('tandem_R', ['WISCHER_ORIG_0'], []), ('tandem_L', ['WISCHER_ORIG_1'], [])]

    if cid == 'lolat70':
        pred_lola = lambda gv: (float(gv[:,0].min()) > -0.14 and float(gv[:,0].max()) < 0.52
                                and float(gv[:,1].min()) > 0.57 and float(gv[:,1].max()) < 0.76
                                and float(gv[:,2].min()) > 0.32 and float(gv[:,2].max()) < 0.66
                                and float(np.ptp(gv[:,0])) < 0.58)
        ex = [('Details_Technik', [('WISCHER_ORIG_0', pred_lola)])]
        return ex, [('angled_L', ['WISCHER_ORIG_0'], [])]

    raise ValueError(f'Unknown Group-1 car: {cid}')


ALL_GROUP1 = [
    'archerr9', 'audir8lms', 'boxer96', 'carson96', 'cavallo360', 'corvettec7',
    'ferrari499p', 'ferrari512bb', 'fmccentre04', 'gtr_r34', 'lynx220', 'mustanggt3',
    'nsx', 'porsche917k', 'saxxon', 'spirit300', 'v5r', 'fmc_bmax',
    'amggt3evo', 'audirs5', 'capri_gr5', 'corvettec8r', 'countach89',
    'ferrari296gt3', 'ferrari412p', 'fmcgt4', 'huracangt3', 'kongei', 'lolat70', 'mc12gt1',
]


def save_bin_json(car_dir, bin_name, json_name, meta, verts, idx_all, was_k16):
    meta['ecken'] = int(len(verts))
    meta['indizes'] = int(len(idx_all))
    if was_k16:
        meta, raw = bin_kompakt.packen(meta, verts, idx_all.astype(np.uint16))
    else:
        meta, raw = bin_kompakt.float_bytes(meta, verts, idx_all.astype(np.uint16))
    with open(os.path.join(car_dir, bin_name), 'wb') as f:
        f.write(raw)
    with open(os.path.join(car_dir, json_name), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1 if was_k16 else 2)


def process_car(cid):
    car_dir = os.path.join(AUTOS_DIR, cid)
    meta, verts, idx_all = bin_kompakt.lesen(os.path.join(car_dir, 'auto.json'), os.path.join(car_dir, 'auto.bin'))
    idx_all = idx_all.astype(np.int64)
    ws = fit_ws_group1(cid, meta, verts, idx_all)
    extractions, units_spec = plan_car(cid, meta, verts, idx_all, ws)

    bin_changed = False
    for src_part, buckets in extractions:
        meta, verts, idx_all, ch = extract_subparts(meta, verts, idx_all, src_part, buckets)
        if ch: bin_changed = True

    paare = []
    stats = []
    for mode, arm_names, blatt_names in units_spec:
        # Filter names that actually exist after extraction
        ex_names = {t['name'] for t in meta['teile']}
        a_ok = [n for n in arm_names if n in ex_names]
        b_ok = [n for n in blatt_names if n in ex_names]
        if not a_ok and b_ok:
            a_ok, b_ok = b_ok, []
        if not a_ok:
            raise RuntimeError(f'{cid}: missing wiper part {arm_names} (available={[t["name"] for t in meta["teile"][-5:]]})')
        av = collect_part_verts(meta, verts, idx_all, a_ok)
        bv = collect_part_verts(meta, verts, idx_all, b_ok)
        unit, st = fit_unit_from_verts(ws, av, bv, mode, a_ok, b_ok)
        paare.append(unit)
        stats.append((mode, len(av)//3, len(bv)//3, st))

    if len(paare) == 1:
        wischer_cfg = dict(paare[0])
        wischer_cfg['art'] = 'mono'
        wischer_cfg['glasZ0'] = round(ws['z0'], 4)
        wischer_cfg['glasY'] = [round(v, 6) for v in ws['coef']]
    else:
        wischer_cfg = {
            'art': 'dual',
            'glasZ0': round(ws['z0'], 4),
            'glasY': [round(v, 6) for v in ws['coef']],
            'paare': paare,
        }

    meta['wischer'] = wischer_cfg
    if bin_changed:
        save_bin_json(car_dir, 'auto.bin', 'auto.json', meta, verts, idx_all, False)
    else:
        with open(os.path.join(car_dir, 'auto.json'), 'w', encoding='utf-8') as f:
            json.dump(meta, f, ensure_ascii=False, indent=2)

    # Sync auto_perf.json + auto_perf.bin (running same component extraction on perf if needed!)
    pj = os.path.join(car_dir, 'auto_perf.json')
    pb = os.path.join(car_dir, 'auto_perf.bin')
    if os.path.exists(pj) and os.path.exists(pb):
        pmeta, pverts, pidx = bin_kompakt.lesen(pj, pb)
        was_k16 = (pmeta.get('format') == 'k16')
        pidx = pidx.astype(np.int64)
        p_ch = False
        for src_part, buckets in extractions:
            pmeta, pverts, pidx, ch = extract_subparts(pmeta, pverts, pidx, src_part, buckets)
            if ch: p_ch = True
        pmeta['wischer'] = wischer_cfg
        if p_ch:
            save_bin_json(car_dir, 'auto_perf.bin', 'auto_perf.json', pmeta, pverts, pidx, was_k16)
        else:
            with open(pj, 'w', encoding='utf-8') as f:
                json.dump(pmeta, f, ensure_ascii=False, indent=1)

    st_s = ' | '.join(f'{m} gap={st[0]:.1f}..{st[1]:.1f}mm deg={paare[i]["winkel"]}' for i, (m, _, _, st) in enumerate(stats))
    print(f'[OK] {cid:16s} ws_rmse={ws["rmse"]*1000:4.1f}mm split={str(bin_changed):5s} | {st_s}')


if __name__ == '__main__':
    targets = sys.argv[1:] if len(sys.argv) > 1 else ALL_GROUP1
    for cid in targets:
        process_car(cid)
