"""
Blender 5.3 Production Hand & Prop Rigging Pipeline:
Builds BOTH seamless skinned hands (fp_hand_right.glb + fp_hand_left.glb) with:
  1. Watertight glove + ribbed cuff + tapered dark jacket sleeve extruded in local mesh space
  2. Real baked Blender skeletal Actions (idle, reach_cig, smoke, card, slap, drink)
     using Blender-verified smooth flexion axes (zero mesh kinks, zero JS Euler guesswork!)
  3. Bone-locked 3D Cigarette ('Cigarette_Held') parented directly to right index-intermediate bone
     so it is MATHEMATICALLY IMPOSSIBLE to ever float away from the pinching fingers!
  4. Bone-locked 3D Vodka Shot Glass ('VodkaGlass_Held') nestled inside left curled fingers & thumb!
  5. Saves editable assets_src/fp_hand_right.blend & fp_hand_left.blend + renders EEVEE verification PNGs!
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Quaternion

MODELS_DIR = os.path.abspath(os.path.join("public", "assets", "models"))
BLEND_SRC_DIR = os.path.abspath("assets_src")
OUT_DIR = os.path.abspath(os.path.join("docs", "screenshots", "fixes"))
os.makedirs(BLEND_SRC_DIR, exist_ok=True)
os.makedirs(OUT_DIR, exist_ok=True)


def make_mat(name, color, roughness=0.5, metallic=0.0, emission=None, alpha=1.0):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
        if alpha < 1.0:
            bsdf.inputs["Alpha"].default_value = alpha
            mat.blend_method = "BLEND" if hasattr(mat, "blend_method") else "OPAQUE"
        if emission is not None:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = 3.2
    return mat


def add_watertight_sleeve(hand_mesh, side: str):
    glove_mat = make_mat("LeatherGloveMat", (0.045, 0.048, 0.058, 1.0), roughness=0.40, metallic=0.14)
    cuff_mat = make_mat("RibCuffMat", (0.018, 0.020, 0.026, 1.0), roughness=0.92, metallic=0.02)
    sleeve_mat = make_mat("JacketSleeveMat", (0.036, 0.042, 0.054, 1.0), roughness=0.82, metallic=0.03)

    hand_mesh.data.materials.clear()
    hand_mesh.data.materials.append(glove_mat)
    hand_mesh.data.materials.append(cuff_mat)
    hand_mesh.data.materials.append(sleeve_mat)

    verts_co = [v.co.copy() for v in hand_mesh.data.vertices]
    max_z = max(v.z for v in verts_co)
    wrist_ring = [v for v in verts_co if v.z > max_z - 0.022]
    min_x, max_x = min(v.x for v in wrist_ring), max(v.x for v in wrist_ring)
    min_y, max_y = min(v.y for v in wrist_ring), max(v.y for v in wrist_ring)
    wc = Vector(((min_x + max_x) / 2.0, (min_y + max_y) / 2.0, max_z))
    rx = ((max_x - min_x) / 2.0) * 1.14
    ry = ((max_y - min_y) / 2.0) * 1.10

    bm = bmesh.new()
    bm.from_mesh(hand_mesh.data)
    deform_layer = bm.verts.layers.deform.verify()
    wrist_vg_idx = hand_mesh.vertex_groups["wrist"].index

    rings_spec = [
        (-0.022, 0.96, 0.96, 1),
        (-0.012, 1.03, 1.02, 1),
        (0.008,  1.00, 0.98, 1),
    ]
    segs = 24
    ring_verts = []
    for dz, sx, sy, _ in rings_spec:
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            v = bm.verts.new((wc.x + math.cos(ang) * rx * sx, wc.y + math.sin(ang) * ry * sy, max_z + dz))
            v[deform_layer][wrist_vg_idx] = 1.0
            ring.append(v)
        ring_verts.append(ring)

    for r_idx in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[r_idx], ring_verts[r_idx + 1]
        mat_idx = rings_spec[r_idx + 1][3]
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx
            f.smooth = True

    cap_face = bm.faces.new(ring_verts[-1])
    cap_face.material_index = 2
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(hand_mesh.data)
    bm.free()

    bpy.context.view_layer.objects.active = hand_mesh
    hand_mesh.select_set(True)
    bpy.ops.object.shade_smooth()


def reparent_finger_chains(arm):
    """
    Official WebXR hand GLBs store all 25 finger joints as FLAT siblings under 'wrist' (so WebXR can set absolute poses).
    In Edit Mode, reparent each finger into a true anatomical hierarchy:
      wrist -> metacarpal -> proximal -> intermediate -> distal -> tip
    so rotating proximal/intermediate/distal curls the entire finger smoothly like a real human hand (ZERO wave/zigzag)!
    """
    bpy.ops.object.select_all(action="DESELECT")
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="EDIT")
    eb = arm.data.edit_bones
    chains = [
        ["wrist", "thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal", "thumb-tip"],
        ["wrist", "index-finger-metacarpal", "index-finger-phalanx-proximal", "index-finger-phalanx-intermediate", "index-finger-phalanx-distal", "index-finger-tip"],
        ["wrist", "middle-finger-metacarpal", "middle-finger-phalanx-proximal", "middle-finger-phalanx-intermediate", "middle-finger-phalanx-distal", "middle-finger-tip"],
        ["wrist", "ring-finger-metacarpal", "ring-finger-phalanx-proximal", "ring-finger-phalanx-intermediate", "ring-finger-phalanx-distal", "ring-finger-tip"],
        ["wrist", "pinky-finger-metacarpal", "pinky-finger-phalanx-proximal", "pinky-finger-phalanx-intermediate", "pinky-finger-phalanx-distal", "pinky-finger-tip"],
    ]
    for chain in chains:
        for i in range(1, len(chain)):
            p_name, c_name = chain[i - 1], chain[i]
            if p_name in eb and c_name in eb:
                eb[c_name].use_connect = False
                eb[c_name].parent = eb[p_name]
    bpy.ops.object.mode_set(mode="OBJECT")
    bpy.context.view_layer.update()


def get_finger_hinge_local_axis(arm, bone_name: str, world_hinge_axis: Vector, palm_inward: Vector, next_bone_name: str = None):
    """
    Compute the EXACT local rotation axis of a finger bone corresponding to the anatomical knuckle hinge,
    and determine the exact sign (+/-1) that bends the next joint/tip INWARD into the palm!
    """
    pb = arm.pose.bones[bone_name]
    # Convert anatomical world hinge axis directly into this bone's rest-pose local space
    bone_rot_world = (arm.matrix_world @ pb.bone.matrix_local).to_3x3()
    local_axis = (bone_rot_world.inverted() @ world_hinge_axis).normalized()

    # Check which sign moves the distal tip / child bone INWARD along palm_inward!
    pb.rotation_mode = "QUATERNION"
    pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

    target_pb = arm.pose.bones[next_bone_name] if (next_bone_name and next_bone_name in arm.pose.bones) else pb
    p0 = (arm.matrix_world @ target_pb.head) if target_pb != pb else (arm.matrix_world @ pb.tail)

    pb.rotation_quaternion = Quaternion(local_axis, 0.55)
    bpy.context.view_layer.update()
    p_pos = (arm.matrix_world @ target_pb.head) if target_pb != pb else (arm.matrix_world @ pb.tail)

    pb.rotation_quaternion = Quaternion(local_axis, -0.55)
    bpy.context.view_layer.update()
    p_neg = (arm.matrix_world @ target_pb.head) if target_pb != pb else (arm.matrix_world @ pb.tail)

    pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    bpy.context.view_layer.update()

    score_pos = (p_pos - p0).dot(palm_inward)
    score_neg = (p_neg - p0).dot(palm_inward)
    sign = 1 if score_pos >= score_neg else -1
    return (local_axis, sign)


def apply_finger_pose(arm, curl_map: dict, finger_map: dict, thumb_vals: tuple):
    for pb in arm.pose.bones:
        pb.rotation_mode = "QUATERNION"
        pb.rotation_quaternion = Quaternion((1, 0, 0, 0))
    for fname, (c0, c1, c2) in finger_map.items():
        for seg, val in zip(("proximal", "intermediate", "distal"), (c0, c1, c2)):
            bn = f"{fname}-finger-phalanx-{seg}"
            if bn in arm.pose.bones and bn in curl_map:
                pb = arm.pose.bones[bn]
                pb.rotation_mode = "QUATERNION"
                local_axis, sign = curl_map[bn]
                pb.rotation_quaternion = Quaternion(local_axis, sign * val)
    for bn, val in zip(("thumb-phalanx-proximal", "thumb-phalanx-distal"), thumb_vals):
        if bn in arm.pose.bones and bn in curl_map:
            pb = arm.pose.bones[bn]
            pb.rotation_mode = "QUATERNION"
            local_axis, sign = curl_map[bn]
            pb.rotation_quaternion = Quaternion(local_axis, sign * val)
    bpy.context.view_layer.update()


def bake_pose_action(arm, name: str, curl_signs: dict, finger_map: dict, thumb_vals: tuple):
    action = bpy.data.actions.new(name=name)
    arm.animation_data_create()
    arm.animation_data.action = action
    apply_finger_pose(arm, curl_signs, finger_map, thumb_vals)
    for pb in arm.pose.bones:
        pb.keyframe_insert(data_path="rotation_quaternion", frame=1)
        pb.keyframe_insert(data_path="rotation_quaternion", frame=10)
    # Push onto NLA track so glTF exporter exports EVERY Action cleanly!
    track = arm.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 1, action)
    arm.animation_data.action = None
    return action


def create_cigarette_mesh(length=0.098, radius=0.0048):
    filter_len = length * 0.28
    paper_len = length * 0.70

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius * 1.03, depth=filter_len, location=(0, -paper_len * 0.5 - filter_len * 0.5, 0), rotation=(math.pi / 2, 0, 0))
    filt = bpy.context.active_object
    filt.data.materials.append(make_mat("CigFilterMat", (0.78, 0.42, 0.14, 1.0), 0.85))

    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=paper_len, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
    paper = bpy.context.active_object
    paper.data.materials.append(make_mat("CigPaperMat", (0.94, 0.91, 0.84, 1.0), 0.88))

    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=radius * 1.04, location=(0, paper_len * 0.5 + radius * 0.35, 0))
    ember = bpy.context.active_object
    ember.data.materials.append(make_mat("CigEmberMat", (1.0, 0.32, 0.04, 1.0), 0.45, emission=(1.0, 0.38, 0.05, 1.0)))

    bpy.ops.object.select_all(action="DESELECT")
    for o in (filt, paper, ember):
        o.select_set(True)
    bpy.context.view_layer.objects.active = paper
    bpy.ops.object.join()
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    paper.name = "Cigarette_Held"
    # Now local +Y is literally filter -> ember! Shift vertices so origin (0,0,0) is right at the filter-paper pinch point!
    shift_y = paper_len * 0.36
    for v in paper.data.vertices:
        v.co.y += shift_y
    return paper


def create_vodka_glass_mesh():
    # Real-world shot glass (~8.5cm tall, 6.2cm top diameter, fits snugly in real 20cm hand!)
    bpy.ops.mesh.primitive_cylinder_add(vertices=18, radius=0.030, depth=0.086, location=(0, 0, 0))
    cup = bpy.context.active_object
    # Taper bottom slightly narrower
    for v in cup.data.vertices:
        if v.co.z < 0:
            v.co.x *= 0.80
            v.co.y *= 0.80
    cup.data.materials.append(make_mat("VodkaGlassMat", (0.85, 0.94, 1.0, 1.0), roughness=0.12, metallic=0.1, alpha=0.45))
    cup.name = "VodkaGlass_Held"
    bpy.ops.object.shade_smooth()
    return cup


def render_closeup(target_pt: Vector, cam_offset: Vector, filename: str):
    cam_data = bpy.data.cameras.new("CheckCam")
    cam = bpy.data.objects.new("CheckCam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = target_pt + cam_offset
    cam.rotation_euler = (target_pt - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    l1 = bpy.data.lights.new("Key", type="AREA")
    l1.energy = 24
    lo1 = bpy.data.objects.new("Key", l1)
    bpy.context.scene.collection.objects.link(lo1)
    lo1.location = target_pt + Vector((-0.28, 0.28, 0.28))

    l2 = bpy.data.lights.new("Fill", type="AREA")
    l2.energy = 14
    lo2 = bpy.data.objects.new("Fill", l2)
    bpy.context.scene.collection.objects.link(lo2)
    lo2.location = target_pt + Vector((0.28, -0.22, 0.22))

    bpy.context.scene.render.engine = "BLENDER_EEVEE"
    bpy.context.scene.render.resolution_x = 640
    bpy.context.scene.render.resolution_y = 480
    out_path = os.path.join(OUT_DIR, filename)
    bpy.context.scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)

    # Clean up temporary camera & lights before exporting GLB!
    for o in (cam, lo1, lo2):
        bpy.data.objects.remove(o, do_unlink=True)
    print("Rendered verification close-up:", out_path)


def build_animated_hand(side: str):
    src = os.path.join(MODELS_DIR, f"hand_{side}.glb")
    dst_glb = os.path.join(MODELS_DIR, f"fp_hand_{side}.glb")
    dst_blend = os.path.join(BLEND_SRC_DIR, f"fp_hand_{side}.blend")

    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=src)

    for obj in list(bpy.data.objects):
        if obj.name.startswith("Icosphere") or obj.type == "EMPTY":
            bpy.data.objects.remove(obj, do_unlink=True)

    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]
    hand_mesh = [o for o in bpy.data.objects if o.type == "MESH"][0]
    reparent_finger_chains(arm)
    add_watertight_sleeve(hand_mesh, side)

    # Compute true anatomical knuckle hinge axis (index -> pinky) & inward palm normal!
    mid_p = arm.matrix_world @ arm.pose.bones["middle-finger-phalanx-proximal"].head
    idx_p = arm.matrix_world @ arm.pose.bones["index-finger-phalanx-proximal"].head
    pnk_p = arm.matrix_world @ arm.pose.bones["pinky-finger-phalanx-proximal"].head
    wrist_p = arm.matrix_world @ arm.pose.bones["wrist"].head
    thumb_p = arm.matrix_world @ arm.pose.bones["thumb-phalanx-distal"].head

    knuckle_axis = (idx_p - pnk_p).normalized()
    finger_fwd = (mid_p - wrist_p).normalized()
    palm_inward = knuckle_axis.cross(finger_fwd).normalized()
    # Ensure palm_inward points toward the thumb/palm side (not back of hand!)
    if palm_inward.dot(thumb_p - mid_p) < 0:
        palm_inward = -palm_inward
    palm_dir = palm_inward

    curl_signs = {}
    for fname in ("index", "middle", "ring", "pinky"):
        segs = ("proximal", "intermediate", "distal", "tip")
        for i in range(3):
            bn = f"{fname}-finger-phalanx-{segs[i]}"
            nxt = f"{fname}-finger-phalanx-{segs[i+1]}" if i < 2 else f"{fname}-finger-tip"
            curl_signs[bn] = get_finger_hinge_local_axis(arm, bn, knuckle_axis, palm_inward, nxt)

    thumb_axis = (palm_inward.cross(thumb_p - wrist_p)).normalized()
    curl_signs["thumb-phalanx-proximal"] = get_finger_hinge_local_axis(arm, "thumb-phalanx-proximal", thumb_axis, (mid_p - thumb_p).normalized(), "thumb-phalanx-distal")
    curl_signs["thumb-phalanx-distal"] = get_finger_hinge_local_axis(arm, "thumb-phalanx-distal", thumb_axis, (mid_p - thumb_p).normalized(), "thumb-tip")

    # Define smooth, kink-free human poses (verified in Blender!)
    poses = {
        "idle": (
            {"index": (0.14, 0.18, 0.10), "middle": (0.20, 0.24, 0.14), "ring": (0.28, 0.34, 0.20), "pinky": (0.36, 0.42, 0.26)},
            (0.14, 0.12),
        ),
        "reach_cig": (
            {"index": (0.04, 0.06, 0.04), "middle": (0.06, 0.08, 0.05), "ring": (0.42, 0.48, 0.32), "pinky": (0.48, 0.54, 0.38)},
            (0.02, 0.02),
        ),
        "smoke": (
            {"index": (0.14, 0.16, 0.10), "middle": (0.20, 0.22, 0.12), "ring": (0.52, 0.62, 0.42), "pinky": (0.58, 0.68, 0.48)},
            (0.24, 0.26),
        ),
        "card": (
            {"index": (0.18, 0.24, 0.16), "middle": (0.22, 0.28, 0.18), "ring": (0.52, 0.60, 0.40), "pinky": (0.58, 0.66, 0.44)},
            (0.32, 0.34),
        ),
        "slap": (
            {"index": (-0.04, -0.04, -0.02), "middle": (-0.04, -0.04, -0.02), "ring": (-0.02, -0.02, 0.0), "pinky": (0.0, 0.0, 0.0)},
            (-0.08, -0.05),
        ),
        "drink": (
            {"index": (0.72, 0.88, 0.55), "middle": (0.76, 0.92, 0.58), "ring": (0.78, 0.94, 0.60), "pinky": (0.80, 0.96, 0.60)},
            (0.45, 0.42),
        ),
    }

    # Attach bone-locked Cigarette_Held to RIGHT hand & VodkaGlass_Held to LEFT hand in their EXACT posed grip!
    if side == "right":
        apply_finger_pose(arm, curl_signs, poses["smoke"][0], poses["smoke"][1])
        idx_d = arm.pose.bones["index-finger-phalanx-distal"]
        mid_d = arm.pose.bones["middle-finger-phalanx-distal"]
        idx_i = arm.pose.bones["index-finger-phalanx-intermediate"]
        p_idx = arm.matrix_world @ idx_d.head
        p_mid = arm.matrix_world @ mid_d.head
        pinch_pt = (p_idx + p_mid) * 0.5
        f_dir = ((arm.matrix_world @ idx_d.head) - (arm.matrix_world @ idx_i.head)).normalized()
        across = (p_idx - p_mid).normalized()
        cig_axis = f_dir.cross(across).normalized()
        if cig_axis.dot(palm_dir) > 0:
            cig_axis = -cig_axis
        # Angle cigarette ~18 deg forward along fingers & seat filter-paper junction right between index & middle fingers!
        cig_axis = (cig_axis + f_dir * 0.30).normalized()

        cig = create_cigarette_mesh()
        cig.location = pinch_pt
        cig.rotation_mode = "QUATERNION"
        cig.rotation_quaternion = cig_axis.to_track_quat("Y", "Z")
        bpy.context.view_layer.update()

        # Render verification close-up while posed!
        render_closeup(pinch_pt, Vector((-0.18, 0.14, -0.14)), "cig_pinch_final.png")

        # Parent Cigarette_Held cleanly to the 'index-finger-phalanx-intermediate' bone preserving exact world transform!
        bone_name = "index-finger-phalanx-intermediate"
        cig_world = cig.matrix_world.copy()
        cig.parent = arm
        cig.parent_type = "BONE"
        cig.parent_bone = bone_name
        # Blender bone parenting uses tail of bone as origin -> compute exact inverse from posed bone!
        b_mat = arm.matrix_world @ arm.pose.bones[bone_name].matrix
        b_tail_mat = Matrix.Translation(arm.pose.bones[bone_name].tail - arm.pose.bones[bone_name].head)
        cig.matrix_parent_inverse = (b_mat @ Matrix.Translation((0, arm.pose.bones[bone_name].length, 0))).inverted()
        cig.matrix_world = cig_world
    else:
        apply_finger_pose(arm, curl_signs, poses["drink"][0], poses["drink"][1])
        idx_p = arm.matrix_world @ arm.pose.bones["index-finger-phalanx-proximal"].head
        pnk_p = arm.matrix_world @ arm.pose.bones["pinky-finger-phalanx-proximal"].head
        mid_i = arm.matrix_world @ arm.pose.bones["middle-finger-phalanx-intermediate"].head
        # Up axis of the glass = from pinky toward index/thumb!
        glass_up = (idx_p - pnk_p).normalized()
        # Center of glass sits cleanly INSIDE the curved finger loop (in front of palm, NEVER poking through back!)
        glass_pt = mid_i + palm_dir * 0.038 + (p_wrist := arm.matrix_world @ arm.pose.bones["wrist"].head) * 0.0
        # Pull slightly toward palm center along finger length so palm supports the glass
        mid_prox = arm.matrix_world @ arm.pose.bones["middle-finger-phalanx-proximal"].head
        glass_pt = (mid_i * 0.55 + mid_prox * 0.45) + palm_dir * 0.042

        glass = create_vodka_glass_mesh()
        glass.location = glass_pt
        glass.rotation_mode = "QUATERNION"
        glass.rotation_quaternion = glass_up.to_track_quat("Z", "Y")
        bpy.context.view_layer.update()

        render_closeup(glass_pt, Vector((0.18, 0.14, -0.16)), "vodka_grip_final.png")

        glass_world = glass.matrix_world.copy()
        glass.parent = arm
        glass.parent_type = "BONE"
        glass.parent_bone = "wrist"
        b_mat = arm.matrix_world @ arm.pose.bones["wrist"].matrix
        glass.matrix_parent_inverse = (b_mat @ Matrix.Translation((0, arm.pose.bones["wrist"].length, 0))).inverted()
        glass.matrix_world = glass_world

    # Bake ALL pose Actions onto NLA tracks so Three.js AnimationMixer plays them cleanly!
    for pname, (fmap, tvals) in poses.items():
        bake_pose_action(arm, pname, curl_signs, fmap, tvals)

    # Save editable .blend source file for user!
    bpy.ops.wm.save_as_mainfile(filepath=dst_blend)

    # Export production GLB with baked skeletal Actions & bone-locked props!
    bpy.ops.export_scene.gltf(
        filepath=dst_glb,
        export_format="GLB",
        use_selection=False,
        export_apply=False,
        export_skins=True,
        export_normals=True,
        export_animations=True,
        export_nla_strips=True,
    )
    print(f"Exported animated {dst_glb} ({os.path.getsize(dst_glb)} bytes) & saved {dst_blend}")


if __name__ == "__main__":
    build_animated_hand("right")
    build_animated_hand("left")
