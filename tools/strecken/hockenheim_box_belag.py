#!/usr/bin/env python3
"""
Hockenheimring pit-lane pavement & concrete working apron generator (v1.9.58).

Replaces the overly narrow pit strip (which left grass between pit wall and fast lane,
and a wide grass lawn between pit lane and pit garages/grandstand) with:
  1. Full-width pit fast-lane asphalt (`boxDreiecke`) flush from pit wall (q=13.6) to
     fast-lane divider (q=31.2), smoothly tapering at pit entry and pit exit.
  2. Light brushed concrete working apron (`belag` art='beton', quelle='boxengasse')
     from fast-lane divider (q=30.8) all the way under the pit buildings/grandstand (q=60.0).
  3. Crisp FIA pit-lane markings (`markierungen`, quelle='boxengasse'):
     - solid white fast-lane divider line (q=31.0),
     - white pit-wall edge line (q=16.8),
     - 24 white FIA pit-box working bays on the concrete apron,
     - red/white pit speed-limit entry & exit bars.

Idempotent: safe to re-run at any time.
"""
import json, math, os

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
JSON_PATH = os.path.join(ROOT, 'img', 'strecken', 'hockenheim.json')


def smoothstep(u):
    u = max(0.0, min(1.0, u))
    return u * u * (3.0 - 2.0 * u)


def main():
    with open(JSON_PATH, 'r', encoding='utf-8') as f:
        d = json.load(f)

    pts = d['pts']
    n = len(pts)
    halb = float(d.get('halb', 12.454))

    # Compute smooth right-hand unit normal for each centerline point.
    # In 2D track space (x, y) -> 3D (x, z): forward (tx, ty), right = (-ty, tx).
    rnx, rny = [0.0] * n, [0.0] * n
    for i in range(n):
        im = (i - 1) % n
        ip = (i + 1) % n
        dx = pts[ip][0] - pts[im][0]
        dy = pts[ip][1] - pts[im][1]
        l = math.hypot(dx, dy) or 1.0
        rnx[i] = -dy / l
        rny[i] = dx / l

    def pt_at(off, q_right):
        i = (off + n) % n
        return (
            round(pts[i][0] + rnx[i] * q_right, 2),
            round(pts[i][1] + rny[i] * q_right, 2),
        )

    def add_quad_cw(tris, p00, p10, p11, p01):
        """Emit 2 triangles with -Y winding matching vfViereck / original boxDreiecke."""
        def push_tri(a, b, c):
            # 3D normal Y = (bz-az)*(cx-ax) - (bx-ax)*(cz-az)
            ny3 = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1])
            if ny3 > 0:
                b, c = c, b
            tris.extend([a[0], a[1], b[0], b[1], c[0], c[1]])
        push_tri(p00, p10, p11)
        push_tri(p00, p11, p01)

    # 1. Full-width pit fast-lane asphalt (boxDreiecke):
    #    off in [-58 .. +196] (s ~ -165 .. +560), smoothly flaring from track edge (12.4)
    #    out to fast-lane outer boundary (31.4) along the full pit complex.
    FAST_IN_MIN = 12.35
    FAST_IN_MAIN = 14.2    # tucked cleanly under white pit wall/steg (q=14.05..16.7) while keeping main-straight white line solid
    FAST_OUT_MAIN = 31.4   # slightly past fast-lane divider (31.0) to meet concrete apron seamlessly

    offs_fast = list(range(-58, 198, 2))

    def fast_bounds(off):
        if off < -34:
            u = smoothstep((off - (-58)) / 24.0)
            return (FAST_IN_MIN + (FAST_IN_MAIN - FAST_IN_MIN) * u,
                    (halb + 1.2) + (FAST_OUT_MAIN - (halb + 1.2)) * u)
        elif off > 168:
            u = smoothstep((196 - off) / 28.0)
            return (FAST_IN_MIN + (FAST_IN_MAIN - FAST_IN_MIN) * u,
                    (halb + 1.2) + (FAST_OUT_MAIN - (halb + 1.2)) * u)
        return (FAST_IN_MAIN, FAST_OUT_MAIN)

    box_tris = []
    for k in range(len(offs_fast) - 1):
        o0, o1 = offs_fast[k], offs_fast[k + 1]
        in0, out0 = fast_bounds(o0)
        in1, out1 = fast_bounds(o1)
        # Split into 2 lateral strips for crisp elevation follow
        mid0 = 0.5 * (in0 + out0)
        mid1 = 0.5 * (in1 + out1)
        add_quad_cw(box_tris, pt_at(o0, in0), pt_at(o1, in1), pt_at(o1, mid1), pt_at(o0, mid0))
        add_quad_cw(box_tris, pt_at(o0, mid0), pt_at(o1, mid1), pt_at(o1, out1), pt_at(o0, out0))

    d['boxDreiecke'] = box_tris

    # Update buchtPkt cleanly to match fast lane + pit boxes (used by pitstop detection & terrain).
    bp = [0.0] * n
    for off in range(-58, 197):
        _, q_out = fast_bounds(off)
        idx = (off + n) % n
        bp[idx] = round(max(0.0, q_out - halb), 2)
    d['buchtPkt'] = bp
    d['boxBucht'] = round(FAST_OUT_MAIN - halb, 2)

    # Update boxRand (white outer/inner border polylines) cleanly along the fast lane.
    rand_in = [list(pt_at(o, fast_bounds(o)[0] + 2.6)) for o in range(-32, 168, 2)]
    rand_out = [list(pt_at(o, fast_bounds(o)[1] - 0.4)) for o in range(-44, 174, 2)]
    d['boxRand'] = [rand_out, rand_in]

    # 2. Concrete pit working apron & pit-garage forecourt (`belag` art='beton', quelle='boxengasse'):
    #    Covers q = 30.8 .. 60.0 along off = -46 .. +176 (tucked cleanly under the entire pit
    #    building & East grandstand facade at q = 40..46, leaving ZERO grass anywhere!).
    CONC_IN = 30.8
    CONC_OUT = 60.0
    offs_conc = list(range(-48, 178, 2))

    def conc_out(off):
        if off < -36:
            u = smoothstep((off - (-48)) / 12.0)
            return CONC_IN + 0.6 + (CONC_OUT - (CONC_IN + 0.6)) * u
        if off > 164:
            u = smoothstep((176 - off) / 12.0)
            return CONC_IN + 0.6 + (CONC_OUT - (CONC_IN + 0.6)) * u
        return CONC_OUT

    conc_tris = []
    for k in range(len(offs_conc) - 1):
        o0, o1 = offs_conc[k], offs_conc[k + 1]
        c0, c1 = conc_out(o0), conc_out(o1)
        # 3 lateral strips so terrain height follow is silky-smooth
        for s_idx in range(3):
            f0, f1 = s_idx / 3.0, (s_idx + 1) / 3.0
            a0 = CONC_IN + (c0 - CONC_IN) * f0
            b0 = CONC_IN + (c0 - CONC_IN) * f1
            a1 = CONC_IN + (c1 - CONC_IN) * f0
            b1 = CONC_IN + (c1 - CONC_IN) * f1
            add_quad_cw(conc_tris, pt_at(o0, a0), pt_at(o1, a1), pt_at(o1, b1), pt_at(o0, b0))

    # Replace any previous boxengasse belag entries idempotently
    belag = [b for b in d.get('belag', []) if b.get('quelle') != 'boxengasse']
    belag.append({'art': 'beton', 'quelle': 'boxengasse', 'tri': conc_tris})
    d['belag'] = belag

    # 3. Crisp FIA pit-lane markings (`markierungen`, quelle='boxengasse'):
    marks = [m for m in d.get('markierungen', []) if m.get('quelle') != 'boxengasse']

    # 3a. White fast-lane divider line (solid, crisp) between dark pit asphalt & concrete working apron
    marks.append({
        'quelle': 'boxengasse',
        'b': 0.36,
        'farbe': [0.94, 0.94, 0.92],
        'pts': [list(pt_at(o, 31.0)) for o in range(-42, 170, 2)],
    })
    # 3b. Subtle white working-lane back edge line along garage apron
    marks.append({
        'quelle': 'boxengasse',
        'b': 0.24,
        'farbe': [0.85, 0.85, 0.84],
        'pts': [list(pt_at(o, 42.5)) for o in range(-36, 164, 2)],
    })
    # 3c. 24 painted FIA pit-box stalls on the concrete apron (dividers + L stop brackets)
    for o_box in range(-32, 160, 8):
        # Transverse bay divider
        marks.append({
            'quelle': 'boxengasse',
            'b': 0.22,
            'farbe': [0.92, 0.92, 0.90],
            'pts': [list(pt_at(o_box, 31.4)), list(pt_at(o_box, 42.3))],
        })
        # Inner stop-box bracket (yellow-white FIA pit box alignment mark)
        marks.append({
            'quelle': 'boxengasse',
            'b': 0.20,
            'farbe': [0.95, 0.80, 0.18],
            'pts': [
                list(pt_at(o_box + 2, 32.8)),
                list(pt_at(o_box + 2, 37.8)),
                list(pt_at(o_box + 6, 37.8)),
                list(pt_at(o_box + 6, 32.8)),
            ],
        })
    # 3d. Pit speed-limit entry (s ~ -85) and exit (s ~ +470) red/white bars across fast lane
    for o_lim in (-30, 165):
        marks.append({
            'quelle': 'boxengasse',
            'b': 0.60,
            'farbe': [0.88, 0.16, 0.14],
            'pts': [list(pt_at(o_lim, 16.0)), list(pt_at(o_lim, 31.0))],
        })
        marks.append({
            'quelle': 'boxengasse',
            'b': 0.26,
            'farbe': [0.96, 0.96, 0.95],
            'pts': [list(pt_at(o_lim + 1, 16.0)), list(pt_at(o_lim + 1, 31.0))],
        })

    d['markierungen'] = marks

    with open(JSON_PATH, 'w', encoding='utf-8') as f:
        json.dump(d, f, separators=(',', ':'))

    sz_kb = os.path.getsize(JSON_PATH) / 1024
    print(f"Updated {JSON_PATH}: {sz_kb:.1f} KB | boxDreiecke={len(box_tris)//6} tris | beton={len(conc_tris)//6} tris | marks={len(marks)}")


if __name__ == '__main__':
    main()
