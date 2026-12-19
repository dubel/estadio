#!/usr/bin/env bash
# Atlas kibiców: render klatek w Blenderze (tools/fans/build_fans.py), złożenie w dwa atlasy (ciało, szalik) i opis.
#   build/fans/fbx/<Postać>_<Klip>.fbx (Mixamo, poza gitem) → public/assets/textures/kibice{,_szaliki}.webp, public/assets/kibice.json
set -euo pipefail
cd "$(dirname "$0")/../.."
rm -rf build/fans/cells
blender -b -P tools/fans/build_fans.py 2>&1 | grep -E '^\[kibice\]|Error|Traceback|line [0-9]' || true
python3 - <<'PY'
import json, os
from PIL import Image
c = "build/fans/cells"
meta = json.load(open(os.path.join(c, "meta.json")))
W, H = meta["cell"]
frames, rows = meta["frames"], len(meta["chars"])
cols = frames * 2
for layer, out in (("b", "kibice.webp"), ("s", "kibice_szaliki.webp")):
    atlas = Image.new("RGBA", (cols * W, rows * H), (0, 0, 0, 0))
    for ci in range(rows):
        for clip, (start, n, _dur) in meta["clips"].items():
            for k in range(n):
                for vi, view in enumerate(("f", "b")):
                    im = Image.open(os.path.join(c, f"{ci}_{clip}_{k}_{view}_{layer}.png")).convert("RGBA")
                    atlas.paste(im, ((vi * frames + start + k) * W, ci * H))
    # (krawędzie: pod przezroczystymi pikselami kolor rozmyty z wnętrza, żeby mipmapy nie ciemniały na obrysie)
    import numpy as np
    from PIL import ImageFilter
    a = np.asarray(atlas).astype(np.float32) / 255
    rgb, al = a[..., :3], a[..., 3:4]
    pre = Image.fromarray((np.concatenate([rgb * al, al], -1) * 255).astype(np.uint8), "RGBA").filter(ImageFilter.GaussianBlur(3))
    p = np.asarray(pre).astype(np.float32) / 255
    fill = p[..., :3] / np.maximum(p[..., 3:4], 1e-3)
    rgb = np.where(al > 0.02, rgb, fill)
    atlas = Image.fromarray((np.concatenate([rgb, al], -1) * 255).clip(0, 255).astype(np.uint8), "RGBA")
    atlas.save(os.path.join("public/assets/textures", out), quality=88, method=6)
json.dump(meta, open("public/assets/kibice.json", "w"))
print("[kibice] atlas", cols * W, "x", rows * H)
PY
ls -la public/assets/textures/kibice*.webp public/assets/kibice.json
