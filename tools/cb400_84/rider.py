#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""AAA Rigged Sketchfab Motorcycle Rider Posing & 9-Part Partitioning (`rider_assetgames.glb`).

Imports CC-BY 4.0 Sketchfab "race driver" (83-bone humanoid armature `Object_4`), cleans junk
meshes (`Icosphere`, `Wolf3D_Eye`, `Wolf3D_Teeth`, hidden face verts behind helmet visor),
preserves the glTF upright orientation via a clean parent pivot (`RiderRoot`), poses ALL 83
bones analytically via world-space 2-bone IK directly onto any motorcycle's exact measured
seat pocket, footpegs, and handlebar grips, remaps UVs cleanly into a 2048x2048 rider atlas,
and partitions by dominant bone weight into the EXACT 9 live-animated parts expected by
`src/60d6-motorrad.js` (including 2-bone steering arm IK!):
  - Rider_Pelvis
  - Rider_Torso       (jacket torso + shoulders + lower neck collar)
  - Rider_Head        (helmet + dark smoked visor + upper balaclava)
  - Rider_Leg_L       (left thigh + armored knee + shin + racing boot)
  - Rider_Leg_R       (right thigh + armored knee + shin + racing boot)
  - Rider_UpperArm_L  (left upper arm sleeve)
  - Rider_Forearm_L   (left forearm + gloved hand + curled fingers)
  - Rider_UpperArm_R  (right upper arm sleeve)
  - Rider_Forearm_R   (right forearm + gloved hand + curled fingers)
"""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

from . import spec
from .textures import RIDER_UV_TILES

TEX_RIDER = spec.TEX_FILES["rider"]

# Delete unseen / junk Sketchfab meshes
DROP_RIDER_MATS = {"0", "Wolf3D_Eye", "Wolf3D_Teeth"}


RIDER_PART_NAMES = (
    "Rider_Pelvis",
    "Rider_Torso",
    "Rider_Head",
    "Rider_Leg_L",
    "Rider_Leg_R",
    "Rider_UpperArm_L",
    "Rider_Forearm_L",
    "Rider_UpperArm_R",
    "Rider_Forearm_R",
)


def _bone_to_part(bname):
    if bname.startswith("LeftUpLeg") or bname.startswith("LeftLeg") or bname.startswith("LeftFoot") or bname.startswith("LeftToe"):
        return "Rider_Leg_L"
    if bname.startswith("RightUpLeg") or bname.startswith("RightLeg") or bname.startswith("RightFoot") or bname.startswith("RightToe"):
        return "Rider_Leg_R"
    if bname.startswith("LeftArm"):
        return "Rider_UpperArm_L"
    if bname.startswith("LeftForeArm") or bname.startswith("LeftHand"):
        return "Rider_Forearm_L"
    if bname.startswith("RightArm"):
        return "Rider_UpperArm_R"
    if bname.startswith("RightForeArm") or bname.startswith("RightHand"):
        return "Rider_Forearm_R"
    if bname.startswith("Head") or bname.startswith("Neck") or bname.startswith("LeftEye") or bname.startswith("RightEye"):
        return "Rider_Head"
    if bname in ("Hips_01", "_rootJoint"):
        return "Rider_Pelvis"
    return "Rider_Torso"


def _set_bone_world_rot(arm, pb_name, rot_w_3x3):
    """Apply an incremental world-space 3x3 rotation to pose bone `pb_name` around its current world head."""
    pb = arm.pose.bones.get(pb_name)
    if pb is None:
        return
    mw = arm.matrix_world
    m_cur = mw @ pb.matrix
    loc, rot_q, sc = m_cur.decompose()
    new_r = (rot_w_3x3 @ rot_q.to_matrix()).to_4x4()
    m_new = Matrix.Translation(loc) @ new_r @ Matrix.Diagonal((sc.x, sc.y, sc.z, 1.0))
    pb.matrix = mw.inverted() @ m_new
    bpy.context.view_layer.update()


def _aim_bone_world(arm, pb_name, target_dir_w, pole_dir_w=None, ref_axis="Z"):
    """Rotate pose bone `pb_name` in world space so its +Y axis (head->tail) aligns EXACTLY with `target_dir_w`,
    with optional twist alignment of its local `ref_axis` ('X' or 'Z') toward `pole_dir_w`!"""
    pb = arm.pose.bones.get(pb_name)
    if pb is None:
        return
    mw = arm.matrix_world
    cur_y = (mw @ pb.tail - mw @ pb.head).normalized()
    tgt_y = target_dir_w.normalized()
    if cur_y.length < 1e-6 or tgt_y.length < 1e-6:
        return
    q_aim = cur_y.rotation_difference(tgt_y)
    _set_bone_world_rot(arm, pb_name, q_aim.to_matrix())

    if pole_dir_w is not None:
        m_cur2 = mw @ pb.matrix
        _, rot_q2, _ = m_cur2.decompose()
        r3 = rot_q2.to_matrix()
        ax_idx = 0 if ref_axis == "X" else 2
        cur_ref = Vector((r3[0][ax_idx], r3[1][ax_idx], r3[2][ax_idx])).normalized()
        p_cur = cur_ref - tgt_y * cur_ref.dot(tgt_y)
        p_des = pole_dir_w - tgt_y * pole_dir_w.dot(tgt_y)
        if p_cur.length > 1e-4 and p_des.length > 1e-4:
            p_cur.normalize()
            p_des.normalize()
            cos_a = spec.clamp(p_cur.dot(p_des), -1.0, 1.0)
            sin_a = tgt_y.dot(p_cur.cross(p_des))
            ang = math.atan2(sin_a, cos_a)
            _set_bone_world_rot(arm, pb_name, Matrix.Rotation(ang, 3, tgt_y))


def _solve_2bone_ik(arm, upper_name, lower_name, target_w, pole_dir_w, ref_axis="Z"):
    """Exact analytical 2-bone world-space IK solver (law of cosines) for limbs!"""
    pb1 = arm.pose.bones[upper_name]
    pb2 = arm.pose.bones[lower_name]
    mw = arm.matrix_world

    p_root = mw @ pb1.head
    p_mid_cur = mw @ pb2.head
    p_end_cur = mw @ pb2.tail
    l1 = (p_mid_cur - p_root).length
    l2 = (p_end_cur - p_mid_cur).length

    to_t = target_w - p_root
    d = to_t.length
    max_d = (l1 + l2) * 0.985
    min_d = abs(l1 - l2) + 0.02
    d_cl = spec.clamp(d, min_d, max_d)
    u_dir = to_t.normalized()

    p_perp = pole_dir_w - u_dir * pole_dir_w.dot(u_dir)
    if p_perp.length < 1e-5:
        p_perp = Vector((0.0, 1.0, 0.0)) - u_dir * u_dir.y
    p_perp.normalize()

    x = (l1 * l1 + d_cl * d_cl - l2 * l2) / (2.0 * d_cl)
    y = math.sqrt(max(0.0, l1 * l1 - x * x))
    p_mid_des = p_root + u_dir * x + p_perp * y

    _aim_bone_world(arm, upper_name, p_mid_des - p_root, pole_dir_w=p_perp, ref_axis=ref_axis)
    p_mid_act = mw @ pb2.head
    _aim_bone_world(arm, lower_name, target_w - p_mid_act, pole_dir_w=p_perp, ref_axis=ref_axis)
    return mw @ pb2.tail


def _pose_rider_custom(arm, root_obj, pose_cfg=None):
    """Pose the 83-bone Sketchfab rider armature cleanly onto ANY motorcycle's seat, footpegs & grips!"""
    cfg = pose_cfg or {}
    rider_scale = float(cfg.get("rider_scale", 0.955))
    hips_os = cfg.get("hips_pos", (0.0, 0.892, -0.268))
    footpeg_l = cfg.get("footpeg_l", spec.FOOTPEG_L)
    footpeg_r = cfg.get("footpeg_r", spec.FOOTPEG_R)
    grip_l = cfg.get("grip_l", spec.GRIP_L)
    grip_r = cfg.get("grip_r", spec.GRIP_R)
    spine_degs = cfg.get("spine_degs", (-10.0, -10.0, -9.0, -7.0))
    neck_degs = cfg.get("neck_degs", (17.0, 17.0))
    ankle_off = cfg.get("ankle_off", (0.010, 0.092, -0.068))
    wrist_off = cfg.get("wrist_off", (-0.008, 0.014, -0.048))
    elbow_pole_cfg = cfg.get("elbow_pole", (0.68, -0.18, -0.71))
    grip_sweep = float(cfg.get("grip_sweep", 0.24))

    # 1. Create a clean wrapper Empty (`RiderRoot`) so we NEVER overwrite Sketchfab_model's glTF +90° X upright rot!
    rider_root = bpy.data.objects.new("RiderRoot", None)
    bpy.context.scene.collection.objects.link(rider_root)
    root_obj.parent = rider_root
    bpy.context.view_layer.update()

    # Rotate 180 deg around Blender Z (so rider faces +Y Front, Left = -X, Up = +Z!) and scale!
    rider_root.rotation_mode = "XYZ"
    rider_root.rotation_euler = (0.0, 0.0, math.pi)
    rider_root.scale = (rider_scale, rider_scale, rider_scale)
    rider_root.location = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()

    mw = arm.matrix_world
    hips_0 = mw @ arm.pose.bones["Hips_01"].head
    head_0 = mw @ arm.pose.bones["Head_06"].head
    larm_0 = mw @ arm.pose.bones["LeftArm_011"].head
    print(f"  Rider upright check: Hips={[round(x,3) for x in hips_0]}, Head={[round(x,3) for x in head_0]}, LeftArm={[round(x,3) for x in larm_0]}")
    assert head_0.z > hips_0.z + 0.45, f"Rider is NOT upright! Head.z={head_0.z:.3f} vs Hips.z={hips_0.z:.3f}"
    assert larm_0.x < -0.05, f"Rider LeftArm should be at -X in Blender to_bl(), got {larm_0.x:.3f}"

    # 2. Place pelvis firmly INTO the rider seat pocket
    hips_tgt = spec.to_bl(hips_os)
    rider_root.location += (hips_tgt - hips_0)
    bpy.context.view_layer.update()

    # 3. Forward crouch along spine + counter-pitch Neck & Head UP to look straight down the road!
    for bname, deg in zip(("Hips_01", "Spine_02", "Spine1_03", "Spine2_04"), spine_degs):
        _set_bone_world_rot(arm, bname, Matrix.Rotation(math.radians(float(deg)), 3, "X"))
    for bname, deg in zip(("Neck_05", "Head_06"), neck_degs):
        _set_bone_world_rot(arm, bname, Matrix.Rotation(math.radians(float(deg)), 3, "X"))

    head_p = arm.matrix_world @ arm.pose.bones["Head_06"].head
    print(f"  Rider crouched Head_06 world={[round(x,3) for x in head_p]}")
    assert head_p.z > 1.02, f"Rider head crouched too low: z={head_p.z:.3f}"

    # 4. Athletic shoulder roll (slightly forward & slightly down)
    _set_bone_world_rot(arm, "LeftShoulder_010", Matrix.Rotation(math.radians(-14.0), 3, "Z") @ Matrix.Rotation(math.radians( 6.0), 3, "Y"))
    _set_bone_world_rot(arm, "RightShoulder_00", Matrix.Rotation(math.radians(+14.0), 3, "Z") @ Matrix.Rotation(math.radians(-6.0), 3, "Y"))

    # 5. Exact 2-Bone IK for BOTH LEGS -> boots resting squarely on FOOTPEG_L & FOOTPEG_R!
    for side, up_n, lo_n, ft_n, toe_n, peg_os in (
        ( 1.0, "LeftUpLeg_057",  "LeftLeg_058",  "LeftFoot_059",  "LeftToeBase_060",  footpeg_l),
        (-1.0, "RightUpLeg_062", "RightLeg_063", "RightFoot_064", "RightToeBase_065", footpeg_r),
    ):
        ankle_tgt = spec.to_bl((peg_os[0] + side * ankle_off[0], peg_os[1] + ankle_off[1], peg_os[2] + ankle_off[2]))
        knee_pole = Vector((-side * 0.42, 0.89, 0.16)).normalized()
        end_pos = _solve_2bone_ik(arm, up_n, lo_n, ankle_tgt, knee_pole, ref_axis="Z")

        foot_dir = Vector((-side * 0.08, 0.95, -0.28)).normalized()
        _aim_bone_world(arm, ft_n, foot_dir, pole_dir_w=Vector((0.0, 0.28, 0.95)), ref_axis="Z")
        toe_dir = Vector((-side * 0.08, 0.99, -0.05)).normalized()
        _aim_bone_world(arm, toe_n, toe_dir, pole_dir_w=Vector((0.0, 0.0, 1.0)), ref_axis="Z")

        knee_pos = arm.matrix_world @ arm.pose.bones[lo_n].head
        err_mm = (end_pos - ankle_tgt).length * 1000.0
        print(f"  IK {lo_n:15s}: knee={[round(x,3) for x in knee_pos]}, ankle={[round(x,3) for x in end_pos]} (err={err_mm:.1f}mm)")

    # 6. Exact 2-Bone IK for BOTH ARMS -> gloved hands tightly gripping GRIP_L & GRIP_R!
    for side, arm_n, fore_n, hand_n, grip_os, pfx in (
        ( 1.0, "LeftArm_011",  "LeftForeArm_012",  "LeftHand_013",  grip_l, "LeftHand"),
        (-1.0, "RightArm_034", "RightForeArm_035", "RightHand_036", grip_r, "RightHand"),
    ):
        wrist_tgt = spec.to_bl((grip_os[0] + side * wrist_off[0], grip_os[1] + wrist_off[1], grip_os[2] + wrist_off[2]))
        elbow_pole = Vector((-side * elbow_pole_cfg[0], elbow_pole_cfg[1], elbow_pole_cfg[2])).normalized()
        end_pos = _solve_2bone_ik(arm, arm_n, fore_n, wrist_tgt, elbow_pole, ref_axis="X")

        grip_bl = spec.to_bl(grip_os)
        hand_dir = (grip_bl - end_pos + Vector((0.0, 0.015, -0.010))).normalized()
        _aim_bone_world(arm, hand_n, hand_dir, pole_dir_w=Vector((0.0, 0.05, 1.0)).normalized(), ref_axis="Z")

        grip_bar_axis = Vector((1.0, -side * grip_sweep, 0.0)).normalized()
        for f_name, angs in (
            ("Index",  (62.0, 76.0, 56.0)),
            ("Middle", (66.0, 80.0, 58.0)),
            ("Ring",   (68.0, 82.0, 60.0)),
            ("Pinky",  (66.0, 78.0, 56.0)),
        ):
            for seg_i, deg in enumerate(angs, start=1):
                matches = [b.name for b in arm.pose.bones if b.name.startswith(f"{pfx}{f_name}{seg_i}_")]
                if matches:
                    _set_bone_world_rot(arm, matches[0], Matrix.Rotation(math.radians(-deg), 3, grip_bar_axis))
        for seg_i, rx_deg, ry_deg in ((1, -48.0, side * 38.0), (2, -52.0, side * 26.0), (3, -38.0, 0.0)):
            matches = [b.name for b in arm.pose.bones if b.name.startswith(f"{pfx}Thumb{seg_i}_")]
            if matches:
                _set_bone_world_rot(
                    arm, matches[0],
                    Matrix.Rotation(math.radians(rx_deg), 3, grip_bar_axis)
                    @ Matrix.Rotation(math.radians(ry_deg), 3, Vector((0.0, 1.0, 0.0))),
                )

        elbow_pos = arm.matrix_world @ arm.pose.bones[fore_n].head
        err_mm = (end_pos - wrist_tgt).length * 1000.0
        print(f"  IK {fore_n:15s}: elbow={[round(x,3) for x in elbow_pos]}, wrist={[round(x,3) for x in end_pos]} (err={err_mm:.1f}mm)")

    bpy.context.view_layer.update()

    # 7. Measure EXACT world-space posed joint pivots (OmegaSim meters!) for src/60d6-motorrad.js!
    def _pb_os(bname):
        p_bl = arm.matrix_world @ arm.pose.bones[bname].head
        return tuple(round(x, 4) for x in spec.from_bl(p_bl))

    eye_l = arm.matrix_world @ arm.pose.bones["LeftEye_08"].head
    eye_r = arm.matrix_world @ arm.pose.bones["RightEye_09"].head
    eye_mid_os = spec.from_bl(0.5 * (eye_l + eye_r))
    vr_eye_os = (0.0, round(eye_mid_os[1] - 0.015, 4), round(eye_mid_os[2] + 0.025, 4))

    pivots = {
        "pelvisPivot": _pb_os("Hips_01"),
        "torsoPivot":  _pb_os("Spine_02"),
        "neckPivot":   _pb_os("Neck_05"),
        "hipL":        _pb_os("LeftUpLeg_057"),
        "hipR":        _pb_os("RightUpLeg_062"),
        "shoulderL":   _pb_os("LeftArm_011"),
        "elbowL":      _pb_os("LeftForeArm_012"),
        "wristL":      _pb_os("LeftHand_013"),
        "shoulderR":   _pb_os("RightArm_034"),
        "elbowR":      _pb_os("RightForeArm_035"),
        "wristR":      _pb_os("RightHand_036"),
        "vr_eye":      vr_eye_os,
    }
    print(f"  Measured posed rider pivots (OmegaSim m): {pivots}")
    return pivots, rider_root


def _add_joint_cap(bm, uv_l, center_os, radius, uv_rect):
    """Add a subtle dark inner joint sphere at shoulder/elbow so rigid 2-bone IK never exposes a gap."""
    c_bl = spec.to_bl(center_os)
    res = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=radius, matrix=Matrix.Translation(c_bl))
    u0, v0, u1, v1 = uv_rect
    uc, vc = 0.5 * (u0 + u1), 0.5 * (v0 + v1)
    vset = set(res["verts"])
    for f in bm.faces:
        if all(v in vset for v in f.verts):
            for lp in f.loops:
                lp[uv_l].uv = (uc, vc)


def build_rider_custom(mats, tex_rider=None, pose_cfg=None, uv_tiles=None):
    """Import, pose & partition the rigged 83-bone Sketchfab rider into 9 live-animated OmegaSim meshes!
    Returns (rider_objs, measured_pivots).
    """
    tex_name = tex_rider or TEX_RIDER
    tiles = uv_tiles or RIDER_UV_TILES
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=spec.RIDER_GLB)
    bpy.context.view_layer.update()
    imported = [o for o in bpy.data.objects if o not in existing]

    arm = None
    root_obj = None
    mesh_objs = []
    for o in imported:
        if o.type == "ARMATURE":
            arm = o
        elif o.parent is None and o.type == "EMPTY":
            root_obj = o
        elif o.type == "MESH":
            mname = o.data.materials[0].name if o.data.materials and o.data.materials[0] else "0"
            if o.name == "Icosphere" or mname in DROP_RIDER_MATS:
                continue
            mesh_objs.append((o, mname))

    if arm is None or root_obj is None:
        raise RuntimeError("Could not locate Armature/Root in rider_assetgames.glb!")

    pivots, rider_root = _pose_rider_custom(arm, root_obj, pose_cfg=pose_cfg)

    part_names = RIDER_PART_NAMES
    bms = {p: bmesh.new() for p in part_names}
    uvs = {p: bms[p].loops.layers.uv.new("UVMap") for p in part_names}

    deps = bpy.context.evaluated_depsgraph_get()

    head_obj = next((o for o, m in mesh_objs if m == "Wolf3D_Headwear"), None)
    helmet_z_min = 1.35
    if head_obj is not None:
        ev_h = head_obj.evaluated_get(deps)
        me_h = ev_h.to_mesh()
        hz = [(head_obj.matrix_world @ v.co).z for v in me_h.vertices]
        helmet_z_min = min(hz)
        ev_h.to_mesh_clear()

    for obj, mname in mesh_objs:
        ev = obj.evaluated_get(deps)
        me = ev.to_mesh()
        mw = obj.matrix_world
        uv_l = me.uv_layers.active.data if me.uv_layers.active else None
        vg_names = [vg.name for vg in obj.vertex_groups]

        v_part = []
        v_world = []
        for v in me.vertices:
            pw = mw @ v.co
            v_world.append(pw)
            if mname == "Wolf3D_Headwear":
                v_part.append("Rider_Head")
            elif mname == "Wolf3D_Outfit_Footwear":
                v_part.append("Rider_Leg_L" if pw.x < 0.0 else "Rider_Leg_R")
            elif mname == "Wolf3D_Skin":
                v_part.append("Rider_Head" if pw.z >= helmet_z_min - 0.015 else "Rider_Torso")
            elif mname in ("Wolf3D_Body", "Wolf3D_Outfit_Top"):
                # Partition upper body, sleeves & gloved hands cleanly by armature bone weights!
                w_sums = {
                    "Rider_Torso": 0.0,
                    "Rider_UpperArm_L": 0.0, "Rider_Forearm_L": 0.0,
                    "Rider_UpperArm_R": 0.0, "Rider_Forearm_R": 0.0,
                    "Rider_Head": 0.0,
                }
                for g in v.groups:
                    if g.group < len(vg_names):
                        pt = _bone_to_part(vg_names[g.group])
                        if pt == "Rider_Pelvis":
                            pt = "Rider_Torso"
                        if pt in w_sums:
                            w_sums[pt] += g.weight
                best_p = max(w_sums, key=w_sums.get)
                if w_sums[best_p] <= 1e-4 or best_p == "Rider_Head":
                    best_p = "Rider_Torso"
                v_part.append(best_p)
            else:
                w_sums = {"Rider_Pelvis": 0.0, "Rider_Leg_L": 0.0, "Rider_Leg_R": 0.0, "Rider_Torso": 0.0}
                for g in v.groups:
                    if g.group < len(vg_names):
                        pt = _bone_to_part(vg_names[g.group])
                        if pt in w_sums:
                            w_sums[pt] += g.weight
                best_p = max(w_sums, key=w_sums.get)
                if best_p == "Rider_Torso":
                    best_p = "Rider_Pelvis"
                v_part.append(best_p)

        u0, v0, u1, v1 = tiles.get(mname, (0.50, 0.00, 0.75, 0.25))
        vmaps = {p: {} for p in part_names}

        for poly in me.polygons:
            vis = list(poly.vertices)
            if mname == "Wolf3D_Skin":
                cz = sum(v_world[vi].z for vi in vis) / len(vis)
                if cz > helmet_z_min + 0.045:
                    continue

            votes = {}
            for vi in vis:
                p = v_part[vi]
                votes[p] = votes.get(p, 0) + 1
            dst_p = max(votes, key=votes.get)
            dbm = bms[dst_p]
            duv = uvs[dst_p]
            vm = vmaps[dst_p]

            f_verts = []
            for vi in vis:
                bv = vm.get(vi)
                if bv is None:
                    bv = dbm.verts.new(v_world[vi])
                    vm[vi] = bv
                f_verts.append(bv)
            try:
                nf = dbm.faces.new(f_verts)
            except ValueError:
                continue
            for lp, li in zip(nf.loops, poly.loop_indices):
                if uv_l is not None:
                    su = spec.clamp(uv_l[li].uv.x, 0.002, 0.998)
                    sv = spec.clamp(uv_l[li].uv.y, 0.002, 0.998)
                else:
                    su, sv = 0.5, 0.5
                lp[duv].uv = (u0 + (u1 - u0) * su, v0 + (v1 - v0) * sv)

        ev.to_mesh_clear()

    # Add subtle leather joint balls inside shoulder & elbow pivots so rigid 2-bone IK never shows a gap!
    j_uv = tiles.get("Wolf3D_Outfit_Top", (0.00, 0.50, 0.50, 1.00))
    _add_joint_cap(bms["Rider_UpperArm_L"], uvs["Rider_UpperArm_L"], pivots["shoulderL"], 0.048, j_uv)
    _add_joint_cap(bms["Rider_UpperArm_R"], uvs["Rider_UpperArm_R"], pivots["shoulderR"], 0.048, j_uv)
    _add_joint_cap(bms["Rider_Forearm_L"],  uvs["Rider_Forearm_L"],  pivots["elbowL"],    0.040, j_uv)
    _add_joint_cap(bms["Rider_Forearm_R"],  uvs["Rider_Forearm_R"],  pivots["elbowR"],    0.040, j_uv)

    for o in imported + [rider_root]:
        if o.name in bpy.data.objects:
            bpy.data.objects.remove(o, do_unlink=True)

    out_objs = []
    for pname in part_names:
        bm = bms[pname]
        if len(bm.faces) == 0:
            bm.free()
            continue
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new(pname)
        bm.to_mesh(me)
        bm.free()
        obj = spec.link_obj(pname, me, mat=mats["rider"], smooth=True)
        spec.tag_obj(obj, tex_name, name=pname, gruppe="auto", rolle="anbau", cockpit_hide=True)
        out_objs.append(obj)
        print(f"  Rider part {pname:17s}: {len(me.vertices):5d} verts, {len(me.polygons):5d} faces")

    return out_objs, pivots


def build_rider(mats):
    """Build the 9-part articulated rider posed onto the 1984 CB400N."""
    return build_rider_custom(mats, tex_rider=TEX_RIDER)
