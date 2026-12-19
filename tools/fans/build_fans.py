# Kibice: postacie Mixamo w ubraniach na co dzień (listopad 1997) z animacjami trybun (stanie, oklaski, doping
# z pięściami, radość, skakanie) wyrenderowane do atlasu sprite'ów: kamera ortograficzna z przodu i z tyłu,
# przezroczyste tło. Druga warstwa: szalik w barwach (biało-czerwony) z ciałem jako holdout, gra dokłada go
# części kibiców. Wejście: build/fans/fbx/<Postać>_<Klip>.fbx (Idle ze skórą, reszta same kości tej postaci).
# Wyjście: build/fans/cells/*.png; składanie atlasu: tools/fans/build.sh.
#   blender -b -P tools/fans/build_fans.py
import json
import math
import os
import re

import bpy
import mathutils

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "../.."))
SRC = os.path.join(ROOT, "build/fans/fbx")
OUT = os.path.join(ROOT, "build/fans/cells")
# Postacie jak na trybunach ŁKS przełomu wieków: zwykłe kurtki, swetry, dresy, łyse głowy; bez garniturów.
# (plik Mixamo, przemalowanie ubrań: wzorzec nazwy siatki → kolor; tkanina odbarwiona i pomnożona przez kolor)
# (kolory tkanin w przestrzeni liniowej; recolor zostawia z tekstury tylko fałdy)
WHITE, RED, BLACK = (0.72, 0.72, 0.7), (0.45, 0.02, 0.03), (0.025, 0.025, 0.027)
CHARS = [
    # (plik, przemalowanie, barwy: zwykłe / białe (młyn ŁKS na Galerze) / czerwone, czarne (klatka gości, Widzew))
    ("Leonard", {}, "black"),
    ("Leonard", {"Sweater": (0.2, 0.12, 0.06)}, ""),                      # brązowy sweter
    ("Adam", {}, ""),                                                      # szary dres
    ("Adam", {"Hoodie|Pants": (0.04, 0.06, 0.16)}, ""),                    # granatowy dres
    ("Kate", {}, ""),
    ("Brian", {}, "white"),                                                # biała koszulka
    ("Brian", {"Shirt|Top|Polo": BLACK}, "black"),                         # czarna kurtka
    ("Pete", {"Vest": (0.08, 0.085, 0.08), "Helmet": (0.06, 0.07, 0.12)}, ""),  # bez kamizelki i kasku
    ("Megan", {}, "white"),
    ("Leonard", {"Sweater": WHITE}, "white"),
    ("Adam", {"Hoodie": WHITE, "Pants": (0.1, 0.1, 0.11)}, "white"),
    ("Kate", {"Shirt": WHITE}, "white"),
    ("Pete", {"Vest|Shirt": WHITE, "Helmet": (0.06, 0.07, 0.12)}, "white"),
    ("Leonard", {"Sweater": RED}, "red"),
    ("Adam", {"Hoodie|Pants": RED}, "red"),
    ("Brian", {"Shirt|Top|Polo": RED}, "red"),
    ("Kate", {"Shirt": RED}, "red"),
    ("Megan", {"Shirt": RED}, "red"),
    ("Pete", {"Vest|Shirt": RED, "Helmet": (0.06, 0.07, 0.12)}, "red"),
    ("Adam", {"Hoodie|Pants": BLACK}, "black"),
]
if os.environ.get("FANS_ONLY"):                      # (próba na wybranych postaciach)
    CHARS = [c for c in CHARS if c[0] in os.environ["FANS_ONLY"].split(",")]
CLIPS = [("Idle", 2), ("Clap", 4), ("Cheer", 4), ("Excited", 4), ("Jump", 4), ("Scarf", 4)]
# „Scarf”: szalik rozciągnięty w rękach nad głową (poza ułożona na kościach rąk na tle stania, kołysanie)
CELL_W, CELL_H = 96, 160
ORTHO_H = 2.6                       # m: wysokość kadru (skok i ręce w górze mieszczą się)
GROUND = 0.04                       # m: stopy nad dolną krawędzią kadru


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE"
    sc.render.resolution_x, sc.render.resolution_y = CELL_W, CELL_H
    sc.render.resolution_percentage = 100
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    try:
        sc.eevee.taa_render_samples = 16
    except AttributeError:
        pass
    world = bpy.data.worlds.new("Swiat")
    world.use_nodes = True
    bg = world.node_tree.nodes["Background"]
    bg.inputs[0].default_value = (0.62, 0.64, 0.68, 1)          # pochmurne niebo: rozproszone światło
    bg.inputs[1].default_value = 0.9
    sc.world = world
    sun = bpy.data.objects.new("Slonce", bpy.data.lights.new("Slonce", "SUN"))
    sun.data.energy = 2.2
    sun.data.angle = math.radians(25)
    sun.rotation_euler = (math.radians(50), 0, math.radians(25))
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new("Kamera", bpy.data.cameras.new("Kamera"))
    cam.data.type = "ORTHO"
    cam.data.sensor_fit = "VERTICAL"
    cam.data.ortho_scale = ORTHO_H
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc, sun, cam


def import_fbx(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.fbx(filepath=path, use_anim=True, automatic_bone_orientation=False)
    new = [o for o in bpy.data.objects if o not in before]
    arm = next(o for o in new if o.type == "ARMATURE")
    return arm, new


def assign(arm, act):
    ad = arm.animation_data or arm.animation_data_create()
    ad.action = act
    # (akcje z gniazdami, Blender 4.4+: gniazdo z importu ma nazwę innego obiektu)
    if hasattr(ad, "action_slot") and ad.action_slot is None and len(getattr(act, "slots", [])):
        ad.action_slot = act.slots[0]


def scarf(arm, sc):
    """szalik: pętla wokół szyi i dwa końce na piersi, przypięte do kości (biało-czerwone pasy)"""
    mat = bpy.data.materials.new("Szalik")
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes["Principled BSDF"]
    bsdf.inputs["Roughness"].default_value = 0.9
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    # czerwony z wąskimi białymi pasami co 12 cm
    mul = nt.nodes.new("ShaderNodeMath"); mul.operation = "MULTIPLY"; mul.inputs[1].default_value = 1 / 0.12
    fr = nt.nodes.new("ShaderNodeMath"); fr.operation = "FRACT"
    lt = nt.nodes.new("ShaderNodeMath"); lt.operation = "LESS_THAN"; lt.inputs[1].default_value = 0.22
    mix = nt.nodes.new("ShaderNodeMix"); mix.data_type = "RGBA"
    mix.inputs[6].default_value = (0.32, 0.01, 0.02, 1)
    mix.inputs[7].default_value = (0.7, 0.7, 0.68, 1)
    nt.links.new(tc.outputs["Object"], sep.inputs[0])
    nt.links.new(sep.outputs[2], mul.inputs[0])
    nt.links.new(mul.outputs[0], fr.inputs[0])
    nt.links.new(fr.outputs[0], lt.inputs[0])
    nt.links.new(lt.outputs[0], mix.inputs[0])
    nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])
    bpy.context.view_layer.update()
    mw = arm.matrix_world
    neck = pb(arm, "Neck")
    spine = pb(arm, "Spine2")
    neck_p = mw @ neck.head
    chest = mw @ spine.tail
    fwd = front_dir(arm)
    objs = []
    # pętla
    bpy.ops.mesh.primitive_torus_add(major_radius=0.075, minor_radius=0.035, major_segments=20, minor_segments=8,
                                     location=neck_p + mathutils.Vector((0, 0, -0.01)))
    ring = bpy.context.object
    objs.append((ring, neck.name))
    # końce: od szyi w dół po piersi
    for side in (-1, 1):
        top = neck_p + fwd * 0.08 + mathutils.Vector((side * 0.045, 0, -0.03))
        bot = mathutils.Vector((top.x, top.y, chest.z - 0.28)) + fwd * 0.07
        mid = (top + bot) / 2
        bpy.ops.mesh.primitive_cube_add(size=1, location=mid)
        end = bpy.context.object
        end.scale = (0.06, 0.016, (top - bot).length)
        end.rotation_euler = (0, 0, math.atan2(fwd.x, -fwd.y))
        objs.append((end, spine.name))
    # (bez rodzica-kości: armatura Mixamo ma skalę 0,01 i kości w centymetrach; położenie liczone w każdej klatce
    # z macierzy kości i przesunięcia zapamiętanego w pozie wyjściowej — follow_scarf)
    bpy.context.view_layer.update()
    out = []
    for o, bone in objs:
        o.data.materials.append(mat)
        bw = arm.matrix_world @ arm.pose.bones[bone].matrix
        out.append((o, bone, bw.inverted() @ o.matrix_world))
    return out


def follow_scarf(arm, parts):
    for o, bone, off in parts:
        o.matrix_world = arm.matrix_world @ arm.pose.bones[bone].matrix @ off


def recolor(meshes, spec):
    """ubrania w innym kolorze: kopia materiału siatki, tekstura odbarwiona i pomnożona przez kolor"""
    for o in meshes:
        col = next((c for pat, c in spec.items() if re.search(pat, o.name, re.I)), None)
        if col is None:
            continue
        for slot in o.material_slots:
            m = slot.material.copy()
            slot.material = m
            nt = m.node_tree
            bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
            if bsdf is None:
                continue
            src = next((l.from_socket for l in nt.links if l.to_socket == bsdf.inputs["Base Color"]), None)
            # jasność tekstury (fałdy, szwy) rozciągnięta do 0,6–1,1 i pomnożona przez kolor docelowy
            bw = nt.nodes.new("ShaderNodeRGBToBW")
            mr = nt.nodes.new("ShaderNodeMapRange")
            mr.inputs["From Min"].default_value = 0.0
            mr.inputs["From Max"].default_value = 0.3
            mr.inputs["To Min"].default_value = 0.6
            mr.inputs["To Max"].default_value = 1.1
            mix = nt.nodes.new("ShaderNodeMix")
            mix.data_type = "RGBA"
            mix.blend_type = "MULTIPLY"
            mix.inputs[0].default_value = 1.0
            mix.inputs[6].default_value = (col[0], col[1], col[2], 1)
            if src is not None:
                nt.links.new(src, bw.inputs["Color"])
            nt.links.new(bw.outputs[0], mr.inputs["Value"])
            nt.links.new(mr.outputs[0], mix.inputs[7])
            nt.links.new(mix.outputs[2], bsdf.inputs["Base Color"])


def pb(arm, name):
    """kość Mixamo bez przedrostka (mixamorig:, mixamorig9: …)"""
    for b in arm.pose.bones:
        if b.name == name or b.name.endswith(":" + name):
            return b
    raise KeyError(name)


def held_scarf(mat):
    """szalik trzymany w rękach: pas 18 cm (długość ustawiana co klatkę), pasy w poprzek długości"""
    bpy.ops.mesh.primitive_cube_add(size=1)
    o = bpy.context.object
    m = mat.copy()
    nt = m.node_tree
    sep = next(n for n in nt.nodes if n.type == "SEPRGB" or n.bl_idname == "ShaderNodeSeparateXYZ")
    mul = next(n for n in nt.nodes if n.bl_idname == "ShaderNodeMath" and n.operation == "MULTIPLY")
    for l in list(nt.links):
        if l.from_node == sep:
            nt.links.remove(l)
    nt.links.new(sep.outputs[0], mul.inputs[0])            # wzdłuż długości (x lokalne, kostka −0,5..0,5)
    mul.inputs[1].default_value = 9.0
    o.data.materials.append(m)
    o.hide_render = True
    return o


def aim_bone(arm, bone, d_world):
    """obrót kości (w przestrzeni armatury), by wskazywała kierunek d_world"""
    b = pb(arm, bone)
    inv = arm.matrix_world.inverted().to_3x3()
    d = (inv @ d_world).normalized()
    cur = (b.tail - b.head).normalized()
    q = cur.rotation_difference(d)
    h = b.head.copy()
    b.matrix = mathutils.Matrix.Translation(h) @ q.to_matrix().to_4x4() @ mathutils.Matrix.Translation(-h) @ b.matrix
    bpy.context.view_layer.update()


def raise_arms(arm, fwd, sway, bob):
    """ręce w górę i lekko do przodu, dłonie nad głową na szerokość barków (szalik napięty), kołysanie na boki"""
    up = mathutils.Vector((0, 0, 1))
    left = up.cross(fwd).normalized()                # lewa ręka postaci
    rot = mathutils.Matrix.Rotation(sway, 3, fwd)
    for side, s in (("Left", 1), ("Right", -1)):
        upper = rot @ (up * 0.86 + fwd * (0.32 + bob) + left * s * 0.38).normalized()
        fore = rot @ (up * 0.92 + fwd * (0.22 + bob) - left * s * 0.12).normalized()
        aim_bone(arm, f"{side}Arm", upper)
        aim_bone(arm, f"{side}ForeArm", fore)


def place_held(arm, o):
    """pas szalika między dłońmi, końce wystają za dłonie"""
    mw = arm.matrix_world
    lh, rh = mw @ pb(arm, "LeftHand").tail, mw @ pb(arm, "RightHand").tail
    x = rh - lh
    length = x.length + 0.5
    x.normalize()
    z = mathutils.Vector((0, 0, 1))
    y = z.cross(x).normalized()
    z = x.cross(y)
    m = mathutils.Matrix((x, y, z)).transposed().to_4x4()
    m.translation = (lh + rh) / 2 + mathutils.Vector((0, 0, -0.04))
    o.matrix_world = m @ mathutils.Matrix.Diagonal((length, 0.012, 0.18, 1))


def front_dir(arm):
    """kierunek, w którym patrzy postać (palce stopy przed piętą)"""
    mw = arm.matrix_world
    foot = mw @ pb(arm, "LeftFoot").head
    toe = mw @ pb(arm, "LeftToeBase").head
    d = mathutils.Vector((toe.x - foot.x, toe.y - foot.y, 0))
    return d.normalized() if d.length > 1e-4 else mathutils.Vector((0, -1, 0))


def render(sc, path):
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True)


def main():
    os.makedirs(OUT, exist_ok=True)
    meta = {"chars": [], "clips": {}, "cell": [CELL_W, CELL_H], "ortho": [ORTHO_H * CELL_W / CELL_H, ORTHO_H]}
    col = 0
    for name, n in CLIPS:
        meta["clips"][name] = [col, n]
        col += n
    meta["frames"] = col
    for ci, (cname, spec, tag) in enumerate(CHARS):
        sc, sun, cam = reset()
        arm, objs = import_fbx(os.path.join(SRC, f"{cname}_Idle.fbx"))
        meshes = [o for o in objs if o.type == "MESH"]
        recolor(meshes, spec)
        # (materiały Mixamo błyszczą jak lateks: matowe tkaniny)
        for o in meshes:
            for slot in o.material_slots:
                m = slot.material
                if m and m.use_nodes:
                    for n in m.node_tree.nodes:
                        if n.type == "BSDF_PRINCIPLED":
                            n.inputs["Roughness"].default_value = max(0.8, n.inputs["Roughness"].default_value)
                            for k in ("Specular IOR Level", "Specular"):
                                if k in n.inputs:
                                    n.inputs[k].default_value = 0.15
                            for l in list(m.node_tree.links):
                                if l.to_node == n and l.to_socket.name in ("Roughness", "Specular IOR Level", "Metallic"):
                                    m.node_tree.links.remove(l)
                            n.inputs["Metallic"].default_value = 0.0
        acts = {"Idle": arm.animation_data.action if arm.animation_data else None}
        for key, _ in CLIPS[1:-1]:
            a2, o2 = import_fbx(os.path.join(SRC, f"{cname}_{key}.fbx"))
            acts[key] = a2.animation_data.action
            acts[key].use_fake_user = True
            for o in o2:
                bpy.data.objects.remove(o, do_unlink=True)
        assign(arm, acts["Idle"])
        sc.frame_set(int(acts["Idle"].frame_range[0]))
        fwd = front_dir(arm)
        sc_parts = scarf(arm, sc)
        held = held_scarf(sc_parts[0][0].data.materials[0])
        sc_objs = [o for o, _, _ in sc_parts]
        # wysokość postaci (do metadanych) w pozie stania
        bpy.context.view_layer.update()
        height = max((o.matrix_world @ mathutils.Vector(c)).z for o in meshes for c in o.bound_box)
        meta["chars"].append({"name": cname + ("*" if spec else ""), "height": round(height, 3), "tag": tag})
        for key, n in CLIPS:
            raised = key == "Scarf"
            act = acts["Idle" if raised else key]
            assign(arm, act)
            f0, f1 = act.frame_range
            if ci == 0:
                meta["clips"][key].append(3.2 if raised else round((f1 - f0) / sc.render.fps, 3))   # długość klipu (s)
            for o in sc_objs:
                o.hide_viewport = raised
            held.hide_viewport = not raised
            layer_objs = [held] if raised else sc_objs
            for k in range(n):
                if raised:
                    assign(arm, act)
                sc.frame_set(int(round(f0 + (k + 0.5) / n * (f1 - f0))))
                bpy.context.view_layer.update()
                if raised:
                    # (poza zdjęta z klipu, inaczej odświeżenie sceny przywraca klatki kluczowe)
                    arm.animation_data.action = None
                    raise_arms(arm, fwd, math.sin(k / n * 2 * math.pi) * 0.14, math.cos(k / n * 2 * math.pi) * 0.04)
                    place_held(arm, held)
                else:
                    follow_scarf(arm, sc_parts)
                bpy.context.view_layer.update()
                # stopy postaci (biodra mogą się przesuwać w klipie): kamera nad środkiem między stopami
                mw = arm.matrix_world
                feet = (mw @ pb(arm, "LeftFoot").head + mw @ pb(arm, "RightFoot").head) / 2
                for view, sign in (("f", 1), ("b", -1)):
                    d = fwd * sign
                    cam.location = (feet.x + d.x * 10, feet.y + d.y * 10, ORTHO_H / 2 - GROUND)
                    cam.rotation_euler = (math.radians(90), 0, math.atan2(-d.x, d.y) + math.pi)
                    sun.rotation_euler = (math.radians(50), 0, math.atan2(-d.x, d.y) + math.pi + math.radians(25))
                    for layer in ("ciało", "szalik"):
                        for o in sc_objs + [held]:
                            o.hide_render = layer == "ciało" or o not in layer_objs
                        for o in meshes:
                            o.is_holdout = layer == "szalik"
                        render(sc, os.path.join(OUT, f"{ci}_{key}_{k}_{view}_{'b' if layer == 'ciało' else 's'}.png"))
        print(f"[kibice] {cname}{' (przemalowany)' if spec else ''}: wzrost {height:.2f} m, siatki {[o.name for o in meshes]}")
    json.dump(meta, open(os.path.join(OUT, "meta.json"), "w"), indent=1)


main()
