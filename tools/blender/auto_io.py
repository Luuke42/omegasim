#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Verlustfreier Importer & Exporter fuer OmegaSim-Fahrzeuge (auto.bin + auto.json / auto_perf.bin) <-> Blender.

Koordinaten-Konvention (determinante +1, erhaelt Windung und Normalen exakt):
  - OmegaSim Auto: (ax, ay, az) in Metern, +X links, +Y oben, +Z vorn.
  - Blender-Welt:  (bx, by, bz) = (-ax, az, ay)  [+X rechts, +Y vorn, +Z oben]
  - Rueckrichtung: (ax, ay, az) = (-bx, bz, by)
  - UVs:           v_blender = 1.0 - v_app  (App: v=0 oben; Blender: v=0 unten)

Erhaelt saemtliche auto.json-Metadaten (lichter, haube, physik, schatten, livree, name, kennung, ...)
und aktualisiert beim Export ausschliesslich die Geometrie-Felder (ecken, indizes, indexAb, teile).
Prueft verbindlich <= 65.535 Vertices je Teil und unterstuetzt k16-Packen ueber tools/bin_kompakt.py.

CLI-Aufruf:
  blender --background --python tools/blender/auto_io.py -- import <auto_ordner> <ziel.blend> [--perf]
  blender --background --python tools/blender/auto_io.py -- export <quelle.blend> <auto_ordner> [--perf] [--k16]
  blender --background --python tools/blender/auto_io.py -- roundtrip <quelle_ordner> <ziel_ordner> [--perf]
"""
import json
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
TOOLS = os.path.join(REPO, 'tools')
if TOOLS not in sys.path:
    sys.path.insert(0, TOOLS)
import bin_kompakt

MAX_VERTS_PER_TEIL = 65535


def _app_to_bl_pos(P):
    out = np.empty_like(P, dtype=np.float32)
    out[:, 0] = -P[:, 0]
    out[:, 1] = P[:, 2]
    out[:, 2] = P[:, 1]
    return out


def _bl_to_app_pos(P):
    out = np.empty_like(P, dtype=np.float32)
    out[:, 0] = -P[:, 0]
    out[:, 1] = P[:, 2]
    out[:, 2] = P[:, 1]
    return out


def _app_to_bl_nrm(N):
    out = np.empty_like(N, dtype=np.float32)
    out[:, 0] = -N[:, 0]
    out[:, 1] = N[:, 2]
    out[:, 2] = N[:, 1]
    return out


def _bl_to_app_nrm(N):
    out = np.empty_like(N, dtype=np.float32)
    out[:, 0] = -N[:, 0]
    out[:, 1] = N[:, 2]
    out[:, 2] = N[:, 1]
    return out


def _get_or_create_mat(tex_file, ordner, rolle, cache):
    key = (tex_file or '', rolle or '')
    if key in cache:
        return cache[key]
    mname = f'os_auto_{os.path.splitext(tex_file or "plain")[0]}_{rolle or "part"}'
    mat = bpy.data.materials.new(name=mname)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF') or nt.nodes.new('ShaderNodeBsdfPrincipled')
    if rolle == 'karosserie':
        bsdf.inputs['Roughness'].default_value = 0.22
        if 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = 0.8
    elif rolle in ('glas', 'scheinwerferglas', 'scheibe'):
        bsdf.inputs['Roughness'].default_value = 0.08
    else:
        bsdf.inputs['Roughness'].default_value = 0.65

    if tex_file:
        tp = os.path.abspath(os.path.join(ordner, tex_file))
        if os.path.isfile(tp):
            img = bpy.data.images.load(tp, check_existing=True)
            tn = nt.nodes.new('ShaderNodeTexImage')
            tn.image = img
            tn.location = (-360, 260)
            nt.links.new(tn.outputs['Color'], bsdf.inputs['Base Color'])
    mat['os_tex'] = tex_file or ''
    cache[key] = mat
    return mat


def import_auto(ordner, perf=False, clear=True):
    """Importiert auto.json+auto.bin (oder auto_perf.json+auto_perf.bin, inkl. k16) in Blender."""
    base_json = os.path.join(ordner, 'auto.json')
    base_meta = json.load(open(base_json, encoding='utf-8'))

    if perf and base_meta.get('perf'):
        pj = os.path.join(ordner, base_meta['perf'] + '.json')
        pb = os.path.join(ordner, base_meta['perf'] + '.bin')
        geom_meta, E, I = bin_kompakt.lesen(pj, pb)
    else:
        pj = base_json
        pb = os.path.join(ordner, 'auto.bin')
        geom_meta, E, I = bin_kompakt.lesen(pj, pb)

    if clear:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    scene = bpy.context.scene
    scene['omegasim_auto_meta'] = json.dumps(base_meta, ensure_ascii=False)
    scene['omegasim_auto_geom_meta'] = json.dumps(geom_meta, ensure_ascii=False)
    scene['omegasim_auto_perf'] = bool(perf)
    scene['omegasim_auto_dir'] = os.path.abspath(ordner)

    col_auto = bpy.data.collections.new('Auto_Aufbau')
    col_rad = bpy.data.collections.new('Auto_Raeder')
    col_glas = bpy.data.collections.new('Auto_Glas_Licht')
    for c in (col_auto, col_rad, col_glas):
        scene.collection.children.link(c)

    mat_cache = {}
    objs = []

    for idx_t, t in enumerate(geom_meta['teile']):
        e0, ne = int(t['ecke0']), int(t['ecken'])
        i0, ni = int(t['index0']), int(t['indizes'])
        V_slice = E[e0:e0 + ne]
        F_raw = I[i0:i0 + ni].reshape(-1, 3)

        valid = (F_raw[:, 0] != F_raw[:, 1]) & (F_raw[:, 1] != F_raw[:, 2]) & (F_raw[:, 0] != F_raw[:, 2])
        Fv = F_raw[valid]
        if len(Fv) == 0:
            continue

        # Nur die von diesem Teil tatsaechlich genutzten Vertices extrahieren
        # (behandelt geteilte Vertex-Bloecke wie EXT_Carpaint_Schwarz/EXT_Carpaint_Inst sauber)
        used_v, inv_f = np.unique(Fv, return_inverse=True)
        V = V_slice[used_v]
        F = inv_f.reshape(-1, 3)

        pos_bl = _app_to_bl_pos(V[:, 0:3])
        nrm_bl = _app_to_bl_nrm(V[:, 3:6])
        uvs_bl = np.empty((len(V), 2), dtype=np.float32)
        uvs_bl[:, 0] = V[:, 6]
        uvs_bl[:, 1] = 1.0 - V[:, 7]

        oname = f'{idx_t:03d}_{t.get("name", "teil")}'
        mesh = bpy.data.meshes.new(oname)
        mesh.vertices.add(len(pos_bl))
        mesh.vertices.foreach_set('co', pos_bl.reshape(-1))

        n_faces = len(F)
        mesh.loops.add(n_faces * 3)
        mesh.loops.foreach_set('vertex_index', F.reshape(-1).astype(np.int32))

        mesh.polygons.add(n_faces)
        mesh.polygons.foreach_set('loop_start', np.arange(0, n_faces * 3, 3, dtype=np.int32))
        mesh.polygons.foreach_set('loop_total', np.full(n_faces, 3, dtype=np.int32))
        mesh.polygons.foreach_set('use_smooth', np.ones(n_faces, dtype=bool))
        mesh.update(calc_edges=True)

        uv_layer = mesh.uv_layers.new(name='UVMap')
        lv = F.reshape(-1)
        uv_layer.data.foreach_set('uv', uvs_bl[lv].reshape(-1))

        ln = nrm_bl[lv]
        lens = np.linalg.norm(ln, axis=1, keepdims=True)
        ln = ln / np.where(lens > 1e-8, lens, 1.0)
        try:
            mesh.normals_split_custom_set(ln.tolist())
        except Exception:
            pass

        mat = _get_or_create_mat(t.get('tex'), ordner, t.get('rolle'), mat_cache)
        mesh.materials.append(mat)

        obj = bpy.data.objects.new(oname, mesh)
        # Alle Teil-Metadaten (name, rolle, gruppe, tex, achse, ...) sichern
        teil_keep = {k: v for k, v in t.items() if k not in ('ecke0', 'ecken', 'index0', 'indizes')}
        obj['os_teil_idx'] = idx_t
        obj['os_ecke_group'] = int(e0)
        obj['os_teil_meta'] = json.dumps(teil_keep, ensure_ascii=False)

        if t.get('gruppe') == 'rad':
            col_rad.objects.link(obj)
        elif t.get('rolle') in ('glas', 'scheinwerferglas', 'scheibe', 'scheinwerfer', 'ruecklicht', 'blinker'):
            col_glas.objects.link(obj)
        else:
            col_auto.objects.link(obj)
        objs.append(obj)

    return base_meta, objs


def _extract_auto_part(obj, depsgraph):
    """Extrahiert aus einem Blender-Auto-Objekt (V float32 (n,8), I uint16) mit <= 65535 Ecken (Auto-Split bei Bedarf)."""
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    try:
        mesh.calc_loop_triangles()
        if len(mesh.loop_triangles) == 0:
            return []

        mw = np.array(eval_obj.matrix_world, dtype=np.float64)
        rot = mw[:3, :3]
        try:
            nrm_mat = np.linalg.inv(rot).T
        except np.linalg.LinAlgError:
            nrm_mat = rot
        det = np.linalg.det(rot)

        v_co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
        mesh.vertices.foreach_get('co', v_co)
        v_world = (v_co.reshape(-1, 3) @ rot.T + mw[:3, 3]).astype(np.float32)

        n_loops = len(mesh.loops)
        l_nrm = np.empty(n_loops * 3, dtype=np.float32)
        try:
            mesh.corner_normals.foreach_get('vector', l_nrm)
        except Exception:
            mesh.loops.foreach_get('normal', l_nrm)
        l_nrm = (l_nrm.reshape(-1, 3) @ nrm_mat.T).astype(np.float32)
        nlen = np.linalg.norm(l_nrm, axis=1, keepdims=True)
        l_nrm = np.where(nlen > 1e-8, l_nrm / np.where(nlen > 1e-8, nlen, 1.0), np.array([0.0, 0.0, 1.0], dtype=np.float32))

        if mesh.uv_layers.active is not None:
            l_uv = np.empty(n_loops * 2, dtype=np.float32)
            mesh.uv_layers.active.data.foreach_get('uv', l_uv)
            l_uv = l_uv.reshape(-1, 2)
        else:
            l_uv = np.zeros((n_loops, 2), dtype=np.float32)

        n_tris = len(mesh.loop_triangles)
        tri_loops = np.empty(n_tris * 3, dtype=np.int32)
        mesh.loop_triangles.foreach_get('loops', tri_loops)
        tri_loops = tri_loops.reshape(-1, 3)
        tri_verts = np.empty(n_tris * 3, dtype=np.int32)
        mesh.loop_triangles.foreach_get('vertices', tri_verts)
        tri_verts = tri_verts.reshape(-1, 3)

        if det < 0:
            tri_loops = tri_loops[:, [0, 2, 1]]
            tri_verts = tri_verts[:, [0, 2, 1]]

        tl = tri_loops.reshape(-1)
        tv = tri_verts.reshape(-1)
        P_app = _bl_to_app_pos(v_world[tv])
        N_app = _bl_to_app_nrm(l_nrm[tl])
        U_app = np.empty((len(tl), 2), dtype=np.float32)
        U_app[:, 0] = l_uv[tl, 0]
        U_app[:, 1] = 1.0 - l_uv[tl, 1]

        raw_v = np.concatenate([P_app, N_app, U_app], axis=1).astype(np.float32)
        keys = np.ascontiguousarray(np.concatenate([
            np.round(raw_v[:, 0:3] * 1e6).astype(np.int64),
            np.round(raw_v[:, 3:6] * 1e4).astype(np.int64),
            np.round(raw_v[:, 6:8] * 1e5).astype(np.int64),
        ], axis=1))
        row_dtype = np.dtype((np.void, keys.shape[1] * keys.dtype.itemsize))
        _, first_idx, inv_idx = np.unique(keys.view(row_dtype).ravel(), return_index=True, return_inverse=True)

        order = np.argsort(first_idx)
        remap = np.empty(len(order), dtype=np.int64)
        remap[order] = np.arange(len(order))
        V_uniq = raw_v[first_idx[order]]
        I_all = remap[inv_idx]

        if len(V_uniq) <= MAX_VERTS_PER_TEIL:
            return [(V_uniq, I_all.astype(np.uint16))]

        # Auto-Chunking falls ein Teil > 65535 Ecken hat
        T_all = I_all.reshape(-1, 3)
        chunks = []
        s = 0
        while s < len(T_all):
            step = min(len(T_all) - s, 25000)
            while step > 1 and len(np.unique(T_all[s:s + step])) > MAX_VERTS_PER_TEIL - 500:
                step //= 2
            while s + step < len(T_all):
                ns = min(len(T_all) - s, step + 8000)
                if len(np.unique(T_all[s:s + ns])) <= MAX_VERTS_PER_TEIL - 500:
                    step = ns
                else:
                    break
            uverts, inv_sub = np.unique(T_all[s:s + step], return_inverse=True)
            chunks.append((V_uniq[uverts], inv_sub.astype(np.uint16)))
            s += step
        return chunks
    finally:
        eval_obj.to_mesh_clear()


def export_auto(ordner, perf=False, pack_k16=False, lod_note=None, objects=None):
    """Exportiert Blender-Auto zurueck nach auto.json+auto.bin (oder auto_perf.json+auto_perf.bin)."""
    scene = bpy.context.scene
    base_meta = json.loads(scene['omegasim_auto_meta'])

    if objects is None:
        objects = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render]
        objects.sort(key=lambda o: (int(o.get('os_teil_idx', 999999)), o.name))

    depsgraph = bpy.context.evaluated_depsgraph_get()
    extracted = []
    for obj in objects:
        tmeta = json.loads(obj['os_teil_meta']) if 'os_teil_meta' in obj else {
            'name': obj.name, 'rolle': 'anbau', 'gruppe': 'auto', 'tex': ''
        }
        eg = int(obj['os_ecke_group']) if 'os_ecke_group' in obj else None
        chunks = _extract_auto_part(obj, depsgraph)
        extracted.append((tmeta, eg, chunks))

    # Teile, die im Original denselben Vertex-Block teilten (z. B. p992gt3r EXT_Carpaint_Schwarz +
    # EXT_Carpaint_Inst oder v5r BDYCARBODY_s_47 + WIREARWINDOW), wieder in einen gemeinsamen Block
    # packen, solange die Gesamt-Eckenzahl <= 65535 bleibt (erhaelt sw.ecke0 === ka.ecke0 fuer Selftests).
    group_members = {}
    for idx_ex, (tmeta, eg, chunks) in enumerate(extracted):
        if eg is not None and len(chunks) == 1:
            group_members.setdefault(eg, []).append(idx_ex)

    shared_v_block = {}  # eg -> (V_combined, {idx_ex: v_offset})
    for eg, idxs in group_members.items():
        if len(idxs) < 2:
            continue
        total_v = sum(len(extracted[i][2][0][0]) for i in idxs)
        if total_v <= MAX_VERTS_PER_TEIL:
            vs = []
            offs = {}
            cur = 0
            for i in idxs:
                V_i = extracted[i][2][0][0]
                offs[i] = cur
                vs.append(V_i)
                cur += len(V_i)
            shared_v_block[eg] = (np.concatenate(vs, axis=0), offs)

    all_V, all_I, teile = [], [], []
    e0 = 0
    i0 = 0
    written_group_e0 = {}  # eg -> (ecke0, ecken)

    for idx_ex, (tmeta, eg, chunks) in enumerate(extracted):
        if eg in shared_v_block and len(chunks) == 1:
            V_comb, offs = shared_v_block[eg]
            if eg not in written_group_e0:
                written_group_e0[eg] = (e0, int(len(V_comb)))
                all_V.append(V_comb)
                e0 += len(V_comb)
            g_e0, g_ne = written_group_e0[eg]
            _, I_loc = chunks[0]
            I_shifted = (I_loc.astype(np.int32) + offs[idx_ex]).astype(np.uint16)
            entry = dict(tmeta)
            entry.update({
                'ecke0': g_e0,
                'ecken': g_ne,
                'index0': i0,
                'indizes': int(len(I_shifted)),
            })
            teile.append(entry)
            all_I.append(I_shifted)
            i0 += len(I_shifted)
            continue

        for ci, (V, I) in enumerate(chunks):
            assert len(V) <= MAX_VERTS_PER_TEIL, f'{tmeta.get("name")} hat {len(V)} Ecken (> {MAX_VERTS_PER_TEIL})'
            entry = dict(tmeta)
            if ci > 0:
                entry['name'] = f'{tmeta.get("name", "teil")}_{ci}'
            entry.update({
                'ecke0': e0,
                'ecken': int(len(V)),
                'index0': i0,
                'indizes': int(len(I)),
            })
            teile.append(entry)
            all_V.append(V)
            all_I.append(I)
            e0 += len(V)
            i0 += len(I)

    E_out = np.concatenate(all_V, axis=0).astype(np.float32)
    I_out = np.concatenate(all_I, axis=0).astype(np.uint16)

    os.makedirs(ordner, exist_ok=True)
    if perf:
        perf_name = base_meta.get('perf') or 'auto_perf'
        jpath = os.path.join(ordner, f'{perf_name}.json')
        bpath = os.path.join(ordner, f'{perf_name}.bin')
        out_meta = {
            'lod': lod_note or f'Blender Performance-Fassung: {len(I_out)//3} Dreiecke (Weighted Normals + UV-erhaltendes Decimate)',
            'ecken': int(len(E_out)),
            'indizes': int(len(I_out)),
            'indexAb': int(E_out.nbytes),
            'teile': teile,
        }
        if pack_k16:
            out_meta, raw_bytes = bin_kompakt.packen(out_meta, E_out, I_out)
        else:
            raw_bytes = E_out.tobytes() + I_out.tobytes()
        with open(bpath, 'wb') as f:
            f.write(raw_bytes)
        with open(jpath, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(out_meta, f, ensure_ascii=False, indent=1)
        print(f'[auto_io] Perf-Export OK: {jpath} | {len(E_out)} Ecken, {len(I_out)//3} Tris, {len(teile)} Teile, {len(raw_bytes)/1e6:.2f} MB' + (' (k16)' if pack_k16 else ''))
        return out_meta
    else:
        # Alle Metadaten aus base_meta unveraendert erhalten, nur Geometriefelder aktualisieren!
        out_meta = dict(base_meta)
        out_meta['ecken'] = int(len(E_out))
        out_meta['indizes'] = int(len(I_out))
        out_meta['indexAb'] = int(E_out.nbytes)
        out_meta['teile'] = teile
        jpath = os.path.join(ordner, 'auto.json')
        bpath = os.path.join(ordner, 'auto.bin')
        with open(bpath, 'wb') as f:
            f.write(E_out.tobytes())
            f.write(I_out.tobytes())
        with open(jpath, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(out_meta, f, ensure_ascii=False, indent=1)
        print(f'[auto_io] Export OK: {jpath} | {len(E_out)} Ecken, {len(I_out)//3} Tris, {len(teile)} Teile, {os.path.getsize(bpath)/1e6:.2f} MB')
        return out_meta


def _parse_cli():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not argv:
        print(__doc__)
        return 0
    cmd = argv[0]
    perf = '--perf' in argv
    k16 = '--k16' in argv
    pos = [a for a in argv[1:] if not a.startswith('--')]

    if cmd == 'import':
        import_auto(pos[0], perf=perf)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(pos[1]))
    elif cmd == 'export':
        bpy.ops.wm.open_mainfile(filepath=os.path.abspath(pos[0]))
        export_auto(pos[1], perf=perf, pack_k16=k16)
    elif cmd == 'roundtrip':
        import_auto(pos[0], perf=perf)
        export_auto(pos[1], perf=perf, pack_k16=k16)
    else:
        print('Unbekannter Befehl:', cmd)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(_parse_cli())
