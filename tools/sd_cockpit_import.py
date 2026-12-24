#!/usr/bin/env python3
"""Recover authentic Speed Dreams interiors directly from Speed Dreams SVN trunk.

Downloads source .xml/.acc/.ac and referenced interior textures into an external
cache directory (never inside the repo), extracts interior geometry using the exact
OmegaSim coordinate transform (-z_ac, y_ac, x_ac), converts textures to WebP, fits
exact steering-wheel pivot/tilt metadata via PCA plane fit, attaches precision-placed
live side-mirror glass quads (spiegel_l/spiegel_r), and writes cockpit.{bin,json}.

All Speed Dreams models/textures retain Free Art License 1.3 attribution in LIZENZ.txt.
"""
import json
import math
import os
import re
import struct
import sys
import urllib.parse
import urllib.request

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
CACHE = (
    r'C:\Users\roese\.t3\userdata\providers\antigravity'
    r'\ac0a3dfd6dddb20962cecff6ee5fe65e19d3923be20e52c5ab52ff877f7e4c32'
    r'\antigravity-acp\brain\39ab11ee-39fd-4d54-8b29-f647d56f404e'
    r'\scratch\v2024\sd_cache'
)
SVN_BASE = 'https://svn.code.sf.net/p/speed-dreams/code/trunk/data/cars/models/'

# OmegaSim car ID -> (Speed Dreams SVN folder, preferred steering-wheel file or None)
SD_CARS = {
    'archerr9':    ('ls1-archer-r9',   None),
    'boxer96':     ('sc-boxer-96',     'steerhr.acc'),
    'carson96':    ('sc-boxer-96',     'steerhr.acc'),
    'cavallo360':  ('sc-cavallo-360',  'steerhr.acc'),
    'fmccentre04': ('rs1-fmc-centre',  None),
    'fmcgt4':      ('sc-fmc-gt4',      'steerhr.acc'),
    'kongei':      ('sc-kongei-kk8s',  'steerhr.acc'),
    'lynx220':     ('sc-lynx-220',     None),
    'morley900':   ('ls2-morley-r900', None),
    'nsx':         ('sc-murasama-nsx', None),
    'spirit300':   ('sc-spirit-300',   None),
    'v5r':         ('ls1-vulture-v5r', 'drv-wheel-00.ac'),
    'vortexgt':    ('ls2-vortex-gt',   'steerwheelhr.acc'),
}

INT_PREFIXES = (
    'INT', 'DASH', 'DIS', 'FLOOR', 'TRANSTUNNEL', 'CFINTERIOR',
    'WIINSIDE', 'BDYINNERBANNER', 'BDYCOLCHASSIS', 'CAGE', 'SEAT',
    'STEER', 'COCKPIT', 'WHEEL_STEER', 'DRVWHEEL', 'MIRROR_IN', 'MIRR',
    'ROLLCAGE', 'DIAL', 'DULLINT', 'DULLDASH',
)
SKIP_TOKENS = ('GRILL', 'DRIVER', 'HELMET', 'BODY_EXT', 'OUTSIDE', 'HEADLIGHT', 'TAILLIGHT', 'SHADOW', 'WHEEL0', 'WIPER')


def fetch_cached(sd_folder, filename):
    d = os.path.join(CACHE, sd_folder)
    os.makedirs(d, exist_ok=True)
    local = os.path.join(d, filename)
    if os.path.exists(local) and os.path.getsize(local) > 0:
        return local
    url = SVN_BASE + urllib.parse.quote(sd_folder) + '/' + urllib.parse.quote(filename)
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    try:
        with urllib.request.urlopen(req, timeout=25) as r:
            data = r.read()
        with open(local, 'wb') as f:
            f.write(data)
        return local
    except Exception as e:
        print(f'  [WARN] fetch failed {sd_folder}/{filename}: {e}')
        return None


def list_sd_dir(sd_folder):
    d = os.path.join(CACHE, sd_folder)
    os.makedirs(d, exist_ok=True)
    idx_file = os.path.join(d, '_listing.json')
    if os.path.exists(idx_file):
        return json.load(open(idx_file, encoding='utf-8'))
    url = SVN_BASE + urllib.parse.quote(sd_folder) + '/'
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0'})
    html = urllib.request.urlopen(req, timeout=20).read().decode('utf-8', 'ignore')
    files = [urllib.parse.unquote(f) for f in re.findall(r'href="([^"]+)"', html) if not f.startswith(('..', 'http', '/'))]
    json.dump(files, open(idx_file, 'w', encoding='utf-8'))
    return files


def acc_lesen(pfad):
    """Parse AC3D / Speed Dreams .acc file (supports nested kids/loc translation)."""
    lines = open(pfad, encoding='latin-1', errors='ignore').read().split('\n')
    objekte = []
    stack = []  # stack of (loc_offset, remaining_kids)
    cur = None
    i = 0
    while i < len(lines):
        t = lines[i].split()
        if not t:
            i += 1
            continue
        cmd = t[0]
        if cmd == 'OBJECT':
            cur_loc = [0.0, 0.0, 0.0]
            if stack:
                pl = stack[-1][0]
                cur_loc = [pl[0], pl[1], pl[2]]
            cur = {'name': '', 'tex': None, 'ecken': [], 'dreiecke': [], 'loc': cur_loc, 'type': t[1] if len(t) > 1 else 'poly'}
            objekte.append(cur)
        elif cmd == 'name' and cur is not None:
            cur['name'] = ' '.join(t[1:]).strip('"')
        elif cmd == 'texture' and cur is not None and cur['tex'] is None:
            cur['tex'] = t[1].strip('"')
        elif cmd == 'loc' and cur is not None and len(t) >= 4:
            cur['loc'] = [cur['loc'][0] + float(t[1]), cur['loc'][1] + float(t[2]), cur['loc'][2] + float(t[3])]
        elif cmd == 'kids' and cur is not None:
            nk = int(t[1])
            if stack:
                stack[-1][1] -= 1
                while stack and stack[-1][1] <= 0:
                    stack.pop()
            if nk > 0:
                stack.append([cur['loc'], nk])
        elif cmd == 'numvert' and cur is not None:
            n = int(t[1])
            lx, ly, lz = cur['loc']
            for k in range(n):
                w = [float(v) for v in lines[i + 1 + k].split()]
                x, y, z = w[0] + lx, w[1] + ly, w[2] + lz
                nx, ny, nz = (w[3], w[4], w[5]) if len(w) >= 6 else (0.0, 1.0, 0.0)
                cur['ecken'].append((x, y, z, nx, ny, nz))
            i += n
        elif cmd == 'SURF' and cur is not None:
            typ = int(t[1], 16) & 0xF
            i += 1
            while i < len(lines) and not lines[i].startswith('refs'):
                i += 1
            if i >= len(lines):
                break
            n = int(lines[i].split()[1])
            refs = []
            for k in range(n):
                w = lines[i + 1 + k].split()
                refs.append((int(w[0]), float(w[1]), float(w[2])))
            i += n
            if typ == 4:  # triangle strip
                for k in range(n - 2):
                    a, b, c = refs[k], refs[k + 1], refs[k + 2]
                    if a[0] != b[0] and b[0] != c[0] and a[0] != c[0]:
                        cur['dreiecke'].append((a, b, c) if k % 2 == 0 else (b, a, c))
            elif typ in (0, 2):  # polygon fan / quad
                for k in range(1, n - 1):
                    a, b, c = refs[0], refs[k], refs[k + 1]
                    if a[0] != b[0] and b[0] != c[0] and a[0] != c[0]:
                        cur['dreiecke'].append((a, b, c))
        i += 1
    return [o for o in objekte if o['dreiecke']]


def xml_lesen(pfad):
    s = re.sub(r'<!--.*?-->', '', open(pfad, encoding='utf-8', errors='ignore').read(), flags=re.S)
    werte, pfadteile = {}, []
    for m in re.finditer(r'<section name="([^"]+)">|</section>|<att(num|str)\b[^>]*?/>', s):
        if m.group(1):
            pfadteile.append(m.group(1))
        elif m.group(0) == '</section>':
            if pfadteile:
                pfadteile.pop()
        else:
            tag = m.group(0)
            nm = re.search(r'\bname="([^"]+)"', tag)
            if not nm:
                continue
            v = re.search(r'\bval="([^"]*)"', tag)
            werte['/'.join(pfadteile + [nm.group(1)])] = v.group(1) if v else ''
    return werte


def is_interior_obj(name):
    nu = name.upper()
    if any(sk in nu for sk in SKIP_TOKENS):
        return False
    return nu.startswith(INT_PREFIXES) or 'STEER' in nu or 'DASH' in nu or 'COCKPIT' in nu


def is_steer_obj(name):
    nu = name.upper()
    return ('STEER' in nu or 'DRVWHEEL' in nu or 'WHEEL_STEER' in nu) and 'COLUMN' not in nu and 'COL' not in nu


def is_mirror_obj(name):
    nu = name.upper()
    return nu.startswith('MIR') and ('GLASS' in nu or 'IN' in nu or 'L' in nu or 'R' in nu or nu == 'MIR')


def to_app(x, y, z):
    """Exact sd_auto.py transform: x_app = -z_ac, y_app = y_ac, z_app = x_ac."""
    return (-z, y, x)


def pca_tilt_deg(pts):
    """Estimate steering column tilt angle (deg from horizontal +Z) using plane normal of rim."""
    if len(pts) < 12:
        return 20.0
    n = len(pts)
    cx = sum(p[0] for p in pts) / n
    cy = sum(p[1] for p in pts) / n
    cz = sum(p[2] for p in pts) / n
    # Build 3x3 covariance matrix
    cxx = cxy = cxz = cyy = cyz = czz = 0.0
    for x, y, z in pts:
        dx, dy, dz = x - cx, y - cy, z - cz
        cxx += dx * dx; cxy += dx * dy; cxz += dx * dz
        cyy += dy * dy; cyz += dy * dz; czz += dz * dz
    # Find smallest eigenvector via inverse power iteration or Jacobi eigen decomposition
    A = [[cxx, cxy, cxz], [cxy, cyy, cyz], [cxz, cyz, czz]]
    V = [[1.0, 0.0, 0.0], [0.0, 1.0, 0.0], [0.0, 0.0, 1.0]]
    for _ in range(30):
        # Largest off-diagonal
        p, q, best = 0, 1, abs(A[0][1])
        if abs(A[0][2]) > best:
            p, q, best = 0, 2, abs(A[0][2])
        if abs(A[1][2]) > best:
            p, q, best = 1, 2, abs(A[1][2])
        if best < 1e-12:
            break
        diff = A[q][q] - A[p][p]
        if abs(diff) < 1e-12:
            t = 1.0
        else:
            phi = diff / (2.0 * A[p][q])
            t = 1.0 / (abs(phi) + math.sqrt(phi * phi + 1.0))
            if phi < 0:
                t = -t
        c = 1.0 / math.sqrt(1.0 + t * t)
        s = t * c
        app, aqq, apq = A[p][p], A[q][q], A[p][q]
        A[p][p] = c * c * app - 2 * s * c * apq + s * s * aqq
        A[q][q] = s * s * app + 2 * s * c * apq + c * c * aqq
        A[p][q] = A[q][p] = 0.0
        for r in range(3):
            if r != p and r != q:
                arp, arq = A[r][p], A[r][q]
                A[r][p] = A[p][r] = c * arp - s * arq
                A[r][q] = A[q][r] = s * arp + c * arq
        for r in range(3):
            vrp, vrq = V[r][p], V[r][q]
            V[r][p] = c * vrp - s * vrq
            V[r][q] = s * vrp + c * vrq
    # Smallest eigenvalue column is the wheel plane normal.
    # For a steering wheel tilted back toward the driver (top leaning forward +Z),
    # the driver-facing normal points backward (-Z) and slightly UP (+Y).
    ei = min(range(3), key=lambda k: A[k][k])
    nx, ny, nz = V[0][ei], V[1][ei], V[2][ei]
    if nz > 0:
        nx, ny, nz = -nx, -ny, -nz
    horiz = max(1e-6, math.hypot(nx, nz))
    tilt = math.degrees(math.atan2(ny, horiz))
    return max(-35.0, min(48.0, tilt))


def convert_tex_to_webp(src_path, dst_path, max_side=768):
    im = Image.open(src_path).convert('RGBA')
    f = min(1.0, max_side / max(im.size))
    if f < 1.0:
        im = im.resize((max(1, round(im.size[0] * f)), max(1, round(im.size[1] * f))), Image.LANCZOS)
    alpha_min = im.getchannel('A').getextrema()[0]
    if alpha_min == 255:
        im = im.convert('RGB')
    im.save(dst_path, 'WEBP', quality=82, method=4)


def ensure_dark_metal_tex(car_dir):
    name = 'sd_int_metal.webp'
    p = os.path.join(car_dir, name)
    if not os.path.exists(p):
        im = Image.new('RGB', (128, 128), (38, 42, 48))
        dr = ImageDraw.Draw(im)
        for y in range(0, 128, 2):
            v = 34 + (y % 6) * 2
            dr.line([(0, y), (127, y)], fill=(v, v + 3, v + 7))
        im.save(p, 'WEBP', quality=82)
    return name


def build_mirror_quad(cx, cy, cz, w, h, yaw_deg, slot):
    """Build a crisp mirror glass quad facing the driver (-Z) with outward yaw angle."""
    hw, hh = w * 0.5, h * 0.5
    ang = math.radians(yaw_deg)
    ca, sa = math.cos(ang), math.sin(ang)
    # Normal faces roughly -Z (backward toward driver), slightly tilted inward toward eye
    # Looking forward (+Z): +hw (+X) is LEFT -> u=0; -hw (-X) is RIGHT -> u=1.
    # FBO is already horizontally mirrored by pr[k*4] = -pr[k*4] and bottom-up (v=0 bottom).
    local = [
        ( hw, -hh, 0.0, 0.0, 0.0),
        (-hw, -hh, 0.0, 1.0, 0.0),
        (-hw,  hh, 0.0, 1.0, 1.0),
        ( hw,  hh, 0.0, 0.0, 1.0),
    ]
    verts = []
    for lx, ly, lz, u, v in local:
        rx = lx * ca + lz * sa
        rz = -lx * sa + lz * ca
        verts.append((cx + rx, cy + ly, cz + rz, -sa, 0.0, -ca, u, v))
    tris = [(0, 1, 2), (0, 2, 3)]
    return verts, tris


def read_auto_mirror_bounds(car_dir):
    meta = json.load(open(os.path.join(car_dir, 'auto.json'), encoding='utf-8'))
    raw = open(os.path.join(car_dir, 'auto.bin'), 'rb').read()
    n = meta['ecken']
    if meta.get('format') == 'k16':
        ps = meta['quant']['pos']
        P = struct.unpack_from(f'<{n * 3}h', raw, 0)
        verts = [(ps[0] + P[i * 3] * ps[3], ps[1] + P[i * 3 + 1] * ps[4], ps[2] + P[i * 3 + 2] * ps[5]) for i in range(n)]
    else:
        verts = [struct.unpack_from('<3f', raw, i * 32) for i in range(n)]
    inds = struct.unpack_from(f'<{meta["indizes"]}H', raw, meta['indexAb'])
    mir_l, mir_r = [], []
    all_body_max_y = 1.2
    for t in meta['teile']:
        if t.get('gruppe') == 'rad':
            continue
        nu = t['name'].upper()
        e0, i0, ni = t.get('ecke0', 0), t['index0'], t['indizes']
        pts = [verts[e0 + inds[i0 + k]] for k in range(0, ni, max(1, ni // 400))]
        if not pts:
            continue
        if t.get('rolle') == 'karosserie':
            all_body_max_y = max(all_body_max_y, max(p[1] for p in pts))
        if nu.startswith('MIR') or 'MIRROR' in nu:
            for p in pts:
                if p[0] > 0.45:
                    mir_l.append(p)
                elif p[0] < -0.45:
                    mir_r.append(p)
    d = meta.get('physik', {})
    hb = meta.get('haube', {})
    return meta, d, hb, all_body_max_y, mir_l, mir_r


def add_generated_wheel(ecken, indizes, teile, pivot, tilt_deg, tex_name, radius=0.165, tube=0.017, segs=28):
    """Fallback clean 28-segment beveled 3-spoke suede racing steering wheel if SD lacks separate steer mesh."""
    px, py, pz = pivot
    ct, st = math.cos(math.radians(tilt_deg)), math.sin(math.radians(tilt_deg))

    def xf(lx, ly, lz, nx=0.0, ny=0.0, nz=1.0):
        # Tilt around +X (top of wheel leans forward toward +Z when tilt_deg > 0)
        y1 = ly * ct - lz * st
        z1 = ly * st + lz * ct
        ny1 = ny * ct - nz * st
        nz1 = ny * st + nz * ct
        return (px + lx, py + y1, pz + z1, nx, ny1, nz1)

    basis = len(ecken)
    start = len(indizes)
    r_seg = 12
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        ca, sa = math.cos(a), math.sin(a)
        for j in range(r_seg):
            b = 2.0 * math.pi * j / r_seg
            cb, sb = math.cos(b), math.sin(b)
            rr = radius + tube * cb
            lx, ly, lz = rr * ca, rr * sa, tube * sb
            nx, ny, nz = cb * ca, cb * sa, sb
            vx, vy, vz, vnx, vny, vnz = xf(lx, ly, lz, nx, ny, nz)
            ecken.append((vx, vy, vz, vnx, vny, vnz, i / segs, j / r_seg))
    for i in range(segs):
        ni = (i + 1) % segs
        for j in range(r_seg):
            nj = (j + 1) % r_seg
            v0 = i * r_seg + j
            v1 = ni * r_seg + j
            v2 = ni * r_seg + nj
            v3 = i * r_seg + nj
            indizes.extend([v0, v1, v2, v0, v2, v3])

    # 3 beveled spokes + center hub (24-seg cylinder)
    def add_box(cx, cy, cz, hx, hy, hz):
        b0 = len(ecken) - basis
        corners = [
            (-hx, -hy, -hz), (hx, -hy, -hz), (hx, hy, -hz), (-hx, hy, -hz),
            (-hx, -hy,  hz), (hx, -hy,  hz), (hx, hy,  hz), (-hx, hy,  hz),
        ]
        faces = [
            ((0, 1, 2, 3), (0, 0, -1)), ((5, 4, 7, 6), (0, 0, 1)),
            ((4, 0, 3, 7), (-1, 0, 0)), ((1, 5, 6, 2), (1, 0, 0)),
            ((3, 2, 6, 7), (0, 1, 0)),  ((4, 5, 1, 0), (0, -1, 0)),
        ]
        for idxs, nrm in faces:
            o = len(ecken) - basis
            for ci in idxs:
                vx, vy, vz, vnx, vny, vnz = xf(cx + corners[ci][0], cy + corners[ci][1], cz + corners[ci][2], *nrm)
                ecken.append((vx, vy, vz, vnx, vny, vnz, 0.5, 0.5))
            indizes.extend([o, o + 1, o + 2, o, o + 2, o + 3])

    for ang_deg in (0, 180, 270):
        ar = math.radians(ang_deg)
        sx, sy = math.cos(ar), math.sin(ar)
        # 2 segments along spoke
        for k in range(3):
            r0 = 0.042 + k * 0.042
            mx, my = sx * (r0 + 0.018), sy * (r0 + 0.018)
            add_box(mx, my, 0.008, 0.019 if abs(sx) > 0.5 else 0.015, 0.015 if abs(sx) > 0.5 else 0.019, 0.006)
    # 24-seg center hub boss
    hb = len(ecken) - basis
    hub_s = 24
    for i in range(hub_s):
        a = 2.0 * math.pi * i / hub_s
        ca, sa = math.cos(a), math.sin(a)
        vx0, vy0, vz0, nx0, ny0, nz0 = xf(0.042 * ca, 0.042 * sa, -0.018, ca, sa, 0)
        vx1, vy1, vz1, nx1, ny1, nz1 = xf(0.042 * ca, 0.042 * sa,  0.035, ca, sa, 0)
        ecken.append((vx0, vy0, vz0, nx0, ny0, nz0, i / hub_s, 0.2))
        ecken.append((vx1, vy1, vz1, nx1, ny1, nz1, i / hub_s, 0.8))
    for i in range(hub_s):
        ni = (i + 1) % hub_s
        a0, a1 = hb + i * 2, hb + i * 2 + 1
        b0, b1 = hb + ni * 2, hb + ni * 2 + 1
        indizes.extend([a0, b0, b1, a0, b1, a1])
    c_idx = len(ecken) - basis
    ecken.append((*xf(0, 0, -0.018, 0, 0, -1), 0.5, 0.5))
    for i in range(hub_s):
        ni = (i + 1) % hub_s
        indizes.extend([c_idx, hb + ni * 2, hb + i * 2])

    teile.append({
        'name': 'SD_SteerWheel', 'rolle': 'lenkrad', 'gruppe': 'lenkrad', 'tex': tex_name,
        'rough': 0.82, 'ecke0': basis, 'ecken': len(ecken) - basis,
        'index0': start, 'indizes': len(indizes) - start,
    })


def process_car(cid, sd_folder, sw_pref):
    print(f'\n=== {cid} <- Speed Dreams {sd_folder} ===')
    car_dir = os.path.join(REPO, 'img', 'autos', cid)
    if not os.path.isdir(car_dir):
        print('  [SKIP] dir missing')
        return None
    files = list_sd_dir(sd_folder)
    xmls = [f for f in files if f.endswith('.xml') and 'backup' not in f.lower()]
    if not xmls:
        print('  [SKIP] no xml')
        return None
    xml_path = fetch_cached(sd_folder, xmls[0])
    if not xml_path:
        return None
    w = xml_lesen(xml_path)
    modell = w.get('Graphic Objects/env') or w.get('Graphic Objects/car') or w.get('Graphic Objects/Ranges/1/car')
    if not modell or modell not in files:
        accs = [f for f in files if f.endswith('.acc') and 'driver' not in f.lower() and 'wheel' not in f.lower() and 'steer' not in f.lower() and 'lod' not in f.lower()]
        modell = accs[0] if accs else None
    if not modell:
        print('  [SKIP] no main .acc')
        return None
    acc_path = fetch_cached(sd_folder, modell)
    if not acc_path:
        return None

    objs = acc_lesen(acc_path)
    int_objs = [o for o in objs if is_interior_obj(o['name'])]
    print(f'  main={modell}: total={len(objs)} int={len(int_objs)}')

    # Check if there is a separate steering wheel defined in XML ("Graphic Objects/Steer Wheel/...")
    sw_objs = [o for o in int_objs if is_steer_obj(o['name'])]
    extra_sw_objs = []
    xml_sw_pos = None
    xml_sw_angle = None
    xml_sw_file = w.get('Graphic Objects/Steer Wheel/hi res model') or w.get('Graphic Objects/Steer Wheel/model') or sw_pref
    if not sw_objs and xml_sw_file:
        # case-insensitive lookup in directory listing
        if xml_sw_file not in files:
            ci = [f for f in files if f.lower() == xml_sw_file.lower()]
            xml_sw_file = ci[0] if ci else xml_sw_file
        if xml_sw_file in files:
            sw_path = fetch_cached(sd_folder, xml_sw_file)
            if sw_path:
                sx = float(w.get('Graphic Objects/Steer Wheel/xpos', w.get('Driver/xpos', 0.0)) or 0.0)
                sy = float(w.get('Graphic Objects/Steer Wheel/ypos', w.get('Driver/ypos', 0.0)) or 0.0)
                sz = float(w.get('Graphic Objects/Steer Wheel/zpos', w.get('Driver/zpos', 0.6)) or 0.6)
                sang = float(w.get('Graphic Objects/Steer Wheel/angle', 14.0) or 14.0)
                # XML coords: x=forward, y=left, z=up -> OmegaSim app coords: (x_app=y, y_app=z, z_app=x)
                xml_sw_pos = (sy, sz, sx)
                xml_sw_angle = sang
                raw_sw = acc_lesen(sw_path)
                # Center raw_sw around its own origin, apply tilt `sang`, then place at XML (sx, sy, sz) in AC3D space
                all_p = [v[:3] for o in raw_sw for v in o['ecken']]
                if all_p:
                    # AC3D space: x=fwd, y=up, z=right (-left)
                    cx = (min(p[0] for p in all_p) + max(p[0] for p in all_p)) * 0.5
                    cy = (min(p[1] for p in all_p) + max(p[1] for p in all_p)) * 0.5
                    cz = (min(p[2] for p in all_p) + max(p[2] for p in all_p)) * 0.5
                    ca, sa = math.cos(math.radians(sang)), math.sin(math.radians(sang))
                    for o in raw_sw:
                        new_v = []
                        for (vx, vy, vz, nx, ny, nz) in o['ecken']:
                            lx, ly, lz = vx - cx, vy - cy, vz - cz
                            # Rotate around AC3D Z (lateral axis): +angle tilts top (+Y) forward (-X)? Wait: SD angle leans wheel back -> +Y toward -X
                            rx = lx * ca - ly * sa
                            ry = lx * sa + ly * ca
                            rnx = nx * ca - ny * sa
                            rny = nx * sa + ny * ca
                            # Translate to XML steering wheel mount in AC3D: (x_ac=sx, y_ac=sz, z_ac=-sy)
                            new_v.append((rx + sx, ry + sz, lz - sy, rnx, rny, nz))
                        o['ecken'] = new_v
                    extra_sw_objs = raw_sw
                    print(f'  separate sw={xml_sw_file} -> app_pos={[round(x,3) for x in xml_sw_pos]} angle={sang}°')

    # Read auto.bin metadata for eye calibration & mirror pod bounds
    auto_meta, d, hb, body_max_y, mir_l, mir_r = read_auto_mirror_bounds(car_dir)

    # Collect textures needed
    tex_cache = {}
    fallback_tex = ensure_dark_metal_tex(car_dir)
    # carson96 special: reuse existing sc-carson-96-int.webp when SD boxer96 references sc-boxer-96-int.png
    carson_int = 'sc-carson-96-int.webp' if cid == 'carson96' and os.path.exists(os.path.join(car_dir, 'sc-carson-96-int.webp')) else None

    def resolve_tex(sd_tex):
        if not sd_tex:
            return fallback_tex
        if sd_tex in tex_cache:
            return tex_cache[sd_tex]
        # Reuse existing carson int texture or body texture if already in car_dir
        base_stem = os.path.splitext(os.path.basename(sd_tex))[0]
        if carson_int and 'int' in base_stem.lower():
            tex_cache[sd_tex] = carson_int
            return carson_int
        for ext in ('.webp', '.jpg', '.png'):
            if os.path.exists(os.path.join(car_dir, base_stem + ext)):
                tex_cache[sd_tex] = base_stem + ext
                return tex_cache[sd_tex]
        # Download from SVN
        fname = os.path.basename(sd_tex)
        if fname not in files:
            # case-insensitive match
            ci = [f for f in files if f.lower() == fname.lower()]
            fname = ci[0] if ci else fname
        if fname in files:
            local = fetch_cached(sd_folder, fname)
            if local:
                out_name = 'sd_int_' + re.sub(r'[^a-zA-Z0-9_-]', '_', base_stem)[:32] + '.webp'
                convert_tex_to_webp(local, os.path.join(car_dir, out_name), 768 if 'int' in base_stem.lower() or 'dash' in base_stem.lower() else 512)
                tex_cache[sd_tex] = out_name
                return out_name
        tex_cache[sd_tex] = fallback_tex
        return fallback_tex

    ecken = []
    indizes = []
    teile = []
    sw_pts_app = []
    dash_pts_app = []

    def append_obj(o, force_group=None, force_role=None):
        name = o['name']
        nu = name.upper()
        if not o['dreiecke']:
            return
        # Skip exterior-facing duplicate window sheets that block visibility
        if nu.startswith('WIINSIDE'):
            return
        tex = resolve_tex(o['tex'])
        is_sw = (force_group == 'lenkrad') or is_steer_obj(name)
        basis = len(ecken)
        karte = {}
        start = len(indizes)
        for tri in o['dreiecke']:
            for (vi, u, v) in tri:
                k = (vi, round(u, 5), round(v, 5))
                if k not in karte:
                    x, y, z, nx, ny, nz = o['ecken'][vi]
                    ax, ay, az = to_app(x, y, z)
                    anx, any_, anz = to_app(nx, ny, nz)
                    if is_sw:
                        sw_pts_app.append((ax, ay, az))
                    elif 'DASH' in nu or 'DIS' in nu:
                        dash_pts_app.append((ax, ay, az))
                    karte[k] = len(ecken) - basis
                    ecken.append((ax, ay, az, anx, any_, anz, u, 1.0 - v))
                indizes.append(karte[k])
        if len(ecken) - basis > 65530:
            print(f'  [WARN] skip oversized obj {name}')
            del ecken[basis:]
            del indizes[start:]
            return
        if len(indizes) - start < 3:
            del ecken[basis:]
            return
        rolle = force_role or ('cockpit_emissive' if ('DIS' in nu or 'RPM' in nu or 'SPEED' in nu) else 'lenkrad' if is_sw else 'cockpit')
        gruppe = force_group or ('lenkrad' if is_sw else 'fest')
        teile.append({
            'name': name[:40], 'rolle': rolle, 'gruppe': gruppe, 'tex': tex,
            'rough': 0.72 if is_sw else 0.62,
            'ecke0': basis, 'ecken': len(ecken) - basis,
            'index0': start, 'indizes': len(indizes) - start,
        })

    for o in int_objs:
        append_obj(o)
    for o in extra_sw_objs:
        append_obj(o, force_group='lenkrad', force_role='lenkrad')

    # Determine driver eye position from XML + steering wheel / dash bounds
    xml_dx = float(w.get('Driver/xpos', 0.0) or 0.0)
    xml_dy = float(w.get('Driver/ypos', 0.30) or 0.30)
    xml_dz = float(w.get('Driver/zpos', 0.90) or 0.90)
    eye_app = list(to_app(xml_dx, xml_dz, -xml_dy))  # wait: XML x=fwd, y=left, z=up -> app x=left, y=up, z=fwd!
    eye_app = [round(xml_dy, 3), round(min(body_max_y - 0.14, max(0.72, xml_dz)), 3), round(xml_dx, 3)]

    if sw_pts_app:
        xs = [p[0] for p in sw_pts_app]
        ys = [p[1] for p in sw_pts_app]
        zs = [p[2] for p in sw_pts_app]
        if xml_sw_pos is not None:
            pivot = [round(xml_sw_pos[0], 4), round(xml_sw_pos[1], 4), round(xml_sw_pos[2], 4)]
            tilt_deg = round(xml_sw_angle, 2)
        else:
            pivot = [round((min(xs) + max(xs)) * 0.5, 4), round((min(ys) + max(ys)) * 0.5, 4), round((min(zs) + max(zs)) * 0.5, 4)]
            tilt_deg = round(pca_tilt_deg(sw_pts_app), 2)
        # Align eye X with steering wheel center
        eye_app[0] = round(pivot[0], 3)
        # Place driver eye naturally behind the steering wheel & above hub, safely below roof
        eye_app[2] = round(min(max(eye_app[2], pivot[2] - 0.58), pivot[2] - 0.40), 3)
        eye_app[1] = round(max(eye_app[1], pivot[1] + 0.22), 3)
        eye_app[1] = round(min(eye_app[1], body_max_y - 0.13), 3)
    else:
        # Place clean film-grade 3-spoke wheel aligned to driver X & dash top
        side_x = eye_app[0] if abs(eye_app[0]) > 0.15 else 0.32
        eye_app[0] = round(side_x, 3)
        wy = max(0.62, min(body_max_y - 0.34, eye_app[1] - 0.18))
        wz = eye_app[2] + 0.46
        if dash_pts_app:
            ds_z = sorted(p[2] for p in dash_pts_app)
            wz = max(eye_app[2] + 0.38, min(eye_app[2] + 0.55, ds_z[len(ds_z) // 5] - 0.08))
        pivot = [round(side_x, 4), round(wy, 4), round(wz, 4)]
        tilt_deg = 20.0
        add_generated_wheel(ecken, indizes, teile, pivot, tilt_deg, fallback_tex)

    # Add live left/right/center mirror glass quads aligned to auto.bin MIR* pods or fender/door bounds
    spiegel_meta = {}
    half_b = float(d.get('breite', 1.88)) * 0.5
    def place_mirror(slot, pts, sg):
        if pts:
            xs = [p[0] for p in pts]; ys = [p[1] for p in pts]; zs = [p[2] for p in pts]
            mx = (min(xs) + max(xs)) * 0.5
            my = (min(ys) + max(ys)) * 0.5
            mz = min(zs) + 0.015  # rear face facing driver (-Z)
            mw = max(0.11, min(0.20, (max(xs) - min(xs)) * 0.78))
            mh = max(0.068, min(0.11, (max(ys) - min(ys)) * 0.75))
        else:
            mx = sg * (half_b + 0.03)
            my = eye_app[1] - 0.07
            mz = eye_app[2] + 0.56
            mw, mh = 0.145, 0.082
        yaw = sg * 16.0
        mv, mt = build_mirror_quad(mx, my, mz, mw, mh, yaw, slot)
        basis = len(ecken); start = len(indizes)
        ecken.extend(mv)
        for a, b, c in mt:
            indizes.extend([a, b, c])
        teile.append({
            'name': f'SD_Spiegel_{slot}', 'rolle': f'spiegel_{slot.lower()}',
            'gruppe': 'fest', 'tex': fallback_tex, 'rough': 0.05,
            'ecke0': basis, 'ecken': len(mv), 'index0': start, 'indizes': len(mt) * 3,
        })
        spiegel_meta[slot] = {'pos': [round(mx + sg * 0.04, 3), round(my, 3), round(mz - 0.02, 3)], 'yaw': sg * 14.0}

    place_mirror('L', mir_l, 1)
    place_mirror('R', mir_r, -1)
    # Rearview center mirror
    rm_y = min(body_max_y - 0.12, eye_app[1] + 0.11)
    rm_z = eye_app[2] + 0.48
    mv, mt = build_mirror_quad(0.0, rm_y, rm_z, 0.18, 0.052, 0.0, 'M')
    basis = len(ecken); start = len(indizes)
    ecken.extend(mv)
    for a, b, c in mt:
        indizes.extend([a, b, c])
    teile.append({
        'name': 'SD_Spiegel_M', 'rolle': 'spiegel_m', 'gruppe': 'fest', 'tex': fallback_tex,
        'rough': 0.05, 'ecke0': basis, 'ecken': len(mv), 'index0': start, 'indizes': len(mt) * 3,
    })
    spiegel_meta['M'] = {'pos': [0.0, round(body_max_y - 0.04, 3), round(-float(d.get('laenge', 4.4)) * 0.48, 3)], 'yaw': 0.0}

    # Pack binary (32-byte stride: 8 floats + Uint16 indices)
    roh = b''.join(struct.pack('<8f', *e) for e in ecken)
    pad = (-len(roh)) % 4
    roh += b'\0' * pad
    index_ab = len(roh)
    roh += struct.pack(f'<{len(indizes)}H', *indizes)
    open(os.path.join(car_dir, 'cockpit.bin'), 'wb').write(roh)

    meta_out = {
        'quelle': f'speed-dreams/{sd_folder}',
        'stil': 'sd_native',
        'hide_old_interior': False,
        'schritt': 32,
        'ecken': len(ecken),
        'indizes': len(indizes),
        'indexAb': index_ab,
        'atlas': f'img/autos/{cid}/{fallback_tex}',
        'vr_eye': eye_app,
        'lenkrad': {'pivot': pivot, 'tilt_deg': tilt_deg, 'faktor': 2.6},
        'spiegel': spiegel_meta,
        'teile': teile,
    }
    json.dump(meta_out, open(os.path.join(car_dir, 'cockpit.json'), 'w', encoding='utf-8'), indent=2)
    print(f'  OK: parts={len(teile)} tris={len(indizes)//3} eye={eye_app} wheel={pivot} tilt={tilt_deg}° sd_sw={bool(sw_pts_app)}')
    return meta_out


def main():
    targets = sys.argv[1:] if len(sys.argv) > 1 else list(SD_CARS.keys())
    ok = 0
    for cid in targets:
        sd_folder, sw_pref = SD_CARS[cid]
        if process_car(cid, sd_folder, sw_pref):
            ok += 1
    print(f'\nDone: {ok}/{len(targets)} Speed Dreams interiors imported.')


if __name__ == '__main__':
    main()
