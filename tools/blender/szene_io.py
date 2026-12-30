#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Verlustfreier Importer & Exporter fuer OmegaSim-Szenerien (szene.bin + szene.json) <-> Blender.

Unterstuetzt auch Deko-/Baum-Modelle (modell.bin + modell.json / baum.bin + baum.json).

Koordinaten-Konvention (determinante +1, erhaelt Windung und Normalen exakt):
  - OmegaSim App-Welt: (ax, ay, az) mit +X Ost, +Y Oben, +Z Sued; szene.bin speichert Meter/100 (scale=100).
  - Blender-Welt:      (bx, by, bz) = (ax * scale, -az * scale, ay * scale)  [+X Ost, +Y Nord, +Z Oben]
  - Rueckrichtung:     (ax, ay, az) = (bx / scale, bz / scale, -by / scale)
  - UVs:               v_blender = 1.0 - v_app  (App: v=0 oben; Blender: v=0 unten)

CLI-Aufruf:
  blender --background --python tools/blender/szene_io.py -- import <ordner> <ziel.blend> [--basis szene] [--scale 100]
  blender --background --python tools/blender/szene_io.py -- export <quelle.blend> <ordner> [--basis szene] [--scale 100]
  blender --background --python tools/blender/szene_io.py -- roundtrip <quelle_ordner> <ziel_ordner> [--basis szene] [--scale 100]
"""
import json
import os
import sys

import bpy
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.abspath(os.path.join(HERE, '..', '..'))
MAX_VERTS_PER_TEIL = 65535


def _resolve_tex_path(ordner, datei):
    if not datei:
        return None
    if datei.startswith('img/'):
        p = os.path.join(REPO, datei.replace('/', os.sep))
    else:
        p = os.path.join(os.path.abspath(ordner), datei.replace('/', os.sep))
    p = os.path.abspath(p)
    return p if os.path.isfile(p) else None


def _app_to_bl_pos(P, scale):
    out = np.empty_like(P, dtype=np.float32)
    out[:, 0] = P[:, 0] * scale
    out[:, 1] = -P[:, 2] * scale
    out[:, 2] = P[:, 1] * scale
    return out


def _bl_to_app_pos(P, scale):
    inv = 1.0 / float(scale)
    out = np.empty_like(P, dtype=np.float32)
    out[:, 0] = P[:, 0] * inv
    out[:, 1] = P[:, 2] * inv
    out[:, 2] = -P[:, 1] * inv
    return out


def _app_to_bl_nrm(N):
    out = np.empty_like(N, dtype=np.float32)
    out[:, 0] = N[:, 0]
    out[:, 1] = -N[:, 2]
    out[:, 2] = N[:, 1]
    return out


def _bl_to_app_nrm(N):
    out = np.empty_like(N, dtype=np.float32)
    out[:, 0] = N[:, 0]
    out[:, 1] = N[:, 2]
    out[:, 2] = -N[:, 1]
    return out


def _build_material(mat_name, datei, wdh, ordner):
    mat = bpy.data.materials.new(name=mat_name)
    if not mat.node_tree:
        mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get('Principled BSDF')
    if bsdf is None:
        bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    bsdf.inputs['Roughness'].default_value = 0.82
    if 'Specular IOR Level' in bsdf.inputs:
        bsdf.inputs['Specular IOR Level'].default_value = 0.25

    tex_path = _resolve_tex_path(ordner, datei)
    if tex_path:
        img = bpy.data.images.load(tex_path, check_existing=True)
        tex_node = nt.nodes.new('ShaderNodeTexImage')
        tex_node.image = img
        tex_node.extension = 'REPEAT' if wdh else 'EXTEND'
        tex_node.location = (-360, 260)
        nt.links.new(tex_node.outputs['Color'], bsdf.inputs['Base Color'])
        if datei.lower().endswith(('.png', '.webp')):
            nt.links.new(tex_node.outputs['Alpha'], bsdf.inputs['Alpha'])

    mat['os_tex_datei'] = datei
    mat['os_tex_wdh'] = bool(wdh)
    return mat


def import_szene(ordner, basis='szene', scale=100.0, clear=True):
    """Importiert <ordner>/<basis>.json + <basis>.bin verlustfrei in die aktive Blender-Szene."""
    jpath = os.path.join(ordner, f'{basis}.json')
    bpath = os.path.join(ordner, f'{basis}.bin')
    meta = json.load(open(jpath, encoding='utf-8'))
    raw = open(bpath, 'rb').read()
    E = np.frombuffer(raw, dtype=np.float32, count=meta['ecken'] * 8).reshape(-1, 8)
    I = np.frombuffer(raw, dtype=np.uint16, count=meta['indizes'], offset=meta['ecken'] * 32)

    if clear:
        bpy.ops.wm.read_factory_settings(use_empty=True)

    scene = bpy.context.scene
    scene['omegasim_szene_meta'] = json.dumps(meta, ensure_ascii=False)
    scene['omegasim_szene_basis'] = basis
    scene['omegasim_szene_scale'] = float(scale)
    scene['omegasim_szene_dir'] = os.path.abspath(ordner)

    texturen = meta.get('texturen') or [{'datei': f'{basis}.png', 'wdh': False}]
    mats = []
    for ti, td in enumerate(texturen):
        m = _build_material(f'os_tex_{ti:02d}_{os.path.basename(td["datei"])}', td['datei'], td.get('wdh', False), ordner)
        m['os_tex_idx'] = ti
        mats.append(m)

    col_root = bpy.data.collections.new(f'OmegaSim_{basis}')
    scene.collection.children.link(col_root)
    tier_cols = {}

    objs = []
    for idx_t, t in enumerate(meta['teile']):
        stufe = t.get('stufe', '')
        col_key = f'stufe_{stufe}' if stufe else 'stufe_alle'
        if col_key not in tier_cols:
            c = bpy.data.collections.new(col_key)
            col_root.children.link(c)
            tier_cols[col_key] = c

        e0, ne = int(t['ecke0']), int(t['ecken'])
        i0, ni = int(t['index0']), int(t['indizes'])
        V = E[e0:e0 + ne]
        F = I[i0:i0 + ni].reshape(-1, 3)

        # Degenerate Dreiecke (identische Ecken innerhalb eines Dreiecks) nur zaehlen,
        # Blender lehnt sie bei polygons.foreach_set ab oder erzeugt warnungen -> filtern
        valid = (F[:, 0] != F[:, 1]) & (F[:, 1] != F[:, 2]) & (F[:, 0] != F[:, 2])
        Fv = F[valid]
        if len(Fv) == 0:
            continue

        pos_bl = _app_to_bl_pos(V[:, 0:3], scale)
        nrm_bl = _app_to_bl_nrm(V[:, 3:6])
        uvs_bl = np.empty((len(V), 2), dtype=np.float32)
        uvs_bl[:, 0] = V[:, 6]
        uvs_bl[:, 1] = 1.0 - V[:, 7]

        oname = f'{idx_t:03d}_{t.get("name", "teil")}_{stufe or "all"}'
        mesh = bpy.data.meshes.new(oname)
        mesh.vertices.add(len(pos_bl))
        mesh.vertices.foreach_set('co', pos_bl.reshape(-1))

        n_faces = len(Fv)
        mesh.loops.add(n_faces * 3)
        mesh.loops.foreach_set('vertex_index', Fv.reshape(-1).astype(np.int32))

        mesh.polygons.add(n_faces)
        mesh.polygons.foreach_set('loop_start', np.arange(0, n_faces * 3, 3, dtype=np.int32))
        mesh.polygons.foreach_set('loop_total', np.full(n_faces, 3, dtype=np.int32))
        mesh.polygons.foreach_set('use_smooth', np.ones(n_faces, dtype=bool))

        mesh.update(calc_edges=True)

        uv_layer = mesh.uv_layers.new(name='UVMap')
        loop_vidx = Fv.reshape(-1)
        uv_layer.data.foreach_set('uv', uvs_bl[loop_vidx].reshape(-1))

        # Exakte Custom-Split-Normalen setzen
        loop_nrm = nrm_bl[loop_vidx]
        lens = np.linalg.norm(loop_nrm, axis=1, keepdims=True)
        lens = np.where(lens > 1e-8, lens, 1.0)
        loop_nrm = loop_nrm / lens
        try:
            mesh.normals_split_custom_set(loop_nrm.tolist())
        except Exception:
            pass

        ti = int(t.get('tex', 0))
        if 0 <= ti < len(mats):
            mesh.materials.append(mats[ti])

        obj = bpy.data.objects.new(oname, mesh)
        obj['os_teil_idx'] = idx_t
        obj['os_name'] = t.get('name', f'teil_{idx_t}')
        obj['os_stufe'] = stufe
        obj['os_variante'] = int(t.get('variante', idx_t if meta.get('v', 2) == 1 else 0))
        obj['os_tex'] = ti
        if 'radius' in t:
            obj['os_radius'] = float(t['radius'])
        if 'dreh' in t:
            obj['os_dreh'] = json.dumps(t['dreh'], ensure_ascii=False)
        tier_cols[col_key].objects.link(obj)
        objs.append(obj)

    return meta, objs


def _extract_mesh_buffers(obj, scale, depsgraph):
    """Extrahiert aus einem Blender-Mesh-Objekt deduplizierte (V float32 (n,8), I uint16) pro Material-Slot."""
    eval_obj = obj.evaluated_get(depsgraph)
    mesh = eval_obj.to_mesh()
    try:
        mesh.calc_loop_triangles()
        if len(mesh.loop_triangles) == 0:
            return []

        mw = np.array(eval_obj.matrix_world, dtype=np.float64)
        rot = mw[:3, :3]
        # Normalmatrix = (M^-1)^T
        try:
            nrm_mat = np.linalg.inv(rot).T
        except np.linalg.LinAlgError:
            nrm_mat = rot
        det = np.linalg.det(rot)

        n_verts = len(mesh.vertices)
        v_co = np.empty(n_verts * 3, dtype=np.float32)
        mesh.vertices.foreach_get('co', v_co)
        v_co = v_co.reshape(-1, 3)

        # Welt-Positionen
        v_world = (v_co @ rot.T + mw[:3, 3]).astype(np.float32)

        n_loops = len(mesh.loops)
        # Blender 4.1+/5.x: corner_normals liefert die finalen Split-Normalen!
        l_nrm = np.empty(n_loops * 3, dtype=np.float32)
        try:
            mesh.corner_normals.foreach_get('vector', l_nrm)
        except Exception:
            mesh.loops.foreach_get('normal', l_nrm)
        l_nrm = l_nrm.reshape(-1, 3)
        l_nrm = (l_nrm @ nrm_mat.T).astype(np.float32)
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
        tri_mat = np.empty(n_tris, dtype=np.int32)
        mesh.loop_triangles.foreach_get('material_index', tri_mat)

        if det < 0:
            tri_loops = tri_loops[:, [0, 2, 1]]
            tri_verts = tri_verts[:, [0, 2, 1]]

        results = []
        unique_mats = np.unique(tri_mat)
        for mi in unique_mats:
            mask = tri_mat == mi
            tl = tri_loops[mask].reshape(-1)
            tv = tri_verts[mask].reshape(-1)
            P_app = _bl_to_app_pos(v_world[tv], scale)
            N_app = _bl_to_app_nrm(l_nrm[tl])
            U_app = np.empty((len(tl), 2), dtype=np.float32)
            U_app[:, 0] = l_uv[tl, 0]
            U_app[:, 1] = 1.0 - l_uv[tl, 1]

            raw_v = np.concatenate([P_app, N_app, U_app], axis=1).astype(np.float32)
            # Deduplizieren ueber gerundete Schluessel (Position 1e-6, Normale 1e-4, UV 1e-5)
            # fuer kompakte Buffer ohne sichtbare Abweichung
            key_p = np.round(raw_v[:, 0:3] * 1e6).astype(np.int64)
            key_n = np.round(raw_v[:, 3:6] * 1e4).astype(np.int64)
            key_u = np.round(raw_v[:, 6:8] * 1e5).astype(np.int64)
            keys = np.concatenate([key_p, key_n, key_u], axis=1)
            # Strukturierte Ansicht fuer schnelles np.unique
            keys_c = np.ascontiguousarray(keys)
            row_dtype = np.dtype((np.void, keys_c.shape[1] * keys_c.dtype.itemsize))
            _, first_idx, inv_idx = np.unique(keys_c.view(row_dtype).ravel(), return_index=True, return_inverse=True)

            # In stabiler Reihenfolge sortieren
            order = np.argsort(first_idx)
            remap = np.empty(len(order), dtype=np.int64)
            remap[order] = np.arange(len(order))
            V_uniq = raw_v[first_idx[order]]
            I_all = remap[inv_idx]

            mat = eval_obj.data.materials[mi] if mi < len(eval_obj.data.materials) else None
            # Falls > 65535 Vertices: automatisch in Chunks <= 65535 splitten
            if len(V_uniq) <= MAX_VERTS_PER_TEIL:
                results.append((mat, V_uniq, I_all.astype(np.uint16)))
            else:
                T_all = I_all.reshape(-1, 3)
                chunk_start = 0
                while chunk_start < len(T_all):
                    # Binarsuche / gieriges Fuellen bis <= 65000 Vertices
                    step = min(len(T_all) - chunk_start, 20000)
                    while True:
                        subT = T_all[chunk_start:chunk_start + step]
                        uverts = np.unique(subT)
                        if len(uverts) > MAX_VERTS_PER_TEIL - 500 and step > 1:
                            step = max(1, step // 2)
                        else:
                            break
                    # Erweitern falls noch viel Platz
                    while chunk_start + step < len(T_all):
                        next_step = min(len(T_all) - chunk_start, step + 8000)
                        if len(np.unique(T_all[chunk_start:chunk_start + next_step])) <= MAX_VERTS_PER_TEIL - 500:
                            step = next_step
                        else:
                            break
                    subT = T_all[chunk_start:chunk_start + step]
                    uverts, inv_sub = np.unique(subT, return_inverse=True)
                    results.append((mat, V_uniq[uverts], inv_sub.astype(np.uint16)))
                    chunk_start += step
        return results
    finally:
        eval_obj.to_mesh_clear()


def export_szene(ordner, basis='szene', scale=None, objects=None, texturen_override=None):
    """Exportiert die aktive Blender-Szene (oder gegebene Objekte) nach <ordner>/<basis>.json + <basis>.bin."""
    scene = bpy.context.scene
    if scale is None:
        scale = float(scene.get('omegasim_szene_scale', 100.0))

    meta_raw = scene.get('omegasim_szene_meta')
    meta = json.loads(meta_raw) if meta_raw else {'v': 2, 'titel': basis, 'varianten': 1}
    meta = dict(meta)

    if objects is None:
        objects = [o for o in scene.objects if o.type == 'MESH' and not o.hide_render]
        objects.sort(key=lambda o: (int(o.get('os_teil_idx', 999999)), o.name))

    # Textur-Tabelle aufbauen
    if texturen_override is not None:
        texturen = list(texturen_override)
    else:
        texturen = list(meta.get('texturen') or [])
    tex_lookup = {(t['datei'], bool(t.get('wdh', False))): i for i, t in enumerate(texturen)}

    def ensure_tex(mat, fallback_idx=0):
        if mat is not None and 'os_tex_datei' in mat:
            d = str(mat['os_tex_datei'])
            w = bool(mat.get('os_tex_wdh', False))
            k = (d, w)
            if k not in tex_lookup:
                tex_lookup[k] = len(texturen)
                texturen.append({'datei': d, 'wdh': w})
            return tex_lookup[k]
        return fallback_idx

    depsgraph = bpy.context.evaluated_depsgraph_get()
    all_V = []
    all_I = []
    teile = []
    e0 = 0
    i0 = 0
    tris_by_stufe = {}

    for obj in objects:
        chunks = _extract_mesh_buffers(obj, scale, depsgraph)
        base_name = str(obj.get('os_name', obj.name))
        stufe = str(obj.get('os_stufe', ''))
        variante = int(obj.get('os_variante', 0))
        fallback_tex = int(obj.get('os_tex', 0))

        for ci, (mat, V, I) in enumerate(chunks):
            assert len(V) <= MAX_VERTS_PER_TEIL, f'{base_name} hat {len(V)} Ecken (> {MAX_VERTS_PER_TEIL})'
            ti = ensure_tex(mat, fallback_tex)
            teil_entry = {
                'name': base_name if ci == 0 else f'{base_name}_{ci}',
                'variante': variante,
                'tex': ti,
                'ecke0': e0,
                'ecken': int(len(V)),
                'index0': i0,
                'indizes': int(len(I)),
            }
            if stufe:
                teil_entry['stufe'] = stufe
            if 'os_radius' in obj:
                teil_entry['radius'] = float(obj['os_radius'])
            if 'os_dreh' in obj:
                dr = obj['os_dreh']
                teil_entry['dreh'] = json.loads(dr) if isinstance(dr, str) else dict(dr)
            # Format v=1 (lowpoly baum) kompakter halten, falls v==1 und keine stufe
            if meta.get('v') == 1 and not stufe:
                teil_entry.pop('variante', None)
                teil_entry.pop('tex', None)
            teile.append(teil_entry)
            all_V.append(V)
            all_I.append(I)
            e0 += len(V)
            i0 += len(I)
            tris_by_stufe[stufe or 'all'] = tris_by_stufe.get(stufe or 'all', 0) + len(I) // 3

    E_out = np.concatenate(all_V, axis=0).astype(np.float32) if all_V else np.zeros((0, 8), dtype=np.float32)
    I_out = np.concatenate(all_I, axis=0).astype(np.uint16) if all_I else np.zeros((0,), dtype=np.uint16)

    os.makedirs(ordner, exist_ok=True)
    bpath = os.path.join(ordner, f'{basis}.bin')
    jpath = os.path.join(ordner, f'{basis}.json')

    with open(bpath, 'wb') as f:
        f.write(E_out.tobytes())
        f.write(I_out.tobytes())

    if meta.get('v', 2) >= 2:
        meta['texturen'] = texturen
    meta['teile'] = teile
    meta['ecken'] = int(len(E_out))
    meta['indizes'] = int(len(I_out))
    if 'q' in tris_by_stufe or 'p' in tris_by_stufe:
        meta['dreiecke'] = {k: v for k, v in tris_by_stufe.items() if k in ('q', 'p')}

    with open(jpath, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

    print(f'[szene_io] Export OK: {jpath} | {len(E_out)} Ecken, {len(I_out)//3} Tris ({tris_by_stufe}), {len(teile)} Teile, {os.path.getsize(bpath)/1e6:.2f} MB')
    return meta


def _parse_cli():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if not argv:
        print(__doc__)
        return 0
    cmd = argv[0]
    basis = 'szene'
    scale = 100.0
    pos = []
    i = 1
    while i < len(argv):
        if argv[i] == '--basis' and i + 1 < len(argv):
            basis = argv[i + 1]; i += 2
        elif argv[i] == '--scale' and i + 1 < len(argv):
            scale = float(argv[i + 1]); i += 2
        else:
            pos.append(argv[i]); i += 1

    if cmd == 'import':
        import_szene(pos[0], basis=basis, scale=scale)
        bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(pos[1]))
    elif cmd == 'export':
        bpy.ops.wm.open_mainfile(filepath=os.path.abspath(pos[0]))
        export_szene(pos[1], basis=basis, scale=scale)
    elif cmd == 'roundtrip':
        import_szene(pos[0], basis=basis, scale=scale)
        export_szene(pos[1], basis=basis, scale=scale)
    else:
        print('Unbekannter Befehl:', cmd)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(_parse_cli())
