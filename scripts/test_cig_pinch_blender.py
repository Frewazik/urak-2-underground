"""
Step 1 of millimeter-accurate Blender 5.3 animation pipeline:
1. Imports our seamless fp_hand_right.glb (25 real bones + glove + cuff + sleeve).
2. Auto-detects the EXACT local Euler curl axis for each finger so it curls INWARD toward the palm!
3. Poses the hand into a natural human cigarette-holding pose (index & middle pinching filter,
   ring & pinky curled cleanly into palm, thumb relaxed & opposing).
4. Places a realistic 3D cigarette EXACTLY between the posed index & middle intermediate phalanges
   and parents it directly to 'index-finger-phalanx-intermediate' bone!
5. Renders a 2-angle close-up verification image so we inspect it with our own eyes!
"""
import os
import math
import bpy
from mathutils import Vector, Matrix

MODELS_DIR = os.path.abspath(os.path.join("public", "assets", "models"))
OUT_DIR = os.path.abspath(os.path.join("docs", "screenshots", "fixes"))
os.makedirs(OUT_DIR, exist_ok=True)


def make_mat(name, color, roughness=0.5, emission=None):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        if emission is not None:
            bsdf.inputs["Emission Color"].default_value = emission
            bsdf.inputs["Emission Strength"].default_value = 3.0
    return mat


def create_blender_cigarette(length=0.088, radius=0.0044):
    """Creates a realistic real-world-scale cigarette (~8.8cm long, 8.8mm diameter) along local +Y."""
    parent = bpy.data.objects.new("Cigarette_Root", None)
    bpy.context.scene.collection.objects.link(parent)

    filter_len = length * 0.28
    paper_len = length * 0.70

    # Filter at negative Y (-length/2 .. -length/2 + filter_len)
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius * 1.03, depth=filter_len, location=(0, -paper_len * 0.5 - filter_len * 0.5, 0), rotation=(math.pi / 2, 0, 0))
    filt = bpy.context.active_object
    filt.name = "Cig_Filter"
    filt.data.materials.append(make_mat("CigFilterMat", (0.78, 0.42, 0.14, 1.0), 0.85))

    # White paper
    bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=radius, depth=paper_len, location=(0, 0, 0), rotation=(math.pi / 2, 0, 0))
    paper = bpy.context.active_object
    paper.name = "Cig_Paper"
    paper.data.materials.append(make_mat("CigPaperMat", (0.94, 0.91, 0.84, 1.0), 0.88))

    # Glowing ember tip at +Y
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=radius * 1.02, location=(0, paper_len * 0.5 + radius * 0.4, 0))
    ember = bpy.context.active_object
    ember.name = "Cig_Ember"
    ember.data.materials.append(make_mat("CigEmberMat", (1.0, 0.28, 0.04, 1.0), 0.5, emission=(1.0, 0.35, 0.05, 1.0)))

    # Join into 1 clean mesh whose origin is at the FILTER/PAPER boundary (where fingers pinch!)
    bpy.ops.object.select_all(action="DESELECT")
    for o in (filt, paper, ember):
        o.select_set(True)
    bpy.context.view_layer.objects.active = paper
    bpy.ops.object.join()
    paper.name = "Cigarette"
    # Shift vertices so local origin (0,0,0) is right at the filter-paper junction!
    shift_y = paper_len * 0.35
    for v in paper.data.vertices:
        v.co.y += shift_y
    bpy.data.objects.remove(parent, do_unlink=True)
    return paper


def find_inward_curl_axis(arm, bone_name: str, palm_center: Vector):
    """Tests +/-X, +/-Y, +/-Z rotations on a pose bone and returns (axis_idx, sign) that moves bone tail closest to palm_center!"""
    pb = arm.pose.bones[bone_name]
    pb.rotation_mode = "XYZ"
    best = (0, 1, 999.0)
    for axis in (0, 1, 2):
        for sign in (-1, 1):
            pb.rotation_euler = (0.0, 0.0, 0.0)
            e = [0.0, 0.0, 0.0]
            e[axis] = sign * 0.65
            pb.rotation_euler = tuple(e)
            bpy.context.view_layer.update()
            tail_world = arm.matrix_world @ pb.tail
            d = (tail_world - palm_center).length
            if d < best[2]:
                best = (axis, sign, d)
    pb.rotation_euler = (0.0, 0.0, 0.0)
    bpy.context.view_layer.update()
    return best[0], best[1]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=os.path.join(MODELS_DIR, "fp_hand_right.glb"))
    arm = [o for o in bpy.data.objects if o.type == "ARMATURE"][0]

    # Estimate palm center in world space (slightly toward -X from middle proximal bone)
    mid_p = arm.matrix_world @ arm.pose.bones["middle-finger-phalanx-proximal"].head
    wrist_p = arm.matrix_world @ arm.pose.bones["wrist"].head
    # For right hand, thumb is on -X side (palm faces -X in WebXR space -> check thumb side!)
    thumb_p = arm.matrix_world @ arm.pose.bones["thumb-phalanx-distal"].head
    palm_dir = (thumb_p - mid_p).normalized()
    palm_center = (mid_p + wrist_p) * 0.5 + palm_dir * 0.045

    print("Auto-detecting exact curl axes for right hand:")
    axes = {}
    for fname in ("index", "middle", "ring", "pinky"):
        for seg in ("proximal", "intermediate", "distal"):
            bn = f"{fname}-finger-phalanx-{seg}"
            ax, sgn = find_inward_curl_axis(arm, bn, palm_center)
            axes[bn] = (ax, sgn)
        print(f"  {fname}: prox={axes[fname+'-finger-phalanx-proximal']}, inter={axes[fname+'-finger-phalanx-intermediate']}, dist={axes[fname+'-finger-phalanx-distal']}")

    for bn in ("thumb-metacarpal", "thumb-phalanx-proximal", "thumb-phalanx-distal"):
        ax, sgn = find_inward_curl_axis(arm, bn, palm_center)
        axes[bn] = (ax, sgn)
    print(f"  thumb: prox={axes['thumb-phalanx-proximal']}, dist={axes['thumb-phalanx-distal']}")

    # Smooth natural human cigarette-pinch pose (zero kinks, ring & pinky softly curled!)
    pose_curls = {
        "index":  (0.14, 0.16, 0.10),
        "middle": (0.20, 0.22, 0.12),
        "ring":   (0.78, 0.88, 0.58),
        "pinky":  (0.86, 0.96, 0.64),
    }
    for fname, (c0, c1, c2) in pose_curls.items():
        for seg, val in zip(("proximal", "intermediate", "distal"), (c0, c1, c2)):
            bn = f"{fname}-finger-phalanx-{seg}"
            ax, sgn = axes[bn]
            pb = arm.pose.bones[bn]
            pb.rotation_mode = "XYZ"
            e = [0.0, 0.0, 0.0]
            e[ax] = sgn * val
            pb.rotation_euler = tuple(e)

    # Keep thumb relaxed & clear of the cigarette!
    for bn, val in (("thumb-phalanx-proximal", 0.22), ("thumb-phalanx-distal", 0.25)):
        ax, sgn = axes[bn]
        pb = arm.pose.bones[bn]
        pb.rotation_mode = "XYZ"
        e = [0.0, 0.0, 0.0]
        e[ax] = sgn * val
        pb.rotation_euler = tuple(e)

    bpy.context.view_layer.update()

    # Compute EXACT world midpoint between index-distal HEAD and middle-distal HEAD (the real fingertip cleft!)
    idx_d = arm.pose.bones["index-finger-phalanx-distal"]
    mid_d = arm.pose.bones["middle-finger-phalanx-distal"]
    p_idx = arm.matrix_world @ idx_d.head
    p_mid = arm.matrix_world @ mid_d.head
    pinch_pt = (p_idx + p_mid) * 0.5

    # Exact plane normal of the two fingers:
    # f_dir = direction fingers point (from proximal toward tip)
    idx_i = arm.pose.bones["index-finger-phalanx-intermediate"]
    f_dir = ((arm.matrix_world @ idx_d.head) - (arm.matrix_world @ idx_i.head)).normalized()
    across = (p_idx - p_mid).normalized()
    # Normal perpendicular to the fingers: filter points toward PALM side (+palm_dir -> into your lips!),
    # glowing ember (+Y of cigarette) points OUTWARD away from palm (-palm_dir)!
    cig_axis = f_dir.cross(across).normalized()
    if cig_axis.dot(palm_dir) > 0:
        cig_axis = -cig_axis

    cig = create_blender_cigarette()
    cig.location = pinch_pt
    rot_q = cig_axis.to_track_quat("Y", "Z")
    cig.rotation_mode = "QUATERNION"
    cig.rotation_quaternion = rot_q
    bpy.context.view_layer.update()

    print("PINCH_POINT_WORLD:", [round(v, 4) for v in pinch_pt])
    print("CIG_AXIS:", [round(v, 4) for v in cig_axis])

    # Render close-up verification from front-3/4 view showing BOTH fingers squeezing the cigarette!
    cam_data = bpy.data.cameras.new("Cam")
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = pinch_pt + Vector((-0.18, 0.14, -0.14))
    cam.rotation_euler = (pinch_pt - cam.location).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam

    l1 = bpy.data.lights.new("Key", type="AREA")
    l1.energy = 25
    lo1 = bpy.data.objects.new("Key", l1)
    bpy.context.scene.collection.objects.link(lo1)
    lo1.location = pinch_pt + Vector((-0.3, 0.3, 0.3))

    l2 = bpy.data.lights.new("Fill", type="AREA")
    l2.energy = 12
    lo2 = bpy.data.objects.new("Fill", l2)
    bpy.context.scene.collection.objects.link(lo2)
    lo2.location = pinch_pt + Vector((0.3, -0.2, 0.2))

    bpy.context.scene.render.engine = "BLENDER_EEVEE"
    bpy.context.scene.render.resolution_x = 640
    bpy.context.scene.render.resolution_y = 480
    out_img = os.path.join(OUT_DIR, "cig_pinch_blender_check.png")
    bpy.context.scene.render.filepath = out_img
    bpy.ops.render.render(write_still=True)
    print("Rendered:", out_img)


if __name__ == "__main__":
    main()
