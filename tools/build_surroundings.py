"""
Otoczenie stadionu (stan z ortofotomapy 2013, docs/zrodla.md):
- teren (trawa) i utwardzony plac wokół stadionu — bez nich spacer kończył się spadkiem w próżnię,
- uproszczona bryła Atlas Areny (zachód),
- pnie drzew (kolizje) w pozycjach z ortofotomapy (tools/data/drzewa_ortofoto.json); drzewa: tools/generate_trees.mjs.
Dalsze otoczenie (al. Unii, tory, budynki, estakada) jest w osobnym pliku: tools/build_okolica.py.
Układ stadionu: X — wschód, Y — północ, metry, początek w środku boiska.
"""
import json
import math
import os

import bmesh
import bpy
import mathutils

import sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from era import ERA  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TREES_JSON = os.path.join(ROOT, "tools", "data", "drzewa_ortofoto.json")

TERRAIN_HALF = 1200.0   # teren sięga poza grunt z ortofotomapy (tools/build_okolica.py)
ATLAS_CENTER = (-174.0, 10.0)   # ortofotomapa 2013, dokładność ±5 m
ATLAS_RADIUS = 68.0
ATLAS_WALL_H = 12.0
ATLAS_DOME_H = 12.0


def _flat_material(name, color, roughness, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs['Base Color'].default_value = (*color, 1.0)
    bsdf.inputs['Roughness'].default_value = roughness
    bsdf.inputs['Metallic'].default_value = metallic
    return mat


def _quad(col, name, x0, x1, y0, y1, z, mat, holes=()):
    """Prostokąt na wysokości z; holes: prostokąty (x0, x1, y0, y1) wycięte z niego (siatka komórek bez nich)."""
    bm = bmesh.new()
    xs = sorted({x0, x1, *(h[k] for h in holes for k in (0, 1) if x0 < h[k] < x1)})
    ys = sorted({y0, y1, *(h[k] for h in holes for k in (2, 3) if y0 < h[k] < y1)})
    for xa, xb in zip(xs, xs[1:]):
        for ya, yb in zip(ys, ys[1:]):
            cx, cy = (xa + xb) / 2, (ya + yb) / 2
            if any(h[0] < cx < h[1] and h[2] < cy < h[3] for h in holes):
                continue
            bm.faces.new([bm.verts.new(p) for p in [(xa, ya, z), (xb, ya, z), (xb, yb, z), (xa, yb, z)]])
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.data.materials.append(mat)
    col.objects.link(obj)
    return obj


def build_ground(col, mats, holes=()):
    """Teren pod całym stadionem i utwardzony plac wokół niego (ortofotomapa: jasna kostka/beton);
    holes: otwory na zagłębienia poniżej terenu (ławki rezerwowych)."""
    # Poziomy rozsunięte o centymetry migotały (z-fighting przy zasięgu kamery 2 km): plac 5 cm pod murawą,
    # teren 25 cm pod placem — krawędź placu to niski, przechodni stopień.
    _quad(col, "Teren_Trawa", -TERRAIN_HALF, TERRAIN_HALF, -TERRAIN_HALF, TERRAIN_HALF, -0.25, mats['ground_grass'], holes)
    _quad(col, "Plac_Wokol_Stadionu", -110.0, 76.0, -125.0, 125.0, -0.05, mats['concrete_dark'], holes)


def build_atlas_arena(col, mats):
    """Atlas Arena jako bryła tła: walcowa ściana i płaska kopuła (widok z korony trybun)."""
    roof = _flat_material("Mat_Atlas_Dach", (0.62, 0.64, 0.66), 0.45, 0.6)
    bm = bmesh.new()
    segs = 64
    cx, cy = ATLAS_CENTER
    base = [bm.verts.new((cx + ATLAS_RADIUS * math.cos(2 * math.pi * i / segs),
                          cy + ATLAS_RADIUS * math.sin(2 * math.pi * i / segs), 0.0)) for i in range(segs)]
    rings = [base]
    for k, t in enumerate([0.0, 0.45, 0.75, 0.93]):
        r = ATLAS_RADIUS * math.cos(t * math.pi / 2) if k else ATLAS_RADIUS
        z = ATLAS_WALL_H + ATLAS_DOME_H * math.sin(t * math.pi / 2)
        rings.append([bm.verts.new((cx + r * math.cos(2 * math.pi * i / segs),
                                    cy + r * math.sin(2 * math.pi * i / segs), z)) for i in range(segs)])
    for a, b in zip(rings, rings[1:]):
        for i in range(segs):
            bm.faces.new([a[i], a[(i + 1) % segs], b[(i + 1) % segs], b[i]])
    bm.faces.new(rings[-1])
    mesh = bpy.data.meshes.new("Atlas_Arena_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Atlas_Arena", mesh)
    obj.data.materials.append(roof)
    col.objects.link(obj)


def build_trees(col, mats):
    """
    Pnie drzew z ortofotomapy jako niewidoczna siatka kolizyjna (src/main.ts ukrywa Drzewa_Pnie_Kolizje).
    Same drzewa (EZ-Tree) generuje tools/generate_trees.mjs do public/assets/drzewa.glb — te same pozycje.
    """
    with open(TREES_JSON) as f:
        trees = json.load(f)["trees"]

    bm = bmesh.new()
    for t in trees:
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.35 * t["scale"], radius2=0.3 * t["scale"],
                              depth=3.0, matrix=mathutils.Matrix.Translation((t["x"], t["y"], 1.5)))
    mesh = bpy.data.meshes.new("Drzewa_Pnie_Kolizje_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(_flat_material("Mat_Kolizje", (0.5, 0.5, 0.5), 1.0))
    col.objects.link(bpy.data.objects.new("Drzewa_Pnie_Kolizje", mesh))


def build_surroundings(col, mats, holes=()):
    build_ground(col, mats, holes)
    if ERA == 2012:                 # Atlas Arena otwarta w 2009 r. (era.py)
        build_atlas_arena(col, mats)
    build_trees(col, mats)
