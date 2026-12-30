"""
Close-Up Studio Verification Photo Renderer for Newly Built AAA Wipers (v2.1.34)
Run via Blender 5.3:
  "C:/Program Files/Blender Foundation/Blender 5.3/blender.exe" --background \
    --python tools/render_wischer_fotos.py -- --out <dir> [car1 car2 ...]
"""
import json, math, os, sys
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
REPO = os.path.dirname(HERE)
AUTOS_DIR = os.path.join(REPO, 'img', 'autos')
if HERE not in sys.path:
    sys.path.insert(0, HERE)
import bin_kompakt

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
out_dir = None
cars = []
i = 0
while i < len(argv):
    if argv[i] == '--out' and i + 1 < len(argv):
        out_dir = argv[i + 1]; i += 2
    else:
        cars.append(argv[i]); i += 1

if not out_dir:
    out_dir = os.path.join(REPO, 'scratch_wischer_fotos')
os.makedirs(out_dir, exist_ok=True)


def setup_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.get_devices()
    used_gpu = False
    for bt in ('OPTIX', 'CUDA'):
        try:
            prefs.compute_device_type = bt
            prefs.get_devices()
            devs = [d for d in prefs.devices if d.type == bt]
            if devs:
                for d in prefs.devices:
                    d.use = (d.type == bt)
                scene.cycles.device = 'GPU'
                used_gpu = True
                break
        except Exception:
            pass
    if not used_gpu:
        scene.cycles.device = 'CPU'
    scene.cycles.samples = 28
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 6
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transmission_bounces = 4
    scene.cycles.transparent_max_bounces = 4
    scene.render.resolution_x = 640
    scene.render.resolution_y = 420
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'AgX'
    scene.view_settings.look = 'AgX - Punchy'
    scene.view_settings.exposure = 0.25

    # Studio dark-slate world with subtle cool zenith & warm horizon reflection
    world = bpy.data.worlds.new('Studio')
    scene.world = world
    world.use_nodes = True
    nt = world.node_tree; nt.nodes.clear()
    bg = nt.nodes.new('ShaderNodeBackground')
    bg.inputs['Color'].default_value = (0.09, 0.11, 0.14, 1.0)
    bg.inputs['Strength'].default_value = 0.65
    out = nt.nodes.new('ShaderNodeOutputWorld')
    nt.links.new(bg.outputs['Background'], out.inputs['Surface'])

    # Soft studio ground plane
    bpy.ops.mesh.primitive_plane_add(size=18, location=(0, 0, -0.002))
    gnd = bpy.context.active_object
    gmat = bpy.data.materials.new('Ground')
    gmat.use_nodes = True
    bsdf = gmat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.04, 0.045, 0.055, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.38
    gnd.data.materials.append(gmat)

    # 3 crisp studio softbox area lights (overhead key catches wiper bevels & glass reflections!)
    def add_area(name, loc, target, energy, sx, sy, col=(1, 1, 1)):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy; ld.shape = 'RECTANGLE'; ld.size = sx; ld.size_y = sy; ld.color = col
        lo = bpy.data.objects.new(name, ld)
        scene.collection.objects.link(lo)
        lo.location = Vector(loc)
        d = Vector(target) - lo.location
        lo.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()

    # Coordinates in Blender (Z-up): car_x -> -bl_x? We map OmegaSim (x,y,z) -> Blender (x, -z, y) so front (+Z) is -Y!
    add_area('KeyTop',   ( 1.2, -3.2, 3.4), (0, -0.6, 1.0), 340, 2.8, 1.6, (1.00, 0.98, 0.96))
    add_area('FillLeft', (-3.2, -2.5, 2.0), (0, -0.6, 0.9), 180, 2.4, 1.4, (0.86, 0.93, 1.00))
    add_area('RimBack',  ( 0.0,  2.8, 2.6), (0, -0.5, 1.0), 160, 3.6, 1.0, (0.95, 0.97, 1.00))

    cam_data = bpy.data.cameras.new('Cam')
    cam_data.lens = 62
    cam_obj = bpy.data.objects.new('Cam', cam_data)
    scene.collection.objects.link(cam_obj)
    scene.camera = cam_obj
    return scene, cam_obj


def make_mat(car_dir, tex_name, part_name):
    m = bpy.data.materials.new(part_name[:40])
    m.use_nodes = True
    nt = m.node_tree
    bsdf = nt.nodes['Principled BSDF']
    p_low = part_name.lower()
    is_glass = any(k in p_low for k in ('glas', 'glass', 'scheib', 'window', 'windscreen')) and not any(k in p_low for k in ('scheinwerfer', 'headlight', 'ruecklicht', 'rearlight', 'frame', 'border'))
    is_wiper = ('wiper' in p_low or 'wischer' in p_low)
    is_chrome_wiper = ('chrome_wischer' in p_low)

    tp = os.path.join(car_dir, tex_name) if tex_name else ''
    if tp and os.path.isfile(tp):
        img = bpy.data.images.load(tp, check_existing=True)
        tex = nt.nodes.new('ShaderNodeTexImage')
        tex.image = img
        nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])

    if is_glass:
        bsdf.inputs['Base Color'].default_value = (0.14, 0.19, 0.24, 1.0)
        bsdf.inputs['Roughness'].default_value = 0.04
        bsdf.inputs['IOR'].default_value = 1.50
        bsdf.inputs['Alpha'].default_value = 0.42
    elif is_chrome_wiper:
        bsdf.inputs['Metallic'].default_value = 0.92
        bsdf.inputs['Roughness'].default_value = 0.22
    elif is_wiper:
        bsdf.inputs['Metallic'].default_value = 0.22
        bsdf.inputs['Roughness'].default_value = 0.34
    else:
        bsdf.inputs['Roughness'].default_value = 0.22
        if 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = 0.75
            bsdf.inputs['Coat Roughness'].default_value = 0.06
    return m


def load_car_into_blender(cid, scene):
    car_dir = os.path.join(AUTOS_DIR, cid)
    meta, verts, idx_all = bin_kompakt.lesen(os.path.join(car_dir, 'auto.json'), os.path.join(car_dir, 'auto.bin'))
    idx_all = idx_all.astype(np.int64)
    # Apply default livery texture if present!
    liv = meta.get('livree') or {}
    paint_orig = liv.get('paint')
    paint_swap = liv['list'][0].get('tex') if liv.get('list') else None

    objs = []
    mat_cache = {}
    for t in meta.get('teile', []):
        name = t.get('name', 'part')
        e0, i0, ni = t['ecke0'], t['index0'], t['indizes']
        if ni < 3: continue
        tex = t.get('tex')
        if paint_orig and paint_swap and tex == paint_orig:
            tex = paint_swap
        loc_i = idx_all[i0:i0+ni]
        v_max = int(loc_i.max()) + 1
        V = verts[e0:e0+v_max]
        # Map OmegaSim (+X left, +Y up, +Z front) -> Blender (+X, -Z, +Y) -> right-handed!
        # Wait: det([[1,0,0],[0,0,-1],[0,1,0]]) = +1! So triangle winding is preserved!
        co = np.column_stack([V[:, 0], -V[:, 2], V[:, 1]])
        tris = loc_i.reshape(-1, 3)

        mesh = bpy.data.meshes.new(name[:40])
        mesh.from_pydata(co.tolist(), [], tris.tolist())
        # UVs
        uv_layer = mesh.uv_layers.new(name='UVMap')
        u_arr = V[:, 6]; v_arr = 1.0 - V[:, 7]
        loop_vi = np.empty(len(mesh.loops), dtype=np.int64)
        mesh.loops.foreach_get('vertex_index', loop_vi)
        uv_flat = np.empty(len(loop_vi) * 2, dtype=np.float32)
        uv_flat[0::2] = u_arr[loop_vi]
        uv_flat[1::2] = v_arr[loop_vi]
        uv_layer.data.foreach_set('uv', uv_flat)
        mesh.polygons.foreach_set('use_smooth', [True] * len(mesh.polygons))
        mesh.update()

        mkey = (tex, 'glass' if any(k in name.lower() for k in ('glas','glass','scheib','window','windscreen')) and not any(k in name.lower() for k in ('scheinwerfer','headlight','ruecklicht','frame','border')) else ('cwiper' if 'chrome_wischer' in name.lower() else ('wiper' if ('wiper' in name.lower() or 'wischer' in name.lower()) else 'body')))
        if mkey not in mat_cache:
            mat_cache[mkey] = make_mat(car_dir, tex, name)
        mesh.materials.append(mat_cache[mkey])

        obj = bpy.data.objects.new(name[:40], mesh)
        scene.collection.objects.link(obj)
        objs.append(obj)

    return meta, objs


def clear_car_objs(objs):
    for o in objs:
        m = o.data
        bpy.data.objects.remove(o, do_unlink=True)
        if m and m.users == 0:
            bpy.data.meshes.remove(m)
    for m in list(bpy.data.materials):
        if m.name != 'Ground' and m.users == 0:
            bpy.data.materials.remove(m)
    for im in list(bpy.data.images):
        if im.users == 0:
            bpy.data.images.remove(im)


def aim_camera_at_windshield(cam_obj, meta):
    w = meta.get('wischer') or {}
    # Find center of wiper(s) in OmegaSim coords, then convert to Blender (x, -z, y)
    pts = []
    units = w.get('paare') if isinstance(w.get('paare'), list) else ([w] if 'pivot' in w else [])
    for u in units:
        for k in ('pivot', 'gelenk', 'unten', 'oben'):
            if k in u: pts.append(u[k])
    if pts:
        arr = np.array(pts)
        cx = 0.0
        cy = float(arr[:, 1].mean()) + 0.06
        cz = float(arr[:, 2].mean())
    else:
        cx, cy, cz = 0.0, 1.0, 0.55

    # Target in Blender coords (x, -z, y)
    tgt = Vector((cx, -cz, cy))
    # Front-3/4 slightly elevated windshield close-up!
    cam_pos = Vector((cx + 0.98, -cz - 1.55, cy + 0.56))
    cam_obj.location = cam_pos
    d = tgt - cam_pos
    cam_obj.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()


def main():
    scene, cam_obj = setup_scene()
    rendered = []
    for cid in cars:
        meta, objs = load_car_into_blender(cid, scene)
        aim_camera_at_windshield(cam_obj, meta)
        fp = os.path.join(out_dir, f'wischer_{cid}.png')
        scene.render.filepath = fp
        bpy.ops.render.render(write_still=True)
        rendered.append((cid, meta.get('name', cid), meta.get('wischer', {}).get('art', '?'), fp))
        clear_car_objs(objs)
        print(f'[RENDER] {cid} -> {fp}')

    # Assemble clean high-res contact sheets (max 16 per sheet -> 4x4 grid, 480x315 per tile = 1920x1260!)
    TW, TH = 480, 315
    for si in range(0, len(rendered), 16):
        chunk = rendered[si:si+16]
        cols = 4
        rows = (len(chunk) + cols - 1) // cols
        sheet = Image.new('RGB', (TW * cols, TH * rows), (14, 17, 22))
        dr = ImageDraw.Draw(sheet)
        for idx, (cid, cname, art, fp) in enumerate(chunk):
            im = Image.open(fp).convert('RGB').resize((TW, TH), Image.LANCZOS)
            x0 = (idx % cols) * TW; y0 = (idx // cols) * TH
            sheet.paste(im, (x0, y0))
            dr.rectangle([x0, y0, x0 + TW, y0 + 24], fill=(10, 14, 20))
            dr.text((x0 + 8, y0 + 5), f'{cname} ({cid}) [{art}]', fill=(235, 244, 255))
        sp = os.path.join(out_dir, f'wischer_neu_sheet_{si//16 + 1}.png')
        sheet.save(sp)
        print(f'[SHEET] {sp}')


if __name__ == '__main__':
    main()
