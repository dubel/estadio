#!/usr/bin/env bash
# Piłkarze ŁKS 1997/98 (tools/players/build_from_glb.py): tekstury stroju, model z build/players/src/ (poza gitem)
# przerobiony w Blenderze z klipami Mixamo (build/mixamo/*.fbx, poza gitem), kompresja, opis dla gry (pilkarze.json)
# i koszulki z numerami.
#   tools/players/build.sh                   Man Player (CC BY 4.0) → public/assets/pilkarze.glb, .json, textures/pilkarze/
#   PLAYER_MODEL=cr tools/players/build.sh   model z gry, tylko do porównań w build/players/cr/dist (nie publikowany;
#                                            gra w obu wariantach używa Man Playera)
set -euo pipefail
cd "$(dirname "$0")/../.."
export PLAYER_MODEL=${PLAYER_MODEL:-man}
export YACHT_TOOLS=${YACHT_TOOLS:-$HOME/Projects/yacht-unity/tools/blender}   # tylko podgląd (common.preview)
B=build/players/$PLAYER_MODEL
if [ "$PLAYER_MODEL" = man ]; then DEST=public/assets; else DEST=$B/dist; rm -rf "$DEST"; fi
python3 tools/players/kit_textures.py build/players
blender -b -P tools/players/build_from_glb.py 2>&1 | grep -E '^\[players\]|Error|Traceback|line [0-9]' | grep -v 'klip ' || true
test -f $B/pilkarz.raw.glb
mkdir -p $DEST/textures/pilkarze
npx gltf-transform optimize $B/pilkarz.raw.glb $DEST/pilkarze.glb --compress meshopt \
  --texture-compress webp --texture-size 1024 --simplify false --join false --palette false --instance false
cp $B/pilkarze.json $DEST/pilkarze.json
rm -rf $DEST/textures/pilkarze/*
B=$B DEST=$DEST python3 - <<'PY'
# stroje klubów (koszulki z numerami, bramkarz, spodenki, getry) na UV modelu → webp
from PIL import Image
import glob, os
b, out = os.environ["B"], os.path.join(os.environ["DEST"], "textures/pilkarze")
n = 0
for p in sorted(glob.glob(f"{b}/kits/*/*.png")):
    kit = os.path.basename(os.path.dirname(p))
    os.makedirs(os.path.join(out, kit), exist_ok=True)
    Image.open(p).convert("RGB").save(os.path.join(out, kit, os.path.basename(p).replace(".png", ".webp")), quality=88)
    n += 1
print("[players] tekstury →", out, n)
PY
ls -la $DEST/pilkarze.glb
