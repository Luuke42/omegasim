import json, numpy as np, re, sys
R = sys.argv[1] if len(sys.argv) > 1 else '.'
CT = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class G:
    def __init__(s, root):
        s.root = root
        s.d = json.load(open(root + '/scene.gltf'))
        s.bin = np.fromfile(root + '/scene.bin', np.uint8)

    def acc(s, i):
        a = s.d['accessors'][i]
        bv = s.d['bufferViews'][a['bufferView']]
        dt = np.dtype(CT[a['componentType']])
        n = NC[a['type']]
        off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        st = bv.get('byteStride', dt.itemsize * n)
        if st == dt.itemsize * n:
            r = np.frombuffer(s.bin[off:off + a['count'] * st].tobytes(), dt).reshape(a['count'], n)
        else:
            raw = s.bin[off:off + a['count'] * st].reshape(a['count'], st)
            r = np.frombuffer(raw[:, :dt.itemsize * n].tobytes(), dt).reshape(a['count'], n)
        return r

    def local(s, nd):
        if 'matrix' in nd:
            return np.array(nd['matrix'], float).reshape(4, 4).T
        M = np.eye(4)
        T = np.eye(4); S = np.eye(4); Rm = np.eye(4)
        if 'translation' in nd: T[:3, 3] = nd['translation']
        if 'scale' in nd: S[0, 0], S[1, 1], S[2, 2] = nd['scale']
        if 'rotation' in nd:
            x, y, z, w = nd['rotation']
            Rm[:3, :3] = [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                          [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                          [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]
        return T @ Rm @ S

    def prims(s, normals=False):
        """yield (nodename, toplevel-path, material, V world (n,3), F (m,3), uv)"""
        d = s.d
        out = []
        stack = [(r, np.eye(4), []) for r in d['scenes'][0]['nodes']]
        while stack:
            n, P, path = stack.pop()
            nd = d['nodes'][n]
            M = P @ s.local(nd)
            nm = nd.get('name', '')
            if 'mesh' in nd:
                for p in d['meshes'][nd['mesh']]['primitives']:
                    V = s.acc(p['attributes']['POSITION']).astype(float)
                    V = (np.c_[V, np.ones(len(V))] @ M.T)[:, :3]
                    F = s.acc(p['indices']).reshape(-1, 3).astype(np.int64) if 'indices' in p else np.arange(len(V)).reshape(-1, 3)
                    uv = s.acc(p['attributes']['TEXCOORD_0']).astype(np.float32) if 'TEXCOORD_0' in p['attributes'] else None
                    if normals:
                        if 'NORMAL' in p['attributes']:
                            N = s.acc(p['attributes']['NORMAL']).astype(float)
                            N = N @ np.linalg.inv(M[:3, :3]).T
                            N /= np.linalg.norm(N, axis=1)[:, None] + 1e-12
                        else:
                            N = None
                        out.append((nm, path + [nm], p.get('material'), V, F, uv, N))
                    else:
                        out.append((nm, path + [nm], p.get('material'), V, F, uv))
            for c in nd.get('children', []):
                stack.append((c, M, path + [nm]))
        return out
