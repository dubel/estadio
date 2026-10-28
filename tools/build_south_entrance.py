"""
Wejście południowe od al. Bandurskiego (stan z 2011 r.; zdjecia/okolica_sv: Street View 09.2011, ortofotomapa 2012):
- plac od stadionu do ogrodzenia (dalej niż Plac_Wokol_Stadionu), za ogrodzeniem promenada z kostki z trawnikami,
- ogrodzenie z pionowych prętów (Y = FENCE_Y) z dwiema bramami, banery od strony ulicy (banery_poludnie.png),
- kontenerowe kasy przy ogrodzeniu, słup ogłoszeniowy z zielonym daszkiem na promenadzie,
- przejście podziemne pod al. Bandurskiego: zejście schodami wzdłuż ulicy od promenady, tunel na południe, wyjście
  schodami po drugiej stronie; murki z zielonymi poręczami, świetlówki, graffiti kibiców ŁKS na ścianach.
  Materiały wnętrza „Mat_Przejscie_*” src/main.ts zamienia na nieoświetlane (słońce nie ma tu cieni), AO wypalane.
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
from generate_stadium_textures import SOUTH_BANNERS, UNDERPASS_TEX_M  # noqa: E402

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

# Przejście podziemne (układ stadionu): zejście północne wzdłuż ulicy, tunel X UP_X, wyjście południowe
UP_X = (-100.0, -96.0)                              # światło tunelu
UP_NORTH = (-100.0, -84.0, -181.0, -177.0)          # otwór zejścia (x0, x1, y0, y1); schody od wschodu
UP_TUNNEL_Y = (-205.0, -181.0)
UP_FLOOR, UP_CEIL, UP_WALL_T = -3.2, -0.6, 0.3      # posadzka, spód stropu, grubość ścian
UP_RISE, UP_RUN = 0.16, 0.32
UP_STEPS = round(-UP_FLOOR / UP_RISE)               # 20 stopni
UP_SOUTH_Y1 = UP_TUNNEL_Y[0] - UP_STEPS * UP_RUN    # koniec schodów wyjścia
PARAPET_H = 0.9
LIGHT_EVERY = 4.0
# otwory w terenie i w ortofotomapie (x0, x1, y0, y1)
UNDERPASS_HOLES = [UP_NORTH, (UP_X[0], UP_X[1], UP_SOUTH_Y1, UP_TUNNEL_Y[0])]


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
        'graffiti': textured("Mat_Przejscie_Graffiti", "graffiti_przejscie.png", 0.85),
        'rail': seat_material("Mat_Poreczy_Zielone", (0.10, 0.36, 0.22)),
        'tube': seat_material("Mat_Swietlowka", (0.9, 0.95, 0.95)),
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


def _box(bm, x0, x1, y0, y1, z0, z1):
    _obox(bm, ((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), (x1 - x0, y1 - y0, z1 - z0))


def _graffiti_wall(bm, uv, a, b, z0, z1, normal):
    """Lico ściany z graffiti między punktami a, b (rzut), od z0 do z1; UV w metrach tekstury."""
    tw, th = UNDERPASS_TEX_M
    right = (-normal[1], normal[0])                 # kierunek „w prawo” dla patrzącego na lico: napisy nie w lustrze
    s0 = a[0] * right[0] + a[1] * right[1]
    s1 = b[0] * right[0] + b[1] * right[1]
    pts = [(*a, z0), (*b, z0), (*b, z1), (*a, z1)]
    uvs = [(s0 / tw, (z0 - UP_FLOOR) / th), (s1 / tw, (z0 - UP_FLOOR) / th),
           (s1 / tw, (z1 - UP_FLOOR) / th), (s0 / tw, (z1 - UP_FLOOR) / th)]
    f = bm.faces.new([bm.verts.new(p) for p in pts])
    for loop, t in zip(f.loops, uvs):
        loop[uv].uv = t
    f.normal_update()
    if f.normal.dot(mathutils.Vector(normal)) < 0:
        f.normal_flip()


def _rail(bm, a, b, z):
    """Poręcz na murku: rura i słupki co ok. 1,5 m."""
    from build_grandstand import _beam
    _beam(bm, (*a, z + 0.25), (*b, z + 0.25), 0.03, 0.03)
    n = max(1, round(math.dist(a, b) / 1.5))
    for k in range(n + 1):
        p = (a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n)
        _beam(bm, (*p, z), (*p, z + 0.25), 0.025, 0.025)


def _underpass(col, mats, m):
    """Bryły zamknięte (kolizje): ściany, posadzka, strop, stopnie; osobne lica z graffiti od wnętrza."""
    x0, x1 = UP_X
    nx0, nx1, ny0, ny1 = UP_NORTH
    ty0, ty1 = UP_TUNNEL_Y
    t, F, C = UP_WALL_T, UP_FLOOR, UP_CEIL
    top = PARAPET_H
    bm, bm_s, bm_g, bm_c, bm_r, bm_l, bm_m = (bmesh.new() for _ in range(7))

    def wall(x0_, x1_, y0_, y1_, z0_, z1_):
        """Ściana: część pod gruntem (wnętrze), nad gruntem murek z betonu jak na zewnątrz."""
        if z0_ < -0.3:
            _box(bm, x0_, x1_, y0_, y1_, z0_, min(z1_, -0.3))
        if z1_ > -0.3:
            _box(bm_m, x0_, x1_, y0_, y1_, max(z0_, -0.3), z1_)
    uv = bm_g.loops.layers.uv.verify()
    # posadzka: podest zejścia i tunel; strop tunelu
    _box(bm, nx0, nx1, ny0, ny1, F - 0.3, F)
    _box(bm, x0, x1, UP_SOUTH_Y1, ny0, F - 0.3, F)
    _box(bm_c, x0 - t, x1 + t, ty0, ty1, C, -0.3)
    # zejście: ściana północna i zachodnia do murka, południowa od tunelu na wschód; nad wlotem tunelu nadproże
    wall(nx0 - t, nx1, ny1, ny1 + t, F - 0.3, top)
    wall(nx0 - t, nx0, ny0 - t, ny1 + t, F - 0.3, top)
    wall(x1, nx1, ny0 - t, ny0, F - 0.3, top)
    wall(x0 - t, x1 + t, ny0 - t, ny0, C, top)
    # tunel i wyjście: ściany boczne do końca schodów (nad gruntem murek), nadproże nad wyjściem
    for xa, xb in ((x0 - t, x0), (x1, x1 + t)):
        wall(xa, xb, ty0, ny0 - t, F - 0.3, -0.3)
        wall(xa, xb, UP_SOUTH_Y1, ty0, F - 0.3, top)
    wall(x0 - t, x1 + t, ty0, ty0 + t, C, top)
    # stopnie: zejście z gruntu na zachód (od X nx1), wyjście na południe (od Y ty0)
    for i in range(UP_STEPS):
        z = -UP_RISE * (i + 1)
        _box(bm_s, nx1 - UP_RUN * (i + 1), nx1 - UP_RUN * i, ny0, ny1, F - 0.3, z)
        _box(bm_s, x0, x1, ty0 - UP_RUN * (i + 1), ty0 - UP_RUN * i, F - 0.3, F + UP_RISE * (i + 1))
    # graffiti na licach od wnętrza (1 cm przed ścianą)
    e = 0.01
    _graffiti_wall(bm_g, uv, (nx0 + e, ny0), (nx0 + e, ny1), F, 0.0, (1, 0, 0))
    _graffiti_wall(bm_g, uv, (nx0, ny1 - e), (nx1, ny1 - e), F, 0.0, (0, -1, 0))
    _graffiti_wall(bm_g, uv, (x1, ny0 + e), (nx1, ny0 + e), F, 0.0, (0, 1, 0))
    for xx, nrm in ((x0 + e, (1, 0, 0)), (x1 - e, (-1, 0, 0))):
        _graffiti_wall(bm_g, uv, (xx, ty0), (xx, ny0), F, C, nrm)
        _graffiti_wall(bm_g, uv, (xx, UP_SOUTH_Y1), (xx, ty0), F, 0.0, nrm)
    # świetlówki pod stropem tunelu
    y = ty1 - LIGHT_EVERY / 2
    while y > ty0:
        _box(bm_l, (x0 + x1) / 2 - 0.08, (x0 + x1) / 2 + 0.08, y - 0.6, y + 0.6, C - 0.08, C)
        y -= LIGHT_EVERY
    # poręcze na murkach
    _rail(bm_r, (nx0 - t / 2, ny1 + t / 2), (nx1, ny1 + t / 2), top)
    _rail(bm_r, (nx0 - t / 2, ny0 - t / 2), (nx0 - t / 2, ny1 + t / 2), top)
    _rail(bm_r, (x1 + t / 2, ny0 - t / 2), (nx1, ny0 - t / 2), top)
    _rail(bm_r, (x0 - t / 2, ny0 - t / 2), (x1 + t / 2, ny0 - t / 2), top)
    for xx in (x0 - t / 2, x1 + t / 2):
        _rail(bm_r, (xx, UP_SOUTH_Y1), (xx, ty0 + t), top)
    _rail(bm_r, (x0 - t / 2, ty0 + t / 2), (x1 + t / 2, ty0 + t / 2), top)
    for b in (bm, bm_s, bm_c, bm_r, bm_l, bm_m):
        bmesh.ops.recalc_face_normals(b, faces=b.faces)
    walls = mats['concrete'].copy()
    walls.name = "Mat_Przejscie_Beton"
    floor = mats['concrete_dark'].copy()
    floor.name = "Mat_Przejscie_Posadzka"
    _finish_mesh(col, bm, "Przejscie_Bandurskiego", [walls])
    _finish_mesh(col, bm_c, "Przejscie_Bandurskiego_Strop", [floor])
    _finish_mesh(col, bm_s, "Przejscie_Bandurskiego_Schody", [mats['concrete']])
    _finish_mesh(col, bm_m, "Przejscie_Bandurskiego_Murki", [mats['concrete']])
    _finish_mesh(col, bm_g, "Przejscie_Bandurskiego_Graffiti", [m['graffiti']])
    _finish_mesh(col, bm_r, "Przejscie_Bandurskiego_Poreczy", [m['rail']])
    _finish_mesh(col, bm_l, "Przejscie_Bandurskiego_Swietlowki", [m['tube']])


def build_south_entrance(col, mats):
    m = _materials(mats)
    _ground(col, mats)
    _fence(col, m)
    _banners(col, m)
    _kiosks_and_column(col, m)
    _underpass(col, mats, m)
