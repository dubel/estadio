"""
Eksport FBX dla portu do Unity (~/Projects/estadio-unity), wspólny dla builderów (stadion, otoczenie, drzewa):
transformacje świata wypalone w siatki, FBX w metrach, tabela materiałów Principled BSDF obok pliku
(<plik>_materials.json), bo FBX nie przenosi szorstkości, alfy z tekstury, kafelkowania ani emisji.
Osie: Unity (x, y, z) = Blender (x, z, y) — x na wschód, y w górę, z na północ, czyli three (x, y, -z): eksport bez
bake_space_transform (psuł węzły zagnieżdżone — krzesełka trybuny głównej stały pionowo w niebie), konwersję osi piecze
importer Unity (bakeAxisConversion). Z bake_space_transform model wychodził też obrócony o 180° wokół pionu.
Sprawdza to StadiumControlPointsTests w estadio-unity. Tekstury kopiowane obok pliku (path_mode COPY).
"""
import json
import os

import bmesh
import bpy
import mathutils


def bake_world_transforms():
    """
    Transformacje świata wypalone w siatki, wszystkie obiekty z transformacją jednostkową; hierarchia
    (np. Trybuna_Glowna_Root) zostaje do porządku i nazw. Stadion w Unity jest wtedy w układzie świata bez obrotów
    węzłów (static batching, lightmapy, proste testy granic).
    """
    objs = list(bpy.context.scene.objects)
    world = {o: o.matrix_world.copy() for o in objs}
    for o in objs:
        if o.type == 'MESH' and o.data.users > 1:
            o.data = o.data.copy()
    for o in objs:
        if o.type != 'MESH':
            continue
        o.data.transform(world[o])
        if world[o].determinant() < 0:           # lustro odwraca kolejność wierzchołków
            bm = bmesh.new()
            bm.from_mesh(o.data)
            bmesh.ops.reverse_faces(bm, faces=bm.faces)
            bm.to_mesh(o.data)
            bm.free()
    identity = mathutils.Matrix.Identity(4)
    for o in objs:
        o.matrix_parent_inverse = identity
        o.matrix_basis = identity


def material_table():
    """
    Parametry PBR materiałów, których FBX nie przenosi albo przenosi źle (szorstkość jako shininess, alfa z tekstury,
    dwustronność, kafelkowanie węzłem Mapping, emisja): Principled BSDF jak dla glTF weba. Unity (StadiumImport)
    nakłada je na materiały z importu po nazwie.
    """
    def linked(bsdf, name):
        inp = bsdf.inputs.get(name)
        return inp is not None and inp.is_linked

    def value(bsdf, name, default):
        inp = bsdf.inputs.get(name)
        if inp is None:
            return default
        v = inp.default_value
        return list(v) if hasattr(v, '__len__') else float(v)

    def source(bsdf, name):
        """(węzeł tekstury, współczynnik koloru, barwienie kolorem wierzchołków) wejścia, także przez Mix MULTIPLY
        (build_okolica: tekstura × stały kolor albo × atrybut Col) i Normal Map"""
        inp = bsdf.inputs.get(name)
        if inp is None or not inp.is_linked:
            return None, None, False
        node, factor, tint = inp.links[0].from_node, None, False
        if node.type == 'NORMAL_MAP' and node.inputs['Color'].is_linked:
            node = node.inputs['Color'].links[0].from_node
        if node.type == 'MIX':
            a, b = node.inputs[6], node.inputs[7]
            if b.is_linked and b.links[0].from_node.type == 'VERTEX_COLOR':
                tint = True
            elif not b.is_linked:
                factor = list(b.default_value)
            node = a.links[0].from_node if a.is_linked else None
        if node is not None and node.type == 'VERTEX_COLOR':
            return None, factor, True
        return (node if node is not None and node.type == 'TEX_IMAGE' and node.image else None), factor, tint

    def image(bsdf, name):
        node = source(bsdf, name)[0]
        return os.path.splitext(os.path.basename(node.image.filepath))[0] if node else None

    images = {}
    used = {m.name for o in bpy.context.scene.objects if o.type == 'MESH' for m in o.data.materials if m}
    table = {}
    for mat in bpy.data.materials:
        if mat.name not in used or not mat.use_nodes:
            continue
        bsdf = next((n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if bsdf is None:
            continue
        mapping = next((n for n in mat.node_tree.nodes if n.type == 'MAPPING'), None)
        base_node, base_factor, vertex_tint = source(bsdf, "Base Color")
        if base_node is not None:
            images[base_node.image.filepath] = True
        table[mat.name] = {
            "baseFactor": base_factor,
            "vertexTint": vertex_tint,
            "baseColor": value(bsdf, "Base Color", [1, 1, 1, 1]),
            "baseTexture": image(bsdf, "Base Color"),
            "roughness": value(bsdf, "Roughness", 0.5),
            "roughnessTexture": image(bsdf, "Roughness"),
            "metallic": value(bsdf, "Metallic", 0.0),
            "normalTexture": image(bsdf, "Normal"),
            "alpha": value(bsdf, "Alpha", 1.0),
            "alphaTexture": linked(bsdf, "Alpha"),
            "alphaClip": getattr(mat, "alpha_threshold", 0.5) if getattr(mat, "blend_method", "") == 'CLIP' or linked(bsdf, "Alpha") else None,
            "doubleSided": not getattr(mat, "use_backface_culling", False),
            "emission": value(bsdf, "Emission Color", [0, 0, 0, 1]),
            "emissionStrength": value(bsdf, "Emission Strength", 0.0),
            "emissionTexture": image(bsdf, "Emission Color"),
            "tiling": list(mapping.inputs['Scale'].default_value)[:2] if mapping else [1.0, 1.0],
        }
    return table, [bpy.path.abspath(p) for p in images]


def export(path):
    bake_world_transforms()
    path = os.path.abspath(path)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    print(f"Eksportowanie FBX do: {path} ...")
    bpy.ops.export_scene.fbx(
        filepath=path,
        use_selection=False,
        object_types={'EMPTY', 'MESH'},
        use_mesh_modifiers=True,
        apply_unit_scale=True,
        apply_scale_options='FBX_SCALE_ALL',
        axis_forward='-Z',              # (domyślne osie Blendera dla FBX)
        axis_up='Y',
        bake_space_transform=False,
        mesh_smooth_type='OFF',
        colors_type='LINEAR',           # (kolor wierzchołków jak COLOR_0 w glTF: shader mnoży albedo liniowo)
        use_tspace=False,
        path_mode='COPY',
        embed_textures=False,
        add_leaf_bones=False,
        bake_anim=False,
    )
    print(f"Pomyślnie wyeksportowano FBX ({os.path.getsize(path) / 1024 / 1024:.2f} MB)")
    table, images = material_table()
    # tekstury za węzłem Mix eksporter FBX pomija (nie są materiałem FBX): kopia do <plik>.fbm/ dla importu Unity
    import shutil
    fbm = os.path.splitext(path)[0] + ".fbm"
    os.makedirs(fbm, exist_ok=True)
    for src in images:
        if os.path.exists(src) and not os.path.exists(os.path.join(fbm, os.path.basename(src))):
            shutil.copy(src, fbm)
    with open(os.path.splitext(path)[0] + "_materials.json", "w") as f:
        json.dump(table, f, indent=1, sort_keys=True)
    print(f"Materiały: {len(table)} → {os.path.splitext(path)[0]}_materials.json")
