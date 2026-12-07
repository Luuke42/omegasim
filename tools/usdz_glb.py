#!/usr/bin/env python3
"""Ein USDZ-Modell (z. B. Sketchfab-Download "*.usdz") in eine GLB-Datei fuer tools/glb_auto.py umwandeln.

    python tools/usdz_glb.py <datei.usdz> <ziel.glb> [--praefix MUS_] [--ohne Interior_,Cockpit_]

v1.7.90: zuerst fuer den "Mustang GT3-77" von toddeppe (Sketchfab, CC BY 4.0). Braucht das Paket usd-core (pxr), das
die App selbst nicht braucht: am besten in einer eigenen Umgebung (python -m venv usd; usd/Scripts/pip install usd-core
numpy trimesh pillow).

Je Mesh-Knoten ein Material namens <praefix><Knotenname ohne _<Nummer>> (z. B. MUS_Glass_HeadLights, MUS_Tire_LF), damit
glb_auto.py die Rollen nach dem Knotennamen vergeben kann (Sketchfab legt im USDZ nur grobe Materialien an: Body, Glass,
Tire, ...). Die Grundfarb-Textur kommt aus dem gebundenen Material (Datei <Material>_baseColor.* im USDZ).
Einheiten: metersPerUnit der Datei (Sketchfab: cm) -> Meter. +y oben bleibt; Vorderseite und Seiten bleiben wie im Modell.
Mit --ohne fallen Knoten weg, deren Name mit einem der Anfaenge beginnt (Innenraum).
"""
import io, os, re, sys, tempfile, zipfile

import numpy as np
import trimesh
from PIL import Image
from pxr import Usd, UsdGeom, UsdShade


def main():
    a = sys.argv[1:]
    if len(a) < 2:
        raise SystemExit(__doc__)
    quelle, ziel = a[0], a[1]
    praefix = a[a.index('--praefix') + 1] if '--praefix' in a else ''
    ohne = tuple(x for x in (a[a.index('--ohne') + 1].split(',') if '--ohne' in a else []) if x)
    tmp = tempfile.mkdtemp()
    zipfile.ZipFile(quelle).extractall(tmp)
    usd = [f for f in os.listdir(tmp) if f.endswith(('.usdc', '.usda', '.usd'))][0]
    st = Usd.Stage.Open(os.path.join(tmp, usd))
    m_je_e = UsdGeom.GetStageMetersPerUnit(st) or 1.0
    cache = UsdGeom.XformCache()
    bilder = {}

    def textur(matname):
        if matname in bilder:
            return bilder[matname]
        im = None
        for wurzel, _, dateien in os.walk(tmp):
            for f in dateien:
                if f.lower().startswith(matname.lower() + '_basecolor'):
                    im = Image.open(os.path.join(wurzel, f)); im.load()
        bilder[matname] = im
        return im

    szene = trimesh.Scene()
    for prim in st.Traverse():
        if not prim.IsA(UsdGeom.Mesh):
            continue
        # Knotenname: der innerste benannte Knoten im Pfad (Body_Body_2, in den Radgruppen Tire_LF_75), ohne die Nummer
        # am Ende (Body_Body, Tire_LF).
        teile = prim.GetPath().pathString.split('/')
        benannt = [t for t in teile if re.search(r'_\d+$', t) and not t.startswith('Object_')]
        knoten = benannt[-1] if benannt else teile[-1]
        name = re.sub(r'_\d+$', '', knoten)
        if ohne and name.startswith(ohne):
            continue
        m = UsdGeom.Mesh(prim)
        P = np.array(m.GetPointsAttr().Get(), dtype=np.float64)
        fc = np.array(m.GetFaceVertexCountsAttr().Get())
        fi = np.array(m.GetFaceVertexIndicesAttr().Get())
        X = np.array(cache.GetLocalToWorldTransform(prim), dtype=np.float64).T   # USD: Zeilenvektoren
        P = (np.c_[P, np.ones(len(P))] @ X.T)[:, :3] * m_je_e
        links = m.GetOrientationAttr().Get() == UsdGeom.Tokens.leftHanded
        if np.linalg.det(X[:3, :3]) < 0:
            links = not links
        pv = UsdGeom.PrimvarsAPI(prim)
        stv = pv.GetPrimvar('st0') if pv.HasPrimvar('st0') else pv.GetPrimvar('st')
        uvw = np.array(stv.Get(), dtype=np.float64) if stv and stv.Get() is not None else np.zeros((1, 2))
        uvi = stv.GetIndices() if stv else None
        interp = stv.GetInterpolation() if stv else 'constant'
        # Ecken je Flaechenecke (faceVarying) -> Schluessel (Punkt, uv) -> neue Ecke.
        n_ecken = len(fi)
        if interp == 'faceVarying':
            uvk = np.array(uvi) if uvi is not None and len(uvi) else np.arange(n_ecken)
            UV = uvw[uvk]
        elif interp == 'vertex':
            UV = uvw[np.array(uvi)[fi]] if uvi is not None and len(uvi) else uvw[fi]
        else:
            UV = np.zeros((n_ecken, 2))
        schl = np.c_[fi, np.round(UV * 1e5)]
        uniq, inv = np.unique(schl, axis=0, return_inverse=True)
        inv = inv.reshape(-1)
        V = P[uniq[:, 0].astype(int)]
        UVn = np.zeros((len(uniq), 2)); UVn[inv] = UV
        tri = []
        o = 0
        for c in fc:
            for k in range(1, c - 1):
                tri.append((inv[o], inv[o + k + 1], inv[o + k]) if links else (inv[o], inv[o + k], inv[o + k + 1]))
            o += c
        F = np.array(tri, dtype=np.int64)
        mat = UsdShade.MaterialBindingAPI(prim).ComputeBoundMaterial()[0]
        matname = mat.GetPath().name if mat else 'grau'
        im = textur(matname)
        alpha = bool(im is not None and im.mode in ('RGBA', 'LA') and im.getchannel('A').getextrema()[0] < 250)
        pbr = trimesh.visual.material.PBRMaterial(name=praefix + name, baseColorTexture=im,
                                                  baseColorFactor=[255, 255, 255, 255], alphaMode='BLEND' if alpha else 'OPAQUE')
        tm = trimesh.Trimesh(vertices=V, faces=F, process=False,
                             visual=trimesh.visual.TextureVisuals(uv=UVn, material=pbr))
        szene.add_geometry(tm, node_name=praefix + knoten, geom_name=praefix + knoten)
        print(praefix + name, len(V), len(F), matname)
    szene.export(ziel)
    print('ok', ziel)


if __name__ == '__main__':
    main()
