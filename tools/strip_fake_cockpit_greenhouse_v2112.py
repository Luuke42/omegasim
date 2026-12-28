#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""v2.1.12: Synthetische Ersatz-A-Saeulen, Fake-Daecher und doppelte Windschutzscheiben-Rahmen
aus cockpit.bin aller verglasten Bodenfahrzeuge entfernen, damit aus dem Cockpit exakt das echte
Aussenmodell (auto.bin: echte A-Saeulen, echtes Dach, echte Haube/Kotfluegel/Spiegel) sichtbar ist.

Schutzregeln (unverletzlich):
  1. Niemals Luftfahrzeuge, Helis, Drohnen, offene F1/Spider oder die 18 unglasierten Rallye-Autos
     (vr_cut) anfassen.
  2. Alle Spiegelgehaeuse & Spiegelhalter in <= 0.16 m Naehe von INT_Spiegel_L/R/M bleiben erhalten.
  3. Hintere Spritzwand und hinterer Ueberrollbuegel (maxZ <= eyeZ - 0.10) bleiben erhalten.
  4. Alles unterhalb der Armaturenbrett-/Tueroberkante (maxY <= beltY) bleibt vollstaendig erhalten.
  5. Armaturenbrett (Ausnahme: losgeloeste Dach-/Saeulen-Inseln in mc12gt1 INT_MC12_Dash),
     Mittelkonsole, Sitze, Gurte, Lenkrad, LiveDash, ShiftLED und Spiegelglas bleiben unberuehrt.

Aufruf:
  python tools/strip_fake_cockpit_greenhouse_v2112.py [--dry-run] [<car_id> ...]
"""
import json
import os
import sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
sys.path.insert(0, HERE)
import bin_kompakt as bk

SKIP_CARS = {'formel26', 'ferrarisf26', 'spider'}
CAND_KW = (
    'cabin', 'monocoque', 'sills_trim', 'canopy', 'header',
    'tub', 'rollcage', 'cage', 'spaceframe', 'r34_trim',
)
PROTECT_PART_KW = (
    'console', 'control', 'seat', 'harness', 'wheel', 'spiegel',
    'mirhousing', 'bezel', 'dial', 'gauge', 'led', 'livedash',
    'auxpod', 'hardware', 'metal', 'tanleather', 'accent', 'doors',
)


def connected_islands(E, tris):
    """Zerlegt Dreiecke (N,3) anhand 1-mm-Eckenverschweissung in zusammenhaengende Inseln."""
    if len(tris) == 0:
        return []
    flat = tris.reshape(-1)
    qpos = np.round(E[flat, :3] * 1000.0).astype(np.int64)
    uniq, inv = np.unique(qpos, axis=0, return_inverse=True)
    inv = inv.reshape(-1, 3)
    parent = list(range(len(uniq)))

    def find(x):
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for a0, b0, c0 in inv:
        ra, rb = find(a0), find(b0)
        if ra != rb:
            parent[rb] = ra
        rc = find(c0)
        if ra != rc:
            parent[rc] = ra

    comps = {}
    for ti in range(len(tris)):
        r = find(inv[ti, 0])
        comps.setdefault(r, []).append(ti)
    return list(comps.values())


def box_dist(mn1, mx1, mn2, mx2):
    d = np.maximum(0.0, np.maximum(mn1 - mx2, mn2 - mx1))
    return float(np.linalg.norm(d))


def process_car(car_dir, car_id, dry_run=False):
    ap = os.path.join(car_dir, 'auto.json')
    cp = os.path.join(car_dir, 'cockpit.json')
    cb = os.path.join(car_dir, 'cockpit.bin')
    if not (os.path.isfile(ap) and os.path.isfile(cp) and os.path.isfile(cb)):
        return None
    auto_meta = json.load(open(ap, encoding='utf-8'))
    if auto_meta.get('flugzeug') or auto_meta.get('helikopter') or car_id.startswith('rc') or car_id.startswith('rally_') or car_id in SKIP_CARS:
        return None
    # Pruefen, ob das Aussenmodell ueberhaupt echte verglaste Scheiben hat
    has_glass = any(t.get('rolle') in ('glas', 'scheibe') or t.get('glas') for t in auto_meta.get('teile', []))
    if not has_glass:
        return None

    meta, E, I = bk.lesen(cp, cb)
    eye = meta.get('vr_eye', [0.0, 0.90, 0.0])
    eye_y, eye_z = float(eye[1]), float(eye[2])

    # Spiegel-Bounding-Boxen & saubere Armaturenbrett-Oberkante (ohne Dachinseln) bestimmen
    mir_boxes = []
    mir_m_box = None
    dash_y = None
    for t in meta.get('teile', []):
        nm = t['name']
        nl = nm.lower()
        idx = I[t['index0']:t['index0'] + t['indizes']].astype(np.int64) + t.get('ecke0', 0)
        if len(idx) < 3:
            continue
        pts = E[idx, :3]
        if 'spiegel' in nl:
            b = (nm, pts.min(axis=0), pts.max(axis=0))
            mir_boxes.append(b)
            if nl.endswith('_m'):
                mir_m_box = b
        if 'dash' in nl and 'livedash' not in nl:
            tris = idx.reshape(-1, 3)
            for tis in connected_islands(E, tris):
                tp = E[tris[tis].reshape(-1), :3]
                # Nur echte Armaturenbrett-Inseln unterhalb der Augenhoehe beruecksichtigen
                if tp[:, 1].min() < eye_y - 0.05 and tp[:, 1].max() < eye_y + 0.06:
                    my = float(tp[:, 1].max())
                    dash_y = my if dash_y is None else max(dash_y, my)

    if dash_y is None:
        dash_y = eye_y - 0.06
    belt_y = min(dash_y + 0.04, eye_y + 0.01)

    # Teile filtern
    new_parts = []
    new_E_chunks = []
    new_I_chunks = []
    v_offset = 0
    i_offset = 0
    total_rm = 0
    total_before = int(meta['indizes']) // 3
    report = []

    for t in meta.get('teile', []):
        nm = t['name']
        nl = nm.lower()
        idx = I[t['index0']:t['index0'] + t['indizes']].astype(np.int64) + t.get('ecke0', 0)
        tris = idx.reshape(-1, 3)
        is_mc12_dash = (car_id == 'mc12gt1' and nm == 'INT_MC12_Dash')
        is_cand = is_mc12_dash or (
            any(k in nl for k in CAND_KW) and not any(k in nl for k in PROTECT_PART_KW)
        )
        is_cage = ('cage' in nl or 'spaceframe' in nl)

        if is_cand and len(tris) > 0:
            keep_mask = np.ones(len(tris), dtype=bool)
            rm_here = 0
            for tis in connected_islands(E, tris):
                tp = E[tris[tis].reshape(-1), :3]
                mn, mx = tp.min(axis=0), tp.max(axis=0)
                sz = mx - mn
                cx = 0.5 * (mn[0] + mx[0])

                # 1. Spiegelgehaeuse & Spiegelhalter schuetzen (direkt am Spiegelglas)
                near_mir = False
                if sz[0] < 0.32 and sz[1] < 0.24 and sz[2] < 0.24:
                    for _, mmn, mmx in mir_boxes:
                        if box_dist(mn, mx, mmn, mmx) < 0.07:
                            near_mir = True
                            break
                if not near_mir and mir_m_box is not None:
                    mcx = 0.5 * (mir_m_box[1][0] + mir_m_box[2][0])
                    if abs(cx - mcx) < 0.10 and sz[0] < 0.16 and sz[2] < 0.16:
                        if box_dist(mn, mx, mir_m_box[1], mir_m_box[2]) < 0.14:
                            near_mir = True

                # 2. Hintere Spritzwand / hinterer Ueberrollbuegel hinter dem Fahrer schuetzen
                is_rear = mx[2] <= eye_z - 0.10

                # 3. Alles unterhalb der Armaturenbrett-/Tueroberkante schuetzen
                is_above = mx[1] > belt_y

                # 4. Bei nicht-Kaefig-Teilen (Cabin/Tub/Dash) keine durchgaengige Bodenwanne loeschen
                spans_floor = (not is_cage) and (mn[1] < belt_y - 0.35) and (sz[1] > 0.55)

                if is_above and (not is_rear) and (not near_mir) and (not spans_floor):
                    keep_mask[tis] = False
                    rm_here += len(tis)

            if rm_here > 0:
                tris = tris[keep_mask]
                total_rm += rm_here
                report.append(f'{nm}: -{rm_here}t (bleibt {len(tris)}t)')

        if len(tris) == 0:
            report.append(f'{nm}: komplett entfernt (leer)')
            continue

        # Kompakte Ecken & lokale uint16-Indizes je Teil bauen (ecke0 wie im Original)
        used_v, remapped = np.unique(tris.reshape(-1), return_inverse=True)
        assert len(used_v) <= 65535, f'{car_id}/{nm}: >65535 Ecken'
        part_E = E[used_v]
        part_I = remapped.astype(np.uint16)

        t_new = dict(t)
        t_new['ecke0'] = int(v_offset)
        t_new['index0'] = int(i_offset)
        t_new['indizes'] = int(len(part_I))
        new_parts.append(t_new)
        new_E_chunks.append(part_E)
        new_I_chunks.append(part_I)
        v_offset += len(part_E)
        i_offset += len(part_I)

    # Sonderkorrektur: vortexgt hatte echte A-Saeule ACOL_s_3 ausgeblendet wegen Fake-A-Saeule
    ca_changed = False
    if car_id == 'vortexgt' and isinstance(meta.get('cockpitAusblenden'), list) and 'ACOL_s_3' in meta['cockpitAusblenden']:
        ca_changed = True
        report.append('cockpitAusblenden: ACOL_s_3 wieder eingeblendet')

    if total_rm == 0 and not ca_changed:
        return (car_id, 0, total_before, [])

    if dry_run:
        return (car_id, total_rm, total_before, report)

    all_E = np.vstack(new_E_chunks).astype(np.float32)
    all_I = np.concatenate(new_I_chunks).astype(np.uint16)
    out_meta = dict(meta)
    out_meta['teile'] = new_parts
    out_meta['ecken'] = int(len(all_E))
    out_meta['indizes'] = int(len(all_I))
    if ca_changed:
        out_meta['cockpitAusblenden'] = [x for x in out_meta['cockpitAusblenden'] if x != 'ACOL_s_3']

    if meta.get('format') == 'k16':
        out_meta, out_bytes = bk.packen(out_meta, all_E, all_I)
        out_meta.pop('schritt', None)
    else:
        out_meta, out_bytes = bk.float_bytes(out_meta, all_E, all_I)
        out_meta['schritt'] = 32

    assert len(out_bytes) == out_meta['indexAb'] + out_meta['indizes'] * 2, f'{car_id}: Groessenfehler'

    with open(cb, 'wb') as f:
        f.write(out_bytes)
    with open(cp, 'w', encoding='utf-8') as f:
        json.dump(out_meta, f, ensure_ascii=False, indent=1)

    # Ruecklese-Pruefung
    m2, E2, I2 = bk.lesen(cp, cb)
    assert len(E2) == len(all_E) and len(I2) == len(all_I)
    assert np.array_equal(I2, all_I)
    return (car_id, total_rm, total_before, report)


def main():
    dry_run = '--dry-run' in sys.argv
    only = [a for a in sys.argv[1:] if not a.startswith('--')]
    base = os.path.join(REPO, 'img', 'autos')
    cars = only if only else sorted(os.listdir(base))
    changed = 0
    total_tris_rm = 0
    for cid in cars:
        cdir = os.path.join(base, cid)
        if not os.path.isdir(cdir):
            continue
        res = process_car(cdir, cid, dry_run=dry_run)
        if res is None:
            continue
        _, rm, before, rep = res
        if rm > 0 or rep:
            changed += 1
            total_tris_rm += rm
            print(f'{"[DRY] " if dry_run else ""}{cid:15s} -{rm:5d}/{before:5d}t | ' + ' ; '.join(rep))
    print(f'\nGesamt: {changed} verglaste Autos {"(DRY-RUN)" if dry_run else "bereinigt"}, {total_tris_rm} synthetische Greenhouse-Dreiecke entfernt.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
