"""
Blender 5.3 Full-Body First-Person Player Torso Generator:
Builds a stylized underground-garage bomber/track jacket torso (headless FPS rig so it never clips the camera)
with matching materials to the black leather gloves and dark jacket sleeves.
Exports public/assets/models/player_torso.glb + assets_src/player_torso.blend.
"""
import os
import math
import bpy
import bmesh
from mathutils import Vector

MODELS_DIR = os.path.abspath(os.path.join("public", "assets", "models"))
BLEND_SRC_DIR = os.path.abspath("assets_src")
os.makedirs(MODELS_DIR, exist_ok=True)
os.makedirs(BLEND_SRC_DIR, exist_ok=True)


def make_mat(name, color, roughness=0.78, metallic=0.05):
    mat = bpy.data.materials.new(name=name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    if bsdf:
        bsdf.inputs["Base Color"].default_value = color
        bsdf.inputs["Roughness"].default_value = roughness
        bsdf.inputs["Metallic"].default_value = metallic
    return mat


def build_torso():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    jacket_mat = make_mat("PlayerJacketMat", (0.036, 0.042, 0.054, 1.0), roughness=0.82, metallic=0.03)
    collar_mat = make_mat("PlayerCollarMat", (0.018, 0.020, 0.026, 1.0), roughness=0.90, metallic=0.02)
    stripe_mat = make_mat("PlayerStripeMat", (0.76, 0.78, 0.82, 1.0), roughness=0.65, metallic=0.05)
    zip_mat = make_mat("PlayerZipMat", (0.48, 0.50, 0.55, 1.0), roughness=0.35, metallic=0.75)

    # Build smooth anatomical jacket torso loft in Blender Z-up (export glTF converts to Three.js Y-up cleanly!)
    # Waist at z=0.0, chest at z=0.58, shoulders at z=0.74, collar top at z=0.84
    mesh = bpy.data.meshes.new("PlayerTorsoMesh")
    obj = bpy.data.objects.new("PlayerTorso", mesh)
    bpy.context.scene.collection.objects.link(obj)
    obj.data.materials.append(jacket_mat)
    obj.data.materials.append(collar_mat)
    obj.data.materials.append(stripe_mat)
    obj.data.materials.append(zip_mat)

    bm = bmesh.new()
    # (z, rx_width, ry_depth, y_offset, mat_idx)
    rings = [
        (0.00, 0.42, 0.24, 0.00, 1),  # waist hem
        (0.10, 0.45, 0.26, 0.01, 0),  # lower torso
        (0.32, 0.50, 0.29, 0.02, 0),  # mid chest
        (0.56, 0.58, 0.31, 0.01, 0),  # broad upper chest
        (0.72, 0.64, 0.26, -0.01, 0), # shoulders
        (0.79, 0.24, 0.20, -0.01, 1), # neck base
        (0.86, 0.21, 0.19, -0.01, 1), # stand-up collar top
    ]
    segs = 28
    ring_verts = []
    for z, rx, ry, yoff, _ in rings:
        ring = []
        for i in range(segs):
            ang = (i / segs) * math.tau
            v = bm.verts.new((math.cos(ang) * rx, math.sin(ang) * ry + yoff, z))
            ring.append(v)
        ring_verts.append(ring)

    for r_idx in range(len(ring_verts) - 1):
        r0, r1 = ring_verts[r_idx], ring_verts[r_idx + 1]
        mat_idx = rings[r_idx + 1][4]
        for i in range(segs):
            ni = (i + 1) % segs
            f = bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
            f.material_index = mat_idx
            f.smooth = True

    # Bottom cap & recessed dark interior collar cap (so looking down into collar is dark, never see-through)
    bot = bm.faces.new(list(reversed(ring_verts[0])))
    bot.material_index = 1
    top = bm.faces.new(ring_verts[-1])
    top.material_index = 1

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()

    # Center zipper strip on the front (-Y in Blender -> +Z in Three.js, wait: glTF +Y up maps Blender -Y to Three.js +Z?
    # Actually glTF maps Blender (x, y, z) -> Three.js (x, z, -y), so front (-Z in Three.js, facing table) is +Y in Blender!
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.295, 0.42))
    zipper = bpy.context.active_object
    zipper.scale = (0.032, 0.025, 0.72)
    zipper.data.materials.append(zip_mat)

    # Twin classic garage-jacket chest stripes
    for sz in (0.58, 0.63):
        bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.0, 0.285, sz))
        st = bpy.context.active_object
        st.scale = (1.12, 0.03, 0.022)
        st.data.materials.append(stripe_mat)

    bpy.ops.object.select_all(action="SELECT")
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.join()
    bpy.ops.object.shade_smooth()

    blend_path = os.path.join(BLEND_SRC_DIR, "player_torso.blend")
    glb_path = os.path.join(MODELS_DIR, "player_torso.glb")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    bpy.ops.export_scene.gltf(filepath=glb_path, export_format="GLB", export_yup=True)
    print(f"Exported {glb_path} ({os.path.getsize(glb_path)} bytes) & {blend_path}")


if __name__ == "__main__":
    build_torso()
