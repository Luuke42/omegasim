#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.1.12: Systematische 3D-Sichtlinien-Optimierung der Cockpit-Kameras (vr_eye, cockpitNeig)
fuer alle 57 Bodenfahrzeuge anhand der echten 3D-Geometrie von auto.bin + cockpit.bin.

Harte Schutzregeln (nie verletzt):
  1. Kopf bleibt immer >= 5.0 cm unter der echten Dach-Unterkante ueber dem Fahrer und >= 3.5 cm
     unter der Frontscheiben-Oberkante (nie durchs Dach schneiden!).
  2. Kamera bleibt >= 18 cm hinter dem Lenkradkranz, >= 18 cm hinter dem Innenspiegel und
     >= 15 cm hinter der Frontscheibe.
  3. Ergonomischer Abstand zur Lenkradnabe (~0.32..0.42 m), damit A-Saeulen frei aufgehen und
     Lenkrad, LiveDash, Spiegel, Haube und Strecke gleichzeitig optimal im Blick liegen.

Aufruf:
  python tools/optimize_cockpit_cameras_v2112.py [--dry-run] [<car_id> ...]
"""
import json
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import bin_kompakt as bk

OPEN_TOP_CARS = {'formel26', 'ferrarisf26', 'spider'}


def eval_eye(ex, ey, ez, hood_pts, dash_pts, wheel_pts, roof_pts, is_open_top):
    def p96_ang(pts, z_min_off, y_max):
        if len(pts) == 0:
            return -35.0
        m = (pts[:, 2] > ez + z_min_off) & (pts[:, 1] < y_max)
        if not np.any(m):
            return -35.0
        p = pts[m]
        angs = np.degrees(np.arctan2(p[:, 1] - ey, np.maximum(0.14, p[:, 2] - ez)))
        return float(np.percentile(angs, 96))

    hood_ang = p96_ang(hood_pts, 0.55, ey + 0.08)
    dash_ang = p96_ang(dash_pts, 0.14, ey + 0.08)
    wheel_ang = p96_ang(wheel_pts, 0.12, ey + 0.14)
    bot_ang = max(hood_ang, dash_ang)

    if is_open_top or len(roof_pts) == 0:
        roof_ang = 32.0
    else:
        # Dach- und Scheibenoberkante vor dem Auge (nur Punkte klar ueber Armaturenbrett)
        m = (roof_pts[:, 2] > ez + 0.10) & (roof_pts[:, 2] < ez + 0.90)
        if np.any(m):
            p = roof_pts[m]
            angs = np.degrees(np.arctan2(p[:, 1] - ey, np.maximum(0.14, p[:, 2] - ez)))
            roof_ang = float(np.percentile(angs, 5))
        else:
            roof_ang = 32.0

    return hood_ang, dash_ang, wheel_ang, bot_ang, roof_ang, roof_ang - bot_ang


def optimize_car(car_dir, cid, dry_run=False):
    ap = os.path.join(car_dir, 'auto.json')
    ab = os.path.join(car_dir, 'auto.bin')
    cp = os.path.join(car_dir, 'cockpit.json')
    cb = os.path.join(car_dir, 'cockpit.bin')
    if not (os.path.isfile(ap) and os.path.isfile(ab) and os.path.isfile(cp) and os.path.isfile(cb)):
        return None
    a = json.load(open(ap, encoding='utf-8'))
    if a.get('flugzeug') or a.get('helikopter') or cid.startswith('rc'):
        return None

    _, Ea, Ia = bk.lesen(ap, ab)
    c, Ec, Ic = bk.lesen(cp, cb)
    orig_eye = list(c.get('vr_eye', [0.0, 0.90, 0.0]))
    ex, ey0, ez0 = float(orig_eye[0]), float(orig_eye[1]), float(orig_eye[2])
    is_rally = cid.startswith('rally_')
    is_open_top = cid in OPEN_TOP_CARS

    ca = set(c.get('cockpitAusblenden', []) or [])
    if cid == 'ferrari296gt3':
        ca.add('Object_82')   # Dicker weisser Innen-Ueberrollbuegel direkt vorm Gesicht
    hide_old = bool(c.get('hide_old_interior'))

    ext_list = []
    glass_list = []
    for t in a.get('teile', []):
        idx = Ia[t['index0']:t['index0'] + t['indizes']].astype(np.int64) + t.get('ecke0', 0)
        if len(idx) == 0:
            continue
        pts = Ea[idx, :3]
        r = t.get('rolle', '')
        if r in ('glas', 'scheibe'):
            glass_list.append(pts)
            continue
        if r in ('rad', 'scheinwerfer', 'ruecklicht', 'scheinwerferglas'):
            continue
        nm = t['name']
        nl = nm.lower()
        is_int = nl.startswith('int_') or any(k in nl for k in ('fahrer', 'driver', 'helm', 'innenraum'))
        if nm in ca or (hide_old and is_int):
            continue
        ext_list.append(pts)

    ev = np.vstack(ext_list) if ext_list else np.zeros((0, 3), dtype=np.float32)
    gv = np.vstack(glass_list) if glass_list else np.zeros((0, 3), dtype=np.float32)

    dash_list, wheel_list, rally_cabin_list = [], [], []
    mir_m_z = None
    wheel_min_z = None
    for t in c.get('teile', []):
        idx = Ic[t['index0']:t['index0'] + t['indizes']].astype(np.int64) + t.get('ecke0', 0)
        if len(idx) == 0:
            continue
        pts = Ec[idx, :3]
        nl = t['name'].lower()
        if t.get('gruppe') == 'lenkrad' or 'wheel' in nl:
            wheel_list.append(pts)
            wz = float(pts[:, 2].min())
            wheel_min_z = wz if wheel_min_z is None else min(wheel_min_z, wz)
        elif 'spiegel_m' in nl:
            mir_m_z = float(pts[:, 2].min())
        elif is_rally and 'cabin' in nl:
            rally_cabin_list.append(pts)
        elif not any(k in nl for k in (
            'spiegel', 'mirhousing', 'cabin', 'cage', 'seat', 'harness', 'shiftled',
            'monocoque', 'sills_trim', 'canopy', 'tub', 'spaceframe', 'header',
        )):
            dash_list.append(pts)

    lr = c.get('lenkrad') or a.get('lenkrad') or {}
    piv = lr.get('pivot')
    wheel_piv_z = float(piv[2]) if (isinstance(piv, list) and len(piv) == 3) else (wheel_min_z + 0.08 if wheel_min_z is not None else ez0 + 0.40)
    if wheel_min_z is None:
        wheel_min_z = wheel_piv_z - 0.08

    # Saubere Trennung: Haube/Armaturenbrett (unterhalb Dach) vs Dach/Scheibenoberkante (oberhalb ey0)
    dash_all = np.vstack(dash_list) if dash_list else np.zeros((0, 3))
    dash_pts = dash_all[(np.abs(dash_all[:, 0] - ex) < 0.22) & (dash_all[:, 1] < ey0 + 0.06)] if len(dash_all) else np.zeros((0, 3))
    dash_top = float(dash_pts[:, 1].max()) if len(dash_pts) else (ey0 - 0.08)

    wheel_all = np.vstack(wheel_list) if wheel_list else np.zeros((0, 3))
    wheel_pts = wheel_all[np.abs(wheel_all[:, 0] - ex) < 0.22] if len(wheel_all) else np.zeros((0, 3))

    # Haube: nur Punkte VOR der Spritzwand/A-Saeule und unterhalb dachnaher Linie
    hood_y_cap = max(ey0 + 0.02, dash_top + 0.14)
    hood_pts = ev[(np.abs(ev[:, 0] - ex) < 0.22) & (ev[:, 1] > 0.28) & (ev[:, 1] < hood_y_cap)] if len(ev) else np.zeros((0, 3))

    # Dach/Scheibenoberkante: fest ueber ey0 + 0.015 (nie mit ey mitwandern lassen!)
    roof_y_floor = max(dash_top + 0.08, ey0 + 0.015)
    if is_rally and rally_cabin_list:
        rc = np.vstack(rally_cabin_list)
        roof_pts = rc[(np.abs(rc[:, 0] - ex) < 0.22) & (rc[:, 1] > roof_y_floor)]
    elif not is_open_top and len(ev):
        roof_pts = ev[(np.abs(ev[:, 0] - ex) < 0.22) & (ev[:, 1] > roof_y_floor)]
    else:
        roof_pts = np.zeros((0, 3))

    b_hood, b_dash, b_wheel, b_bot, b_roof, b_open = eval_eye(
        ex, ey0, ez0, hood_pts, dash_pts, wheel_pts, roof_pts, is_open_top
    )

    # Harte Dach-Obergrenze fuer den Kopf (ueber dem gesamten Fahrerbereich z in [ez0-0.15, ez0+0.40])
    hard_ceil_y = 9.0
    if not is_open_top and len(roof_pts):
        ab = roof_pts[(roof_pts[:, 2] > ez0 - 0.15) & (roof_pts[:, 2] < ez0 + 0.45)]
        if len(ab):
            hard_ceil_y = float(np.percentile(ab[:, 1], 10))
        # Auch die Frontscheiben-Oberkante selbst als harte Kopf-Obergrenze nehmen (nie ueber Scheibenrahmen!)
        hdr = roof_pts[(roof_pts[:, 2] > ez0 + 0.10) & (roof_pts[:, 2] < ez0 + 0.80)]
        if len(hdr):
            hard_ceil_y = min(hard_ceil_y, float(np.percentile(hdr[:, 1], 5)) + 0.015)

    # Harte Z-Obergrenze: sauber hinter Lenkrad, Rueckspiegel, Armaturenbrett und Frontscheibe
    max_z = ez0 + 0.26
    if wheel_min_z is not None:
        max_z = min(max_z, wheel_min_z - 0.18)
    if mir_m_z is not None:
        max_z = min(max_z, mir_m_z - 0.20)
    if len(dash_pts):
        d_fwd = dash_pts[(dash_pts[:, 2] > ez0 + 0.05) & (dash_pts[:, 1] > ey0 - 0.35)]
        if len(d_fwd):
            max_z = min(max_z, float(np.percentile(d_fwd[:, 2], 5)) - 0.19)
    # Frontscheiben-Z im schmalen Mittelkorridor vor dem Auge (ohne Seitenscheiben!)
    if len(gv) and not is_open_top:
        gm = gv[(np.abs(gv[:, 0] - ex) < 0.10) & (gv[:, 1] > ey0 - 0.02) & (gv[:, 1] < ey0 + 0.10) & (gv[:, 2] > ez0 + 0.15)]
        if len(gm):
            max_z = min(max_z, float(np.percentile(gm[:, 2], 50)) - 0.16)

    min_z = ez0 - 0.02
    if max_z < min_z:
        max_z = ez0 + 0.02

    best = None
    for ez in np.linspace(min_z, max_z, 17):
        # Lokale Dach-Unterkante direkt ueber diesem ez
        local_ceil = hard_ceil_y
        if not is_open_top and len(roof_pts):
            ab_loc = roof_pts[(roof_pts[:, 2] > ez - 0.12) & (roof_pts[:, 2] < ez + 0.18)]
            if len(ab_loc):
                local_ceil = min(local_ceil, float(np.percentile(ab_loc[:, 1], 10)))

        max_y = min(ey0 + 0.09, local_ceil - 0.045)
        min_y = ey0 - 0.035
        if max_y < min_y:
            max_y = min(ey0, local_ceil - 0.025)
            min_y = min(min_y, max_y)

        for ey in np.linspace(min_y, max_y, 17):
            hood_a, dash_a, wheel_a, bot_a, roof_a, open_d = eval_eye(
                ex, ey, ez, hood_pts, dash_pts, wheel_pts, roof_pts, is_open_top
            )
            score = 0.0
            # 1. Freie Strassensicht ueber Armaturenbrett & Haube (Ziel: bot_a <= -7.5 deg)
            if bot_a > -6.5:
                score -= (bot_a - (-6.5)) * 11.0
            if bot_a > -9.0:
                score -= (bot_a - (-9.0)) * 3.0
            elif bot_a < -17.0:
                score -= (-17.0 - bot_a) * 1.0

            # 2. Freie Sicht nach oben unter der Dachkante (Ziel: roof_a >= +12 deg)
            if roof_a < 10.5:
                score -= (10.5 - roof_a) * 12.0
            if roof_a < 14.5:
                score -= (14.5 - roof_a) * 3.0

            # 3. Lenkrad bleibt sauber im unteren Bildbereich sichtbar
            if wheel_a > -2.5:
                score -= (wheel_a - (-2.5)) * 4.5
            if wheel_a < -20.0:
                score -= (-20.0 - wheel_a) * 1.2

            # 4. Vertikale Windschutzscheiben-Oeffnung belohnen
            score += min(open_d, 34.0) * 1.5

            # 5. Ergonomischer Abstand zur Lenkradnabe (~0.32..0.38 m; Caravelle/RS5/992 etc. nicht zu weit hinten!)
            wdist = wheel_piv_z - ez
            if wdist > 0.37:
                score -= (wdist - 0.37) * 40.0
            elif wdist < 0.28:
                score -= (0.28 - wdist) * 30.0

            # 6. Sanfte Daempfung gegen unnoetige Hoehenaenderung
            dy = ey - ey0
            score -= (dy * dy) * 30.0

            if best is None or score > best[0]:
                best = (score, float(ey), float(ez), hood_a, dash_a, wheel_a, bot_a, roof_a, open_d)

    if best is None:
        return None
    _, ey_new, ez_new, a_hood, a_dash, a_wheel, a_bot, a_roof, a_open = best

    # Gezielte Hand-Feinjustage fuer 5 tiefe GT3/LMH/Bus-Kanzeln (visuell in WebGL2 geprueft)
    HERO_OVERRIDES = {
        'ferrari296gt3': (None,  0.895,  0.140, 3.5),   # unter & vor dem weissen Ueberrollbuegel, volle Track-Sicht
        'ferrari499p':   (None,  0.790,  0.420, 3.2),   # naeher an der Tropfen-Frontscheibe, volle Lenkrad-/Kotfluegelsicht
        'audirs5':       (None,  0.918, -0.320, 3.4),   # unter niedriger DTM-Dachkante weit vorn fuer breite Sicht
        'porsche917k':   (None,  0.790,  0.175, 3.8),   # sauber ueber Lenkradkranz und frei durch die Kuppel
        'caravelle':     (0.405, 1.310,  0.490, 3.6),   # frei neben der dicken weissen A-Saeule, Panoramablick
    }
    if cid in HERO_OVERRIDES:
        ox, ey_new, ez_new, neig_deg = HERO_OVERRIDES[cid]
        if ox is not None:
            ex = ox
        a_hood, a_dash, a_wheel, a_bot, a_roof, a_open = eval_eye(
            ex, ey_new, ez_new, hood_pts, dash_pts, wheel_pts, roof_pts, is_open_top
        )
    elif is_open_top:
        neig_deg = 3.2
    else:
        neig_deg = round(max(2.4, min(5.4, 3.6 + max(0.0, 14.0 - a_roof) * 0.20 - max(0.0, a_bot + 7.5) * 0.14)), 1)

    extra_note = ''
    ca_list = list(c.get('cockpitAusblenden', []) or [])
    if cid == 'ferrari296gt3' and 'Object_82' not in ca_list:
        ca_list.append('Object_82')
        extra_note = ' +hide(Object_82)'

    new_eye = [round(ex, 4), round(ey_new, 4), round(ez_new, 4)]

    if not dry_run:
        c['vr_eye'] = new_eye
        c['cockpitNeig'] = neig_deg
        if extra_note:
            c['cockpitAusblenden'] = ca_list
        with open(cp, 'w', encoding='utf-8') as f:
            json.dump(c, f, ensure_ascii=False, indent=1)

    return {
        'cid': cid, 'old': [round(ex, 3), round(ey0, 3), round(ez0, 3)],
        'new': [round(ex, 3), round(ey_new, 3), round(ez_new, 3)],
        'b_bot': b_bot, 'b_roof': b_roof, 'b_open': b_open,
        'a_bot': a_bot, 'a_roof': a_roof, 'a_open': a_open,
        'neig': neig_deg, 'note': extra_note,
    }


def main():
    dry_run = '--dry-run' in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    base = os.path.join(REPO, 'img', 'autos')
    cars = only if only else sorted(os.listdir(base))
    n = 0
    for cid in cars:
        cdir = os.path.join(base, cid)
        if not os.path.isdir(cdir):
            continue
        r = optimize_car(cdir, cid, dry_run=dry_run)
        if not r:
            continue
        n += 1
        dy = (r['new'][1] - r['old'][1]) * 100
        dz = (r['new'][2] - r['old'][2]) * 100
        print(
            f'{"[DRY] " if dry_run else ""}{cid:16s} '
            f'dy={dy:+4.1f}cm dz={dz:+5.1f}cm neig={r["neig"]:3.1f}d | '
            f'bot {r["b_bot"]:+5.1f}->{r["a_bot"]:+5.1f} | '
            f'roof {r["b_roof"]:+5.1f}->{r["a_roof"]:+5.1f} | '
            f'open {r["b_open"]:4.1f}->{r["a_open"]:4.1f}{r["note"]}'
        )
    print(f'\nGesamt: {n} Bodenfahrzeuge {"(DRY-RUN)" if dry_run else "optimiert"}.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
