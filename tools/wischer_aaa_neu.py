"""
Film-Reference AAA Multi-Part 3D Windshield Wiper Builder (v2.1.34)
Builds high-detail contoured multi-part wiper assemblies (cowl boss + beveled spring housing +
curved arm rod + aero beam blade OR classic articulated multi-bridge claw frame + rubber lip)
conformed millimeter-exact to each car's 3D windshield surface glasY(x, z), injects them into
auto.bin / auto.json / auto_perf.json, and verifies full 3-DOF sweep clearance.
"""
import json, math, os, re, struct, sys
import numpy as np
from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bin_kompakt

AUTOS_DIR = r'C:\Users\roese\Documents\OmegaSim\img\autos'

# Car-by-car authentic real-world wiper configuration:
#   layout: 'mono_center' | 'mono_low' | 'dual_tandem' | 'dual_opposed'
#   style:  'aero' | 'classic_black' | 'classic_chrome'
CAR_SPECS = {
    'vantagegte':       ('mono_center',  'aero'),
    'bmwm4gt3':         ('mono_center',  'aero'),
    'corvettec6r':      ('mono_low',     'aero'),
    'amggt':            ('dual_tandem',  'aero'),
    'gt3':              ('dual_tandem',  'aero'),
    'caravelle':        ('dual_tandem',  'classic_black'),
    'fusca':            ('dual_tandem',  'classic_chrome'),
    'kaefer':           ('dual_tandem',  'classic_black'),
    'baja':             ('dual_tandem',  'classic_black'),
    'morley900':        ('mono_center',  'aero'),
    'vortexgt':         ('mono_center',  'aero'),
    'rally_mini':       ('dual_tandem',  'classic_chrome'),
    'rally_fulvia':     ('dual_tandem',  'classic_chrome'),
    'rally_alpine':     ('dual_tandem',  'classic_chrome'),
    'rally_escort1800': ('dual_tandem',  'classic_black'),
    'rally_stratos':    ('mono_low',     'classic_black'),
    'rally_fiat131':    ('dual_tandem',  'classic_black'),
    'rally_r5turbo':    ('dual_tandem',  'classic_black'),
    'rally_porsche911': ('dual_tandem',  'classic_black'),
    'rally_205t16':     ('dual_tandem',  'classic_black'),
    'rally_quattro':    ('dual_tandem',  'classic_black'),
    'rally_s4':         ('dual_tandem',  'classic_black'),
    'rally_rs200':      ('dual_tandem',  'classic_black'),
    'rally_e30':        ('dual_tandem',  'classic_black'),
    'rally_delta':      ('dual_tandem',  'classic_black'),
    'rally_celica':     ('dual_tandem',  'classic_black'),
    'rally_cosworth':   ('dual_tandem',  'classic_black'),
    'rally_impreza':    ('dual_tandem',  'aero'),
    'rally_evo6':       ('dual_tandem',  'aero'),
}

# ---- Shared 512x512 PBR Texture Generator (4 material bands) ----
def make_wiper_texture(out_path):
    W, H = 512, 512
    rng = np.random.default_rng(2134)
    img = np.zeros((H, W, 3), dtype=np.uint8)
    # Row 0 (top, v=1..0.75 in OpenGL -> y=0..128 in PIL): Satin anodized black arm & housing
    noise_x = rng.normal(0, 1.0, (128, W))
    brushed = 0.65 * noise_x + 0.35 * np.roll(noise_x, 1, axis=1)
    grad0 = np.linspace(46, 26, 128)[:, None]
    z0 = np.clip(grad0 + brushed * 3.5, 18, 62)
    img[0:128, :, 0] = z0.astype(np.uint8)
    img[0:128, :, 1] = np.clip(z0 * 1.02, 18, 64).astype(np.uint8)
    img[0:128, :, 2] = np.clip(z0 * 1.07, 20, 68).astype(np.uint8)

    # Row 1 (v=0.75..0.50 -> y=128..256): Matte carbon-polymer aero spoiler & end caps
    fine = rng.normal(0, 2.2, (128, W))
    grad1 = np.linspace(38, 22, 128)[:, None]
    # Subtle micro carbon/molded grain
    yy, xx = np.mgrid[0:128, 0:W]
    weave = np.sin((xx + yy) * 0.9) * 1.4
    z1 = np.clip(grad1 + fine + weave, 14, 52)
    img[128:256, :, 0] = z1.astype(np.uint8)
    img[128:256, :, 1] = np.clip(z1 * 1.01, 14, 54).astype(np.uint8)
    img[128:256, :, 2] = np.clip(z1 * 1.06, 16, 58).astype(np.uint8)

    # Row 2 (v=0.50..0.25 -> y=256..384): Brushed vintage stainless/chrome (classic_chrome)
    br2 = rng.normal(0, 1.0, (128, W))
    for k in range(1, 5):
        br2 += np.roll(br2, k, axis=1) * 0.35
    br2 /= 2.4
    grad2 = np.linspace(224, 174, 128)[:, None] + 10.0 * np.sin(np.linspace(0, math.pi * 2, 128))[:, None]
    z2 = np.clip(grad2 + br2 * 9.0, 145, 242)
    img[256:384, :, 0] = np.clip(z2 * 0.99, 140, 242).astype(np.uint8)
    img[256:384, :, 1] = np.clip(z2 * 1.00, 142, 244).astype(np.uint8)
    img[256:384, :, 2] = np.clip(z2 * 1.03, 148, 250).astype(np.uint8)

    # Row 3 (v=0.25..0.0 -> y=384..512): Deep vulcanized charcoal rubber squeegee lip
    r3 = rng.normal(0, 1.6, (128, W))
    grad3 = np.linspace(22, 12, 128)[:, None]
    z3 = np.clip(grad3 + r3, 9, 30)
    img[384:512, :, 0] = z3.astype(np.uint8)
    img[384:512, :, 1] = z3.astype(np.uint8)
    img[384:512, :, 2] = np.clip(z3 * 1.06, 10, 34).astype(np.uint8)

    Image.fromarray(img, 'RGB').save(out_path, 'WEBP', quality=92, method=4)


# ---- Vector & Polynomial Helpers ----
def vnorm(v):
    l = math.sqrt(v[0]*v[0] + v[1]*v[1] + v[2]*v[2])
    return (v[0]/l, v[1]/l, v[2]/l) if l > 1e-9 else (0.0, 1.0, 0.0)

def vsub(a, b): return (a[0]-b[0], a[1]-b[1], a[2]-b[2])
def vadd(a, b): return (a[0]+b[0], a[1]+b[1], a[2]+b[2])
def vmul(a, s): return (a[0]*s, a[1]*s, a[2]*s)
def vdot(a, b): return a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
def vcross(a, b): return (a[1]*b[2]-a[2]*b[1], a[2]*b[0]-a[0]*b[2], a[0]*b[1]-a[1]*b[0])
def vlen(a): return math.sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2])

def rodrigues(ax, ang):
    u = vnorm(ax); x, y, z = u
    c, s = math.cos(ang), math.sin(ang); t = 1.0 - c
    return np.array([
        [t*x*x + c,   t*x*y - s*z, t*x*z + s*y],
        [t*x*y + s*z, t*y*y + c,   t*y*z - s*x],
        [t*x*z - s*y, t*y*z + s*x, t*z*z + c],
    ], dtype=np.float64)

def glas_y(ws, px, pz):
    c = ws['coef']; d = pz - ws['z0']; x2 = px * px
    return c[0] + c[1]*d + c[2]*d*d + c[3]*x2 + c[4]*x2*d + c[5]*x2*x2

def glas_norm(ws, px, pz):
    c = ws['coef']; d = pz - ws['z0']; x2 = px * px
    dydx = 2*c[3]*px + 2*c[4]*px*d + 4*c[5]*x2*px
    dydz = c[1] + 2*c[2]*d + c[4]*x2
    return vnorm((-dydx, 1.0, -dydz))

def glas_gap(ws, pt):
    gy = glas_y(ws, pt[0], pt[2])
    n = glas_norm(ws, pt[0], pt[2])
    return (pt[1] - gy) * n[1]


# ---- Exact Windshield Surface Fitter (with barycentric oversampling for low-poly rally/SD cars) ----
def fit_windshield_exact(cid, meta, verts, idx_all):
    y_max = float(verts[:, 1].max())
    z_max = float(verts[:, 2].max())
    x_max = float(np.abs(verts[:, 0]).max())
    vr = meta.get('vr_eye') or [0.35, y_max * 0.74, -0.15]
    hb = meta.get('haube') or {}
    z_eye = float(vr[2]); y_eye = float(vr[1])
    z_hood = float(hb.get('vor', z_eye + 0.85))

    z_lo = max(-0.35, z_eye - 0.18)
    z_hi = min(z_max - 0.22, max(z_hood + 0.42, z_eye + 1.18))
    y_lo = max(y_max * 0.48, y_eye - 0.34)
    y_hi = y_max * 0.992

    # Special per-car tight overrides where generic body models have unusual proportions
    overrides = {
        'kaefer':         {'part_re': r'^Scheiben$', 'z_lo': 0.28, 'z_hi': 0.72, 'y_lo': 0.94, 'ny_min': 0.12},
        'gt3':            {'part_re': r'^Scheiben$', 'z_lo': 0.12, 'z_hi': 0.62, 'y_lo': 0.92, 'ny_min': 0.20},
        'morley900':      {'part_re': r'^WI_s_2$', 'z_lo': 0.50, 'z_hi': 1.48, 'y_lo': 0.64, 'ny_min': 0.22, 'ny_max': 0.97, 'nz_min': 0.22},
        'rally_r5turbo':  {'z_lo': 0.14, 'z_hi': 0.74, 'y_lo': 0.84, 'ny_min': 0.35, 'ny_max': 0.84, 'nz_min': 0.48},
        'rally_delta':    {'z_lo': 0.26, 'z_hi': 0.94, 'y_lo': 0.81, 'ny_min': 0.35, 'ny_max': 0.86, 'nz_min': 0.44},
        'rally_celica':   {'z_lo': 0.22, 'z_hi': 0.84, 'y_lo': 0.875, 'ny_min': 0.80, 'ny_max': 0.91, 'nz_min': 0.38},
        'rally_cosworth': {'z_lo': 0.20, 'z_hi': 1.08, 'y_lo': 0.82, 'ny_min': 0.35, 'ny_max': 0.84, 'nz_min': 0.48},
        'rally_e30':      {'z_lo': 0.22, 'z_hi': 0.83, 'y_lo': 0.882, 'ny_min': 0.72, 'ny_max': 0.87, 'nz_min': 0.45},
        'rally_rs200':    {'z_lo': 0.26, 'z_hi': 0.92, 'y_lo': 0.790, 'ny_min': 0.78, 'ny_max': 0.90, 'nz_min': 0.44},
        'rally_s4':       {'z_lo': 0.17, 'z_hi': 0.78, 'y_lo': 0.775, 'ny_min': 0.72, 'ny_max': 0.86, 'nz_min': 0.50},
    }
    ov = overrides.get(cid, {})
    z_lo = ov.get('z_lo', z_lo); z_hi = ov.get('z_hi', z_hi); y_lo = ov.get('y_lo', y_lo)
    ny_min = ov.get('ny_min', 0.20); ny_max = ov.get('ny_max', 0.89); nz_min = ov.get('nz_min', 0.35)

    def oversample_tris(tris):
        # 15 barycentric samples per triangle so even 6-triangle rally windshields have dense uniform coverage
        if len(tris) == 0: return np.zeros((0, 3))
        if len(tris) > 150:
            return tris.reshape(-1, 3)
        out = []
        for u in (0.1, 0.3, 0.5, 0.7, 0.9):
            for v in (0.1, 0.3, 0.5, 0.7, 0.9):
                if u + v <= 0.98:
                    w = 1.0 - u - v
                    out.append(tris[:, 0] * w + tris[:, 1] * u + tris[:, 2] * v)
        out.append(tris[:, 0]); out.append(tris[:, 1]); out.append(tris[:, 2])
        return np.concatenate(out, axis=0)

    def collect(only_glass):
        tris_all = []
        for t in meta.get('teile', []):
            name = t.get('name', ''); tex = str(t.get('tex', ''))
            if 'part_re' in ov:
                if not re.search(ov['part_re'], name, re.I): continue
            else:
                is_g = bool(re.search(r'glas|glass|wind|scheib|window|canopy|^wi_', name + ' ' + tex, re.I)) and not re.search(r'scheinwerfer|headlight|ruecklicht|rearlight|taillight|foglight|mirror|spiegel|blinker|lamp|frame|border|emissive|rainlight|rearwindow|rear_glass|quarter', name, re.I)
                if only_glass and not is_g: continue
                if not only_glass and re.search(r'wheel|rad|rim|tyre|tire|int_|interior|seat|steer|cockpit|fahrer|driver|head|chassis|under|exhaust|engine|scheinwerfer|licht|light|mirror|spiegel|wiper|wisch|spoiler|wing|grille|grill', name, re.I):
                    continue
            e0 = t.get('ecke0', 0); i0 = t.get('index0', 0); ni = t.get('indizes', 0)
            if ni < 3: continue
            ind = (idx_all[i0:i0+ni] + e0).reshape(-1, 3)
            tri = verts[ind, :3]
            a, b, c = tri[:, 0], tri[:, 1], tri[:, 2]
            m = (a + b + c) / 3.0
            n = np.cross(b - a, c - a)
            nl = np.linalg.norm(n, axis=1, keepdims=True)
            ok = nl[:, 0] > 1e-6
            n = np.where(ok[:, None], n / np.maximum(nl, 1e-8), 0.0)
            n[n[:, 1] < 0] *= -1
            mask = (ok & (m[:, 2] >= z_lo) & (m[:, 2] <= z_hi) & (m[:, 1] >= y_lo) & (m[:, 1] <= y_hi)
                    & (np.abs(n[:, 0]) < 0.44) & (n[:, 1] > ny_min) & (n[:, 1] < ny_max) & (n[:, 2] > nz_min)
                    & (np.abs(m[:, 0]) < x_max * 0.84))
            if np.any(mask):
                tris_all.append(tri[mask])
        if not tris_all:
            return np.zeros((0, 3))
        return oversample_tris(np.concatenate(tris_all, axis=0))

    if 'part_re' in ov:
        pts = collect(False)
    else:
        pts = collect(True)
        if len(pts) < 18:
            pts = collect(False)
    if len(pts) < 18:
        raise RuntimeError(f'{cid}: Could not find windshield points')

    # Robust RANSAC plane/quad fit
    rng = np.random.default_rng(42)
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
        if not (-4.5 < c0[1] < -0.22): continue
        pred = c0[0] + c0[1] * pts[:, 2] + c0[2] * (pts[:, 0]**2)
        inl = np.abs(pts[:, 1] - pred) < 0.025
        cnt = int(np.sum(inl))
        if cnt > best_cnt:
            best_cnt = cnt; best_inl = inl
    if best_inl is not None and best_cnt >= 15:
        pts = pts[best_inl]

    z0 = float(np.median(pts[:, 2]))
    d = pts[:, 2] - z0; x = pts[:, 0]; x2 = x * x
    A = np.column_stack([np.ones_like(d), d, d*d, x2, x2*d, x2*x2])
    coef, *_ = np.linalg.lstsq(A, pts[:, 1], rcond=None)
    resid = np.abs(pts[:, 1] - A @ coef)
    keep = resid < max(0.012, np.percentile(resid, 90) * 1.3)
    if np.sum(keep) >= 15:
        pts = pts[keep]
        z0 = float(np.median(pts[:, 2]))
        d = pts[:, 2] - z0; x = pts[:, 0]; x2 = x * x
        A = np.column_stack([np.ones_like(d), d, d*d, x2, x2*d, x2*x2])
        coef, *_ = np.linalg.lstsq(A, pts[:, 1], rcond=None)
    rmse = float(np.sqrt(np.mean((pts[:, 1] - A @ coef)**2)))

    mid = pts[np.abs(pts[:, 0]) < max(0.32, np.percentile(np.abs(pts[:, 0]), 55))]
    if len(mid) < 12: mid = pts
    yBot = float(np.percentile(mid[:, 1], 3))
    yTop = float(np.percentile(mid[:, 1], 97))
    zBot = float(np.median(mid[mid[:, 1] <= yBot + (yTop - yBot)*0.16, 2]))
    zTop = float(np.median(mid[mid[:, 1] >= yTop - (yTop - yBot)*0.16, 2]))
    hw = float(np.percentile(np.abs(pts[:, 0]), 96))
    # Actual half-width near top of glass (narrower than bottom on tapered cabins!)
    top_pts = pts[pts[:, 1] >= yBot + (yTop - yBot) * 0.65]
    hwTop = float(np.percentile(np.abs(top_pts[:, 0]), 94)) if len(top_pts) >= 8 else hw * 0.84
    spanH = math.hypot(yTop - yBot, zBot - zTop)
    return {
        'z0': z0, 'coef': [float(v) for v in coef],
        'yBot': yBot, 'yTop': yTop, 'zBot': zBot, 'zTop': zTop,
        'halfW': hw, 'halfWTop': hwTop, 'spanH': spanH, 'rmse': rmse,
    }


# ---- High-Detail Swept Mesh Builder ----
class MeshBuilder:
    def __init__(self):
        self.verts = []   # list of [x, y, z, nx, ny, nz, u, v]
        self.tris = []    # list of (a, b, c)

    def add_vert(self, pos, norm, uv):
        idx = len(self.verts)
        self.verts.append([pos[0], pos[1], pos[2], norm[0], norm[1], norm[2], uv[0], uv[1]])
        return idx

    def add_loft(self, rings, v_band, closed_ring=True, cap_start=True, cap_end=True):
        """
        rings: list of K rings, each ring is a list of M 3D points (x, y, z).
        Computes smooth vertex normals and maps UV cleanly into v_band=(v_lo, v_hi).
        """
        K = len(rings); M = len(rings[0])
        # Compute ring tangents & outward normals
        ring_idxs = []
        v_lo, v_hi = v_band
        for ki in range(K):
            u_coord = ki / max(1, K - 1)
            p_prev = rings[max(0, ki - 1)]
            p_next = rings[min(K - 1, ki + 1)]
            # Center of ring for outward orientation check
            cx = sum(p[0] for p in rings[ki]) / M
            cy = sum(p[1] for p in rings[ki]) / M
            cz = sum(p[2] for p in rings[ki]) / M
            row = []
            for mi in range(M):
                p = rings[ki][mi]
                t_long = vsub(p_next[mi], p_prev[mi])
                p_m_prev = rings[ki][(mi - 1) % M] if closed_ring else rings[ki][max(0, mi - 1)]
                p_m_next = rings[ki][(mi + 1) % M] if closed_ring else rings[ki][min(M - 1, mi + 1)]
                t_circ = vsub(p_m_next, p_m_prev)
                n = vcross(t_long, t_circ)
                out_v = vsub(p, (cx, cy, cz))
                if vdot(n, out_v) < 0:
                    n = (-n[0], -n[1], -n[2])
                n = vnorm(n)
                v_coord = v_lo + (v_hi - v_lo) * (mi / max(1, M - 1))
                row.append(self.add_vert(p, n, (u_coord, v_coord)))
            ring_idxs.append(row)

        m_lim = M if closed_ring else M - 1
        for ki in range(K - 1):
            r0 = ring_idxs[ki]; r1 = ring_idxs[ki + 1]
            for mi in range(m_lim):
                m2 = (mi + 1) % M
                a, b, c, d = r0[mi], r0[m2], r1[m2], r1[mi]
                # Ensure outward winding using stored normal of a
                pa = self.verts[a][:3]; pb = self.verts[b][:3]; pc = self.verts[c][:3]
                fn = vcross(vsub(pb, pa), vsub(pc, pa))
                na = self.verts[a][3:6]
                if vdot(fn, na) >= 0:
                    self.tris.append((a, b, c))
                    self.tris.append((a, c, d))
                else:
                    self.tris.append((a, c, b))
                    self.tris.append((a, d, c))

        if cap_start and closed_ring:
            r0 = rings[0]
            ctr = (sum(p[0] for p in r0)/M, sum(p[1] for p in r0)/M, sum(p[2] for p in r0)/M)
            t_dir = vnorm(vsub(r0[0], rings[1][0]))
            ci = self.add_vert(ctr, t_dir, (0.02, 0.5*(v_lo+v_hi)))
            ring_cap = [self.add_vert(p, t_dir, (0.02, 0.5*(v_lo+v_hi))) for p in r0]
            for mi in range(M):
                a, b = ring_cap[mi], ring_cap[(mi + 1) % M]
                fn = vcross(vsub(self.verts[a][:3], ctr), vsub(self.verts[b][:3], ctr))
                if vdot(fn, t_dir) >= 0: self.tris.append((ci, a, b))
                else: self.tris.append((ci, b, a))

        if cap_end and closed_ring:
            r1 = rings[-1]
            ctr = (sum(p[0] for p in r1)/M, sum(p[1] for p in r1)/M, sum(p[2] for p in r1)/M)
            t_dir = vnorm(vsub(r1[0], rings[-2][0]))
            ci = self.add_vert(ctr, t_dir, (0.98, 0.5*(v_lo+v_hi)))
            ring_cap = [self.add_vert(p, t_dir, (0.98, 0.5*(v_lo+v_hi))) for p in r1]
            for mi in range(M):
                a, b = ring_cap[mi], ring_cap[(mi + 1) % M]
                fn = vcross(vsub(self.verts[a][:3], ctr), vsub(self.verts[b][:3], ctr))
                if vdot(fn, t_dir) >= 0: self.tris.append((ci, a, b))
                else: self.tris.append((ci, b, a))

    def add_lathe_boss(self, center, axis, radii_heights, v_band, segs=24):
        """Revolved boss/cap along axis (outward normal from cowl)."""
        ax = vnorm(axis)
        ref = (1.0, 0.0, 0.0) if abs(ax[0]) < 0.8 else (0.0, 0.0, 1.0)
        e1 = vnorm(vcross(ax, ref))
        e2 = vnorm(vcross(ax, e1))
        rings = []
        for r, h in radii_heights:
            ring = []
            for i in range(segs):
                th = 2.0 * math.pi * i / segs
                p = vadd(center, vadd(vmul(ax, h), vadd(vmul(e1, r * math.cos(th)), vmul(e2, r * math.sin(th)))))
                ring.append(p)
            rings.append(ring)
        self.add_loft(rings, v_band, closed_ring=True, cap_start=True, cap_end=True)

    def add_cyl_pin(self, p0, p1, radius, v_band, segs=14):
        ax = vsub(p1, p0); l = vlen(ax)
        if l < 1e-5: return
        self.add_lathe_boss(p0, ax, [(radius, 0.0), (radius, l)], v_band, segs=segs)


# UV bands matching WebGL top-down v = y_pil / H (y=0..128 black arm, 128..256 carbon spoiler, 256..384 chrome, 384..512 rubber)
BAND_ARM_BLK    = (0.04, 0.22)
BAND_SPOILER    = (0.28, 0.46)
BAND_CHROME     = (0.54, 0.72)
BAND_RUBBER     = (0.78, 0.96)

def glass_point(ws, x, z, lift=0.0):
    gy = glas_y(ws, x, z)
    n = glas_norm(ws, x, z)
    return (x + n[0] * lift, gy + n[1] * lift, z + n[2] * lift), n

def march_on_glass(ws, start_xz, dir_xz, dist):
    """Marches exact arc-length `dist` along the curved windshield surface glasY(x, z)."""
    steps = max(4, int(abs(dist) / 0.012))
    dl = dist / steps
    dx0, dz0 = dir_xz
    ln = math.hypot(dx0, dz0) or 1.0
    ux, uz = dx0 / ln, dz0 / ln
    x, z = start_xz
    for _ in range(steps):
        # Compute 3D tangent magnitude for unit step in (ux, uz)
        c = ws['coef']; d = z - ws['z0']; x2 = x * x
        dydx = 2*c[3]*x + 2*c[4]*x*d + 4*c[5]*x2*x
        dydz = c[1] + 2*c[2]*d + c[4]*x2
        dy_du = dydx * ux + dydz * uz
        ds_du = math.sqrt(1.0 + dy_du * dy_du)
        du = dl / max(0.5, ds_du)
        x += ux * du
        z += uz * du
    return (x, z)


def build_single_wiper_meshes(ws, spec, style):
    """
    spec: {
      'P_xz': (px, pz), 'J_xz': (jx, jz), 'blade_dir_xz': (bx, bz),
      'L_blade': float, 'phi_min': deg, 'phi_max': deg, 'park': deg,
      'arm_bend': float (+1 or -1 slight natural S-bend),
      'phase_sign': 1 or -1,
    }
    Returns (arm_mb, blatt_mb, unit_meta_dict)
    """
    arm_band = BAND_CHROME if style == 'classic_chrome' else BAND_ARM_BLK
    frame_band = BAND_CHROME if style == 'classic_chrome' else BAND_ARM_BLK
    spoiler_band = BAND_SPOILER

    px, pz = spec['P_xz']
    jx, jz = spec['J_xz']
    P_glass, nP = glass_point(ws, px, pz, lift=-0.006)
    J_glass, nJ = glass_point(ws, jx, jz, lift=0.0155)
    # Pivot slightly seated into cowl
    P = P_glass
    J0 = J_glass

    # Build curved blade centerline (25 stations along exact curved windshield surface!)
    L_half = spec['L_blade'] * 0.5
    bx, bz = spec['blade_dir_xz']
    N_ST = 25
    blade_pts = []     # on-glass surface pts
    blade_norms = []
    for k in range(N_ST):
        u = -1.0 + 2.0 * k / (N_ST - 1)   # -1 (bottom/inner tip) .. +1 (top/outer tip)
        sx, sz = march_on_glass(ws, (jx, jz), (bx, bz), u * L_half)
        gp, gn = glass_point(ws, sx, sz, lift=0.0)
        blade_pts.append(gp)
        blade_norms.append(gn)

    Bbot0 = vadd(blade_pts[0], vmul(blade_norms[0], 0.0018))
    Boben0 = vadd(blade_pts[-1], vmul(blade_norms[-1], 0.0018))
    # 5 exact lip clearance points right at the rubber wiping edge (+1.8mm above glass!)
    lip_idxs = [0, 6, 12, 18, 24]
    lippen = [list(vadd(blade_pts[i], vmul(blade_norms[i], 0.0018))) for i in lip_idxs]

    # ---- 1. BUILD ARM MESH (Cowl Grommet + Domed Pivot Cap + Flared Spring Housing + Curved Arm Rod + J-Hook) ----
    arm_mb = MeshBuilder()
    # Cowl rubber grommet collar + tapered domed cap (24-seg smooth lathe)
    arm_mb.add_lathe_boss(vadd(P, vmul(nP, -0.006)), nP, [
        (0.0145, 0.000), (0.0142, 0.004), (0.0125, 0.007), (0.0110, 0.009)
    ], BAND_RUBBER, segs=24)
    arm_mb.add_lathe_boss(vadd(P, vmul(nP, 0.001)), nP, [
        (0.0112, 0.000), (0.0108, 0.008), (0.0096, 0.014), (0.0072, 0.0175), (0.0032, 0.0192), (0.0005, 0.0196)
    ], arm_band, segs=24)

    # Compute smooth 3D arm spine from P to J0 (with authentic gentle cowl-clearing lift + subtle S-curve)
    arm_vec = vsub(J0, P)
    L_arm = max(0.16, vlen(arm_vec))
    arm_dir = vnorm(arm_vec)
    arm_right = vnorm(vcross(arm_dir, nP))
    arm_up = vnorm(vcross(arm_right, arm_dir))
    bend = spec.get('arm_bend', 0.0)

    # 1a. Sculpted flared spring housing (first ~38% of arm, clamped 95..145mm)
    L_hous = min(0.145, max(0.095, L_arm * 0.36))
    hous_rings = []
    N_H = 10
    # 12-vertex beveled U-channel housing profile (x_right, y_up)
    prof_hous = [
        (-1.00, 0.00), (-0.98, 0.65), (-0.78, 0.94), (-0.42, 1.00),
        ( 0.42, 1.00), ( 0.78, 0.94), ( 0.98, 0.65), ( 1.00, 0.00),
        ( 0.74, 0.00), ( 0.68, 0.32), (-0.68, 0.32), (-0.74, 0.00),
    ]
    for k in range(N_H):
        t = k / (N_H - 1)
        s = 0.004 + t * L_hous
        # Project slightly above glass along the housing
        frac = s / L_arm
        px_k = px + (jx - px) * frac
        pz_k = pz + (jz - pz) * frac
        gp_k, gn_k = glass_point(ws, px_k, pz_k, lift=0.009 + 0.007 * math.sin(t * math.pi * 0.65))
        hw_k = 0.0102 * (1.0 - 0.32 * t)
        hh_k = 0.0128 * (1.0 - 0.28 * t)
        rt_k = vnorm(vcross(arm_dir, gn_k))
        up_k = vnorm(vcross(rt_k, arm_dir))
        ring = [vadd(gp_k, vadd(vmul(rt_k, rx * hw_k), vmul(up_k, ry * hh_k))) for rx, ry in prof_hous]
        hous_rings.append(ring)
    arm_mb.add_loft(hous_rings, arm_band, closed_ring=True, cap_start=True, cap_end=True)

    # Spring-hinge pivot pin at end of housing
    frac_h = (L_hous - 0.008) / L_arm
    ph_g, ph_n = glass_point(ws, px + (jx - px) * frac_h, pz + (jz - pz) * frac_h, lift=0.016)
    rt_h = vnorm(vcross(arm_dir, ph_n))
    arm_mb.add_cyl_pin(vadd(ph_g, vmul(rt_h, -0.0088)), vadd(ph_g, vmul(rt_h, 0.0088)), 0.0028, BAND_CHROME if style == 'classic_chrome' else BAND_ARM_BLK, segs=12)

    # 1b. Curved stamped steel arm rod (from spring hinge cleanly to J0 blade saddle!)
    rod_rings = []
    N_R = 16
    # 10-vertex beveled rectangular steel bar profile
    prof_rod = [
        (-1.00, -0.50), (-1.00, 0.50), (-0.78, 1.00), (0.78, 1.00), (1.00, 0.50),
        ( 1.00, -0.50), ( 0.78, -1.00), (-0.78, -1.00),
    ]
    for k in range(N_R):
        t = k / (N_R - 1)
        frac = (L_hous * 0.90) / L_arm + t * (1.0 - (L_hous * 0.90) / L_arm)
        # Subtle graceful lateral bend near the blade end (real OEM arm elbow!)
        lat_off = bend * 0.014 * math.sin(t * math.pi) * (0.4 + 0.6 * t)
        px_k = px + (jx - px) * frac + arm_right[0] * lat_off
        pz_k = pz + (jz - pz) * frac + arm_right[2] * lat_off
        # Arc smoothly over glass, dipping neatly into J0 saddle height (+15.5mm)
        lift_k = 0.0165 + 0.0045 * math.sin(t * math.pi) - 0.0010 * t
        gp_k, gn_k = glass_point(ws, px_k, pz_k, lift=lift_k)
        hw_k = 0.0044 * (1.0 - 0.16 * t)
        hh_k = 0.0021 * (1.0 - 0.10 * t)
        rt_k = vnorm(vcross(arm_dir, gn_k))
        up_k = vnorm(vcross(rt_k, arm_dir))
        ring = [vadd(gp_k, vadd(vmul(rt_k, rx * hw_k), vmul(up_k, ry * hh_k))) for rx, ry in prof_rod]
        rod_rings.append(ring)
    arm_mb.add_loft(rod_rings, arm_band, closed_ring=True, cap_start=True, cap_end=True)

    # 1c. Sculpted J-Hook / Saddle Lock Cap at J0
    bu_mid = vnorm(vsub(blade_pts[14], blade_pts[10]))
    br_mid = vnorm(vcross(bu_mid, blade_norms[12]))
    bn_mid = vnorm(vcross(br_mid, bu_mid))
    hook_rings = []
    for k in range(5):
        u = -0.016 + 0.032 * k / 4.0
        sc = 1.0 - 0.18 * abs(2.0 * k / 4.0 - 1.0)
        ctr = vadd(blade_pts[12], vadd(vmul(bu_mid, u), vmul(bn_mid, 0.0155)))
        ring = [vadd(ctr, vadd(vmul(br_mid, rx * 0.0068 * sc), vmul(bn_mid, ry * 0.0046 * sc))) for rx, ry in prof_rod]
        hook_rings.append(ring)
    arm_mb.add_loft(hook_rings, arm_band, closed_ring=True, cap_start=True, cap_end=True)

    # ---- 2. BUILD BLADE MESH (Millimeter-Exact to Curved Windshield glasY(x, z)!) ----
    blatt_mb = MeshBuilder()

    # 2a. Rubber Squeegee Lip & Backing Heel (ALWAYS present in BOTH aero & classic styles!)
    # 10-vertex authentic stepped rubber profile (right_x in mm, up_y above glass in mm)
    prof_rub = [
        (-0.0008, 0.0016), (-0.0013, 0.0036), (-0.0010, 0.0048), (-0.0029, 0.0058), (-0.0028, 0.0078),
        ( 0.0028, 0.0078), ( 0.0029, 0.0058), ( 0.0010, 0.0048), ( 0.0013, 0.0036), ( 0.0008, 0.0016),
    ]
    rub_rings = []
    for k in range(N_ST):
        p_prev = blade_pts[max(0, k - 1)]; p_next = blade_pts[min(N_ST - 1, k + 1)]
        tu = vnorm(vsub(p_next, p_prev))
        gn = blade_norms[k]
        rt = vnorm(vcross(tu, gn))
        up = vnorm(vcross(rt, tu))
        ring = [vadd(blade_pts[k], vadd(vmul(rt, rx), vmul(up, ry))) for rx, ry in prof_rub]
        rub_rings.append(ring)
    blatt_mb.add_loft(rub_rings, BAND_RUBBER, closed_ring=True, cap_start=True, cap_end=True)

    if style == 'aero':
        # 2b-A. Modern Sculpted Aerodynamic Beam Blade Spoiler Fin (asymmetric wind-deflector airfoil!)
        # 12-vertex sculpted asymmetric airfoil cross-section sitting on top of the rubber backing heel
        prof_aero = [
            (-0.0052, 0.0068), (-0.0062, 0.0085), (-0.0046, 0.0114), (-0.0016, 0.0148),
            ( 0.0012, 0.0166), ( 0.0026, 0.0162), ( 0.0032, 0.0132), ( 0.0048, 0.0098),
            ( 0.0058, 0.0082), ( 0.0048, 0.0068), ( 0.0028, 0.0068), (-0.0028, 0.0068),
        ]
        aero_rings = []
        for k in range(N_ST):
            u = -1.0 + 2.0 * k / (N_ST - 1)
            # Graceful taper toward both rounded end-cap tips!
            taper_h = 0.56 + 0.44 * math.pow(max(0.0, math.cos(u * math.pi * 0.48)), 0.65)
            taper_w = 0.78 + 0.22 * math.cos(u * math.pi * 0.46)
            if k == 0 or k == N_ST - 1:
                taper_h *= 0.62; taper_w *= 0.68
            p_prev = blade_pts[max(0, k - 1)]; p_next = blade_pts[min(N_ST - 1, k + 1)]
            tu = vnorm(vsub(p_next, p_prev))
            gn = blade_norms[k]
            rt = vnorm(vcross(tu, gn))
            up = vnorm(vcross(rt, tu))
            ring = [vadd(blade_pts[k], vadd(vmul(rt, rx * taper_w), vmul(up, 0.0064 + (ry - 0.0064) * taper_h))) for rx, ry in prof_aero]
            aero_rings.append(ring)
        blatt_mb.add_loft(aero_rings, spoiler_band, closed_ring=True, cap_start=True, cap_end=True)

        # Central Molded Adapter Saddle Shroud (length ~44mm around center station 12)
        prof_sad = [
            (-0.0082, 0.0072), (-0.0084, 0.0135), (-0.0062, 0.0185), (0.0062, 0.0185),
            ( 0.0084, 0.0135), ( 0.0082, 0.0072), ( 0.0042, 0.0068), (-0.0042, 0.0068),
        ]
        sad_rings = []
        for si in range(7):
            u_s = -0.022 + 0.044 * si / 6.0
            f_end = 1.0 - 0.22 * abs(2.0 * si / 6.0 - 1.0)**2
            # Interpolate along blade center
            sx, sz = march_on_glass(ws, (jx, jz), (bx, bz), u_s)
            gp, gn = glass_point(ws, sx, sz, lift=0.0)
            rt = vnorm(vcross(bu_mid, gn))
            up = vnorm(vcross(rt, bu_mid))
            ring = [vadd(gp, vadd(vmul(rt, rx * f_end), vmul(up, 0.0068 + (ry - 0.0068) * f_end))) for rx, ry in prof_sad]
            sad_rings.append(ring)
        blatt_mb.add_loft(sad_rings, BAND_ARM_BLK, closed_ring=True, cap_start=True, cap_end=True)
    else:
        # 2b-B. Classic Articulated Multi-Bridge Frame Blade (Primary Arch + 2 Secondary Yokes + 4 Claws + Rivets!)
        prof_arch = [
            (-0.0036, 0.000), (-0.0038, 0.0034), (-0.0024, 0.0048), (0.0024, 0.0048),
            ( 0.0038, 0.0034), ( 0.0036, 0.000), ( 0.0022, 0.000), ( 0.0020, 0.0022),
            (-0.0020, 0.0022), (-0.0022, 0.000),
        ]
        def add_bridge_arch(u0, u1, h_ends, h_peak, w_scale=1.0, n_st=11):
            rings = []
            for k in range(n_st):
                t = k / (n_st - 1)
                u = u0 + (u1 - u0) * t
                sx, sz = march_on_glass(ws, (jx, jz), (bx, bz), u * L_half)
                gp, gn = glass_point(ws, sx, sz, lift=0.0)
                rt = vnorm(vcross(bu_mid, gn))
                up = vnorm(vcross(rt, bu_mid))
                # Smooth trapezoidal bridge arch profile
                arch_f = math.pow(math.sin(t * math.pi), 0.58)
                h_k = h_ends + (h_peak - h_ends) * arch_f
                ring = [vadd(gp, vadd(vmul(rt, rx * w_scale), vmul(up, h_k + ry * w_scale))) for rx, ry in prof_arch]
                rings.append(ring)
            blatt_mb.add_loft(rings, frame_band, closed_ring=True, cap_start=True, cap_end=True)

        # Primary main arch bridge (spanning -0.62 .. +0.62, rising from +12.5mm rivets to +19.5mm center saddle)
        add_bridge_arch(-0.62, 0.62, 0.0118, 0.0185, w_scale=1.08, n_st=13)
        # Twin secondary rocker bridges (outer left & outer right yokes)
        add_bridge_arch(-0.94, -0.30, 0.0072, 0.0124, w_scale=0.84, n_st=9)
        add_bridge_arch( 0.30,  0.94, 0.0072, 0.0124, w_scale=0.84, n_st=9)

        # 4 precision rubber-gripping claw clips at u = -0.94, -0.30, +0.30, +0.94
        for u_c in (-0.94, -0.30, 0.30, 0.94):
            sx, sz = march_on_glass(ws, (jx, jz), (bx, bz), u_c * L_half)
            gp, gn = glass_point(ws, sx, sz, lift=0.0066)
            rt = vnorm(vcross(bu_mid, gn))
            blatt_mb.add_cyl_pin(vadd(gp, vmul(rt, -0.0046)), vadd(gp, vmul(rt, 0.0046)), 0.0022, frame_band, segs=10)
        # 2 articulated rocker pivot rivet pins at u = +/- 0.62
        for u_r in (-0.62, 0.62):
            sx, sz = march_on_glass(ws, (jx, jz), (bx, bz), u_r * L_half)
            gp, gn = glass_point(ws, sx, sz, lift=0.0128)
            rt = vnorm(vcross(bu_mid, gn))
            blatt_mb.add_cyl_pin(vadd(gp, vmul(rt, -0.0048)), vadd(gp, vmul(rt, 0.0048)), 0.0018, BAND_CHROME, segs=10)

    # Sweep axis = local windshield normal at cowl pivot slightly pitched toward glass average normal
    n_mid = glas_norm(ws, jx, jz)
    sAx = vnorm(vadd(vmul(nP, 0.45), vmul(n_mid, 0.55)))

    unit_meta = {
        'pivot': [round(float(x), 4) for x in P],
        'gelenk': [round(float(x), 4) for x in J0],
        'unten': [round(float(x), 4) for x in Bbot0],
        'oben': [round(float(x), 4) for x in Boben0],
        'achse': [round(float(x), 4) for x in sAx],
        'winkel': [round(float(spec['phi_min']), 1), round(float(spec['phi_max']), 1)],
        'park': round(float(spec['park']), 1),
        'lippen': [[round(float(c), 4) for c in pt] for pt in lippen],
    }
    if spec.get('phase_sign', 1) == -1:
        unit_meta['phaseSign'] = -1
    return arm_mb, blatt_mb, unit_meta


# ---- Full 3-DOF Kinematic Verification (mirrors src/60w-wischer.js!) ----
def verify_unit_sweep(ws, unit):
    P = np.array(unit['pivot']); J0 = np.array(unit['gelenk'])
    Bbot0 = np.array(unit['unten']); Boben0 = np.array(unit['oben'])
    sAx = np.array(vnorm(unit['achse']))
    dJP = J0 - P
    proj = float(np.dot(dJP, sAx))
    u0 = dJP - proj * sAx
    u0 = u0 / max(1e-6, np.linalg.norm(u0))
    r0 = np.cross(u0, sAx); r0 /= max(1e-6, np.linalg.norm(r0))
    bu0 = Boben0 - Bbot0; bu0 /= max(1e-6, np.linalg.norm(bu0))
    gnJ0 = np.array(glas_norm(ws, J0[0], J0[2]))
    br0 = np.cross(bu0, gnJ0); br0 /= max(1e-6, np.linalg.norm(br0))
    bn0 = np.cross(br0, bu0); bn0 /= max(1e-6, np.linalg.norm(bn0))
    B0T = np.vstack([br0, bu0, bn0])
    sBot = float(np.dot(Bbot0 - J0, bu0))
    sTop = float(np.dot(Boben0 - J0, bu0))
    lips = [np.array(p) for p in unit['lippen']]
    rest_min = max(0.0005, min(glas_gap(ws, p) for p in lips))
    phi0, phi1 = math.radians(unit['winkel'][0]), math.radians(unit['winkel'][1])
    park = math.radians(unit['park'])

    worst_min = 999.0; worst_max = -999.0; max_x = 0.0; max_y = -999.0
    for k in range(15):
        phi = phi0 + (phi1 - phi0) * k / 14.0
        Rsw = rodrigues(sAx, phi)
        hAx = Rsw @ r0
        pf = min(1.0, abs(phi - park) / 0.22)
        t_gap = rest_min * (1.0 - pf) + 0.0016 * pf
        theta = 0.0
        for _ in range(5):
            Rarm = rodrigues(hAx, theta) @ Rsw
            J = P + Rarm @ dJP
            nJ = np.array(glas_norm(ws, J[0], J[2]))
            uInit = Rarm @ bu0
            uTan = uInit - np.dot(uInit, nJ) * nJ
            uTan /= max(1e-6, np.linalg.norm(uTan))
            pb = J + sBot * uTan; pt = J + sTop * uTan
            pbg = np.array([pb[0], glas_y(ws, pb[0], pb[2]), pb[2]])
            ptg = np.array([pt[0], glas_y(ws, pt[0], pt[2]), pt[2]])
            uNew = ptg - pbg; uNew /= max(1e-6, np.linalg.norm(uNew))
            rNew = np.cross(uNew, nJ); rNew /= max(1e-6, np.linalg.norm(rNew))
            nNew = np.cross(rNew, uNew); nNew /= max(1e-6, np.linalg.norm(nNew))
            B1 = np.column_stack([rNew, uNew, nNew])
            Rblade = B1 @ B0T
            gaps = [glas_gap(ws, J + Rblade @ (lp - J0)) for lp in lips]
            err = min(gaps) - t_gap
            if abs(err) < 0.00018: break
            dJ = np.cross(hAx, J - P)
            dGap = float(np.dot(dJ, nJ))
            if abs(dGap) < 1e-5: break
            theta = max(-0.32, min(0.32, theta - err / dGap))
        lpts = [J + Rblade @ (lp - J0) for lp in lips]
        gaps = [glas_gap(ws, p) for p in lpts]
        worst_min = min(worst_min, min(gaps))
        worst_max = max(worst_max, max(gaps))
        max_x = max(max_x, max(abs(p[0]) for p in lpts))
        max_y = max(max_y, max(p[1] for p in lpts))
    return worst_min, worst_max, max_x, max_y


# ---- True 3D Glass-Plane Sleek Parked Direction Helper ----
def glass_parked_dir_xz(ws, px, pz, sign_x=-1.0, tilt_deg=9.0):
    """Computes an (dx, dz) step whose 3D trajectory on glasY(x, z) lies sleekly `tilt_deg`
    above horizontal (y = const) regardless of whether the windshield is steep (Beetle/T3) or raked (AMG GT)!"""
    c = ws['coef']; d = pz - ws['z0']; x2 = px * px
    dydx = 2*c[3]*px + 2*c[4]*px*d + 4*c[5]*x2*px
    dydz = c[1] + 2*c[2]*d + c[4]*x2
    # Horizontal tangent on glass (dy = 0): (dx, 0, dz) with dydx*dx + dydz*dz = 0 -> dz = -(dydx/dydz)*dx
    dx_h = sign_x
    dz_h = -(dydx / min(-0.18, dydz)) * dx_h if dydz < -0.18 else 0.0
    t_h = vnorm((dx_h, 0.0, dz_h))
    # True 3D up-glass tangent (dx = 0, dz = -1, dy = -dydz > 0)
    t_u = vnorm((0.0, -dydz, -1.0))
    rad = math.radians(tilt_deg)
    t_3d = vadd(vmul(t_h, math.cos(rad)), vmul(t_u, math.sin(rad)))
    ln = math.hypot(t_3d[0], t_3d[2]) or 1.0
    return (t_3d[0] / ln, t_3d[2] / ln)


# ---- Layout Planners (guaranteed sleek OEM proportions & inside glass bounds!) ----
def plan_units(ws, layout):
    zBot, zTop = ws['zBot'], ws['zTop']
    hw, hwTop, spanH = ws['halfW'], ws['halfWTop'], ws['spanH']

    if layout == 'mono_center':
        # Center-standing GT3 mono wiper (like Porsche 992 GT3 R & BMW M4 GT3 & Vantage GTE)
        L_blade = min(0.58, max(0.32, spanH * 0.78))
        P_xz = (0.0, zBot + 0.032)
        J_xz = march_on_glass(ws, (0.0, zBot), (0.0, -1.0), spanH * 0.51)
        r_top = spanH * 0.51 + L_blade * 0.5
        max_sin = min(0.84, (hw * 0.88) / max(0.25, r_top))
        ang = min(50.0, max(36.0, math.degrees(math.asin(max_sin))))
        return [{
            'P_xz': P_xz, 'J_xz': J_xz, 'blade_dir_xz': (0.0, -1.0),
            'L_blade': L_blade, 'phi_min': -ang, 'phi_max': ang, 'park': 0.0, 'arm_bend': 0.25,
        }]

    if layout == 'mono_low':
        # Single long wiper parked sleekly low-right along cowl (Corvette C6.R, Lancia Stratos)
        L_blade = min(0.56, max(0.36, min(spanH * 0.76, hw * 0.86)))
        P_xz = (0.02, zBot + 0.026)
        b_dir = glass_parked_dir_xz(ws, P_xz[0], P_xz[1], sign_x=-1.0, tilt_deg=11.0)
        J_xz = march_on_glass(ws, (P_xz[0], zBot - 0.018), b_dir, L_blade * 0.58)
        return [{
            'P_xz': P_xz, 'J_xz': J_xz, 'blade_dir_xz': b_dir,
            'L_blade': L_blade, 'phi_min': -108.0, 'phi_max': 0.0, 'park': 0.0, 'arm_bend': -0.4,
        }]

    # Default: 'dual_tandem' (sleek factory-parked LHD dual wipers resting nearly parallel along lower cowl!)
    # Driver blade (unit 0): pivot tucked cleanly at lower cowl edge (+X side), blade rests sleekly ~8 deg above cowl
    # Passenger blade (unit 1): pivot tucked at center-right cowl (-X side), sleekly parallel right beside driver blade!
    L_drv = min(0.50, max(0.30, min(spanH * 0.72, hw * 0.78)))
    L_pas = L_drv * 0.90
    px_0 = hw * 0.52
    px_1 = -hw * 0.02
    # Tuck pivot cleanly right onto the bottom cowl rim (y ≈ yBot - 0.01)
    cowl_z = zBot + 0.024
    P_0 = (px_0, cowl_z)
    P_1 = (px_1, cowl_z + 0.004)
    dir_0 = glass_parked_dir_xz(ws, px_0, cowl_z, sign_x=-1.0, tilt_deg=8.5)
    dir_1 = glass_parked_dir_xz(ws, px_1, cowl_z, sign_x=-1.0, tilt_deg=9.5)
    # Keep blade centers cleanly spaced along the bottom glass band (+28mm up-glass from cowl edge)
    # and ensure passenger outer tip stays strictly inside -hw * 0.92!
    arm_reach_0 = min(L_drv * 0.55, (px_0 + hw * 0.14) * 0.62)
    arm_reach_1 = min(L_pas * 0.55, max(0.16, (hw * 0.91 - abs(px_1)) - L_pas * 0.50))
    # Step slightly up-glass (+0.022m along glass up) from pivot before marching along sleek parked tangent
    s0 = march_on_glass(ws, P_0, (0.0, -1.0), 0.036)
    s1 = march_on_glass(ws, P_1, (0.0, -1.0), 0.032)
    J_0 = march_on_glass(ws, s0, dir_0, max(0.16, arm_reach_0))
    J_1 = march_on_glass(ws, s1, dir_1, max(0.15, arm_reach_1))
    max_r = max(vlen(vsub((J_0[0], 0, J_0[1]), (P_0[0], 0, P_0[1]))) + L_drv * 0.5, 0.25)
    sweep_deg = 80.0 if (max_r <= spanH * 0.98) else max(60.0, math.degrees(math.asin(min(0.96, (spanH * 0.92) / max_r))))
    return [
        {'P_xz': P_0, 'J_xz': J_0, 'blade_dir_xz': dir_0, 'L_blade': L_drv, 'phi_min': -sweep_deg, 'phi_max': 0.0, 'park': 0.0, 'arm_bend': -0.35},
        {'P_xz': P_1, 'J_xz': J_1, 'blade_dir_xz': dir_1, 'L_blade': L_pas, 'phi_min': -(sweep_deg - 4.0), 'phi_max': 0.0, 'park': 0.0, 'arm_bend': -0.35},
    ]


# ---- Inject Newly Built Wiper Meshes Cleanly Into auto.bin + auto.json + auto_perf.json ----
def strip_old_generated_wipers(meta, verts, idx_all):
    """Idempotent: removes any previously injected WIPER_ARM_*/WIPER_BLATT_*/CHROME_WISCHER_* parts."""
    gen_names = {'WIPER_ARM_0', 'WIPER_BLATT_0', 'WIPER_ARM_1', 'WIPER_BLATT_1',
                 'CHROME_WISCHER_ARM_0', 'CHROME_WISCHER_ARM_1'}
    old_teile = meta.get('teile', [])
    if not any(t.get('name') in gen_names for t in old_teile):
        return meta, verts, idx_all
    # Find min vertex/index start of generated parts (always appended at end!)
    keep_teile = [t for t in old_teile if t.get('name') not in gen_names]
    max_v = 0; max_i = 0
    for t in keep_teile:
        e0 = t.get('ecke0', 0); i0 = t.get('index0', 0); ni = t.get('indizes', 0)
        if ni > 0:
            sub = idx_all[i0:i0+ni]
            max_v = max(max_v, int(e0 + sub.max() + 1))
            max_i = max(max_i, i0 + ni)
    meta['teile'] = keep_teile
    return meta, verts[:max_v].copy(), idx_all[:max_i].copy()


def append_mesh_to_bin(meta, verts, idx_all, part_name, tex_name, mb):
    e0 = len(verts)
    i0 = len(idx_all)
    new_v = np.array(mb.verts, dtype='<f4')
    new_i = np.array([x for tri in mb.tris for x in tri], dtype=np.int64)
    if len(new_v) > 65535:
        raise ValueError(f'{part_name} exceeds uint16 local index range')
    verts_out = np.vstack([verts, new_v])
    idx_out = np.concatenate([idx_all, new_i])
    meta['teile'].append({
        'name': part_name,
        'tex': tex_name,
        'gruppe': 'auto',
        'ecke0': int(e0),
        'ecken': int(len(new_v)),
        'index0': int(i0),
        'indizes': int(len(new_i)),
        'rolle': 'anbau',
    })
    return verts_out, idx_out


def write_auto_bin_and_json(car_dir, bin_name, json_name, meta, verts, idx_all):
    meta['ecken'] = int(len(verts))
    meta['indizes'] = int(len(idx_all))
    v_bytes = verts.astype('<f4').tobytes()
    meta['indexAb'] = len(v_bytes)
    i_bytes = idx_all.astype('<u2').tobytes()
    with open(os.path.join(car_dir, bin_name), 'wb') as f:
        f.write(v_bytes)
        f.write(i_bytes)
    with open(os.path.join(car_dir, json_name), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=2)


def process_car(cid):
    layout, style = CAR_SPECS[cid]
    car_dir = os.path.join(AUTOS_DIR, cid)
    tex_name = 'wischer_aaa.webp'
    make_wiper_texture(os.path.join(car_dir, tex_name))

    # Load auto.json + auto.bin
    meta = json.load(open(os.path.join(car_dir, 'auto.json'), 'r', encoding='utf-8'))
    raw = open(os.path.join(car_dir, 'auto.bin'), 'rb').read()
    verts = np.frombuffer(raw, dtype='<f4', count=meta['ecken'] * 8, offset=0).reshape(-1, 8).copy()
    idx_all = np.frombuffer(raw, dtype='<u2', count=meta['indizes'], offset=meta['indexAb']).astype(np.int64).copy()
    meta, verts, idx_all = strip_old_generated_wipers(meta, verts, idx_all)

    ws = fit_windshield_exact(cid, meta, verts, idx_all)
    specs = plan_units(ws, layout)

    arm_prefix = 'CHROME_WISCHER_ARM' if style == 'classic_chrome' else 'WIPER_ARM'
    built_parts = []
    paare = []
    stats = []
    for ui, sp in enumerate(specs):
        arm_mb, blatt_mb, u_meta = build_single_wiper_meshes(ws, sp, style)
        arm_name = f'{arm_prefix}_{ui}'
        blatt_name = f'WIPER_BLATT_{ui}'
        u_meta['arm'] = arm_name
        u_meta['blatt'] = blatt_name
        wmin, wmax, mx, my = verify_unit_sweep(ws, u_meta)
        # Auto-clamp sweep angle if tip climbs too high above yTop or outside halfW!
        if my > ws['yTop'] + 0.025 and sp['phi_min'] < -45.0:
            shrink = max(0.76, (ws['yTop'] - ws['yBot']) / max(0.20, my - ws['yBot']))
            sp['phi_min'] = round(sp['phi_min'] * shrink, 1)
            if sp['phi_max'] > 30.0:
                sp['phi_max'] = round(sp['phi_max'] * shrink, 1)
            u_meta['winkel'] = [sp['phi_min'], sp['phi_max']]
            wmin, wmax, mx, my = verify_unit_sweep(ws, u_meta)
        built_parts.append((arm_name, arm_mb))
        built_parts.append((blatt_name, blatt_mb))
        paare.append(u_meta)
        stats.append((wmin*1000, wmax*1000, mx, my, len(arm_mb.tris), len(blatt_mb.tris)))

    if len(paare) == 1:
        wischer_cfg = dict(paare[0])
        wischer_cfg['art'] = 'mono'
        wischer_cfg['glasZ0'] = round(ws['z0'], 4)
        wischer_cfg['glasY'] = [round(v, 6) for v in ws['coef']]
        wischer_cfg['neuGebaut'] = True
    else:
        wischer_cfg = {
            'art': 'dual',
            'glasZ0': round(ws['z0'], 4),
            'glasY': [round(v, 6) for v in ws['coef']],
            'paare': paare,
            'neuGebaut': True,
        }

    for pname, mb in built_parts:
        verts, idx_all = append_mesh_to_bin(meta, verts, idx_all, pname, tex_name, mb)
    meta['wischer'] = wischer_cfg
    write_auto_bin_and_json(car_dir, 'auto.bin', 'auto.json', meta, verts, idx_all)

    # Also update auto_perf.json + auto_perf.bin if present (preserving k16 format cleanly!)
    perf_json = os.path.join(car_dir, 'auto_perf.json')
    perf_bin = os.path.join(car_dir, 'auto_perf.bin')
    if os.path.exists(perf_json) and os.path.exists(perf_bin):
        pmeta, pverts, pidx = bin_kompakt.lesen(perf_json, perf_bin)
        was_k16 = (pmeta.get('format') == 'k16')
        pidx = pidx.astype(np.int64).copy()
        pmeta, pverts, pidx = strip_old_generated_wipers(pmeta, pverts, pidx)
        for pname, mb in built_parts:
            pverts, pidx = append_mesh_to_bin(pmeta, pverts, pidx, pname, tex_name, mb)
        pmeta['wischer'] = wischer_cfg
        pmeta['ecken'] = int(len(pverts))
        pmeta['indizes'] = int(len(pidx))
        if was_k16:
            pmeta, pbytes = bin_kompakt.packen(pmeta, pverts, pidx.astype(np.uint16))
        else:
            pmeta, pbytes = bin_kompakt.float_bytes(pmeta, pverts, pidx.astype(np.uint16))
        with open(perf_bin, 'wb') as f:
            f.write(pbytes)
        with open(perf_json, 'w', encoding='utf-8') as f:
            json.dump(pmeta, f, ensure_ascii=False, indent=1)

    st_s = ' | '.join(f'gap={s[0]:.1f}..{s[1]:.1f}mm tris={s[4]}+{s[5]}' for s in stats)
    print(f'[OK] {cid:18s} {layout:12s} {style:14s} ws_rmse={ws["rmse"]*1000:4.1f}mm | {st_s}')


if __name__ == '__main__':
    targets = sys.argv[1:] if len(sys.argv) > 1 else sorted(CAR_SPECS.keys())
    for cid in targets:
        if cid in CAR_SPECS:
            process_car(cid)
        else:
            print(f'[SKIP] {cid} not in CAR_SPECS')
