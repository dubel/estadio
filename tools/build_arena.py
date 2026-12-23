"""
Wspólne uruchomienie builderów aren poza ŁKS (docs/areny/README.md):
  blender -b --python tools/build_arena.py -- --arena widzew --fbx build/unity/arena_widzew.fbx
Arena to moduł tools/arenas/<id>.py z funkcją build(col, mats), która buduje obiekty w kolekcji col i zwraca manifest
(arena_manifest.arena). Wynik: FBX z teksturami i tabelą materiałów (fbx_export) oraz arena_<id>.json obok.
"""
import importlib
import os
import sys

import bpy

TOOLS_DIR = os.path.dirname(os.path.abspath(__file__))
if TOOLS_DIR not in sys.path:
    sys.path.append(TOOLS_DIR)

import arena_manifest  # noqa: E402
import fbx_export  # noqa: E402
from arena_kit import build_goals, build_pitch, build_pitch_lines, prepare_meshes_for_export  # noqa: E402
from build_grandstand import TEXTURES_DIR, create_materials  # noqa: E402
from era import arg  # noqa: E402


def main():
    known = sorted(f[:-3] for f in os.listdir(os.path.join(TOOLS_DIR, "arenas")) if f.endswith(".py"))
    arena, path = arg("arena"), arg("fbx")
    if arena not in known:
        raise SystemExit(f"--arena {arena}: dozwolone {known}")
    if not path:
        raise SystemExit("--fbx: brak ścieżki wyniku")
    bpy.ops.wm.read_factory_settings(use_empty=True)
    mats = create_materials()
    # siatka bramek w barwach gospodarzy (generate_arena_textures.py)
    net = bpy.data.images.load(os.path.join(TEXTURES_DIR, "areny", f"siatka_bramki_{arena}.png"))
    for node in mats['goal_net'].node_tree.nodes:
        if node.type == 'TEX_IMAGE':
            node.image = net
    col = bpy.data.collections.new(f"Arena_{arena}")
    bpy.context.scene.collection.children.link(col)
    build_pitch(col, mats)
    build_pitch_lines(col, mats)
    build_goals(col, mats)
    manifest = importlib.import_module(f"arenas.{arena}").build(col, mats)
    prepare_meshes_for_export()
    fbx_export.export(path)
    arena_manifest.write(path, manifest)


if __name__ == "__main__":
    main()
