"""
Wejście południowe od al. Bandurskiego (stan z 2011 r.; zdjecia/okolica_sv: Street View 09.2011, ortofotomapa 2012):
- plac od stadionu do ogrodzenia (dalej niż Plac_Wokol_Stadionu), za ogrodzeniem promenada z kostki z trawnikami,
- ogrodzenie z pionowych prętów (Y = FENCE_Y) z dwiema bramami, banery od strony ulicy (banery_poludnie.png),
- kontenerowe kasy przy ogrodzeniu, słup ogłoszeniowy z zielonym daszkiem na promenadzie.
Układ: X — wschód, Y — północ, metry, początek w środku boiska.
"""
import math
import os
import sys

import bmesh
import bpy
import mathutils

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from build_grandstand import setup_pbr_nodes, make_alpha_material, TEXTURES_DIR  # noqa: E402
from build_seats import seat_material  # noqa: E402
from build_horseshoe_bowl import _obox, _finish_mesh  # noqa: E402
from generate_stadium_textures import SOUTH_BANNERS  # noqa: E402

FENCE_Y, FENCE_X, FENCE_H = -152.0, (-110.0, 44.0), 2.0
GATES = [(-74.0, -68.0), (-49.0, -43.0)]            # przerwy w ogrodzeniu (ścieżki na ortofotomapie)
PLAZA_Y0 = -125.0                                   # północna krawędź: Plac_Wokol_Stadionu (build_surroundings)
PROMENADE_Y0, COBBLE_TEX_M = -176.0, 2.0
LAWNS = [(-106, -91), (-75, -59.5), (-55, -34), (-30, -11), (-6, 44)]   # trawniki na promenadzie (X0, X1)
LAWN_Y = (-174.5, -164.5)
# banery na ogrodzeniu od ulicy: (nazwa w atlasie, X środka); kolejność z zachodu na wschód jak na zdjęciu
BANNERS = [('swspiz', -105.5), ('lech', -98.5), ('centrum_biletow', -91.0), ('hotel_boss', -80.0), ('angora', -27.5)]
BANNER_W, BANNER_Z = 5.0, (0.35, 1.35)
KIOSKS_X = (-93.5, -90.8)                           # kasy kontenerowe tuż za ogrodzeniem
COLUMN = (-62.0, -155.5)                            # słup ogłoszeniowy na promenadzie


def _materials(mats):
    def textured(name, tex, rough=0.9):
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        m.node_tree.nodes.get("Principled BSDF").inputs['Roughness'].default_value = rough
        setup_pbr_nodes(m, os.path.join(TEXTURES_DIR, tex))
        return m
    return {
        'banners': textured("Mat_Banery_Poludnie", "banery_poludnie.png", 0.75),
        'posters': textured("Mat_Slup_Plakaty", "slup_plakaty.png", 0.85),
        'fence': make_alpha_material("Mat_Ogrodzenie_Pretowe", os.path.join(TEXTURES_DIR, "ogrodzenie_pretowe.png"), 0.6),
        'container': seat_material("Mat_Kontener_Szary", (0.50, 0.52, 0.54)),
        'cap': seat_material("Mat_Daszek_Zielony", (0.16, 0.42, 0.24)),
        'steel': seat_material("Mat_Slupki_Stal", (0.36, 0.38, 0.40)),
    }


def _uv_quad(bm, uv, pts, uvs):
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    for loop, t in zip(f.loops, uvs):
        loop[uv].uv = t
    return f


def _ground(col, mats):
    """Plac do ogrodzenia (beton jak plac wokół stadionu), promenada z kostki, trawniki."""
    x0, x1 = FENCE_X
    bm = bmesh.new()
    bm.faces.new([bm.verts.new(p) for p in [(x0, FENCE_Y, -0.05), (x1, FENCE_Y, -0.05), (x1, PLAZA_Y0, -0.05),
                                            (x0, PLAZA_Y0, -0.05)]])
    _finish_mesh(col, bm, "Plac_Poludniowy", [mats['concrete_dark']])
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    pts = [(x0, PROMENADE_Y0, -0.05), (x1, PROMENADE_Y0, -0.05), (x1, FENCE_Y, -0.05), (x0, FENCE_Y, -0.05)]
    _uv_quad(bm, uv, pts, [(p[0] / COBBLE_TEX_M, p[1] / COBBLE_TEX_M) for p in pts])
    _finish_mesh(col, bm, "Promenada_Bandurskiego", [mats['cobble']])
    bm = bmesh.new()
    for a, b in LAWNS:
        _obox(bm, ((a + b) / 2, sum(LAWN_Y) / 2, -0.01), (b - a, LAWN_Y[1] - LAWN_Y[0], 0.1))
    _finish_mesh(col, bm, "Trawniki_Promenada", [mats['ground_grass']])


def _fence(col, m):
    """Przęsła z prętów (płaszczyzna z alfą, kafel 2 m) i słupki co 2,5 m, poza bramami."""
    x0, x1 = FENCE_X
    cuts = sorted({x0, x1, *(v for g in GATES for v in g)})
    bm_f, bm_p = bmesh.new(), bmesh.new()
    uv = bm_f.loops.layers.uv.verify()
    for a, b in zip(cuts, cuts[1:]):
        if any(g[0] <= a and b <= g[1] for g in GATES):
            continue
        _uv_quad(bm_f, uv, [(a, FENCE_Y, 0), (b, FENCE_Y, 0), (b, FENCE_Y, FENCE_H), (a, FENCE_Y, FENCE_H)],
                 [(a / 2, 0), (b / 2, 0), (b / 2, 1), (a / 2, 1)])
        n = max(1, round((b - a) / 2.5))
        for k in range(n + 1):
            _obox(bm_p, (a + (b - a) * k / n, FENCE_Y, FENCE_H / 2 + 0.05), (0.08, 0.08, FENCE_H + 0.1))
    bmesh.ops.recalc_face_normals(bm_p, faces=bm_p.faces)
    _finish_mesh(col, bm_f, "Ogrodzenie_Poludniowe", [m['fence']])
    _finish_mesh(col, bm_p, "Ogrodzenie_Poludniowe_Slupki", [m['steel']])


def _banners(col, m):
    """Banery od strony ulicy, 5 cm przed przęsłem; UV z atlasu (2 kolumny × 3 wiersze)."""
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    y = FENCE_Y - 0.05
    z0, z1 = BANNER_Z
    for key, cx in BANNERS:
        k = SOUTH_BANNERS.index(key)
        u0, u1 = (k % 2) / 2, (k % 2 + 1) / 2
        v1 = 1 - (k // 2) / 3
        v0 = v1 - 1 / 3
        a, b = cx - BANNER_W / 2, cx + BANNER_W / 2
        # lico na południe (-Y): patrząc od ulicy zachód (mniejsze X) jest po lewej
        _uv_quad(bm, uv, [(a, y, z0), (b, y, z0), (b, y, z1), (a, y, z1)], [(u0, v0), (u1, v0), (u1, v1), (u0, v1)])
    _finish_mesh(col, bm, "Banery_Poludnie", [m['banners']])


def _kiosks_and_column(col, m):
    bm = bmesh.new()
    for x in KIOSKS_X:
        _obox(bm, (x, FENCE_Y + 1.4, 1.3), (2.4, 2.4, 2.6))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _finish_mesh(col, bm, "Kasy_Kontenery_Poludnie", [m['container']])
    # słup ogłoszeniowy: walec r 0,55 m z plakatami (UV dookoła), zielony daszek-kopułka
    cx, cy = COLUMN
    r, h, seg = 0.55, 2.4, 20
    bm = bmesh.new()
    uv = bm.loops.layers.uv.verify()
    for i in range(seg):
        a0, a1 = 2 * math.pi * i / seg, 2 * math.pi * (i + 1) / seg
        p0 = (cx + r * math.cos(a0), cy + r * math.sin(a0))
        p1 = (cx + r * math.cos(a1), cy + r * math.sin(a1))
        _uv_quad(bm, uv, [(*p0, 0.15), (*p1, 0.15), (*p1, h), (*p0, h)],
                 [(i / seg, 0), ((i + 1) / seg, 0), ((i + 1) / seg, 1), (i / seg, 1)])
    _finish_mesh(col, bm, "Slup_Ogloszeniowy", [m['posters']])
    bm = bmesh.new()
    _obox(bm, (cx, cy, 0.075), (1.2, 1.2, 0.15))
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=0.75, radius2=0.05, depth=0.5,
                          matrix=mathutils.Matrix.Translation((cx, cy, h + 0.25)))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    _finish_mesh(col, bm, "Slup_Ogloszeniowy_Daszek", [m['cap']])


def build_south_entrance(col, mats):
    m = _materials(mats)
    _ground(col, mats)
    _fence(col, m)
    _banners(col, m)
    _kiosks_and_column(col, m)
